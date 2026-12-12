import { z } from "zod";

/**
 * Coordinate schema for 2D canvas points.
 * Must be finite numbers (NaN and Infinities are rejected).
 */
export const CoordinatesSchema = z.object({
  x: z.number().finite("x coordinate must be a finite number"),
  y: z.number().finite("y coordinate must be a finite number"),
});

export type Coordinates = z.infer<typeof CoordinatesSchema>;

/**
 * Validates 2D coordinates.
 * Accepts either an object { x, y } or separate (x, y) arguments.
 */
export function validateCoordinates(coords: unknown): boolean;
export function validateCoordinates(x: unknown, y: unknown): boolean;
export function validateCoordinates(first: unknown, second?: unknown): boolean {
  if (second !== undefined) {
    return CoordinatesSchema.safeParse({ x: first, y: second }).success;
  }
  return CoordinatesSchema.safeParse(first).success;
}

/**
 * Lamport clock representation for distributed CRDT operations.
 */
export const LamportClockSchema = z.object({
  counter: z.number().int().nonnegative("Lamport counter must be a non-negative integer"),
  peerId: z.string().min(1, "peerId must not be empty"),
});

export type LamportClock = z.infer<typeof LamportClockSchema>;

/**
 * Version schema supports:
 * 1. Non-negative integer (e.g. 0, 1, 42)
 * 2. Lamport clock object ({ counter, peerId })
 * 3. Semantic / numeric version string (e.g. "1.0.0", "v2", "3")
 */
export const VersionSchema = z.union([
  z.number().int("Version must be an integer").nonnegative("Version cannot be negative"),
  LamportClockSchema,
  z.string().regex(/^v?(\d+)(\.\d+)*$/, "Invalid version string format"),
]);

export type Version = z.infer<typeof VersionSchema>;

/**
 * Parses and validates version value.
 */
export function parseVersion(version: unknown): Version {
  return VersionSchema.parse(version);
}

/**
 * Returns true if the version is valid.
 */
export function validateVersion(version: unknown): boolean {
  return VersionSchema.safeParse(version).success;
}

/**
 * Base properties shared across all board elements.
 */
const BaseElementSchema = z.object({
  id: z.string().min(1, "Element ID cannot be empty"),
  x: z.number().finite("x must be a finite number"),
  y: z.number().finite("y must be a finite number"),
  width: z.number().positive("width must be positive").finite(),
  height: z.number().positive("height must be positive").finite(),
  zIndex: z.number().int().default(0),
  version: VersionSchema,
  createdAt: z.number().int().nonnegative().optional(),
  updatedAt: z.number().int().nonnegative().optional(),
});

/**
 * Sticky note element schema.
 */
export const StickyNoteSchema = BaseElementSchema.extend({
  type: z.literal("sticky_note"),
  text: z.string(),
  color: z.string().optional().default("#fff740"),
});

export type StickyNote = z.infer<typeof StickyNoteSchema>;

/**
 * Supported shape geometric types.
 */
export const ShapeTypeSchema = z.enum([
  "rectangle",
  "circle",
  "ellipse",
  "triangle",
  "line",
  "arrow",
]);

export type ShapeType = z.infer<typeof ShapeTypeSchema>;

/**
 * Shape element schema.
 */
export const ShapeSchema = BaseElementSchema.extend({
  type: z.literal("shape"),
  shapeType: ShapeTypeSchema,
  fill: z.string().optional(),
  stroke: z.string().optional(),
  strokeWidth: z.number().nonnegative().optional().default(1),
});

export type Shape = z.infer<typeof ShapeSchema>;

/**
 * Discriminated union of all possible board elements.
 */
export const BoardElementSchema = z.discriminatedUnion("type", [
  StickyNoteSchema,
  ShapeSchema,
]);

export type BoardElement = z.infer<typeof BoardElementSchema>;

/**
 * Validates and parses a single board element.
 */
export function parseBoardElement(element: unknown): BoardElement {
  return BoardElementSchema.parse(element);
}

/**
 * Overall CRDT board state containing metadata and elements.
 * Elements can be stored as either a dictionary/record (id -> element)
 * or as an array of elements.
 */
export const BoardStateSchema = z.object({
  id: z.string().min(1, "Board ID cannot be empty"),
  title: z.string().min(1, "Title cannot be empty").default("Untitled Board"),
  elements: z.union([
    z.record(z.string(), BoardElementSchema),
    z.array(BoardElementSchema),
  ]),
  version: VersionSchema.default(1),
  updatedAt: z.number().int().nonnegative().optional(),
});

export type BoardState = z.infer<typeof BoardStateSchema>;

/**
 * Validates and parses the board state.
 */
export function parseBoardState(state: unknown): BoardState {
  return BoardStateSchema.parse(state);
}
