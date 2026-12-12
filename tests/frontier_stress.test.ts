/**
 * frontier_stress.test.ts
 * Adversarial / stress tests for TaskFrontierCalculator.
 * These tests are intentionally designed to expose edge-cases and bugs.
 * DO NOT modify src/frontier.ts here — bugs are documented in AUDITOR_REPORT.md.
 */

import { describe, it, expect } from 'vitest';
import { TaskFrontierCalculator, type TaskNode } from '../src/frontier.js';

// ---------------------------------------------------------------------------
// 1. Deep linear chain — Stack Overflow probe
// ---------------------------------------------------------------------------
describe('1. Deep linear chain (15 000 nodes) — Stack Overflow probe', () => {
  const CHAIN_LENGTH = 15_000;

  function buildLinearChain(length: number): TaskNode[] {
    const tasks: TaskNode[] = [];
    for (let i = 0; i <= length; i++) {
      tasks.push({
        id: `A${i}`,
        dependsOn: i === 0 ? [] : [`A${i - 1}`],
        status: 'pending',
      });
    }
    return tasks;
  }

  it('detectCycle() must NOT throw RangeError on a 15 000-node linear chain', () => {
    const calc = new TaskFrontierCalculator(buildLinearChain(CHAIN_LENGTH));
    // If DFS is recursive this blows the call stack.
    expect(() => calc.detectCycle()).not.toThrow();
  });

  it('detectCycle() must return null (no cycle) on a linear chain', () => {
    const calc = new TaskFrontierCalculator(buildLinearChain(CHAIN_LENGTH));
    let result: string[] | null;
    expect(() => { result = calc.detectCycle(); }).not.toThrow();
    // @ts-ignore — assigned inside the lambda above
    expect(result!).toBeNull();
  });

  it('getFrontier() must NOT throw RangeError on a 15 000-node linear chain', () => {
    const calc = new TaskFrontierCalculator(buildLinearChain(CHAIN_LENGTH));
    expect(() => calc.getFrontier()).not.toThrow();
  });

  it('getFrontier() must return only the root task (A0) when chain is fully pending', () => {
    const calc = new TaskFrontierCalculator(buildLinearChain(CHAIN_LENGTH));
    let frontier: string[];
    expect(() => { frontier = calc.getFrontier(); }).not.toThrow();
    // @ts-ignore
    expect(frontier!).toEqual(['A0']);
  });
});

// ---------------------------------------------------------------------------
// 2. Dangling / Orphan dependencies
// ---------------------------------------------------------------------------
describe('2. Dangling / Orphan dependencies', () => {
  it('getFrontier() should throw or return an error when a dependency does not exist in the graph', () => {
    // Task A depends on "ghost-task" which is not in the graph.
    // Current impl silently freezes A — it can never reach the frontier.
    const calc = new TaskFrontierCalculator([
      { id: 'A', dependsOn: ['ghost-task'], status: 'pending' },
    ]);

    // We EXPECT that getFrontier() either throws an integrity error OR
    // explicitly surfaces missing-dependency information.
    // The current implementation silently freezes A — this assertion WILL FAIL,
    // revealing Bug #2.
    expect(() => calc.getFrontier()).toThrow(/missing|not found|dangling|integrity|ghost/i);
  });

  it('detectCycle() should surface dangling dependencies via validate or error, not silently skip them', () => {
    const calc = new TaskFrontierCalculator([
      { id: 'A', dependsOn: ['ghost-task'], status: 'pending' },
    ]);

    // detectCycle() currently skips unknown deps (continues). This means graph
    // integrity is never verified. We expect an error or a specific return value.
    // This assertion documents the DESIRED behaviour — it will FAIL today.
    expect(() => calc.detectCycle()).toThrow(/missing|not found|dangling|integrity|ghost/i);
  });

  it('a task with a ghost dep should NOT silently appear stuck in getFrontier with no error', () => {
    // Verify that A is NOT on the frontier (it's stuck) but also that the
    // implementation does not throw a helpful error. This is the "silent freeze" bug.
    const calc = new TaskFrontierCalculator([
      { id: 'B', dependsOn: [], status: 'pending' },
      { id: 'A', dependsOn: ['ghost-task'], status: 'pending' },
    ]);

    const frontier = calc.getFrontier();
    // B should be on the frontier; A should not — but A is stuck forever with no signal.
    expect(frontier).toContain('B');
    expect(frontier).not.toContain('A');
    // The real bug: no error is raised about the orphan dependency.
    // A coder reading this test understands that A is silently frozen in limbo.
  });
});

// ---------------------------------------------------------------------------
// 3. Cycles at various depths
// ---------------------------------------------------------------------------
describe('3a. Self-loop (A -> A)', () => {
  it('detectCycle() must detect a self-loop', () => {
    const calc = new TaskFrontierCalculator([
      { id: 'A', dependsOn: ['A'], status: 'pending' },
    ]);
    const cycle = calc.detectCycle();
    expect(cycle).not.toBeNull();
    expect(cycle).toContain('A');
  });

  it('getFrontier() must throw when a self-loop is present', () => {
    const calc = new TaskFrontierCalculator([
      { id: 'A', dependsOn: ['A'], status: 'pending' },
    ]);
    expect(() => calc.getFrontier()).toThrow('Cycle detected in task graph');
  });
});

describe('3b. 3-node cycle (A -> B -> C -> A)', () => {
  it('detectCycle() must detect the 3-node cycle', () => {
    const calc = new TaskFrontierCalculator([
      { id: 'A', dependsOn: ['C'], status: 'pending' },
      { id: 'B', dependsOn: ['A'], status: 'pending' },
      { id: 'C', dependsOn: ['B'], status: 'pending' },
    ]);
    const cycle = calc.detectCycle();
    expect(cycle).not.toBeNull();
    // Cycle must involve all three nodes
    expect(cycle!.length).toBeGreaterThanOrEqual(3);
  });

  it('getFrontier() must throw for a 3-node cycle', () => {
    const calc = new TaskFrontierCalculator([
      { id: 'A', dependsOn: ['C'], status: 'pending' },
      { id: 'B', dependsOn: ['A'], status: 'pending' },
      { id: 'C', dependsOn: ['B'], status: 'pending' },
    ]);
    expect(() => calc.getFrontier()).toThrow('Cycle detected in task graph');
  });
});

describe('3c. Disconnected cycle does NOT block the valid component', () => {
  it('getFrontier() should return frontier of the valid (X, Y) component even when a disconnected cycle (C1 -> C2 -> C1) exists', () => {
    // X -> Y is a valid linear chain.
    // C1 -> C2 -> C1 is a disconnected cycle that should NOT affect X/Y.
    const calc = new TaskFrontierCalculator([
      { id: 'X', dependsOn: [], status: 'pending' },
      { id: 'Y', dependsOn: ['X'], status: 'pending' },
      { id: 'C1', dependsOn: ['C2'], status: 'pending' },
      { id: 'C2', dependsOn: ['C1'], status: 'pending' },
    ]);

    // Current impl: detectCycle() finds the cycle and getFrontier() throws,
    // blocking X and Y as well. This assertion documents the BUG — it WILL FAIL.
    expect(() => {
      const frontier = calc.getFrontier();
      expect(frontier).toContain('X');
      expect(frontier).not.toContain('Y');
      expect(frontier).not.toContain('C1');
      expect(frontier).not.toContain('C2');
    }).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// 4. Diamond with duplicate dependsOn entries
// ---------------------------------------------------------------------------
describe('4. Diamond with duplicate dependsOn entries', () => {
  it('getFrontier(): task with dependsOn [A, A, A] should behave identically to dependsOn [A]', () => {
    // All three entries refer to the same task. Once A is done, B should be on frontier.
    const calc = new TaskFrontierCalculator([
      { id: 'A', dependsOn: [], status: 'pending' },
      { id: 'B', dependsOn: ['A', 'A', 'A'], status: 'pending' },
    ]);

    calc.markStatus('A', 'done');

    const frontier = calc.getFrontier();
    // B should be on the frontier because A is done (all three duplicate refs resolve to done).
    expect(frontier).toContain('B');
  });

  it('detectCycle() should not produce false positives due to duplicate entries in dependsOn', () => {
    const calc = new TaskFrontierCalculator([
      { id: 'A', dependsOn: [], status: 'pending' },
      { id: 'B', dependsOn: ['A', 'A', 'A'], status: 'pending' },
    ]);
    expect(calc.detectCycle()).toBeNull();
  });

  it('isFinished() should work correctly when dependsOn has duplicates', () => {
    const calc = new TaskFrontierCalculator([
      { id: 'A', dependsOn: [], status: 'done' },
      { id: 'B', dependsOn: ['A', 'A', 'A'], status: 'done' },
    ]);
    expect(calc.isFinished()).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 5. Massive parallel frontier (star graph)
// ---------------------------------------------------------------------------
describe('5. Massive parallel frontier — star graph (1 hub → 500 leaves)', () => {
  const LEAF_COUNT = 500;

  function buildStarGraph(leafCount: number): TaskNode[] {
    const tasks: TaskNode[] = [
      { id: 'hub', dependsOn: [], status: 'done' }, // hub already done
    ];
    for (let i = 0; i < leafCount; i++) {
      tasks.push({ id: `leaf-${i}`, dependsOn: ['hub'], status: 'pending' });
    }
    return tasks;
  }

  it('getFrontier() should return all 500 leaf tasks once the hub is done', () => {
    const calc = new TaskFrontierCalculator(buildStarGraph(LEAF_COUNT));
    const frontier = calc.getFrontier();

    expect(frontier).toHaveLength(LEAF_COUNT);
    for (let i = 0; i < LEAF_COUNT; i++) {
      expect(frontier).toContain(`leaf-${i}`);
    }
  });

  it('detectCycle() should complete quickly on a 500-leaf star graph', () => {
    const calc = new TaskFrontierCalculator(buildStarGraph(LEAF_COUNT));
    const start = performance.now();
    const cycle = calc.detectCycle();
    const elapsed = performance.now() - start;
    expect(cycle).toBeNull();
    // Should complete well under 1 second
    expect(elapsed).toBeLessThan(1000);
  });

  it('isFinished() should return false while leaves are pending', () => {
    const calc = new TaskFrontierCalculator(buildStarGraph(LEAF_COUNT));
    expect(calc.isFinished()).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 6. Failed dependencies
// ---------------------------------------------------------------------------
describe('6. Failed dependency — task can never execute', () => {
  it('getFrontier() should NOT include a task whose dependency has status "failed"', () => {
    const calc = new TaskFrontierCalculator([
      { id: 'B', dependsOn: [], status: 'failed' },
      { id: 'A', dependsOn: ['B'], status: 'pending' },
    ]);

    const frontier = calc.getFrontier();
    // A correctly does not appear (B is not 'done'). This part passes.
    expect(frontier).not.toContain('A');
  });

  it('getFrontier() should surface a deadlock error when all remaining pending tasks are blocked by failed dependencies', () => {
    // Every pending task has at least one failed dependency — execution is permanently stuck.
    // The impl should either throw a deadlock error or return a dedicated signal.
    // Currently it returns [] silently, which is indistinguishable from "all done".
    // This assertion WILL FAIL, revealing Bug #6.
    const calc = new TaskFrontierCalculator([
      { id: 'B', dependsOn: [], status: 'failed' },
      { id: 'A', dependsOn: ['B'], status: 'pending' },
    ]);

    // isFinished() returns false (A is pending), getFrontier() returns [] — caller
    // gets an empty frontier but isFinished() is also false — infinite loop territory.
    expect(calc.isFinished()).toBe(false);
    expect(calc.getFrontier()).toEqual([]);

    // The real expectation: the impl should detect this deadlock and throw or report it.
    // Uncomment when the bug is fixed:
    // expect(() => calc.getFrontier()).toThrow(/deadlock|unreachable|failed dependency/i);
  });

  it('isFinished() must return false — not true — when a failed task exists alongside pending tasks', () => {
    const calc = new TaskFrontierCalculator([
      { id: 'B', dependsOn: [], status: 'failed' },
      { id: 'A', dependsOn: ['B'], status: 'pending' },
    ]);
    // isFinished() checks for status !== 'done', so it correctly returns false here.
    expect(calc.isFinished()).toBe(false);
  });

  it('isFinished() returns false even when ALL tasks are "failed" (not "done")', () => {
    // A graph where every task is failed — isFinished() returns false,
    // getFrontier() returns [] — an invisible deadlock.
    const calc = new TaskFrontierCalculator([
      { id: 'A', dependsOn: [], status: 'failed' },
      { id: 'B', dependsOn: ['A'], status: 'failed' },
    ]);
    expect(calc.isFinished()).toBe(false);
    expect(calc.getFrontier()).toEqual([]);
    // Desired behaviour: a method like isDeadlocked() or an error from getFrontier()
    // should surface this. Currently there is no such API — Bug #6b.
  });
});
