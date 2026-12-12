/**
 * Generic board element representation.
 * Requires at least an `id` string field.
 */
export interface BoardElement {
  id: string;
  [key: string]: unknown;
}

/**
 * Snapshot representation of board storage at a point in time.
 */
export interface BoardSnapshot<T extends BoardElement = BoardElement> {
  timestamp: number;
  elements: Record<string, T>;
  get(id: string): T | undefined;
  has(id: string): boolean;
  size: number;
  [key: string]: unknown;
}

/**
 * Single batch update operation item.
 */
export type BatchOperation<T extends BoardElement = BoardElement> =
  | {
      type?: "set" | "save" | "upsert" | "put";
      op?: "set" | "save" | "upsert" | "put";
      element?: T;
      data?: T;
      id?: string;
      [key: string]: unknown;
    }
  | {
      type: "delete" | "remove";
      op?: "delete" | "remove";
      id: string;
    }
  | {
      op: "delete" | "remove";
      type?: "delete" | "remove";
      id: string;
    }
  | T;

/**
 * Structured batch update options.
 */
export interface BatchUpdateOptions<T extends BoardElement = BoardElement> {
  sets?: T[];
  upserts?: T[];
  saves?: T[];
  deletes?: string[];
  removes?: string[];
}

/**
 * Supported batch update inputs.
 */
export type BatchUpdateInput<T extends BoardElement = BoardElement> =
  | Array<BatchOperation<T>>
  | BatchUpdateOptions<T>
  | Record<string, T | null | undefined>;

function deepClone<V>(val: V): V {
  if (typeof structuredClone === "function") {
    return structuredClone(val);
  }
  return JSON.parse(JSON.stringify(val));
}

/**
 * BoardStorage: In-memory KV storage engine for CRDT board elements
 * with snapshotting, rollback, and batch update capabilities.
 */
export class BoardStorage<T extends BoardElement = BoardElement> {
  private elements: Map<string, T> = new Map();
  private snapshotHistory: BoardSnapshot<T>[] = [];

  constructor(
    initialElements?:
      | T[]
      | Record<string, T>
      | Map<string, T>
      | Iterable<[string, T]>
  ) {
    if (initialElements) {
      if (Array.isArray(initialElements)) {
        for (const el of initialElements) {
          if (el && typeof el === "object" && "id" in el) {
            this.elements.set(String(el.id), deepClone(el));
          }
        }
      } else if (initialElements instanceof Map) {
        for (const [id, el] of initialElements.entries()) {
          this.elements.set(String(id), deepClone(el));
        }
      } else if (
        typeof initialElements === "object" &&
        Symbol.iterator in initialElements &&
        typeof (initialElements as any)[Symbol.iterator] === "function"
      ) {
        for (const [id, el] of initialElements as Iterable<[string, T]>) {
          this.elements.set(String(id), deepClone(el));
        }
      } else if (typeof initialElements === "object") {
        for (const [id, el] of Object.entries(initialElements)) {
          if (el) {
            this.elements.set(id, deepClone({ ...el, id: el.id ?? id }));
          }
        }
      }
    }
  }

  /**
   * Returns current count of stored elements.
   */
  get size(): number {
    return this.elements.size;
  }

  /**
   * Saves or updates an element in the storage.
   * Can accept either (element) or (id, element).
   */
  saveElement(element: T): void;
  saveElement(id: string, element: T): void;
  saveElement(first: string | T, second?: T): void {
    let id: string;
    let data: T;

    if (typeof first === "string") {
      id = first;
      if (second !== undefined) {
        data = deepClone(second);
        (data as any).id = id;
      } else {
        data = { id } as unknown as T;
      }
    } else if (first && typeof first === "object" && "id" in first) {
      id = String(first.id);
      data = second !== undefined ? deepClone(second) : deepClone(first);
      (data as any).id = id;
    } else {
      throw new Error("Invalid element: id is required");
    }

    this.elements.set(id, data);
  }

  /**
   * Retrieves an element by its ID. Returns undefined if not found.
   */
  getElement(id: string): T | undefined {
    const el = this.elements.get(String(id));
    return el !== undefined ? deepClone(el) : undefined;
  }

  /**
   * Checks whether an element exists in storage.
   */
  hasElement(id: string): boolean {
    return this.elements.has(String(id));
  }

  /**
   * Deletes an element by its ID.
   * Returns true if the element existed and was deleted, false otherwise.
   */
  deleteElement(id: string): boolean {
    return this.elements.delete(String(id));
  }

  /**
   * Returns all stored elements as an array.
   */
  getAllElements(): T[] {
    return Array.from(this.elements.values()).map((el) => deepClone(el));
  }

  /**
   * Clears all stored elements and snapshot history.
   */
  clear(): void {
    this.elements.clear();
    this.snapshotHistory = [];
  }

  /**
   * Captures a snapshot of current storage state and pushes it to history.
   * Returns a snapshot object with element records and helper methods.
   */
  getSnapshot(): BoardSnapshot<T> {
    const elementsRecord: Record<string, T> = {};
    for (const [k, v] of this.elements.entries()) {
      elementsRecord[k] = deepClone(v);
    }

    const snapshot: BoardSnapshot<T> = {
      timestamp: Date.now(),
      elements: elementsRecord,
      get(id: string): T | undefined {
        const item = elementsRecord[String(id)];
        return item !== undefined ? deepClone(item) : undefined;
      },
      has(id: string): boolean {
        return Object.prototype.hasOwnProperty.call(elementsRecord, String(id));
      },
      get size(): number {
        return Object.keys(elementsRecord).length;
      },
      ...elementsRecord,
    };

    this.snapshotHistory.push(snapshot);
    return snapshot;
  }

  /**
   * Applies a batch update.
   * Supports:
   * 1. Array of elements or operations: [{ type: 'set', element }, { type: 'delete', id }]
   * 2. Structured options: { sets: [...], deletes: [...] }
   * 3. Dictionary: { [id]: elementOrNull }
   */
  applyBatchUpdate(batch: BatchUpdateInput<T>): void {
    if (!batch || typeof batch !== "object") {
      throw new Error("Batch update payload must be an array or object");
    }

    if (Array.isArray(batch)) {
      for (const item of batch) {
        if (!item || typeof item !== "object") continue;

        const isDelete =
          ("type" in item && (item.type === "delete" || item.type === "remove")) ||
          ("op" in item && (item.op === "delete" || item.op === "remove"));

        if (isDelete) {
          if ("id" in item && item.id) {
            this.deleteElement(String(item.id));
          }
        } else {
          const target =
            ("element" in item && item.element) ||
            ("data" in item && item.data) ||
            item;

          if (target && typeof target === "object" && "id" in target) {
            this.saveElement(target as T);
          } else if ("id" in item && item.id) {
            this.saveElement(String(item.id), target as T);
          }
        }
      }
      return;
    }

    // Check for BatchUpdateOptions shape
    const options = batch as BatchUpdateOptions<T>;
    const hasOptionsKeys =
      "sets" in options ||
      "upserts" in options ||
      "saves" in options ||
      "deletes" in options ||
      "removes" in options;

    if (hasOptionsKeys) {
      if (Array.isArray(options.deletes)) {
        for (const id of options.deletes) {
          this.deleteElement(String(id));
        }
      }
      if (Array.isArray(options.removes)) {
        for (const id of options.removes) {
          this.deleteElement(String(id));
        }
      }
      if (Array.isArray(options.sets)) {
        for (const el of options.sets) {
          this.saveElement(el);
        }
      }
      if (Array.isArray(options.upserts)) {
        for (const el of options.upserts) {
          this.saveElement(el);
        }
      }
      if (Array.isArray(options.saves)) {
        for (const el of options.saves) {
          this.saveElement(el);
        }
      }
      return;
    }

    // Dictionary format: { [id]: element | null | undefined }
    for (const [key, value] of Object.entries(batch)) {
      if (value === null || value === undefined) {
        this.deleteElement(key);
      } else if (typeof value === "object") {
        const item = value as T;
        if (!item.id) {
          this.saveElement(key, item);
        } else {
          this.saveElement(item);
        }
      }
    }
  }

  /**
   * Rolls back storage state.
   * If a snapshot is provided, restores storage to that snapshot.
   * If no argument is provided, restores to the last snapshot captured by getSnapshot().
   * Returns true on success, false if rollback could not be performed.
   */
  rollback(
    snapshot?:
      | BoardSnapshot<T>
      | Record<string, T>
      | Map<string, T>
      | Array<T>
  ): boolean {
    if (snapshot !== undefined) {
      return this.restoreSnapshot(snapshot);
    }

    const previous = this.snapshotHistory.pop();
    if (!previous) {
      return false;
    }

    return this.restoreSnapshot(previous);
  }

  private restoreSnapshot(
    snapshot:
      | BoardSnapshot<T>
      | Record<string, T>
      | Map<string, T>
      | Array<T>
  ): boolean {
    this.elements.clear();

    if (snapshot instanceof Map) {
      for (const [k, v] of snapshot.entries()) {
        this.elements.set(String(k), deepClone(v));
      }
      return true;
    }

    if (Array.isArray(snapshot)) {
      for (const el of snapshot) {
        if (el && typeof el === "object" && "id" in el) {
          this.elements.set(String(el.id), deepClone(el));
        }
      }
      return true;
    }

    if (typeof snapshot === "object" && snapshot !== null) {
      if ("elements" in snapshot && snapshot.elements && typeof snapshot.elements === "object") {
        const els = snapshot.elements;
        if (els instanceof Map) {
          for (const [k, v] of els.entries()) {
            this.elements.set(String(k), deepClone(v));
          }
        } else {
          for (const [k, v] of Object.entries(els)) {
            if (v && typeof v === "object") {
              this.elements.set(k, deepClone(v as T));
            }
          }
        }
        return true;
      }

      for (const [k, v] of Object.entries(snapshot)) {
        if (k === "timestamp" || typeof v === "function") continue;
        if (v && typeof v === "object" && "id" in v) {
          this.elements.set(k, deepClone(v as T));
        }
      }
      return true;
    }

    return false;
  }
}
