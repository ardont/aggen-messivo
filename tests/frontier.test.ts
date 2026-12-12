import { describe, it, expect, beforeEach } from 'vitest';
import {
  TaskFrontierCalculator,
  type TaskNode,
} from '../src/frontier.js';

describe('TaskFrontierCalculator', () => {
  describe('Empty graph', () => {
    it('should handle empty task list', () => {
      const calculator = new TaskFrontierCalculator([]);

      expect(calculator.detectCycle()).toBeNull();
      expect(calculator.getFrontier()).toEqual([]);
      expect(calculator.isFinished()).toBe(true);
    });
  });

  describe('Direct graph without dependencies', () => {
    it('should report all pending tasks as ready frontier', () => {
      const tasks: TaskNode[] = [
        { id: 'task-1', dependsOn: [], status: 'pending' },
        { id: 'task-2', dependsOn: [], status: 'pending' },
        { id: 'task-3', dependsOn: [], status: 'pending' },
      ];

      const calculator = new TaskFrontierCalculator(tasks);

      expect(calculator.detectCycle()).toBeNull();
      expect(calculator.getFrontier()).toEqual(['task-1', 'task-2', 'task-3']);
      expect(calculator.isFinished()).toBe(false);

      calculator.markStatus('task-1', 'done');
      calculator.markStatus('task-2', 'done');
      expect(calculator.getFrontier()).toEqual(['task-3']);
      expect(calculator.isFinished()).toBe(false);

      calculator.markStatus('task-3', 'done');
      expect(calculator.getFrontier()).toEqual([]);
      expect(calculator.isFinished()).toBe(true);
    });
  });

  describe('Linear chain (A -> B -> C)', () => {
    it('should make next task ready only after previous task completes', () => {
      const tasks: TaskNode[] = [
        { id: 'A', dependsOn: [], status: 'pending' },
        { id: 'B', dependsOn: ['A'], status: 'pending' },
        { id: 'C', dependsOn: ['B'], status: 'pending' },
      ];

      const calculator = new TaskFrontierCalculator(tasks);

      expect(calculator.detectCycle()).toBeNull();
      expect(calculator.getFrontier()).toEqual(['A']);
      expect(calculator.isFinished()).toBe(false);

      // In progress should not be in frontier, nor does it unlock B
      calculator.markStatus('A', 'in_progress');
      expect(calculator.getFrontier()).toEqual([]);

      // Completing A unlocks B
      calculator.markStatus('A', 'done');
      expect(calculator.getFrontier()).toEqual(['B']);

      // Completing B unlocks C
      calculator.markStatus('B', 'done');
      expect(calculator.getFrontier()).toEqual(['C']);

      // Completing C finishes all tasks
      calculator.markStatus('C', 'done');
      expect(calculator.getFrontier()).toEqual([]);
      expect(calculator.isFinished()).toBe(true);
    });
  });

  describe('Diamond graph (A -> B, A -> C, B -> D, C -> D)', () => {
    it('should unlock parallel tasks and wait for all dependencies before final task', () => {
      const tasks: TaskNode[] = [
        { id: 'A', dependsOn: [], status: 'pending' },
        { id: 'B', dependsOn: ['A'], status: 'pending' },
        { id: 'C', dependsOn: ['A'], status: 'pending' },
        { id: 'D', dependsOn: ['B', 'C'], status: 'pending' },
      ];

      const calculator = new TaskFrontierCalculator(tasks);

      expect(calculator.detectCycle()).toBeNull();
      expect(calculator.getFrontier()).toEqual(['A']);

      // Completing A unlocks both B and C
      calculator.markStatus('A', 'done');
      expect(calculator.getFrontier()).toEqual(['B', 'C']);

      // Completing only B does not unlock D yet (C is still pending)
      calculator.markStatus('B', 'done');
      expect(calculator.getFrontier()).toEqual(['C']);

      // Completing C unlocks D
      calculator.markStatus('C', 'done');
      expect(calculator.getFrontier()).toEqual(['D']);

      // Completing D finishes the graph
      calculator.markStatus('D', 'done');
      expect(calculator.getFrontier()).toEqual([]);
      expect(calculator.isFinished()).toBe(true);
    });
  });

  describe('Cycle detection (A -> B -> A)', () => {
    it('should detect simple cycle and throw error in getFrontier', () => {
      const tasks: TaskNode[] = [
        { id: 'A', dependsOn: ['B'], status: 'pending' },
        { id: 'B', dependsOn: ['A'], status: 'pending' },
      ];

      const calculator = new TaskFrontierCalculator(tasks);

      const cycle = calculator.detectCycle();
      expect(cycle).not.toBeNull();
      expect(
        (cycle?.[0] === 'A' && cycle?.[1] === 'B' && cycle?.[2] === 'A') ||
        (cycle?.[0] === 'B' && cycle?.[1] === 'A' && cycle?.[2] === 'B')
      ).toBe(true);

      expect(() => calculator.getFrontier()).toThrow('Cycle detected in task graph');
    });

    it('should throw error when updating non-existent task', () => {
      const calculator = new TaskFrontierCalculator();
      expect(() => calculator.markStatus('non-existent', 'done')).toThrow(
        "Task with id 'non-existent' not found"
      );
    });
  });
});
