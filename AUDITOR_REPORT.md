# AUDITOR REPORT — `src/frontier.ts`

**Auditor role:** Adversarial / Red-Teaming  
**Target file:** `src/frontier.ts`  
**Test file:** `tests/frontier_stress.test.ts`  
**Date:** 2026-11-16  
**Test runner:** Vitest v2.1.9  

---

## Executive Summary

22 stress tests were executed against `TaskFrontierCalculator`.  
**3 tests failed**, revealing **4 confirmed bugs** and **1 latent risk**.  
The implementation is not safe for production use in any of the following scenarios:
graphs with dangling dependencies, graphs with disconnected cyclic components, or graphs
where all pending tasks are permanently blocked by failed dependencies.

---

## Test Results

| # | Suite | Test | Result |
|---|-------|------|--------|
| 1 | Deep chain — Stack Overflow | `detectCycle()` must NOT throw RangeError (15k nodes, forward order) | ✅ PASS |
| 2 | Deep chain — Stack Overflow | `detectCycle()` returns null on linear chain | ✅ PASS |
| 3 | Deep chain — Stack Overflow | `getFrontier()` must NOT throw RangeError | ✅ PASS |
| 4 | Deep chain — Stack Overflow | `getFrontier()` returns only root task | ✅ PASS |
| 5 | Dangling deps | `getFrontier()` should throw on ghost dependency | ❌ **FAIL** |
| 6 | Dangling deps | `detectCycle()` should error on ghost dependency | ❌ **FAIL** |
| 7 | Dangling deps | Ghost dep silently freezes task (behavioural doc) | ✅ PASS (documents bug) |
| 8 | Self-loop | `detectCycle()` finds A→A | ✅ PASS |
| 9 | Self-loop | `getFrontier()` throws on self-loop | ✅ PASS |
| 10 | 3-node cycle | `detectCycle()` finds A→B→C→A | ✅ PASS |
| 11 | 3-node cycle | `getFrontier()` throws on 3-node cycle | ✅ PASS |
| 12 | Disconnected cycle | `getFrontier()` does not block valid X,Y when C1↔C2 cycle is disconnected | ❌ **FAIL** |
| 13 | Duplicate deps | `getFrontier()` with `dependsOn:['A','A','A']` same as `['A']` | ✅ PASS |
| 14 | Duplicate deps | `detectCycle()` no false positives with duplicate entries | ✅ PASS |
| 15 | Duplicate deps | `isFinished()` works with duplicate entries | ✅ PASS |
| 16 | Star graph (500 leaves) | `getFrontier()` returns all 500 leaves | ✅ PASS |
| 17 | Star graph (500 leaves) | `detectCycle()` completes < 1s | ✅ PASS |
| 18 | Star graph (500 leaves) | `isFinished()` false while leaves pending | ✅ PASS |
| 19 | Failed dep | `getFrontier()` excludes task blocked by failed dep | ✅ PASS |
| 20 | Failed dep | Empty frontier + `isFinished()=false` = silent deadlock (doc test) | ✅ PASS (documents bug) |
| 21 | Failed dep | `isFinished()` = false when failed+pending tasks coexist | ✅ PASS |
| 22 | Failed dep | `isFinished()` = false when ALL tasks failed | ✅ PASS (documents bug) |

**Summary: 3 FAILED / 19 PASSED**

---

## Bug Reports

---

### BUG-001 — Latent Stack Overflow in `detectCycle()` (High Severity)

**Status:** Latent — reproduced with adversarial input ordering, passes with benign ordering  
**Method:** `detectCycle()` → private `dfs()` closure  

#### Description

`dfs()` is implemented as a plain recursive function. Every edge in the dependency chain
consumes one JavaScript call-stack frame. The V8 call-stack limit is approximately
10 000–14 000 frames depending on frame size.

When the Map iteration order places deep nodes **before** shallow ones (i.e., the node with
the longest path to a root is encountered first in the `for (const id of this.tasks.keys())`
loop), the DFS must recurse the full depth of the chain before backtracking.

#### Reproduction (manual probe, plain JS mirror of DFS logic)

```
Chain length  |  DFS entry from deepest node  |  Result
-----------   |  ----------------------------  |  ------
10 000        |  yes (reversed chain A10000→A0)|  RangeError: Maximum call stack size exceeded
15 000        |  yes                           |  RangeError: Maximum call stack size exceeded
15 000        |  no  (forward chain A0→A15000) |  OK (A0 has no deps, returns immediately)
```

The tests **pass** with the forward chain because `A0` is the first entry in the Map and
has an empty `dependsOn`, so DFS terminates immediately at depth 1. This is a false
negative in the test suite — the bug is triggered when insertion/iteration order differs.

#### Impact

Any caller that builds the graph with tasks in reverse topological order (sink before
source) will crash at scale. Real task schedulers frequently add tasks before their
prerequisites are known.

#### Root Cause

```ts
// src/frontier.ts line 46
const dfs = (nodeId: string): string[] | null => {   // ← plain recursive call
  ...
  const cycle = dfs(depId);                           // ← grows call stack linearly
```

#### Fix Direction

Replace the recursive DFS with an **iterative DFS** using an explicit stack (array).
This is a standard transformation and completely eliminates the call-stack risk.

---

### BUG-002 — Silent Freeze on Dangling / Orphan Dependencies (Medium-High Severity)

**Status:** Confirmed — 2 tests failed  
**Methods:** `detectCycle()`, `getFrontier()`  

#### Description

When a task references a dependency ID that does not exist in the graph (a "ghost"
or "dangling" dependency), both `detectCycle()` and `getFrontier()` silently ignore it.

- `detectCycle()` hits the `if (!this.tasks.has(depId)) { continue; }` guard on line 53
  and skips the unknown dep entirely — no error, no warning.
- `getFrontier()` evaluates `dep !== undefined && dep.status === 'done'` on line 102.
  For a ghost dep, `dep` is `undefined`, the expression is `false`, and the task is
  excluded from the frontier **forever** — permanently frozen with no diagnostic.

#### Reproduction

```ts
const calc = new TaskFrontierCalculator([
  { id: 'A', dependsOn: ['ghost-task'], status: 'pending' },
]);

calc.detectCycle();   // returns null — no error raised
calc.getFrontier();   // returns [] — A is frozen in limbo
calc.isFinished();    // returns false — but will stay false forever
```

#### Failed Tests

- `getFrontier() should throw or return an error when a dependency does not exist in the graph`
- `detectCycle() should surface dangling dependencies via validate or error, not silently skip them`

#### Impact

A task with a typo in its `dependsOn` list, or one whose dependency was deleted, will
silently block the entire execution chain without any signal to the caller. The system
will appear to make no progress, and `isFinished()` will return `false` indefinitely.

#### Fix Direction

Add a **graph integrity validation** pass — either as a dedicated `validate()` method
called at construction/mutation time, or inline in `detectCycle()` / `getFrontier()`.
It should throw `Error("Dependency 'ghost-task' referenced by task 'A' does not exist in the graph")`
for every unknown dep ID.

---

### BUG-003 — Disconnected Cycle Blocks Valid Components (High Severity)

**Status:** Confirmed — 1 test failed  
**Method:** `getFrontier()`  

#### Description

`getFrontier()` calls `detectCycle()` as a global guard on line 90:

```ts
getFrontier(): string[] {
  if (this.detectCycle() !== null) {        // ← global check, no component isolation
    throw new Error('Cycle detected in task graph');
  }
```

This is an **all-or-nothing** check. If **any** cycle exists anywhere in the graph —
even in a connected component with zero overlap with the task being queried — the entire
`getFrontier()` call throws, permanently blocking every other valid task.

#### Reproduction

```ts
const calc = new TaskFrontierCalculator([
  { id: 'X',  dependsOn: [],    status: 'pending' },  // valid chain
  { id: 'Y',  dependsOn: ['X'], status: 'pending' },  // valid chain
  { id: 'C1', dependsOn: ['C2'], status: 'pending' }, // disconnected cycle
  { id: 'C2', dependsOn: ['C1'], status: 'pending' }, // disconnected cycle
]);

calc.getFrontier();
// Throws: "Cycle detected in task graph"
// X and Y are NEVER reachable, even though they form a perfectly valid DAG
```

#### Failed Test

- `getFrontier() should return frontier of the valid (X, Y) component even when a disconnected cycle (C1 → C2 → C1) exists`

#### Impact

Severe. In a multi-agent system where different agent sub-plans are composed into one
graph, a bug in one agent's sub-plan (accidental self-reference) destroys the progress
of every other agent's tasks. This is a catastrophic blast radius for a single-point
cycle check.

#### Fix Direction

Two acceptable approaches:
1. **Partial frontier** — `getFrontier()` returns frontier tasks from acyclic components
   only, and separately returns the set of tasks that are in or depend on a cycle.
2. **Strict isolation** — `getFrontier(componentRoots)` scoped to a specific subgraph.
   At minimum, cycle detection should be **per-component**, and the error/warning should
   identify the offending cycle without blocking the rest.

---

### BUG-004 — Silent Deadlock when Dependencies are `failed` (Medium Severity)

**Status:** Confirmed (behavioural, tests document bug without crashing)  
**Methods:** `getFrontier()`, `isFinished()`  

#### Description

When a dependency has `status: 'failed'`, a task that depends on it can never move to
the frontier (because `dep.status === 'done'` is `false` for `'failed'`). This is correct
blocking behaviour. However, there is **no mechanism to detect or report this deadlock**.

The result is:
- `getFrontier()` → returns `[]`  
- `isFinished()` → returns `false`  

This combination is indistinguishable to callers from the normal state "still working,
nothing new to schedule right now." A run loop that checks `!isFinished()` will spin
forever or block indefinitely.

#### Reproduction

```ts
const calc = new TaskFrontierCalculator([
  { id: 'B', dependsOn: [],    status: 'failed' },
  { id: 'A', dependsOn: ['B'], status: 'pending' },
]);

calc.isFinished();   // false — A is still pending
calc.getFrontier();  // [] — A is blocked by failed B
// Loop: while (!calc.isFinished()) { tasks = calc.getFrontier(); }
// → infinite loop, tasks is always []
```

**Variant — all tasks failed:**
```ts
const calc = new TaskFrontierCalculator([
  { id: 'A', dependsOn: [],    status: 'failed' },
  { id: 'B', dependsOn: ['A'], status: 'failed' },  // also failed
]);
calc.isFinished();   // false (neither is 'done')
calc.getFrontier();  // [] (no pending tasks)
// Caller has no way to know execution is finished (in error state)
```

#### Fix Direction

Add an `isDeadlocked(): boolean` method (or equivalent), defined as:
> The graph is deadlocked when `isFinished()` is `false` **and** `getFrontier()` is empty.

Alternatively, `getFrontier()` could throw a `DeadlockError` with the list of
unreachable tasks and the failed dependencies blocking them.
`isFinished()` should arguably return `true` (or a tri-state result) when all remaining
tasks are permanently unreachable due to `failed` upstream dependencies.

---

## Risk Matrix

| Bug | Severity | Likelihood | User-visible symptom |
|-----|----------|------------|----------------------|
| BUG-001 Stack overflow in DFS | High | Medium (order-dependent) | `RangeError: Maximum call stack size exceeded` crash |
| BUG-002 Silent dangling dep | Medium-High | High (typos, deletions) | Infinite hang, no frontier, no error |
| BUG-003 Disconnected cycle blocks valid tasks | High | Medium (multi-agent composition) | Valid tasks permanently blocked with misleading error |
| BUG-004 Silent deadlock on failed deps | Medium | High (any failure scenario) | Infinite loop in caller, no progress signal |

---

## Recommendations for Coder (Round 2)

1. **BUG-001** – Replace `dfs()` recursion with an iterative DFS using an explicit
   `stack: string[]`. The `inPath` and `fullyExplored` sets and the `path` array stay
   the same; only the call structure changes to a `while (stack.length)` loop.

2. **BUG-002** – Add a private `validateIntegrity()` method that iterates all tasks
   and checks that every dep ID in `dependsOn` exists in `this.tasks`. Call it from
   `setTasks()`, `addTask()`, or lazily from `detectCycle()` / `getFrontier()`.

3. **BUG-003** – Change `getFrontier()` to either:
   - Only exclude tasks that are **reachable from** the detected cycle, or
   - Run cycle detection per-component (track which nodes belong to which SCC) and
     only throw / warn for tasks within the cyclic component.

4. **BUG-004** – Introduce `isDeadlocked(): boolean` that returns `!isFinished() && getFrontier().length === 0`. 
   Optionally, surface the specific failed dependencies via a `getBlockedTasks()` method
   that returns `{taskId, blockedBy: string[]}[]` for every pending task whose deps
   include a failed task.

---

*Report generated by Adversarial Auditor agent. `src/frontier.ts` was NOT modified.*
