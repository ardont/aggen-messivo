import { describe, it, expect, beforeEach } from "vitest";
import {
  BoardStorage,
  type BoardElement,
  type BoardSnapshot,
} from "../src/storage.js";

interface TestElement extends BoardElement {
  id: string;
  type: string;
  x: number;
  y: number;
  text?: string;
  color?: string;
  version?: number;
}

describe("BoardStorage", () => {
  let storage: BoardStorage<TestElement>;

  beforeEach(() => {
    storage = new BoardStorage<TestElement>();
  });

  describe("CRUD operations", () => {
    it("should save and retrieve an element by object", () => {
      const element: TestElement = {
        id: "note-1",
        type: "sticky_note",
        x: 100,
        y: 200,
        text: "Buy milk",
        version: 1,
      };

      storage.saveElement(element);

      const retrieved = storage.getElement("note-1");
      expect(retrieved).toBeDefined();
      expect(retrieved).toEqual(element);
      expect(storage.size).toBe(1);
      expect(storage.hasElement("note-1")).toBe(true);
    });

    it("should save and retrieve an element using separate id and element arguments", () => {
      const data = {
        type: "shape",
        x: 50,
        y: 60,
        color: "blue",
      };

      storage.saveElement("shape-1", data as any);

      const retrieved = storage.getElement("shape-1");
      expect(retrieved).toBeDefined();
      expect(retrieved?.id).toBe("shape-1");
      expect(retrieved?.type).toBe("shape");
      expect(retrieved?.x).toBe(50);
      expect(retrieved?.y).toBe(60);
    });

    it("should update an existing element when saved again", () => {
      storage.saveElement({
        id: "rect-1",
        type: "shape",
        x: 10,
        y: 20,
        color: "red",
      });

      storage.saveElement({
        id: "rect-1",
        type: "shape",
        x: 15,
        y: 25,
        color: "green",
      });

      const retrieved = storage.getElement("rect-1");
      expect(storage.size).toBe(1);
      expect(retrieved?.x).toBe(15);
      expect(retrieved?.y).toBe(25);
      expect(retrieved?.color).toBe("green");
    });

    it("should return undefined when element is not found", () => {
      expect(storage.getElement("missing-id")).toBeUndefined();
      expect(storage.hasElement("missing-id")).toBe(false);
    });

    it("should delete existing element and return true", () => {
      storage.saveElement({
        id: "el-1",
        type: "sticky_note",
        x: 0,
        y: 0,
      });

      expect(storage.size).toBe(1);
      const deleted = storage.deleteElement("el-1");
      expect(deleted).toBe(true);
      expect(storage.size).toBe(0);
      expect(storage.getElement("el-1")).toBeUndefined();
    });

    it("should return false when deleting non-existent element", () => {
      const deleted = storage.deleteElement("non-existent");
      expect(deleted).toBe(false);
    });

    it("should maintain immutability (deep clone on save and get)", () => {
      const original: TestElement = {
        id: "note-immutable",
        type: "sticky_note",
        x: 10,
        y: 20,
        text: "Original",
      };

      storage.saveElement(original);
      original.text = "Mutated outside";

      const retrieved1 = storage.getElement("note-immutable");
      expect(retrieved1?.text).toBe("Original");

      if (retrieved1) {
        retrieved1.text = "Mutated retrieved";
      }

      const retrieved2 = storage.getElement("note-immutable");
      expect(retrieved2?.text).toBe("Original");
    });

    it("should retrieve all elements with getAllElements", () => {
      storage.saveElement({ id: "1", type: "note", x: 1, y: 1 });
      storage.saveElement({ id: "2", type: "note", x: 2, y: 2 });
      storage.saveElement({ id: "3", type: "note", x: 3, y: 3 });

      const all = storage.getAllElements();
      expect(all).toHaveLength(3);
      const ids = all.map((e) => e.id).sort();
      expect(ids).toEqual(["1", "2", "3"]);
    });

    it("should initialize with elements passed to constructor", () => {
      const initial: TestElement[] = [
        { id: "init-1", type: "shape", x: 1, y: 1 },
        { id: "init-2", type: "shape", x: 2, y: 2 },
      ];
      const initializedStorage = new BoardStorage<TestElement>(initial);

      expect(initializedStorage.size).toBe(2);
      expect(initializedStorage.getElement("init-1")).toBeDefined();
      expect(initializedStorage.getElement("init-2")).toBeDefined();
    });
  });

  describe("Batch Update", () => {
    it("should apply batch update using an array of elements", () => {
      const batch: TestElement[] = [
        { id: "b-1", type: "shape", x: 10, y: 20 },
        { id: "b-2", type: "shape", x: 30, y: 40 },
        { id: "b-3", type: "sticky_note", x: 50, y: 60, text: "Batch note" },
      ];

      storage.applyBatchUpdate(batch);

      expect(storage.size).toBe(3);
      expect(storage.getElement("b-1")?.x).toBe(10);
      expect(storage.getElement("b-2")?.x).toBe(30);
      expect(storage.getElement("b-3")?.text).toBe("Batch note");
    });

    it("should apply batch update using operation objects (set and delete)", () => {
      storage.saveElement({ id: "keep-1", type: "shape", x: 0, y: 0 });
      storage.saveElement({ id: "del-1", type: "shape", x: 5, y: 5 });

      storage.applyBatchUpdate([
        { type: "delete", id: "del-1" },
        {
          type: "set",
          element: { id: "new-1", type: "note", x: 100, y: 100, text: "Added" },
        },
        {
          type: "save",
          element: { id: "keep-1", type: "shape", x: 42, y: 42 },
        },
      ]);

      expect(storage.getElement("del-1")).toBeUndefined();
      expect(storage.getElement("keep-1")?.x).toBe(42);
      expect(storage.getElement("new-1")?.text).toBe("Added");
      expect(storage.size).toBe(2);
    });

    it("should apply batch update using dictionary / record format", () => {
      storage.saveElement({ id: "old-1", type: "shape", x: 1, y: 1 });
      storage.saveElement({ id: "to-delete", type: "shape", x: 2, y: 2 });

      storage.applyBatchUpdate({
        "old-1": { id: "old-1", type: "shape", x: 99, y: 99 },
        "created-1": { id: "created-1", type: "note", x: 50, y: 50 },
        "to-delete": null,
      });

      expect(storage.getElement("to-delete")).toBeUndefined();
      expect(storage.getElement("old-1")?.x).toBe(99);
      expect(storage.getElement("created-1")?.x).toBe(50);
      expect(storage.size).toBe(2);
    });

    it("should apply batch update with structured options (sets, deletes)", () => {
      storage.saveElement({ id: "first", type: "shape", x: 1, y: 1 });
      storage.saveElement({ id: "second", type: "shape", x: 2, y: 2 });

      storage.applyBatchUpdate({
        sets: [
          { id: "third", type: "note", x: 3, y: 3 },
          { id: "first", type: "shape", x: 100, y: 100 },
        ],
        deletes: ["second"],
      });

      expect(storage.getElement("second")).toBeUndefined();
      expect(storage.getElement("first")?.x).toBe(100);
      expect(storage.getElement("third")?.x).toBe(3);
      expect(storage.size).toBe(2);
    });
  });

  describe("Snapshot & Rollback Restoreability", () => {
    it("should capture a snapshot with timestamp and elements", () => {
      storage.saveElement({ id: "snap-1", type: "shape", x: 10, y: 20 });
      storage.saveElement({ id: "snap-2", type: "note", x: 30, y: 40, text: "snap" });

      const snapshot = storage.getSnapshot();

      expect(snapshot).toBeDefined();
      expect(typeof snapshot.timestamp).toBe("number");
      expect(snapshot.size).toBe(2);
      expect(snapshot.has("snap-1")).toBe(true);
      expect(snapshot.get("snap-1")?.x).toBe(10);
      expect(snapshot.elements["snap-2"].text).toBe("snap");
    });

    it("should restore storage state from snapshot argument", () => {
      storage.saveElement({ id: "init-1", type: "shape", x: 10, y: 10 });
      storage.saveElement({ id: "init-2", type: "shape", x: 20, y: 20 });

      const snapshot = storage.getSnapshot();

      // Mutate storage heavily
      storage.saveElement({ id: "init-1", type: "shape", x: 999, y: 999 });
      storage.saveElement({ id: "new-elem", type: "note", x: 50, y: 50 });
      storage.deleteElement("init-2");

      expect(storage.getElement("init-1")?.x).toBe(999);
      expect(storage.getElement("init-2")).toBeUndefined();
      expect(storage.getElement("new-elem")).toBeDefined();

      // Perform rollback to snapshot
      const restored = storage.rollback(snapshot);
      expect(restored).toBe(true);

      // Verify restored state
      expect(storage.size).toBe(2);
      expect(storage.getElement("init-1")?.x).toBe(10);
      expect(storage.getElement("init-2")?.x).toBe(20);
      expect(storage.getElement("new-elem")).toBeUndefined();
    });

    it("should rollback using internal snapshot history stack (parameterless rollback)", () => {
      storage.saveElement({ id: "base", type: "shape", x: 5, y: 5 });
      storage.getSnapshot();

      // Add new element
      storage.saveElement({ id: "added", type: "note", x: 10, y: 10 });
      expect(storage.size).toBe(2);

      // Rollback without arguments
      const restored = storage.rollback();
      expect(restored).toBe(true);

      expect(storage.size).toBe(1);
      expect(storage.getElement("base")?.x).toBe(5);
      expect(storage.getElement("added")).toBeUndefined();
    });

    it("should support multiple sequential snapshots and LIFO rollbacks", () => {
      storage.saveElement({ id: "item", type: "shape", x: 1, y: 1 });
      const snap1 = storage.getSnapshot();

      storage.saveElement({ id: "item", type: "shape", x: 2, y: 2 });
      const snap2 = storage.getSnapshot();

      storage.saveElement({ id: "item", type: "shape", x: 3, y: 3 });

      // First rollback goes to snap2
      expect(storage.rollback()).toBe(true);
      expect(storage.getElement("item")?.x).toBe(2);

      // Second rollback goes to snap1
      expect(storage.rollback()).toBe(true);
      expect(storage.getElement("item")?.x).toBe(1);

      // No more snapshots left in history
      expect(storage.rollback()).toBe(false);
    });

    it("should return false when parameterless rollback has no snapshots", () => {
      expect(storage.rollback()).toBe(false);
    });

    it("should ensure snapshot data is isolated from subsequent mutations after restore", () => {
      storage.saveElement({ id: "iso-1", type: "shape", x: 10, y: 10 });
      const snap = storage.getSnapshot();

      storage.rollback(snap);

      // Mutate storage after rollback
      storage.saveElement({ id: "iso-1", type: "shape", x: 50, y: 50 });

      // The snapshot object should still contain the original values
      expect(snap.get("iso-1")?.x).toBe(10);
      expect(storage.getElement("iso-1")?.x).toBe(50);
    });
  });
});
