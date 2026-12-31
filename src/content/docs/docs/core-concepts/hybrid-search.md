---
title: Hybrid Search
description: How AutoMem combines vector, keyword, graph, and temporal search.
sidebar:
  order: 3
---

:::note[Source files]
Key implementation files:
- [automem/search/runtime_recall_helpers.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/search/runtime_recall_helpers.py) — Vector and keyword search implementations
- [automem/search/runtime_keywords.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/search/runtime_keywords.py) — Keyword matching logic
- [automem/search/runtime_relations.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/search/runtime_relations.py) — Relationship expansion
- [automem/api/recall.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/recall.py) — Recall endpoint orchestration
- [automem/config.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/config.py) — Search weight and recall tuning configuration
- [automem/utils/scoring.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/utils/scoring.py) — Score computation
- [automem/utils/graph.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/utils/graph.py) — Node serialization and relation summary helpers
- [automem/utils/time.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/utils/time.py) — Temporal expression parsing
- [automem/utils/tags.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/utils/tags.py) — Tag prefix utilities
:::

This document explains AutoMem's hybrid search system, which combines semantic, lexical, graph, temporal, and metadata signals to retrieve and rank memories. In the October 2026 run of AutoMem's own test harness, it scored **85.40% on LongMemEval full** with **97.60% recall@5**. See [Benchmarks](/benchmarks/) for the experiment log and methodology links.

For information about the memory structure being searched, see [Memory Model](/docs/core-concepts/memory-model/). For details on relationship types used in graph traversal, see [Relationship Types](/docs/core-concepts/relationship-types/). For API usage, see [Recall Operations](/docs/reference/api/recall-operations/).

---

## Hybrid Search Overview

AutoMem's recall system combines results from two complementary data stores and applies multi-dimensional scoring to rank results by relevance:

```mermaid
sequenceDiagram
    participant Client
    participant API as "/recall endpoint"
    participant Qdrant as "Qdrant Vector DB"
    participant Falkor as "FalkorDB Graph"
    participant Scorer as "_compute_metadata_score()"

    Client->>API: "GET /recall?query=X&tags=Y"

    API->>Qdrant: "Search by vector when available"
    Qdrant-->>API: "Similar vectors with scores"
    API->>Falkor: "Search text, tags and metadata"
    Falkor-->>API: "Matching memories with scores"

    API->>API: "Merge and deduplicate results"

    loop For each result
        API->>Scorer: "compute score with all factors"
        Scorer-->>API: "Weighted final score"
    end

    API->>API: "Sort by final score DESC"
    API->>Falkor: "Fetch relationships for top results"
    Falkor-->>API: "Related memory edges"

    API-->>Client: "Ranked results with context"
```

---

## Search Components

```mermaid
graph TB
    Query["Search Query"]

    subgraph "Search Strategies"
        Vector["Vector Similarity<br/>Qdrant cosine search<br/>Weight: 0.35"]
        Keyword["Keyword Match<br/>FalkorDB text search<br/>Weight: 0.35"]
        Metadata["Metadata Field Match<br/>match_type=metadata results<br/>Weight: 0.35"]
        Tag["Tag Overlap<br/>Query tokens vs tag/metadata terms<br/>Weight: 0.20"]
        Importance["Importance Score<br/>User-assigned value<br/>Weight: 0.10"]
        Confidence["Confidence Score<br/>Classification confidence<br/>Weight: 0.05"]
        Recency["Recency Score<br/>Age decay from timestamp<br/>Weight: 0.10"]
        Exact["Exact Match<br/>Query in metadata<br/>Weight: 0.20"]
    end

    Result["Final Weighted Score"]

    Query --> Vector
    Query --> Keyword
    Query --> Metadata
    Query --> Tag
    Query --> Importance
    Query --> Confidence
    Query --> Recency
    Query --> Exact

    Vector --> Result
    Keyword --> Result
    Metadata --> Result
    Tag --> Result
    Importance --> Result
    Confidence --> Result
    Recency --> Result
    Exact --> Result
```

### Vector Search (Semantic Similarity)

Vector search uses Qdrant to find memories with semantically similar embeddings. Query text is converted to a vector using the configured embedding provider, then a cosine similarity search retrieves the top candidates.

The `_vector_search()` function handles both explicit embeddings (passed by client) and on-demand generation. If Qdrant is unavailable, the system gracefully degrades to graph-only mode.

**Key behaviors:**

- Over-fetches vector candidates (`RECALL_VECTOR_OVERFETCH`, default 4×, capped by `RECALL_VECTOR_FETCH_CAP=200`) before hybrid re-ranking so high-importance or exact-match memories are not cut on raw cosine similarity alone; response size is still trimmed to `limit`
- Excludes internal artifact types listed in `RECALL_EXCLUDED_TYPES` (default `MetaPattern`) from ranked results
- Returns empty list if no query text and no explicit embedding provided
- Applies tag filters via `_build_qdrant_tag_filter()`
- Deduplicates results using `seen_ids` set
- Loads relationships for selected vector results after trimming the candidate list

### Keyword Search (Lexical Matching)

Keyword search performs text matching in FalkorDB's graph store using Cypher queries. The system extracts keywords from the query, searches content and tags, and assigns scores based on match frequency.

The keyword scoring algorithm rewards both individual keyword matches and phrase matches:

| Match Type | Location | Score |
|---|---|---|
| Single keyword | content field | +2 |
| Single keyword | tags array | +1 |
| Full phrase | content field | +2 |
| Full phrase | tags array | +1 |

**Fallback behavior:** If the normalized query is empty or `"*"`, the system calls `_graph_trending_results()` to return high-importance memories sorted by the `sort` parameter (`time_asc`, `time_desc`, `updated_asc`, `updated_desc`, or default importance ordering).

### Graph Relationship Traversal

Graph traversal leverages FalkorDB's typed relationship edges to find connected memories. This enables multi-hop reasoning and bridge discovery.

The `fetch_relations()` helper returns a list of related memory summaries. For out-of-date neighbors, recall may return just the ID. Each relationship includes:

- Target memory ID and summary
- Relationship type (e.g., `"PREFERS_OVER"`)
- Strength value (metadata field on relationship edge)

**Multi-hop patterns:**

1. **Direct relations** — Single-hop from seed memory
2. **Bridges** — Memories that connect two or more seed results
3. **Entity expansion** — Following `entity:people:<slug>` tags to related memories

### Temporal Alignment

Use `time_query` to **filter** by a relative window. AutoMem uses UTC for calendar boundaries. The [time parser](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/automem/utils/time.py#L89-L161) recognizes these expressions.

- Rolling windows include `last 24 hours`, `last 48 hours` and `last 30 days` (replace 30 with the number of days).
- Calendar windows include `today`, `yesterday`, `this week`, `last week`, `this month`, `last month`, `this year` and `last year`.

For absolute dates, pass `start` or `end` separately, for example `start=2025-01-15&end=2025-01-20`. An unrecognized `time_query` leaves the time window unrestricted. To favor recent results while keeping older matches, use [recency bias](/docs/core-concepts/recall-tuning/) instead.

### Tag Matching

Tag filters support both exact matching and prefix matching for hierarchical tag namespaces. The system normalizes tags to lowercase and computes prefixes for efficient filtering.

**Tag prefix system:** AutoMem automatically computes tag prefixes for efficient hierarchical filtering. For example, the tag `"entity:people:sarah"` generates prefixes: `["entity", "entity:people", "entity:people:sarah"]`.

**Example queries:**

```
tags=slack&tag_match=prefix
  → Matches: slack:*, slack:U123:*, slack:channel-ops

tags=entity:people&tag_match=prefix&tag_mode=all
  → Matches: entity:people:*, entity:people:sarah, entity:people:john

tags=project&tags=decision&tag_mode=all
  → Matches: Memories tagged with both "project" AND "decision"
```

From v0.17.0 a prefix filter treats `/` and `:` as the same separator. `exclude_tags` compares plain text prefixes, so `exclude_tags=auth` also removes `auth-login`.

### Original-Text Search

From v0.17.0, text queries also search the text you sent for each memory, even when the server stored a summary of it. A match counts toward the keyword score. See [Recall Operations](/docs/reference/api/recall-operations/#original-text-search) for the details and for how to index memories stored before the upgrade.

### Metadata Scoring Components

Importance, confidence, and recency contribute to the final score at the default weights. Consolidation's stored `relevance_score` is also read, but its default weight is 0.0.

**Recency calculation:** Recency decays with the age of the memory's `timestamp`; `last_accessed` plays no part in the recency score. The window and the curve are configurable. With the defaults (`SEARCH_RECENCY_WINDOW_DAYS=180`, `SEARCH_RECENCY_CURVE=linear`) the score is `max(0.0, 1.0 - (age_days / 180.0))`, so a memory 180 days old or older scores 0.0. Setting `SEARCH_RECENCY_CURVE=exp` switches to `0.5 ** (age_days / SEARCH_RECENCY_WINDOW_DAYS)`, which halves the score every window instead of reaching 0.0 at a cutoff.

**When a field is missing:**

- Missing or non-numeric `importance` contributes 0.0. A memory stored without `importance` gets 0.5 at write time on `POST /memory` and `POST /memory/batch` (`PATCH /memory/{id}` applies no default), so the 0.0 fallback applies when a stored record has no numeric `importance`, such as one written outside those routes.
- Missing or non-numeric `confidence` contributes 0.0. When a memory is created, `confidence` comes from the request when it supplies both `type` and `confidence`, is 0.9 when it supplies only `type`, and otherwise comes from the classifier.
- A missing or unparseable `timestamp` scores 0.0 for recency.

---

## 10-Component Scoring System

The final score for each memory result is the sum of ten weighted components plus an unweighted context bonus. The ten weights are configurable via environment variables; the context bonus has no environment variable.

### Scoring Formula

```
final_score =
    vector_similarity    × SEARCH_WEIGHT_VECTOR       (default: 0.35)
  + keyword_score        × SEARCH_WEIGHT_KEYWORD      (default: 0.35)
  + metadata_match_score × SEARCH_WEIGHT_METADATA     (default: 0.35)
  + tag_match_score      × SEARCH_WEIGHT_TAG          (default: 0.20)
  + importance           × SEARCH_WEIGHT_IMPORTANCE   (default: 0.10)
  + confidence           × SEARCH_WEIGHT_CONFIDENCE   (default: 0.05)
  + recency_score        × SEARCH_WEIGHT_RECENCY      (default: 0.10)
  + exact_match_score    × SEARCH_WEIGHT_EXACT        (default: 0.20)
  + relation_strength    × SEARCH_WEIGHT_RELATION     (default: 0.25)
  + relevance_score      × SEARCH_WEIGHT_RELEVANCE    (default: 0.0)
  + context_bonus                                     (unweighted)
```

**Note:** The ten weights are relative contributions that sum to 1.95 at the defaults. The sum is not normalized. `_compute_metadata_score()` returns the raw weighted sum, and recall stores it as `final_score` and sorts on it, so a score can exceed 1.0. Treat it as a ranking signal, not a probability.

After scoring, recall can add to `final_score` in two places. Entity expansion (`expand_entities=true`) adds a flat 0.15 to each entity-expanded result. When recency bias is active (the `recency_bias` request parameter or `RECALL_RECENCY_BIAS`, off by default) and results are sorted by score, each candidate with a parseable `timestamp` also gains `SEARCH_WEIGHT_TEMPORAL` (default 0.1) times its recency relative to the other candidates (0.0 for the oldest, 1.0 for the newest). Nothing is added when all candidate timestamps are equal. See [Recall Tuning](/docs/core-concepts/recall-tuning/) for the recency options.

### Component Weights

| Component | Default Weight | Configurable | Description |
|---|---|---|---|
| Vector | 35% | `SEARCH_WEIGHT_VECTOR` | Semantic similarity from Qdrant |
| Keyword | 35% | `SEARCH_WEIGHT_KEYWORD` | Lexical matching score |
| Metadata | 35% | `SEARCH_WEIGHT_METADATA` | Metadata field content match (non-zero when match_type=metadata) |
| Tag | 20% | `SEARCH_WEIGHT_TAG` | Query-token hits against tag and metadata terms |
| Importance | 10% | `SEARCH_WEIGHT_IMPORTANCE` | User-assigned priority |
| Confidence | 5% | `SEARCH_WEIGHT_CONFIDENCE` | Classification certainty |
| Recency | 10% | `SEARCH_WEIGHT_RECENCY` | Age decay from `timestamp` (linear over 180 days by default) |
| Exact | 20% | `SEARCH_WEIGHT_EXACT` | Whole-query exact match against metadata terms |
| Relation | 25% | `SEARCH_WEIGHT_RELATION` | Graph relationship strength |
| Relevance | 0% | `SEARCH_WEIGHT_RELEVANCE` | Stored `relevance_score` written by consolidation decay; weight 0.0 disables it |
| Context bonus | unweighted | none | Context profile bonus added directly to the sum (see below) |

The context bonus is not a `SEARCH_WEIGHT_*` term. When a request yields a context profile, `_compute_context_bonus()` adds fixed amounts straight to the sum: 0.45 for a context tag hit, 0.25 for a type match, 0.2 for a keyword match in the memory's metadata, and 0.9 when the memory ID is in `priority_ids`. These amounts are hardcoded in `_build_context_profile()` and cannot be set through the environment. A profile is built from `context_tags`, `context_types`, `priority_ids`, or the `context` label, and also automatically from a language hint (`language`, `active_path`, or words in the query) or style words such as `style` or `lint` in the query or `context` label. See [Recall Operations](/docs/reference/api/recall-operations/) for those parameters.

> **Note:** Weights are relative contributions (sum = 1.95). The weighted sum is used as-is, with no normalization step.

### Score Combination Flow

```mermaid
flowchart TD
    subgraph sources ["Data Source Scores"]
        VS["Vector Search<br/>Qdrant similarity<br/>0.0 - 1.0"]
        KS["Keyword Search<br/>Keyword and phrase hits<br/>Normalized"]
        MS["Metadata Search<br/>Field content match<br/>0.0 - 1.0"]
        GS["Graph expansion<br/>Edge and seed score"]
    end

    subgraph metadata ["Metadata Sources"]
        TagSrc["Query tokens vs<br/>tag and metadata terms"]
        ImpSrc["memory.importance<br/>field"]
        ConfSrc["memory.confidence<br/>field"]
        RecSrc["memory.timestamp"]
        ExSrc["Whole query vs<br/>metadata terms"]
        RelSrc["memory.relevance_score<br/>from consolidation"]
        CtxSrc["Context profile<br/>(tags, types, IDs, hints)"]
    end

    subgraph weights ["Weight Application"]
        VW["× SEARCH_WEIGHT_VECTOR<br/>0.35"]
        KW["× SEARCH_WEIGHT_KEYWORD<br/>0.35"]
        MW["× SEARCH_WEIGHT_METADATA<br/>0.35"]
        TagW["× SEARCH_WEIGHT_TAG<br/>0.20"]
        IW["× SEARCH_WEIGHT_IMPORTANCE<br/>0.10"]
        ConfW["× SEARCH_WEIGHT_CONFIDENCE<br/>0.05"]
        RecW["× SEARCH_WEIGHT_RECENCY<br/>0.10"]
        ExW["× SEARCH_WEIGHT_EXACT<br/>0.20"]
        RW["× SEARCH_WEIGHT_RELATION<br/>0.25"]
        RelW["× SEARCH_WEIGHT_RELEVANCE<br/>0.0"]
        CtxW["Context bonus<br/>added unweighted"]
    end

    subgraph combination ["Score Combination"]
        Sum["SUM all weighted components<br/>+ unweighted context bonus"]
    end

    subgraph output ["Final Ranking"]
        Sort["Sort by final_score DESC"]
        Dedup["Deduplicate by memory_id<br/>using seen_ids set"]
        Limit["Apply limit parameter"]
    end

    Results["Ranked results array"]

    VS --> VW
    KS --> KW
    MS --> MW
    TagSrc --> TagW
    ImpSrc --> IW
    ConfSrc --> ConfW
    RecSrc --> RecW
    ExSrc --> ExW
    GS --> RW
    RelSrc --> RelW
    CtxSrc --> CtxW

    VW --> Sum
    KW --> Sum
    MW --> Sum
    TagW --> Sum
    IW --> Sum
    ConfW --> Sum
    RecW --> Sum
    ExW --> Sum
    RW --> Sum
    RelW --> Sum
    CtxW --> Sum

    Sum --> Sort
    Sort --> Dedup
    Dedup --> Limit
    Limit --> Results
```

---

## Multi-Hop Reasoning

Multi-hop reasoning enables AutoMem to find memories that are indirectly related to the query through intermediate connections.

### Bridge Discovery

Bridge discovery identifies memories that connect multiple seed results, revealing hidden relationships.

**Configuration:**

- `expand_relations=true` — Enable relation expansion (default: false, opt-in)
- `expand_min_strength` — Minimum relationship strength (0.0-1.0)
- `expand_min_importance` — Minimum target memory importance (0.0-1.0)
- `RECALL_EXPANSION_LIMIT` — Maximum expanded results (default: 25)

**Bridge scoring:** A relation match gets the edge weight plus a quarter of the seed's score (with a floor of zero on that seed score). This [relation score](/docs/core-concepts/relationship-types/#relationship-scoring-and-weights) contributes to the final score. Edges from additional seeds do not stack.

:::tip
Bridge discovery is particularly effective for finding the "why" behind decisions. A memory about a problem and a memory about a solution may not be textually similar, but a bridge memory about the constraints that shaped the solution connects them.
:::

### Entity Expansion

Entity expansion follows entity tags to find related memories. This enables queries like "What is Sarah's sister's job?" to work across multiple memory hops.

**How it works:**

1. Collect names from `metadata.entities` (people, places and organizations) and from `entity:people:*` tags in the seed results.
2. For up to five names, [look up matching people tags in Qdrant](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/automem/api/recall.py#L1551-L1583), such as `entity:people:sarah`. This step requires Qdrant.
3. Score new matches, merge them with the seed results and apply the final limit.

**Configuration:**

- `expand_entities=true` — Enable entity expansion (default: false)
- `entity_expansion=true` — Alias for `expand_entities`
- Entity expansion applies the original tag filters only with `expand_respect_tags=true`

To find organizations, projects, tools or concepts by tag, use a [tag filter](#tag-matching) directly. Expansion searches only the people prefix, even when the name comes from another category.

---

## Complete Search Flow

The recall endpoint orchestrates the entire hybrid search process:

**Key decision points:**

1. **Embedding generation:** Skip if explicit `embedding` parameter provided
2. **Vector vs Keyword:** Vector search requires Qdrant; keyword search always available
3. **Trending fallback:** If query is empty or `"*"`, use `_graph_trending_results()`
4. **Expansion order:** Bridges first, then entity expansion
5. **Filter application:** Seed results go through the request filters (tags, time range, `exclude_tags`, `min_score`) and, by default, current-state filtering. Expanded results get the same filters except the tag scope, which applies only with `expand_respect_tags=true`; `expand_min_strength` and `expand_min_importance` filter relation-expanded results only

---

## Configuration Reference

### Search Weight Environment Variables

| Variable | Default | Description |
|---|---|---|
| `SEARCH_WEIGHT_VECTOR` | 0.35 | Vector similarity contribution |
| `SEARCH_WEIGHT_KEYWORD` | 0.35 | Keyword match contribution |
| `SEARCH_WEIGHT_METADATA` | 0.35 | Metadata field content match contribution |
| `SEARCH_WEIGHT_TAG` | 0.20 | Tag match contribution |
| `SEARCH_WEIGHT_IMPORTANCE` | 0.10 | Importance field contribution |
| `SEARCH_WEIGHT_CONFIDENCE` | 0.05 | Confidence field contribution |
| `SEARCH_WEIGHT_RECENCY` | 0.10 | Recency decay contribution (age decay from `timestamp`) |
| `SEARCH_WEIGHT_EXACT` | 0.20 | Whole-query exact match against metadata terms |
| `SEARCH_WEIGHT_RELATION` | 0.25 | Graph relationship strength contribution |
| `SEARCH_WEIGHT_RELEVANCE` | 0.0 | Consolidation decay `relevance_score` contribution (0.0 disables it) |

**Note on weight configuration:** Default weights are relative contributions that sum to 1.95, and the weighted sum is not normalized. Changing a weight changes absolute scores, which also moves them relative to `min_score` thresholds, the fixed context bonus, and the flat 0.15 entity-expansion boost.

Two more variables shape the recency component:

| Variable | Default | Description |
|---|---|---|
| `SEARCH_RECENCY_WINDOW_DAYS` | 180 | Recency window in days. With the `linear` curve the score reaches 0.0 at this age; with `exp` it halves every this many days. A non-positive value falls back to 180 |
| `SEARCH_RECENCY_CURVE` | `linear` | Decay shape: `linear` or `exp`. Any other value falls back to `linear` |

### Expansion and Limit Configuration

| Variable | Default | Description |
|---|---|---|
| `RECALL_EXPANSION_LIMIT` | 25 | Candidate limit for each expansion method separately. The final `limit` includes both. |
| `RECALL_RELATION_LIMIT` | 5 | Maximum relations fetched per memory |
| `RECALL_VECTOR_OVERFETCH` | 4 | Vector candidate pool multiplier before hybrid re-rank (`1` = legacy) |
| `RECALL_VECTOR_FETCH_CAP` | 200 | Cap on over-fetching, never below the requested per-query limit |
| `RECALL_EXCLUDED_TYPES` | `MetaPattern` | Comma-separated types excluded from recall and vector sync counts |
| `RECALL_METADATA_SEARCH_ENABLED` | true | Admit bounded metadata-sidecar candidates during recall |

### Query Parameters

| Parameter | Type | Default | Description |
|---|---|---|---|
| `query` | string | — | Search query text |
| `embedding` | float[] | — | Pre-computed embedding vector |
| `tags` | string[] | — | Repeat the parameter for multiple tags, for example `tags=deploy&tags=api` |
| `tag_mode` | enum | "any" | Match mode: `"any"` or `"all"` |
| `tag_match` | enum | "prefix" | Match type: `"prefix"` or `"exact"` |
| `exclude_tags` | string[] | — | Tags to exclude |
| `time_query` | string | — | Relative expression. Use `start` and `end` for ISO dates. |
| `expand_relations` | boolean | false | Enable bridge discovery |
| `expand_entities` | boolean | false | Enable entity expansion |
| `expand_min_strength` | float | — | Minimum relation strength filter |
| `expand_min_importance` | float | — | Minimum target importance filter |
| `limit` | integer | 5 | Maximum results, including expanded memories from v0.17.0 |
| `sort` | enum | "score" | Sort order: `"score"`, `"time_asc"`, `"time_desc"`, `"updated_asc"`, `"updated_desc"` |

---

## Performance Characteristics

### Benchmark Results

These results come from the 2026-10-22 run in the main repository's [experiment log](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/benchmarks/EXPERIMENT_LOG.md). It used `voyage-4` embeddings (1024 dimensions). They replace the May 2026 run, which scored 87.00% on LongMemEval.

| Benchmark | Scope | Score | Retrieval | Notes |
|---|---|---|---|---|
| LongMemEval full | 500 questions | **85.40% (427/500)** | recall@5 **97.60% (488/500)** | `gpt-5-mini` answerer, pinned `gpt-5.4-mini-2026-03-17` judge |
| LoCoMo full (diagnostic) | 10 conversations, 1,986 questions | 85.10% (1690/1986) | -- | Not an accuracy score: the harness looks up the evidence for each question itself. Use it only to compare runs of this harness |

For category breakdowns, canary runs, exploratory signals, and reproduction links, see [Benchmarks](/benchmarks/).

### Query Response Times

Latency depends on the embedding provider, network and number of candidates. Compare the same queries with and without expansion on your own deployment.

**Optimization tips:**

- Supply `embedding` to skip generation if you already have a compatible query vector
- Set tight `expand_min_strength` filters to reduce expansion overhead
- Use `limit` parameter to reduce result set size
- Enable Qdrant to add semantic search to graph and keyword results
