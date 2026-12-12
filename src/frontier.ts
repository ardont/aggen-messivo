export type TaskStatus = 'pending' | 'in_progress' | 'done' | 'failed';

export interface TaskNode {
  id: string;
  dependsOn: string[];
  status: TaskStatus;
}

export class TaskFrontierCalculator {
  private tasks: Map<string, TaskNode> = new Map();

  constructor(tasks: TaskNode[] = []) {
    this.setTasks(tasks);
  }

  setTasks(tasks: TaskNode[]): void {
    this.tasks.clear();
    for (const task of tasks) {
      this.addTask(task);
    }
  }

  addTask(task: TaskNode): void {
    this.tasks.set(task.id, {
      ...task,
      dependsOn: [...task.dependsOn],
    });
  }

  getTask(id: string): TaskNode | undefined {
    const task = this.tasks.get(id);
    if (!task) {
      return undefined;
    }
    return {
      ...task,
      dependsOn: [...task.dependsOn],
    };
  }

  detectCycle(): string[] | null {
    // Check for missing dependencies
    for (const task of this.tasks.values()) {
      for (const depId of task.dependsOn) {
        if (!this.tasks.has(depId)) {
          throw new Error("Missing dependency: task '" + depId + "' not found in graph");
        }
      }
    }

    // Iterative DFS for cycle detection
    const inPath = new Set<string>();
    const fullyExplored = new Set<string>();
    const path: string[] = [];
    const depIndices: number[] = [];

    for (const startId of this.tasks.keys()) {
      if (fullyExplored.has(startId)) {
        continue;
      }

      path.push(startId);
      depIndices.push(0);
      inPath.add(startId);

      while (path.length > 0) {
        const topId = path[path.length - 1];
        const task = this.tasks.get(topId);
        const deps = task ? task.dependsOn : [];
        const currentIndex = depIndices[depIndices.length - 1];

        if (currentIndex < deps.length) {
          depIndices[depIndices.length - 1]++;
          const depId = deps[currentIndex];

          if (inPath.has(depId)) {
            const cycleStart = path.indexOf(depId);
            return path.slice(cycleStart).concat(depId);
          }

          if (!fullyExplored.has(depId)) {
            path.push(depId);
            depIndices.push(0);
            inPath.add(depId);
          }
        } else {
          path.pop();
          depIndices.pop();
          inPath.delete(topId);
          fullyExplored.add(topId);
        }
      }
    }

    return null;
  }

  private getSafeTaskIds(): Set<string> {
    const safe = new Set<string>();
    const reverseAdj = new Map<string, string[]>();
    const outDegree = new Map<string, number>();

    for (const [id, task] of this.tasks.entries()) {
      const validDeps = new Set<string>();
      let hasInvalidDep = false;
      for (const depId of task.dependsOn) {
        if (!this.tasks.has(depId)) {
          hasInvalidDep = true;
        } else {
          validDeps.add(depId);
        }
      }

      if (hasInvalidDep) {
        outDegree.set(id, Infinity);
      } else {
        outDegree.set(id, validDeps.size);
      }

      for (const depId of validDeps) {
        let dependents = reverseAdj.get(depId);
        if (!dependents) {
          dependents = [];
          reverseAdj.set(depId, dependents);
        }
        dependents.push(id);
      }
    }

    const queue: string[] = [];
    for (const [id, deg] of outDegree.entries()) {
      if (deg === 0) {
        queue.push(id);
      }
    }

    let head = 0;
    while (head < queue.length) {
      const safeId = queue[head++];
      safe.add(safeId);

      const dependents = reverseAdj.get(safeId);
      if (dependents) {
        for (const parentId of dependents) {
          const currentDeg = outDegree.get(parentId)!;
          if (currentDeg !== Infinity) {
            const nextDeg = currentDeg - 1;
            outDegree.set(parentId, nextDeg);
            if (nextDeg === 0) {
              queue.push(parentId);
            }
          }
        }
      }
    }

    return safe;
  }

  private hasUncompletedCycle(): boolean {
    const inPath = new Set<string>();
    const fullyExplored = new Set<string>();
    const path: string[] = [];
    const depIndices: number[] = [];

    for (const [startId, startTask] of this.tasks.entries()) {
      if (startTask.status === 'done' || fullyExplored.has(startId)) {
        continue;
      }

      path.push(startId);
      depIndices.push(0);
      inPath.add(startId);

      while (path.length > 0) {
        const topId = path[path.length - 1];
        const task = this.tasks.get(topId);
        const uncompletedDeps: string[] = [];
        if (task) {
          for (const depId of task.dependsOn) {
            const dep = this.tasks.get(depId);
            if (dep && dep.status !== 'done') {
              uncompletedDeps.push(depId);
            }
          }
        }

        const currentIndex = depIndices[depIndices.length - 1];
        if (currentIndex < uncompletedDeps.length) {
          depIndices[depIndices.length - 1]++;
          const depId = uncompletedDeps[currentIndex];

          if (inPath.has(depId)) {
            return true;
          }

          if (!fullyExplored.has(depId)) {
            path.push(depId);
            depIndices.push(0);
            inPath.add(depId);
          }
        } else {
          path.pop();
          depIndices.pop();
          inPath.delete(topId);
          fullyExplored.add(topId);
        }
      }
    }

    return false;
  }

  getFrontier(): string[] {
    const safe = this.getSafeTaskIds();
    const frontier: string[] = [];

    for (const [id, task] of this.tasks.entries()) {
      if (task.status !== 'pending') {
        continue;
      }

      if (!safe.has(id)) {
        continue;
      }

      const allDepsDone = task.dependsOn.every((depId) => {
        const dep = this.tasks.get(depId);
        return dep !== undefined && dep.status === 'done';
      });

      if (allDepsDone) {
        frontier.push(id);
      }
    }

    if (frontier.length > 0) {
      return frontier;
    }

    // If frontier is empty, check for missing dependencies in pending tasks
    for (const task of this.tasks.values()) {
      if (task.status === 'pending') {
        for (const depId of task.dependsOn) {
          if (!this.tasks.has(depId)) {
            throw new Error("Missing dependency: task '" + depId + "' not found in graph");
          }
        }
      }
    }

    // If frontier is empty, check for cycles among remaining uncompleted tasks
    if (this.hasUncompletedCycle()) {
      throw new Error('Cycle detected in task graph');
    }

    return frontier;
  }

  markStatus(id: string, status: TaskStatus): void {
    const task = this.tasks.get(id);
    if (!task) {
      throw new Error(`Task with id '${id}' not found`);
    }
    task.status = status;
  }

  isFinished(): boolean {
    if (this.tasks.size === 0) {
      return true;
    }

    for (const task of this.tasks.values()) {
      if (task.status !== 'done') {
        return false;
      }
    }

    return true;
  }
}
