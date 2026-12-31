---
title: Research & Motivation
description: How research on graph retrieval, connected notes and long documents relates to AutoMem's memory system.
---

How do you find a decision when the question names only the problem it solved? AutoMem combines similarity search with explicit links between memories. Four papers explore related ideas. Their experiments evaluate their own systems. For measurements of AutoMem itself, see [Performance Validation](#performance-validation).

For practical deployment guidance, see [Getting Started](/docs/getting-started/introduction/). For system architecture details, see [System Architecture](/docs/architecture/overview/).

## The Problem: Traditional RAG Limitations

Vector-only RAG systems face fundamental limitations that human memory research has identified:

```mermaid
graph LR
    Input["User Query"]
    Embed["Generate Embedding"]
    VectorDB["Vector Database\nCosine similarity only"]
    Retrieve["Retrieve Top-K"]
    LLM["LLM with Context"]
    Output["Response"]

    Input --> Embed
    Embed --> VectorDB
    VectorDB --> Retrieve
    Retrieve --> LLM
    LLM --> Output
```

**Missing Associative Structure**: Pure vector similarity cannot capture causal relationships, preferences, or contradictions between memories.

**No Temporal Context**: Cosine similarity treats all memories as simultaneous, losing "what came before" and "what evolved from" relationships.

**Accumulation Without Consolidation**: Memories pile up without pruning irrelevant content or strengthening patterns, leading to retrieval noise.

**Fixed Embeddings**: Once generated, vectors don't adapt as new context reveals their importance or irrelevance.

These limitations are not implementation issues — they are architectural constraints of vector-only systems.

## AutoMem's Multi-Strategy Retrieval

```mermaid
graph TB
    Input["User Query"]

    subgraph "Multi-Strategy Retrieval"
        Vector["Vector Similarity\nSemantic match"]
        Graph["Graph Search\nRelationships + traversal"]
        Keyword["Keyword Match\nExact content search"]
        Temporal["Temporal Filter\nTime-based constraints"]
        Tags["Tag Filter\nCategorical match"]
    end

    Combine["Weighted Score Combination"]
    Relations["Fetch Related Memories\nPREFERS_OVER, EXEMPLIFIES, etc."]
    Context["Rich Context\nMemory + relationships + metadata"]
    LLM["LLM with Enhanced Context"]
    Output["Informed Response"]

    Input --> Vector
    Input --> Graph
    Input --> Keyword
    Input --> Temporal
    Input --> Tags

    Vector --> Combine
    Graph --> Combine
    Keyword --> Combine
    Temporal --> Combine
    Tags --> Combine

    Combine --> Relations
    Relations --> Context
    Context --> LLM
    LLM --> Output
```

## Research Foundations

### HippoRAG 2: Graph-Vector Hybrid Architecture

[From RAG to Memory](https://arxiv.org/abs/2502.14802) (2025) combines knowledge graphs, passage retrieval and Personalized PageRank. The authors report a 7% improvement over their embedding baseline on associative memory tasks. AutoMem uses typed graph edges and its own [weighted scoring model](/docs/core-concepts/hybrid-search/).

**Relationship types as graph structure:**

| HippoRAG 2 Concept | AutoMem Implementation | Code Reference |
|---|---|---|
| Semantic similarity | Qdrant cosine distance | [`automem/search/runtime_recall_helpers.py:1131`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/search/runtime_recall_helpers.py#L1131) `_vector_search()` |
| Causal edges | `LEADS_TO`, `DERIVED_FROM` | [`automem/config.py:275-399`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/config.py#L275-L399) `RELATIONSHIP_TYPES` |
| Temporal edges | `OCCURRED_BEFORE`, `PRECEDED_BY` | Authors can add the former. Enrichment creates the latter. |
| Preference edges | `PREFERS_OVER` | [`automem/config.py:318-326`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/config.py#L318-L326) |
| Pattern reinforcement | `EXEMPLIFIES`, `REINFORCES` | [`automem/config.py:327-353`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/config.py#L327-L353) |

---

### A-MEM: Dynamic Memory Organization

[A-MEM: Agentic Memory for LLM Agents](https://arxiv.org/abs/2502.12110) (2025) uses the Zettelkasten method to build a network of connected notes. Adding a note can change how previous notes are described and linked. In AutoMem, enrichment links new memories and consolidation looks for patterns across the store.

**Pattern detection as emergent structure:**

| A-MEM Concept | AutoMem Code Path | Behavior |
|---|---|---|
| Pattern recognition | [`automem/enrichment/runtime_orchestration.py:386-490`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/enrichment/runtime_orchestration.py#L386-L490) `enrich_memory()` | Creates `EXEMPLIFIES` edges |
| Bottom-up clustering | [`consolidation.py:459`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/consolidation.py#L459) `cluster_similar_memories()` | Groups similar vectors into `MetaMemory` nodes |
| Relevance decay | [`consolidation.py:229`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/consolidation.py#L229) `calculate_relevance_score()` | Exponential decay based on age, time since access, relationships |
| Memory pruning | [`consolidation.py:621`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/consolidation.py#L621) `apply_controlled_forgetting()` | Archives or deletes memories below `CONSOLIDATION_ARCHIVE_THRESHOLD` and `CONSOLIDATION_DELETE_THRESHOLD`, both 0.0 (off) by default |

---

### MELODI: Memory Compression

[MELODI: Exploring Memory Compression for Long Contexts](https://arxiv.org/abs/2410.03156) (2024) compresses information within a neural network across layers and context windows. The authors measured an eightfold reduction in memory footprint compared with their Memorizing Transformer baseline.

AutoMem operates on text records. During enrichment, `generate_summary()` creates a preview from the first sentence, capped at 240 characters. Separately, when AutoMem summarizes oversized content at write time, [original-text search](/docs/reference/api/recall-operations/#original-text-search) can still find details omitted from the summary.

---

### ReadAgent: Episodic Memory

[A Human-Inspired Reading Agent with Gist Memory of Very Long Contexts](https://arxiv.org/abs/2402.09727) (2024) describes ReadAgent. It groups passages into episodes, summarizes them and looks up the original passages as needed. AutoMem lets you narrow a search to a time window and then retrieve a full memory by ID.

**Temporal query support** — AutoMem's `_parse_time_expression()` enables episodic retrieval:

| ReadAgent Concept | AutoMem Query | Code Path |
|---|---|---|
| Recent episodes | `time_query=last 24 hours` | [`automem/utils/time.py:89`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/utils/time.py#L89) `_parse_time_expression()` |
| Session boundaries | `time_query=yesterday` | [`automem/utils/time.py:89`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/utils/time.py#L89) `_parse_time_expression()` |
| Historical context | `time_query=last month` | [`automem/utils/time.py:89`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/utils/time.py#L89) `_parse_time_expression()` |
| Sequential ordering | `sort=time_desc` | [`automem/search/runtime_recall_helpers.py:524`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/search/runtime_recall_helpers.py#L524) `_graph_trending_results()` |

AutoMem's [recency score](/docs/core-concepts/recall-tuning/) uses a linear age curve by default. You can choose exponential decay instead.

---

## Implementation Mapping: Research to Code

### Dual Database Architecture

AutoMem uses two databases for different parts of retrieval.

| Database | Role | Failure Mode | Code Reference |
|---|---|---|---|
| FalkorDB | Source of truth, relationships, consolidation | Service unavailable | [`automem/stores/runtime_clients.py:13-62`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/stores/runtime_clients.py#L13-L62) `init_falkordb()` |
| Qdrant | Semantic search acceleration | Degrades to keyword search | [`automem/stores/runtime_clients.py:65-122`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/stores/runtime_clients.py#L65-L122) `init_qdrant()` |

FalkorDB stores the canonical memory record and all relationships. Qdrant is a performance optimization that can be disabled — AutoMem degrades gracefully to FalkorDB-only keyword search when Qdrant is unavailable.

### Memory Types and Classification

AutoMem assigns each memory a type. Its `MemoryClassifier` ([automem/classification/memory_classifier.py:8-210](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/classification/memory_classifier.py#L8-L210)) can infer the type from patterns in the text.

| Memory Type | Regex Patterns | Confidence | Example |
|---|---|---|---|
| Decision | `decided to`, `chose X over`, `picked` | 0.6-0.95 | "Chose PostgreSQL over MongoDB" |
| Pattern | `usually`, `tend to`, `consistently` | 0.6-0.95 | "Typically use Redis for caching" |
| Preference | `prefer`, `favorite`, `rather than` | 0.6-0.95 | "Prefer tabs over spaces" |
| Insight | `realized`, `learned that`, `figured out` | 0.6-0.95 | "Discovered that async improves throughput" |

### Consolidation Engine: Dream-Inspired Processing

AutoMem's `ConsolidationScheduler` runs four core tasks. It can also synthesize entity identities when enabled.

| Task | Purpose | AutoMem Implementation | Interval |
|---|---|---|---|
| `decay` | Relevance over time | [`calculate_relevance_score()`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/consolidation.py#L229) — age, access, relationships, importance | Daily |
| `creative` | Association discovery | [`discover_creative_associations()`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/consolidation.py#L336) — non-obvious connections via vectors | Weekly |
| `cluster` | Pattern discovery | [`cluster_similar_memories()`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/consolidation.py#L459) — group similar embeddings, create `MetaMemory` nodes | Monthly |
| `forget` | Pruning | [`apply_controlled_forgetting()`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/consolidation.py#L621) — archive and delete below configured relevance thresholds, 0.0 (off) by default | Disabled by default |

The [decay formula](/docs/core-concepts/consolidation/) considers age, time since access, relationship count, importance and confidence.

### Enrichment Pipeline: Automatic Knowledge Graph Construction

AutoMem's enrichment pipeline can add links after a memory is stored.

**Auto-tagging strategy** — entity extraction creates a searchable taxonomy. Enrichment assembles each entity tag as `entity:{category}:{slug}` ([`automem/enrichment/runtime_orchestration.py:92-97`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/enrichment/runtime_orchestration.py#L92-L97)), where the category is one of the plural bucket keys that `extract_entities()` returns: `tools`, `projects`, `people`, `concepts`, or `organizations`. The table shows an example for the first four:

| Entity Type | Tag Format | Example | Code Reference |
|---|---|---|---|
| Tool | `entity:tools:postgresql` | PostgreSQL → `entity:tools:postgresql` | [`automem/utils/entity_extraction.py:151-159`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/utils/entity_extraction.py#L151-L159) `extract_entities()` |
| Project | `entity:projects:automem` | AutoMem → `entity:projects:automem` | [`automem/utils/entity_extraction.py:151-159`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/utils/entity_extraction.py#L151-L159) `extract_entities()` |
| Person | `entity:people:jack-ross` | Jack Ross → `entity:people:jack-ross` | [`automem/utils/entity_extraction.py:151-159`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/utils/entity_extraction.py#L151-L159) `extract_entities()` |
| Concept | `entity:concepts:reliability` | Reliability → `entity:concepts:reliability` | [`automem/utils/entity_extraction.py:151-159`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/utils/entity_extraction.py#L151-L159) `extract_entities()` |

This creates a searchable taxonomy that enables queries like `tags=entity:tools&tag_match=prefix` to find all tool-related memories.

### Hybrid Search: Parallel Retrieval Pathways

AutoMem combines results from multiple searches in the `/recall` endpoint ([automem/api/recall.py:1828](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/recall.py#L1828) `handle_recall()`, routed from `create_recall_blueprint()` at [L2928-L2929](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/recall.py#L2928-L2929)).

The server combines ten weighted components and a context bonus. Server 0.18.0 returns the weights in `score_weights` so you can [inspect the ranking](/docs/core-concepts/recall-tuning/).

---

## Why Graph + Vector: The Core Architectural Decision

Two memories can be close in vector space for several reasons. Typed edges make the reason explicit.

| Relationship | Similarity or metadata | AutoMem graph |
|---|---|---|
| Preference | Similar topics | `PREFERS_OVER` edge with `strength` property |
| Causality | Similar topics | `LEADS_TO` edge |
| Contradiction | Similar wording | `CONTRADICTS` edge with `resolution` property |
| Temporal order | Timestamp field | `OCCURRED_BEFORE` edge |
| Pattern membership | Cluster assignment | `EXEMPLIFIES` edge to pattern node |

For example, “Use PostgreSQL” and “Use MongoDB” both refer to database selection. A `PREFERS_OVER` edge records the choice. If one decision replaces the other, link the earlier decision to the newer one with `INVALIDATED_BY` so [current-state recall](/docs/core-concepts/memory-model/#query-behavior) can surface the replacement.

---

## Performance Validation

AutoMem includes benchmark testing against LoCoMo (ACL 2024) and LongMemEval (ICLR 2025). The table shows the 2026-10-22 run from the [experiment log](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/benchmarks/EXPERIMENT_LOG.md), which the [Benchmarks](/benchmarks/) page also shows. It replaces the May 2026 run, which scored 87.00% on LongMemEval.

| Benchmark | Scope | Score | Retrieval | Claim status |
|---|---|---|---|---|
| LongMemEval full | 500 questions | **85.40% (427/500)** | recall@5 **97.60% (488/500)** | Internal baseline, October 2026 |
| LoCoMo full | 10 conversations, 1,986 questions | 85.10% (1690/1986) | -- | Diagnostic only, not accuracy |

The internal LoCoMo harness looks up the evidence for each question itself, so its score only shows change between runs of that harness. Don't compare it with published LoCoMo results.

These are reproducibility and systems claims, not state-of-the-art claims. Exploratory BEAM, Writ, and hook-replay signals remain labeled separately until promoted by the official benchmark flow.

---

## Evaluation Methodology

Benchmarking a memory system is harder than benchmarking retrieval. Temporal reasoning, episodic questions, and adversarial phrasing all break assumptions that single-turn RAG evals get away with. AutoMem's eval infrastructure is deliberately separate from the production code and documented publicly so the numbers above can be reproduced, challenged, and improved on:

- **[Benchmarks](/benchmarks/)** — the public benchmark page curated from the experiment log and neutral AMB submission.
- **[automem-evals](https://github.com/verygoodplugins/automem-evals)** — the standalone exploratory evaluation lab. It is useful for diagnostics, but official LoCoMo and LongMemEval claims live in the main `automem` repository.
- **[docs/EVALS_CONTRACT.md](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/docs/EVALS_CONTRACT.md)** — the contract for external eval repos. It sets the ownership boundary, the supported local surface, and the stable endpoints evals may rely on.
- **Opt-in LoCoMo cat5 judge** — category 5 (adversarial temporal reasoning) questions are scored by an LLM judge behind a feature flag. Off by default to keep free/fast eval runs cheap; opt in when you need the full benchmark.

The [blog post on benchmarking honesty](/blog/benchmarking-honesty/) walks through a real postmortem where this infrastructure caught an evaluator bug that had been inflating scores — the kind of failure that is cheap to find when the eval layer is accessible and expensive when it's buried inside the server.

---

## Summary: Research Principles in Production

| Research Paper | Core Finding | AutoMem Implementation | Code Location |
|---|---|---|---|
| **HippoRAG 2** | Graph-vector hybrid | FalkorDB + Qdrant dual storage | [`automem/stores/runtime_clients.py:13-122`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/stores/runtime_clients.py#L13-L122) |
| **A-MEM** | Dynamic organization | ConsolidationScheduler tasks | [`consolidation.py:1136-1155`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/consolidation.py#L1136-L1155) |
| **MELODI** | Hierarchical compression | Text previews via `generate_summary()` | [`automem/utils/entity_extraction.py:127-148`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/utils/entity_extraction.py#L127-L148) |
| **ReadAgent** | Episodic memory | Temporal queries + recency scoring | [`automem/utils/time.py:89-159`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/utils/time.py#L89-L159) `_parse_time_expression()` |

For a worked explanation of how these signals affect a search, see [Hybrid Search](/docs/core-concepts/hybrid-search/).
