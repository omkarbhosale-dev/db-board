export type EngineId =
  | "postgres"
  | "mysql"
  | "mongodb"
  | "cassandra"
  | "dynamodb";

export type KeyKind = "primary" | "partition" | "clustering" | "sort";

export type ColumnKind =
  | "id"
  | "integer"
  | "number"
  | "string"
  | "boolean"
  | "time"
  | "decimal"
  | "json"
  | "array"
  | "binary";

export type RefAction =
  | "no action"
  | "restrict"
  | "cascade"
  | "set null"
  | "set default";

export interface Column {
  id: string;
  name: string;
  type: string;
  key: KeyKind | null;
  unique: boolean;
  nullable: boolean;
  length?: number;
  ref?: string;
  onDelete?: RefAction;
  defaultValue?: string;
  comment?: string;
}

export interface Table {
  id: string;
  name: string;
  x: number;
  y: number;
  columns: Column[];
  uniques?: string[][];
  description?: string;
  color?: string;
  collapsed?: boolean;
}

export interface Database {
  id: string;
  engine: EngineId;
  name: string;
  tables: Table[];
}

export interface BoardDoc {
  version: 2;
  name: string;
  databases: Database[];
  createdAt?: string;
  updatedAt?: string;
}

export interface ViewState {
  x: number;
  y: number;
  z: number;
}

export type Selection =
  | { kind: "table"; id: string }
  | { kind: "database"; id: string }
  | { kind: "relation"; id: string }
  | { kind: "column"; id: string }
  | null;

export type IssueScope = "board" | "database" | "table" | "column" | "relation";

export interface Issue {
  id: string;
  severity: "error" | "warning";
  scope: IssueScope;
  message: string;
  databaseId?: string;
  tableId?: string;
  columnId?: string;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Relation {
  id: string;
  source: { database: Database; table: Table; column: Column };
  target?: { database: Database; table: Table; column: Column };
  sourceRect: Rect;
  targetRect?: Rect;
  sourceY: number;
  targetY?: number;
  crossDatabase: boolean;
}

export interface EngineType {
  name: string;
  kind: ColumnKind;
}

/** A frozen shape used by the UI and generators. */
export interface EngineDef {
  id: EngineId;
  label: string;
  family: string;
  about: string;
  tableLabel: string;
  tableLabelPlural: string;
  columnLabel: string;
  columnLabelPlural: string;
  types: EngineType[];
  textType: string;
  keys: KeyKind[];
  requiredKey: KeyKind;
  supportsUnique: boolean;
  supportsRefs: boolean;
  nullableLabel: string;
  defaultFirstColumn: { name: string; type: string; key: KeyKind };
  color: string;
  softColor: string;
}
