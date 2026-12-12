// CRDT Board Core Entrypoint
export const VERSION = "0.1.0";

export {
  CoordinatesSchema,
  validateCoordinates,
  LamportClockSchema,
  LamportClock,
  VersionSchema,
  parseVersion,
  validateVersion,
  StickyNoteSchema,
  StickyNote,
  ShapeTypeSchema,
  ShapeType,
  ShapeSchema,
  Shape,
  BoardElementSchema,
  BoardElement as SchemaBoardElement,
  parseBoardElement,
  BoardStateSchema,
  BoardState,
  parseBoardState,
  Coordinates,
  Version,
} from "./schema.js";

export {
  BoardStorage,
  BoardElement,
  BoardSnapshot,
  BatchOperation,
  BatchUpdateOptions,
  BatchUpdateInput,
} from "./storage.js";

export {
  TaskFrontierCalculator,
  TaskNode,
  TaskStatus,
} from "./frontier.js";
