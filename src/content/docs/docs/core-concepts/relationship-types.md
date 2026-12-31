---
title: Relationship Types
description: "AutoMem's 14 typed relationship edges (11 authorable + 3 system-generated) for building knowledge graphs."
sidebar:
  order: 2
---

:::note[Source files]
Key implementation files:
- [automem/config.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/config.py) — `AUTHORABLE_RELATIONS`, `PUBLIC_RELATIONS`, and `RELATIONSHIP_TYPES` constants; relationship type definitions and validation
- [automem/api/memory.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/memory.py) — `POST /associate` validation and Cypher relationship creation
- [automem/enrichment/runtime_helpers.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/enrichment/runtime_helpers.py) — Automatic semantic relationship creation
- [automem/utils/entity_extraction.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/utils/entity_extraction.py) — Entity extraction for pattern linking
- [automem/api/recall.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/recall.py) — `_expand_related_memories` function
- [tests/test_api_endpoints.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/tests/test_api_endpoints.py) — Relationship type tests
:::

This page documents the 14 typed relationship edges (11 authorable + 3 system-generated) that AutoMem uses to connect Memory nodes in the FalkorDB graph database. These relationships enable multi-hop reasoning, knowledge graph traversal, and semantic connections between memories.

For information about creating relationships via the API, see [Relationship Operations](/docs/reference/api/relationships/). For details on how relationships influence recall scoring, see [Hybrid Search](/docs/core-concepts/hybrid-search/).

---

## Overview

AutoMem implements **14 distinct relationship types** (11 authorable + 3 system-generated) that connect Memory nodes in the graph database. Unlike traditional vector databases that only support similarity-based retrieval, typed relationships enable:

- **Causal reasoning** — Understanding why decisions were made and what they led to
- **Temporal sequencing** — Tracking how knowledge evolved over time
- **Preference modeling** — Recording what approaches are preferred and why
- **Pattern reinforcement** — Connecting examples to recurring patterns
- **Conflict resolution** — Marking outdated or contradictory information
- **Hierarchical organization** — Structuring memories into logical groupings

Each relationship type carries semantic meaning that influences graph traversal, recall scoring, and consolidation behavior.

```mermaid
graph LR
    subgraph "Core Relationships"
        RELATES_TO["RELATES_TO<br/>General connection"]
        LEADS_TO["LEADS_TO<br/>Causal relationship"]
        OCCURRED_BEFORE["OCCURRED_BEFORE<br/>Temporal sequence"]
    end

    subgraph "Knowledge Relationships"
        PREFERS_OVER["PREFERS_OVER<br/>Preference ranking"]
        EXEMPLIFIES["EXEMPLIFIES<br/>Pattern example"]
        CONTRADICTS["CONTRADICTS<br/>Conflicting info"]
        REINFORCES["REINFORCES<br/>Supporting evidence"]
    end

    subgraph "Evolution Relationships"
        INVALIDATED_BY["INVALIDATED_BY<br/>Superseded info"]
        EVOLVED_INTO["EVOLVED_INTO<br/>Knowledge evolution"]
        DERIVED_FROM["DERIVED_FROM<br/>Source tracking"]
        PART_OF["PART_OF<br/>Hierarchical structure"]
    end

    subgraph "Enrichment Relationships (auto-created)"
        SIMILAR_TO["SIMILAR_TO<br/>Semantic similarity"]
        PRECEDED_BY["PRECEDED_BY<br/>Prior in time"]
    end

    subgraph "Consolidation Relationships (auto-created)"
        DISCOVERED["DISCOVERED<br/>Heuristic edge (kind=explains|shares_theme|parallel_context)"]
    end
```

---

## Relationship Type Taxonomy

### Core Relationship Types

The three foundational relationship types provide general-purpose connectivity:

| Type | Semantic Meaning | Direction | Use Case |
|---|---|---|---|
| `RELATES_TO` | General semantic connection | Bidirectional | Linking related concepts, cross-referencing memories |
| `LEADS_TO` | Causal relationship | Directional | Problem→Solution, Decision→Outcome |
| `OCCURRED_BEFORE` | Temporal precedence | Directional | Event sequencing, chronological ordering |

### Enhanced PKG Relationship Types

Eight additional types inspired by Personal Knowledge Graph research enable richer semantic modeling:

| Type | Semantic Meaning | Direction | Properties | Use Case |
|---|---|---|---|---|
| `PREFERS_OVER` | Preference/prioritization | Directional | `context`, `strength`, `reason` | Tool selection, methodology choices |
| `EXEMPLIFIES` | Pattern instantiation | Directional | `pattern_type`, `confidence` | Linking specific examples to patterns |
| `CONTRADICTS` | Conflicting information | Bidirectional | `resolution`, `reason` | Marking outdated approaches |
| `REINFORCES` | Supporting evidence | Directional | `strength`, `observations` | Strengthening patterns with evidence |
| `INVALIDATED_BY` | Supersession | Directional | `reason`, `timestamp` | Deprecating old information |
| `EVOLVED_INTO` | Knowledge evolution | Directional | `confidence`, `reason` | Tracking design iterations |
| `DERIVED_FROM` | Source attribution | Directional | `transformation`, `confidence` | Implementation from spec |
| `PART_OF` | Hierarchical containment | Directional | `role`, `context` | Feature→Epic, subtask→task |

### Enrichment Relationship Types (Auto-Created)

Two types are created automatically by the enrichment pipeline during background processing:

| Type | Semantic Meaning | Direction | Properties | Created By |
|---|---|---|---|---|
| `SIMILAR_TO` | Semantic similarity between memories | Bidirectional | `score`, `updated_at` | Enrichment pipeline (Qdrant similarity search) |
| `PRECEDED_BY` | Prior in time — new memory links to recent memories | Directional | `count`, `updated_at` | Enrichment pipeline (temporal linking) |

### Consolidation Relationship Types (Auto-Created)

One type is created automatically by the consolidation engine, with a `kind` property to distinguish subtypes:

| Type | Semantic Meaning | Direction | Properties | Created By |
|---|---|---|---|---|
| `DISCOVERED` | Heuristic relationship inferred by consolidation | Varies | `kind`, `confidence`, `similarity`, `updated_at`, `origin` | Consolidation creative task |

The `kind` property distinguishes subtypes: `explains` (Insight + Pattern connections), `shares_theme` (cross-type similarity), and `parallel_context` (same-week, low similarity).

---

## Relationship Type Definitions

```mermaid
graph TB
    subgraph "Core Types"
        RELATES["RELATES_TO<br/>General connection"]
        LEADS["LEADS_TO<br/>Causal flow"]
        BEFORE["OCCURRED_BEFORE<br/>Temporal order"]
    end

    subgraph "Preference & Pattern Types"
        PREFERS["PREFERS_OVER<br/>Preference hierarchy"]
        EXEMPLIFIES["EXEMPLIFIES<br/>Pattern instance"]
        REINFORCES["REINFORCES<br/>Supporting evidence"]
    end

    subgraph "Conflict & Evolution Types"
        CONTRADICTS["CONTRADICTS<br/>Conflicting info"]
        INVALIDATED["INVALIDATED_BY<br/>Deprecation"]
        EVOLVED["EVOLVED_INTO<br/>Version evolution"]
    end

    subgraph "Structure Types"
        DERIVED["DERIVED_FROM<br/>Source attribution"]
        PART["PART_OF<br/>Hierarchical containment"]
    end

    subgraph "Enrichment Auto-Created"
        SIMILAR["SIMILAR_TO<br/>Semantic similarity"]
        PRECEDED["PRECEDED_BY<br/>Prior in time"]
    end

    subgraph "Consolidation Auto-Created"
        DISCOVERED["DISCOVERED<br/>Heuristic edge (kind=explains|shares_theme|parallel_context)"]
    end
```

---

## Configuration and Validation

Relationship types are defined in `automem/config.py` and imported throughout the codebase:

The `AUTHORABLE_RELATIONS` constant contains the 11 relationship types that users can create via the `associate_memories` tool. Three additional system-generated types (`SIMILAR_TO`, `PRECEDED_BY`, `DISCOVERED`) are created automatically by enrichment and consolidation. The API validates relationship types during association creation and rejects non-authorable types with a `400` error.

**Validation Flow:**

1. Client submits `POST /associate` with `memory1_id`, `memory2_id`, and a top-level `type` field (defaulting to `RELATES_TO`)
2. API checks `type` against `AUTHORABLE_RELATIONS`
3. If invalid, returns `400 Bad Request` with the list of valid types
4. If valid, executes Cypher `MERGE` in FalkorDB

---

## Relationship Properties

Relationships support optional properties that provide additional context and metadata. Properties are stored as edge attributes in the FalkorDB graph.

### Common Properties

Relationships you create with `POST /associate` share these properties. Each request writes one directed edge, including for relationships whose meaning works both ways.

| Property | Type | Description | Example |
|---|---|---|---|
| `strength` | Float (0.0-1.0) | Relationship confidence/weight | `0.9` for strong preference |
| `updated_at` | ISO datetime | When the relationship was last created or updated | Auto-set by API |

### Type-Specific Properties

Enhanced relationship types support additional semantic properties:

| Relationship Type | Additional Properties | Example |
|---|---|---|
| `PREFERS_OVER` | `context`, `reason` | `{"context": "production", "reason": "Better performance"}` |
| `EXEMPLIFIES` | `pattern_type`, `confidence` | `{"pattern_type": "boring-tech", "confidence": 0.85}` |
| `CONTRADICTS` | `resolution`, `reason` | `{"resolution": "use-new-approach", "reason": "Security fix"}` |
| `REINFORCES` | `observations` | `{"observations": 5}` — number of supporting instances |
| `INVALIDATED_BY` | `reason` | `{"reason": "API deprecated in v2.0"}` |
| `EVOLVED_INTO` | `confidence`, `reason` | `{"confidence": 0.95, "reason": "Requirements changed"}` |
| `DERIVED_FROM` | `transformation`, `confidence` | `{"transformation": "code-generation"}` |
| `PART_OF` | `role`, `context` | `{"role": "authentication", "context": "login-feature"}` |
| `SIMILAR_TO` | `score`, `updated_at` | `{"score": 0.87, "updated_at": "2025-01-15T10:00:00Z"}` |
| `PRECEDED_BY` | `count`, `updated_at` | `{"count": 1, "updated_at": "2025-01-15T10:00:00Z"}` |
| `DISCOVERED` | `kind`, `confidence`, `similarity`, `updated_at`, `origin` | `{"kind": "explains", "confidence": 0.7, "updated_at": "2025-01-15T10:00:00Z"}` |

---

## Creating Relationships

### Manual Creation via API

The `POST /associate` endpoint creates typed relationships between two Memory nodes:

**Endpoint:** `POST /associate`

**Request Body:**

```json
{
  "memory1_id": "uuid-of-source-memory",
  "memory2_id": "uuid-of-target-memory",
  "type": "PREFERS_OVER",
  "strength": 0.9,
  "context": "production deployments",
  "reason": "Better performance under load"
}
```

**Response:**

```json
{
  "status": "success",
  "message": "Association created between uuid-of-source-memory and uuid-of-target-memory",
  "relation_type": "PREFERS_OVER",
  "strength": 0.9,
  "context": "production deployments",
  "reason": "Better performance under load"
}
```

**Graph Query Pattern:**

The API executes a Cypher query to create the relationship in FalkorDB:

```cypher
MATCH (m1:Memory {id: $id1})
MATCH (m2:Memory {id: $id2})
MERGE (m1)-[r:PREFERS_OVER]->(m2)
SET r.strength = $strength,
    r.updated_at = $updated_at,
    r.context = $context,
    r.reason = $reason
```

---

## Automatic Relationship Creation

The enrichment pipeline automatically creates specific relationship types during background processing. This happens asynchronously after memory storage without blocking the API.

```mermaid
graph TB
    Store["POST /memory<br/>Store new memory"]
    Queue["Enrichment Queue<br/>EnrichmentJob"]
    Worker["Enrichment Worker<br/>Background thread"]

    subgraph "Automatic Relationships"
        Temporal["PRECEDED_BY<br/>Temporal linking"]
        Semantic["SIMILAR_TO<br/>Semantic neighbors"]
        Pattern["EXEMPLIFIES<br/>Pattern detection"]
    end

    Store-->Queue
    Queue-->Worker
    Worker-->Temporal
    Worker-->Semantic
    Worker-->Pattern

    Temporal-->Graph[(FalkorDB)]
    Semantic-->Graph
    Pattern-->Graph
```

### PRECEDED_BY (Temporal Links)

The enrichment worker creates `PRECEDED_BY` relationships to recent memories within a time window:

- **Trigger:** Every enriched memory
- **Target:** Up to five earlier memories from the last 7 days
- **Direction:** New memory → Older memory
- **Properties:** `count` (`1` on edges created by v0.17.0 or later; older versions added one on every update, and those counts stay), `updated_at` (ISO timestamp)

**Purpose:** Maintains conversation flow and temporal context for recall.

### SIMILAR_TO (Semantic Neighbors)

The enrichment worker queries Qdrant for semantically similar memories and creates bidirectional `SIMILAR_TO` relationships:

- **Trigger:** Every enriched memory with an embedding
- **Target:** Top N similar memories above threshold (default: 5 memories, 0.8 cosine similarity)
- **Direction:** Bidirectional (symmetric links)
- **Properties:** `score` (cosine similarity from Qdrant) and `updated_at` (ISO timestamp)

**Configuration:**

- `ENRICHMENT_SIMILARITY_LIMIT` — Maximum similar memories to link (default: 5)
- `ENRICHMENT_SIMILARITY_THRESHOLD` — Minimum cosine similarity (default: 0.8)

### EXEMPLIFIES (Pattern Links)

The enrichment worker detects recurring patterns across memory types and creates `EXEMPLIFIES` relationships:

- **Trigger:** Pattern detection during enrichment
- **Target:** Shared `Pattern` nodes (created if needed)
- **Direction:** Memory → Pattern node
- **Properties:** `confidence` and `updated_at` (ISO timestamp)

**Pattern Node Structure:**

```json
{
  "label": "Pattern",
  "type": "Habit",
  "key_terms": ["pytest", "deploying", "integration"],
  "confidence": 0.6,
  "observations": 6
}
```

`type` is the memory type the pattern covers.

---

## Querying Relationships

### Graph Expansion During Recall

The `GET /recall` endpoint supports relationship traversal via the `expand_relations` parameter:

```mermaid
graph TB
    Query["Initial Query<br/>Vector + Keyword"]
    Seeds["Seed Results<br/>5-10 memories"]
    Expand["Traverse Relationships<br/>Follow typed edges"]
    Filter["Apply Filters<br/>importance, strength"]
    Score["Hybrid Scoring<br/>10-component"]
    Merge["Merge Results<br/>Deduplicate by ID"]

    Query-->Seeds
    Seeds-->Expand
    Expand-->Filter
    Filter-->Score
    Score-->Merge

    Expand-.->|"RELATES_TO<br/>LEADS_TO<br/>PREFERS_OVER<br/>etc."|Graph[(FalkorDB)]
```

**Basic Expansion:**

```
GET /recall?query=postgres+performance&expand_relations=true&limit=20
```

**Filtered Expansion:**

```
GET /recall?query=postgres+performance&expand_relations=true&expand_min_strength=0.7&expand_min_importance=0.5&limit=20
```

**Parameters:**

- `expand_relations` (boolean) — Enable graph traversal
- `relation_limit` (int) — Max relationships per seed memory (default: 5)
- `expansion_limit` (int) — Candidate limit per expansion method (default: 25). The final `limit` covers seed and expanded results together
- `expand_min_importance` (float) — Filter expanded memories by importance (0.0-1.0)
- `expand_min_strength` (float) — Filter relationships by strength (0.0-1.0)

### Expansion Algorithm

For each seed memory, [the server](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/automem/api/recall.py#L1690-L1777) reads eligible edges in both directions. It takes the most recently updated links first, falling back to the neighbor's timestamp. The strength and importance filters run **after** the per-seed limit. Raise `relation_limit` if an older, stronger link is missing.

```cypher
MATCH (seed:Memory {id: $seed_id})-[r]-(related:Memory)
WHERE seed.id <> related.id AND type(r) IN $types
  AND NOT coalesce(related.type, '') IN $excluded_types
RETURN related, type(r) AS rel_type,
       coalesce(r.strength, r.score, r.confidence, r.similarity, toFloat(r.count), 0.0) AS strength
ORDER BY coalesce(r.updated_at, related.timestamp) DESC
LIMIT $relation_limit
```

---

## Relationship Type Usage Patterns

### Decision Modeling Pattern

Track decision-making with causal and preference relationships:

```
Memory A: "Evaluated PostgreSQL vs MongoDB"
  -[LEADS_TO]->
Memory B: "Chose PostgreSQL for ACID compliance"
  -[PREFERS_OVER {reason: "ACID compliance", context: "financial data"}]->
Memory C: "MongoDB evaluation notes"
```

**Graph Query:**

```cypher
MATCH (d:Memory {type: 'Decision'})-[r:LEADS_TO|PREFERS_OVER]->(outcome:Memory)
WHERE d.content CONTAINS 'database'
RETURN d, r, outcome
```

### Pattern Evolution Pattern

Track how patterns emerge and strengthen over time:

```
Memory A: "Used async/await in service A"
  -[EXEMPLIFIES {confidence: 0.7}]->
Pattern: "async-first development"

Memory B: "Used async/await in service B"
  -[EXEMPLIFIES {confidence: 0.85}]->
Pattern: "async-first development"

Memory B -[REINFORCES {observations: 2}]-> Memory A
```

### Conflict Resolution Pattern

Mark superseded information and track evolution:

```
Memory A: "Use callbacks for async operations"
  -[EVOLVED_INTO {reason: "Team adopted async/await standard"}]->
Memory B: "Use async/await for async operations"

Memory A -[CONTRADICTS {resolution: "use-async-await", reason: "Modern standard"}]-> Memory B
Memory A -[INVALIDATED_BY {reason: "Deprecated in v2.0 style guide"}]-> Memory B
```

---

## Relationship Scoring and Weights

During hybrid recall, relationships contribute to the final memory score through the **relation component** (25% weight by default), computed only when graph expansion (`expand_relations=true`) traverses an edge from a seed result:

**Relation Score Calculation** (`_expand_related_memories()` in `automem/api/recall.py`):

```
relation_score = edge_strength + max(seed_score, 0.0) × 0.25
```

**Factors:**

- `edge_strength` — the edge's own weight, coalesced from `r.strength`, `r.score`, `r.confidence`, `r.similarity`, or `r.count` (in that order), defaulting to `0.0` if none are set
- `seed_score` — the final relevance score of the seed memory the edge was expanded from, boosted by a fixed `0.25` factor

**Configuration:**

- `SEARCH_WEIGHT_RELATION` (default: 0.25) — Relation component weight in hybrid scoring

:::tip
Higher-strength edges and higher-scoring seed memories boost the relation component during recall. Relationship type diversity is not itself a scoring factor.
:::

---

## Code References

### Core Modules

- **Configuration:** [automem/config.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/config.py) — Defines `AUTHORABLE_RELATIONS`, `PUBLIC_RELATIONS`, and `RELATIONSHIP_TYPES` constants
- **API Endpoint and Association Cypher:** [automem/api/memory.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/memory.py) — `POST /associate` handler and relationship query
- **Recall Expansion:** [automem/api/recall.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/recall.py) — `_expand_related_memories` function

### Enrichment Pipeline

- **Enrichment Worker:** `automem/enrichment/runtime_worker.py` — Background worker that creates automatic relationships
- **Entity Extraction:** `automem/utils/entity_extraction.py` — Extracts entities for pattern linking
- **Pattern Detection:** `automem/enrichment/runtime_helpers.py` links memories to shared `Pattern` nodes

### Testing

- **Relationship Tests:** [tests/test_api_endpoints.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/tests/test_api_endpoints.py) — Tests all 14 relationship types
- **Integration Tests:** [tests/test_integration.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/tests/test_integration.py) — End-to-end relationship creation and querying
