import { describe, it, expect } from "vitest";
import { ZodError } from "zod";
import {
  CoordinatesSchema,
  validateCoordinates,
  LamportClockSchema,
  VersionSchema,
  parseVersion,
  validateVersion,
  StickyNoteSchema,
  ShapeSchema,
  BoardElementSchema,
  BoardStateSchema,
  parseBoardElement,
  parseBoardState,
} from "../src/schema.js";

describe("Coordinates validation", () => {
  it("validates valid coordinate objects", () => {
    expect(CoordinatesSchema.parse({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
    expect(CoordinatesSchema.parse({ x: 123.45, y: -67.89 })).toEqual({
      x: 123.45,
      y: -67.89,
    });
  });

  it("rejects non-finite coordinate values", () => {
    expect(() => CoordinatesSchema.parse({ x: NaN, y: 0 })).toThrow(ZodError);
    expect(() => CoordinatesSchema.parse({ x: Infinity, y: 10 })).toThrow(ZodError);
    expect(() => CoordinatesSchema.parse({ x: 0, y: -Infinity })).toThrow(ZodError);
  });

  it("works with validateCoordinates helper function", () => {
    expect(validateCoordinates({ x: 10, y: 20 })).toBe(true);
    expect(validateCoordinates(15, -25)).toBe(true);
    expect(validateCoordinates({ x: "invalid", y: 20 })).toBe(false);
    expect(validateCoordinates(NaN, 10)).toBe(false);
    expect(validateCoordinates(null)).toBe(false);
  });
});

describe("Version parsing and validation", () => {
  it("accepts non-negative integers as versions", () => {
    expect(parseVersion(0)).toBe(0);
    expect(parseVersion(1)).toBe(1);
    expect(parseVersion(100)).toBe(100);
    expect(validateVersion(42)).toBe(true);
  });

  it("rejects negative numbers and non-integers", () => {
    expect(() => parseVersion(-1)).toThrow(ZodError);
    expect(() => parseVersion(1.5)).toThrow(ZodError);
    expect(validateVersion(-5)).toBe(false);
    expect(validateVersion(3.14)).toBe(false);
  });

  it("accepts Lamport clock objects", () => {
    const lamport = { counter: 5, peerId: "peer-abc" };
    expect(parseVersion(lamport)).toEqual(lamport);
    expect(validateVersion(lamport)).toBe(true);
  });

  it("rejects invalid Lamport clock objects", () => {
    expect(() => parseVersion({ counter: -1, peerId: "peer-abc" })).toThrow(ZodError);
    expect(() => parseVersion({ counter: 5, peerId: "" })).toThrow(ZodError);
    expect(() => LamportClockSchema.parse({ counter: 1.2, peerId: "peer-1" })).toThrow(ZodError);
  });

  it("accepts valid version strings", () => {
    expect(parseVersion("1.0.0")).toBe("1.0.0");
    expect(parseVersion("v2.1")).toBe("v2.1");
    expect(parseVersion("42")).toBe("42");
    expect(validateVersion("v0.1.2")).toBe(true);
  });

  it("rejects malformed version strings", () => {
    expect(() => parseVersion("alpha-1")).toThrow(ZodError);
    expect(() => parseVersion("invalid_version")).toThrow(ZodError);
    expect(validateVersion("")).toBe(false);
  });
});

describe("StickyNoteSchema", () => {
  it("validates a complete sticky note", () => {
    const validSticky = {
      id: "note-1",
      type: "sticky_note",
      x: 100,
      y: 200,
      width: 150,
      height: 150,
      text: "Buy milk",
      color: "#fffa65",
      zIndex: 1,
      version: 1,
      createdAt: 1700000000,
      updatedAt: 1700000010,
    };

    const parsed = StickyNoteSchema.parse(validSticky);
    expect(parsed).toEqual(validSticky);
  });

  it("applies default color and zIndex when omitted", () => {
    const minimalSticky = {
      id: "note-2",
      type: "sticky_note",
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      text: "Default note",
      version: 0,
    };

    const parsed = StickyNoteSchema.parse(minimalSticky);
    expect(parsed.color).toBe("#fff740");
    expect(parsed.zIndex).toBe(0);
  });

  it("rejects invalid fields", () => {
    // Missing required 'text'
    expect(() =>
      StickyNoteSchema.parse({
        id: "note-3",
        type: "sticky_note",
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        version: 1,
      })
    ).toThrow(ZodError);

    // Negative dimensions
    expect(() =>
      StickyNoteSchema.parse({
        id: "note-4",
        type: "sticky_note",
        x: 0,
        y: 0,
        width: -100,
        height: 100,
        text: "Negative width",
        version: 1,
      })
    ).toThrow(ZodError);

    // Zero width
    expect(() =>
      StickyNoteSchema.parse({
        id: "note-5",
        type: "sticky_note",
        x: 0,
        y: 0,
        width: 0,
        height: 100,
        text: "Zero width",
        version: 1,
      })
    ).toThrow(ZodError);

    // Empty ID
    expect(() =>
      StickyNoteSchema.parse({
        id: "",
        type: "sticky_note",
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        text: "Empty id",
        version: 1,
      })
    ).toThrow(ZodError);
  });
});

describe("ShapeSchema", () => {
  it("validates shapes of various geometric types", () => {
    const validShapes = [
      {
        id: "shape-rect",
        type: "shape",
        shapeType: "rectangle",
        x: 10,
        y: 20,
        width: 200,
        height: 100,
        fill: "#3498db",
        stroke: "#2980b9",
        strokeWidth: 2,
        version: { counter: 1, peerId: "client-a" },
      },
      {
        id: "shape-circle",
        type: "shape",
        shapeType: "circle",
        x: 50,
        y: 50,
        width: 80,
        height: 80,
        version: "1.0",
      },
      {
        id: "shape-arrow",
        type: "shape",
        shapeType: "arrow",
        x: 0,
        y: 0,
        width: 120,
        height: 40,
        version: 3,
      },
    ];

    for (const shape of validShapes) {
      expect(ShapeSchema.parse(shape).id).toBe(shape.id);
    }
  });

  it("rejects unsupported shapeType", () => {
    expect(() =>
      ShapeSchema.parse({
        id: "shape-invalid",
        type: "shape",
        shapeType: "polygon-hexagon",
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        version: 1,
      })
    ).toThrow(ZodError);
  });

  it("applies default strokeWidth", () => {
    const parsed = ShapeSchema.parse({
      id: "shape-default-stroke",
      type: "shape",
      shapeType: "triangle",
      x: 0,
      y: 0,
      width: 50,
      height: 50,
      version: 1,
    });
    expect(parsed.strokeWidth).toBe(1);
    expect(parsed.zIndex).toBe(0);
  });
});

describe("BoardElementSchema (Discriminated Union)", () => {
  it("correctly parses sticky notes and shapes", () => {
    const sticky = parseBoardElement({
      id: "elem-1",
      type: "sticky_note",
      x: 10,
      y: 10,
      width: 100,
      height: 100,
      text: "Hello CRDT",
      version: 1,
    });
    expect(sticky.type).toBe("sticky_note");

    const shape = parseBoardElement({
      id: "elem-2",
      type: "shape",
      shapeType: "ellipse",
      x: 20,
      y: 20,
      width: 60,
      height: 60,
      version: 2,
    });
    expect(shape.type).toBe("shape");
  });

  it("rejects unknown element types", () => {
    expect(() =>
      parseBoardElement({
        id: "elem-unknown",
        type: "unknown_type",
        x: 0,
        y: 0,
        width: 10,
        height: 10,
        version: 1,
      })
    ).toThrow(ZodError);
  });
});

describe("BoardStateSchema", () => {
  it("validates board state with elements as dictionary/record", () => {
    const state = {
      id: "board-1",
      title: "Team Architecture Board",
      elements: {
        "elem-1": {
          id: "elem-1",
          type: "sticky_note",
          x: 100,
          y: 150,
          width: 120,
          height: 80,
          text: "Service Layer",
          version: 1,
        },
        "elem-2": {
          id: "elem-2",
          type: "shape",
          shapeType: "rectangle",
          x: 300,
          y: 150,
          width: 200,
          height: 100,
          version: 2,
        },
      },
      version: 1,
      updatedAt: 1710000000,
    };

    const parsed = parseBoardState(state);
    expect(parsed.id).toBe("board-1");
    expect(parsed.title).toBe("Team Architecture Board");
    expect(Object.keys(parsed.elements)).toHaveLength(2);
  });

  it("validates board state with elements as array", () => {
    const state = {
      id: "board-2",
      elements: [
        {
          id: "elem-1",
          type: "sticky_note",
          x: 0,
          y: 0,
          width: 100,
          height: 100,
          text: "Array item",
          version: 1,
        },
      ],
    };

    const parsed = parseBoardState(state);
    expect(parsed.id).toBe("board-2");
    expect(parsed.title).toBe("Untitled Board");
    expect(Array.isArray(parsed.elements)).toBe(true);
    expect(parsed.version).toBe(1);
  });

  it("rejects board state with empty id or invalid element", () => {
    expect(() =>
      parseBoardState({
        id: "",
        elements: [],
      })
    ).toThrow(ZodError);

    expect(() =>
      parseBoardState({
        id: "board-invalid-elem",
        elements: [
          {
            id: "elem-bad",
            type: "sticky_note",
            // missing x, y, width, height, text, version
          },
        ],
      })
    ).toThrow(ZodError);
  });
});
