import { TaskFrontierCalculator, type TaskNode } from '../src/frontier.js';

// ── BUG-001 adversarial: reversed chain (deepest node inserted first) ──
function testReversedChain() {
  const CHAIN_LENGTH = 15_000;
  const tasks: TaskNode[] = [];
  for (let i = CHAIN_LENGTH; i >= 0; i--) {
    tasks.push({
      id: `A${i}`,
      dependsOn: i === 0 ? [] : [`A${i - 1}`],
      status: 'pending',
    });
  }
  // Map iteration order: A15000 first → DFS must walk full depth iteratively
  const calc = new TaskFrontierCalculator(tasks);
  try {
    const cycle = calc.detectCycle();
    const frontier = calc.getFrontier();
    if (cycle !== null) throw new Error(`expected no cycle, got ${JSON.stringify(cycle)}`);
    if (!frontier.includes('A0') || frontier.length !== 1) {
      throw new Error(`expected frontier=['A0'], got ${JSON.stringify(frontier)}`);
    }
    console.log('[BUG-001] Reversed 15k chain — iterative DFS: PASS');
  } catch (e: any) {
    console.error('[BUG-001] Reversed 15k chain — iterative DFS: FAIL —', e.message.slice(0, 120));
  }
}

// ── BUG-002 dangling dep in detectCycle throws ──
function testDanglingDetectCycle() {
  const calc = new TaskFrontierCalculator([
    { id: 'A', dependsOn: ['ghost-task'], status: 'pending' },
  ]);
  try {
    calc.detectCycle();
    console.error('[BUG-002] detectCycle() dangling dep: FAIL — no error thrown');
  } catch (e: any) {
    if (/missing|not found|dangling|integrity|ghost/i.test(e.message)) {
      console.log('[BUG-002] detectCycle() dangling dep throws: PASS');
    } else {
      console.error('[BUG-002] detectCycle() dangling dep: FAIL — wrong error:', e.message);
    }
  }
}

function testDanglingGetFrontier() {
  const calc = new TaskFrontierCalculator([
    { id: 'A', dependsOn: ['ghost-task'], status: 'pending' },
  ]);
  try {
    calc.getFrontier();
    console.error('[BUG-002] getFrontier() dangling dep: FAIL — no error thrown');
  } catch (e: any) {
    if (/missing|not found|dangling|integrity|ghost/i.test(e.message)) {
      console.log('[BUG-002] getFrontier() dangling dep throws: PASS');
    } else {
      console.error('[BUG-002] getFrontier() dangling dep: FAIL — wrong error:', e.message);
    }
  }
}

// ── BUG-003 disconnected cycle does not block valid component ──
function testDisconnectedCycle() {
  const calc = new TaskFrontierCalculator([
    { id: 'X',  dependsOn: [],     status: 'pending' },
    { id: 'Y',  dependsOn: ['X'],  status: 'pending' },
    { id: 'C1', dependsOn: ['C2'], status: 'pending' },
    { id: 'C2', dependsOn: ['C1'], status: 'pending' },
  ]);
  try {
    const frontier = calc.getFrontier();
    if (!frontier.includes('X')) throw new Error(`X missing from frontier: ${JSON.stringify(frontier)}`);
    if (frontier.includes('Y'))  throw new Error(`Y should not be in frontier yet`);
    if (frontier.includes('C1') || frontier.includes('C2')) throw new Error(`cycle nodes must not be in frontier`);
    console.log('[BUG-003] Disconnected cycle isolation: PASS (frontier =', frontier, ')');
  } catch (e: any) {
    console.error('[BUG-003] Disconnected cycle isolation: FAIL —', e.message.slice(0, 120));
  }
}

testReversedChain();
testDanglingDetectCycle();
testDanglingGetFrontier();
testDisconnectedCycle();
