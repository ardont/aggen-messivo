# ADR 001: Local CRDT Storage Engine Architecture (SQLite vs PGLite)

**Status**: Accepted / Consensus Reached  
**Date**: 2026-11-16  
**Protocol**: Rutherford Agent Client Protocol (ACP) Debate  
**Participants**:
- **Proponent (Architect)**: Gemini 3.8 Flash High (`antigravity/gemini-3.8-flash-high`)
- **Opponent (Critic / Reviewer)**: Claude Sonnet 4.6 (`antigravity/claude-sonnet-4-6`)
- **Consensus Arbiter (Judge)**: Rutherford Chief Architect Engine

---

## 1. Context & Problem Statement
For our distributed, multi-agent board orchestrator and CRDT Task Graph (Task-3), we required an embedded local storage layer capable of supporting:
- Multi-worker concurrent execution across isolated Git worktrees.
- Last-Write-Wins (LWW) and Lamport clock register conflict resolution.
- Fast snapshot hydration and incremental delta replication.
- Deterministic transactions and minimal operational footprint.

---

## 2. Debate Summary

### Round 1: Core Arguments
- **Architect (Gemini 3.8 High - Pro SQLite)**:
  1. *Zero Overhead & Battle-Tested Reliability*: Pure C/native performance, sub-millisecond cold start (<5ms), microsecond page reads without WASM memory boundaries.
  2. *Strict Typed Schema Enforcement*: Enforces Lamport clock integers, deterministic compound indexes, and binary blob integrity for atomic updates.
  3. *WAL Mode ACID Concurrency*: Write-Ahead Logging allows unlimited concurrent lock-free readers alongside serialized single-writer commits.

- **Critic (Claude Sonnet 4.6 - Pro PGLite)**:
  1. *Schema Flexibility & Native JSONB*: CRDT state trees are deeply nested and dynamic; Postgres JSONB provides path indexing (`@>`, `jsonb_set`) without serializing/deserializing entire records.
  2. *Process Isolation & Zero Native Compilation*: WASM-based in-memory instances prevent `SQLITE_BUSY` file-lock collisions across parallel agent worktrees.
  3. *Postgres Protocol Parity*: Direct migration path to cloud-native Postgres / Supabase replication without schema translation.

### Round 2: Rebuttals & Stress Edge-Cases
- **Architect**: Identified PGLite's high WASM cold-start latency (~2000ms), 20-50MB per-worker memory footprint, and lack of true multi-process file locking for shared disk states. Demonstrated that SQLite with WAL and integer Lamport timestamps avoids lock starvation with retry backoffs.
- **Critic**: Addressed SQLite's concurrency bottleneck: when 10+ autonomous agents commit simultaneous CRDT operations to a single file, SQLite WAL contention triggers disk-level lockouts, requiring extensive retry loops. PGLite enables in-memory worker-local merging before consolidated batch commits.

---

## 3. Consensus Decision & Hybrid Architecture

# ADR 001: Storage Engine Selection for Local CRDT State & LWW Registers

**Status:** ACCEPTED  
**Date:** 2025-05-15  
**Adjudicator:** Rutherford Arbiter (Consensus Synthesis)  
**Context:** Local agent storage layer for distributed CRDT state, LWW registers, and cross-worker snapshot synchronization.

---

## 1. Executive Summary & Context

Autonomous agent nodes require a resilient local embedded storage engine to handle frequent Last-Write-Wins (LWW) conflict resolution, high-throughput delta ingestion from peer nodes, transactional snapshotting, and parallel access across concurrent agent workers operating on decoupled git worktrees. 

The debate between **SQLite** (native, clustered B-Tree, single-writer WAL) and **PGLite** (WASM/in-process PostgreSQL engine, MVCC, JSONB/extensible indexing) reveals critical architectural trade-offs between zero-cost transactional efficiency vs. query-level expressiveness.

---

## 2. Trade-Off Analysis Matrix

| Evaluation Dimension | SQLite (WAL + STRICT Clustered Tables) | PGLite (Single-Instance WASM / In-Memory) | Adjudication Analysis |
| :--- | :--- | :--- | :--- |
| **Transaction Isolation & LWW CRDT Merging** | **High Precision / Low Bloat.** Atomic tuple comparisons via `ON CONFLICT (...) DO UPDATE` using Hybrid Logical Clock (`hlc_wall`, `hlc_logical`, `node_id`). Zero table bloat on update; in-place overwrites within bounded B-Tree pages. | **Rich Expressions / High Bloat.** Native tuple-level MVCC allows `REPEATABLE READ`. However, non-in-place updates generate dead tuples for every LWW write. Without a background `autovacuum` daemon, manual `VACUUM` overhead degrades merge loops. | **SQLite wins on LWW execution.** Relying on physical `clock_timestamp()` is an anti-pattern. CRDT causality requires explicit compound HLC comparisons, where SQLite’s native deterministic `UPSERT` outperforms PG's tuple versioning. |
| **Multi-Worker Concurrency & Process Isolation** | **Multi-Process Native.** OS-level `fcntl`/`flock` + `.shm` index supports multi-process architectures across independent git worktrees. Read transactions never block writes; writes serialized sequentially at sub-millisecond append speeds. | **In-Memory Thread-Bound.** PGLite runs within a single WASM linear memory heap. True multi-process access across distinct OS processes requires IPC proxies, loopback WebSockets, or unstable OPFS locks. | **SQLite wins on Worker Isolation.** Swarm workers spanning distinct git worktrees execute as separate OS processes. PGLite cannot natively bridge process boundaries without introducing an IPC abstraction layer. |
| **Snapshotting & State Hydration** | **Fast Disk/mmap Snapshots.** `VACUUM INTO` creates atomic, consistent zero-downtime point-in-time state files. Cold start via native OS memory mapping (`mmap`) requires zero parse time. | **Fast Heap Snapshots / Slow File Sync.** In-memory snapshot export is a simple pointer copy; however, deserializing/restoring cold state through the WASM heap bridge incurs measurable marshalling latency. | **SQLite wins on cold starts; PGLite ties on ephemeral in-memory branches.** SQLite’s `VACUUM INTO` and page-level streaming allow immediate, low-latency sync frames. |
| **Runtime Footprint & Portability** | **Minimal (~600 KB to 2 MB).** Native C compilation, zero intermediate bridge, zero linear memory bounds. Highly bounded CPU and RAM consumption per agent node. | **Moderate-to-High (6.5 MB WASM + 32 MB+ Heap).** WASM JIT warmup, WASM32 4 GB address space ceiling, memory fragmentation within browser/Node runtimes, JS-to-WASM marshaling boundary overhead. | **SQLite wins on footprint and predictability.** Under resource-constrained or densely packed agent swarms, WASM overhead amplifies memory pressure linearly with instance counts. |

---

## 3. Final Verdict & Consensus Architecture

### **Decision: Unified Native SQLite Storage Engine with Strict HLC Relational Schemas**

PGLite is rejected as the primary storage engine due to:
1. Dead-tuple accumulation in high-frequency LWW write cycles without an active background autovacuum daemon.
2. Inability to seamlessly cross OS-process boundaries across decoupled git worktree workers without custom IPC bridges.
3. Memory and marshalling overhead associated with the WASM heap boundary.

**The Consensus Architecture adopts a Unified SQLite Storage Engine** optimized with:
* **WAL Mode & Shared Memory (`.shm`)**: Concurrent read transactions for snapshot distribution while writing streaming deltas.
* **Strict Clustered Relational Schemas (`WITHOUT ROWID`, `STRICT`)**: Rejection of opaque unstructured JSON blobs in favor of normalized compound keys for all LWW registers and vector clocks.
* **Deterministic Native UPSERT**: Compound comparison of Hybrid Logical Clock (`HLC`) components strictly enforced at the engine level.

---

## 4. Technical Directives for Swarm Engineers (Task-3 Implementation)

Swarm engineers implementing the local CRDT board storage engine must strictly follow these specifications:

### Directive 1: Database Initialization & Pragmas
Every database connection pool must enforce the following PRAGMAs upon opening:
```sql
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
PRAGMA page_size = 4096;
PRAGMA cache_size = -64000; -- 64MB shared page cache
PRAGMA mmap_size = 268435456; -- 256MB memory-mapped I/O
PRAGMA auto_vacuum = INCREMENTAL;
```

### Directive 2: LWW Register Schema Definition
LWW entities must avoid raw JSON representations for high-frequency attributes. Define tables using `WITHOUT ROWID` to eliminate integer rowid overhead and avoid B-Tree re-indexing amplification:

```sql
CREATE TABLE IF NOT EXISTS crdt_lww_registers (
    scope_id     BLOB    NOT NULL, -- UUIDv4 / 16-byte raw buffer
    register_key TEXT    NOT NULL, -- Target register name/identifier
    hlc_wall     INTEGER NOT NULL, -- Physical wall-clock timestamp (Unix ms/us epoch)
    hlc_logical  INTEGER NOT NULL, -- Monotonically increasing logical counter for ties
    node_id      BLOB    NOT NULL, -- Deterministic agent tie-breaker (UUID / 16 bytes)
    payload_type INTEGER NOT NULL, -- Schema discriminator (e.g., 1=string, 2=cbor, 3=blob)
    payload      BLOB,             -- Raw byte payload
    PRIMARY KEY (scope_id, register_key)
) WITHOUT ROWID, STRICT;

CREATE INDEX IF NOT EXISTS idx_crdt_lww_scope_hlc 
ON crdt_lww_registers (scope_id, hlc_wall, hlc_logical);
```

### Directive 3: Conflict Resolution via Atomic Engine UPSERT
State ingestion must happen via deterministic UPSERT queries. Do **not** read before write in application code.

```sql
INSERT INTO crdt_lww_registers (
    scope_id, register_key, hlc_wall, hlc_logical, node_id, payload_type, payload
) VALUES (
    :scope_id, :register_key, :hlc_wall, :hlc_logical, :node_id, :payload_type, :payload
)
ON CONFLICT (scope_id, register_key) DO UPDATE SET
    hlc_wall     = excluded.hlc_wall,
    hlc_logical  = excluded.hlc_logical,
    node_id      = excluded.node_id,
    payload_type = excluded.payload_type,
    payload      = excluded.payload
WHERE (excluded.hlc_wall > crdt_lww_registers.hlc_wall)
   OR (excluded.hlc_wall = crdt_lww_registers.hlc_wall AND excluded.hlc_logical > crdt_lww_registers.hlc_logical)
   OR (excluded.hlc_wall = crdt_lww_registers.hlc_wall AND excluded.hlc_logical = crdt_lww_registers.hlc_logical AND excluded.node_id > crdt_lww_registers.node_id);
```

---

## 4. Verification & Shadowbrain Integration
- Verified via ACP 2-round automated debate.
- Persisted into Shadowbrain shared memory for swarm-wide agent discovery.
