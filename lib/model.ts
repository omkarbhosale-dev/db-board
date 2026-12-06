import type {
  BoardDoc,
  Column,
  Database,
  EngineId,
  Issue,
  KeyKind,
  Rect,
  Relation,
  Table,
} from "./types";
import { engineOf, isEngineId, typeKind } from "./engines";

export const TABLE_WIDTH = 356;
export const TABLE_HEADER = 44;
export const ROW_HEIGHT = 30;
export const TABLE_FOOTER = 34;
export const DB_HEAD = 42;
export const DB_PAD = 28;

export const TABLE_TINTS = [
  { id: "", label: "Neutral" },
  { id: "#6ea8fe", label: "Blue" },
  { id: "#4ade80", label: "Green" },
  { id: "#f6c453", label: "Amber" },
  { id: "#c084fc", label: "Violet" },
  { id: "#fb7185", label: "Rose" },
];

let fallbackCounter = 0;

export function uid(prefix: string) {
  fallbackCounter = (fallbackCounter + 1) % 36;
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${random}${fallbackCounter}`;
}

export function cleanName(value: string) {
  return value
    .replace(/^[\s]+/, "")
    .replace(/[\s-]+/g, "_")
    .replace(/[^\w$]/g, "");
}

export function isName(value: string) {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(value);
}

export function newColumn(
  engine: EngineId,
  overrides: Partial<Column> = {},
): Column {
  const def = engineOf(engine);
  return {
    id: uid("col"),
    name: "",
    type: def.textType,
    key: null,
    unique: false,
    nullable: false,
    ...overrides,
  };
}

export function newTable(
  engine: EngineId,
  name = "",
  x = 0,
  y = 0,
): Table {
  const def = engineOf(engine);
  return {
    id: uid("tbl"),
    name,
    x,
    y,
    columns: [
      newColumn(engine, {
        name: def.defaultFirstColumn.name,
        type: def.defaultFirstColumn.type,
        key: def.defaultFirstColumn.key,
      }),
    ],
  };
}

export function newDatabase(
  engine: EngineId,
  name: string,
  tables: Table[] = [],
): Database {
  return { id: uid("db"), engine, name, tables };
}

export function emptyDoc(name = "Untitled schema"): BoardDoc {
  return {
    version: 2,
    name,
    databases: [newDatabase("postgres", "main")],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export function sampleDoc(): BoardDoc {
  const db = newDatabase("postgres", "commerce");
  const users = newTable("postgres", "users", 0, 0);
  users.columns = [
    newColumn("postgres", {
      name: "id",
      type: "bigserial",
      key: "primary",
    }),
    newColumn("postgres", {
      name: "email",
      type: "varchar",
      unique: true,
      length: 320,
    }),
    newColumn("postgres", { name: "full_name", type: "text" }),
    newColumn("postgres", {
      name: "avatar_url",
      type: "text",
      nullable: true,
    }),
    newColumn("postgres", {
      name: "created_at",
      type: "timestamptz",
      defaultValue: "now()",
    }),
  ];

  const products = newTable("postgres", "products", 0, 470);
  products.columns = [
    newColumn("postgres", {
      name: "id",
      type: "bigserial",
      key: "primary",
    }),
    newColumn("postgres", { name: "sku", type: "varchar", unique: true, length: 64 }),
    newColumn("postgres", { name: "name", type: "text" }),
    newColumn("postgres", { name: "price", type: "numeric" }),
    newColumn("postgres", { name: "stock", type: "integer", defaultValue: "0" }),
    newColumn("postgres", {
      name: "active",
      type: "boolean",
      defaultValue: "true",
    }),
  ];

  const orders = newTable("postgres", "orders", 510, 40);
  orders.columns = [
    newColumn("postgres", {
      name: "id",
      type: "bigserial",
      key: "primary",
    }),
    newColumn("postgres", {
      name: "user_id",
      type: "bigint",
      ref: users.columns[0].id,
    }),
    newColumn("postgres", {
      name: "status",
      type: "text",
      defaultValue: "'pending'",
    }),
    newColumn("postgres", { name: "total", type: "numeric" }),
    newColumn("postgres", {
      name: "placed_at",
      type: "timestamptz",
      defaultValue: "now()",
    }),
  ];

  const items = newTable("postgres", "order_items", 1010, 0);
  items.columns = [
    newColumn("postgres", {
      name: "id",
      type: "bigserial",
      key: "primary",
    }),
    newColumn("postgres", {
      name: "order_id",
      type: "bigint",
      ref: orders.columns[0].id,
    }),
    newColumn("postgres", {
      name: "product_id",
      type: "bigint",
      ref: products.columns[0].id,
    }),
    newColumn("postgres", { name: "quantity", type: "integer" }),
    newColumn("postgres", { name: "unit_price", type: "numeric" }),
  ];
  items.uniques = [[items.columns[1].id, items.columns[2].id]];
  items.description = "One row per product inside an order.";

  const payments = newTable("postgres", "payments", 1010, 470);
  payments.columns = [
    newColumn("postgres", {
      name: "id",
      type: "bigserial",
      key: "primary",
    }),
    newColumn("postgres", {
      name: "order_id",
      type: "bigint",
      ref: orders.columns[0].id,
    }),
    newColumn("postgres", { name: "provider", type: "text" }),
    newColumn("postgres", { name: "amount", type: "numeric" }),
    newColumn("postgres", { name: "status", type: "text" }),
    newColumn("postgres", {
      name: "paid_at",
      type: "timestamptz",
      nullable: true,
    }),
  ];

  db.tables = [users, products, orders, items, payments];
  return {
    version: 2,
    name: "Commerce schema",
    databases: [db],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

const num = (value: unknown, fallback = 0) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

const str = (value: unknown, fallback = "") =>
  typeof value === "string" ? value : fallback;

function normalizeColumn(
  engine: EngineId,
  raw: unknown,
  index: number,
): Column {
  const def = engineOf(engine);
  const source =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const type = str(source.type, def.textType);
  const keyValue = str(source.key, "");
  const key = def.keys.includes(keyValue as KeyKind)
    ? (keyValue as KeyKind)
    : null;
  const nullableInput = source.nullable === true;
  const column: Column = {
    id: str(source.id, `${uid("col")}_${index}`),
    name: str(source.name, ""),
    type,
    key,
    unique: def.supportsUnique && source.unique === true,
    nullable: key ? false : nullableInput,
  };
  if (typeof source.length === "number" && source.length > 0) {
    column.length = Math.floor(source.length);
  }
  if (typeof source.ref === "string" && source.ref) column.ref = source.ref;
  if (
    source.onDelete === "no action" ||
    source.onDelete === "restrict" ||
    source.onDelete === "cascade" ||
    source.onDelete === "set null" ||
    source.onDelete === "set default"
  ) {
    column.onDelete = source.onDelete;
  }
  if (typeof source.defaultValue === "string")
    column.defaultValue = source.defaultValue;
  if (typeof source.default === "string") column.defaultValue = source.default;
  if (typeof source.comment === "string") column.comment = source.comment;
  return column;
}

function normalizeTable(
  engine: EngineId,
  raw: unknown,
  legacy: boolean,
  dbOffsetX: number,
  dbOffsetY: number,
  index: number,
): Table {
  const source =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const columnsRaw = Array.isArray(source.columns) ? source.columns : [];
  const table: Table = {
    id: str(source.id, `${uid("tbl")}_${index}`),
    name: str(source.name, ""),
    x: legacy ? dbOffsetX + num(source.x) : num(source.x),
    y: legacy ? dbOffsetY + num(source.y) : num(source.y),
    columns: columnsRaw.map((column, columnIndex) =>
      normalizeColumn(engine, column, columnIndex),
    ),
  };
  if (Array.isArray(source.uniques) && engineOf(engine).supportsUnique) {
    table.uniques = source.uniques
      .filter((group): group is unknown[] => Array.isArray(group))
      .map((group) => group.filter((id): id is string => typeof id === "string"))
      .filter((group) => group.length > 1);
  }
  if (typeof source.description === "string")
    table.description = source.description;
  if (typeof source.color === "string") table.color = source.color;
  if (source.collapsed === true) table.collapsed = true;
  return table;
}

export function normalizeDoc(raw: unknown): BoardDoc {
  const source =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const legacy = source.version !== 2;
  const databasesRaw = Array.isArray(source.databases) ? source.databases : [];
  const databases: Database[] = databasesRaw.map((rawDb, dbIndex) => {
    const dbSource =
      rawDb && typeof rawDb === "object"
        ? (rawDb as Record<string, unknown>)
        : {};
    const engine = isEngineId(dbSource.engine) ? dbSource.engine : "postgres";
    const tablesRaw = Array.isArray(dbSource.tables) ? dbSource.tables : [];
    const offsetX = num(dbSource.x, 60) + DB_PAD;
    const offsetY = num(dbSource.y, 60) + DB_HEAD;
    return {
      id: str(dbSource.id, `${uid("db")}_${dbIndex}`),
      engine,
      name: str(dbSource.name, engineOf(engine).label.toLowerCase()),
      tables: tablesRaw.map((table, tableIndex) =>
        normalizeTable(
          engine,
          table,
          legacy,
          offsetX,
          offsetY,
          tableIndex,
        ),
      ),
    };
  });

  if (databases.length === 0) {
    databases.push(newDatabase("postgres", "main"));
  }

  const doc: BoardDoc = {
    version: 2,
    name: str(source.name, "Untitled schema"),
    databases,
    createdAt: typeof source.createdAt === "string" ? source.createdAt : undefined,
    updatedAt: typeof source.updatedAt === "string" ? source.updatedAt : undefined,
  };
  return doc;
}

export function allTables(doc: BoardDoc) {
  return doc.databases.flatMap((database) =>
    database.tables.map((table) => ({ database, table })),
  );
}

export function allColumns(doc: BoardDoc) {
  return doc.databases.flatMap((database) =>
    database.tables.flatMap((table) =>
      table.columns.map((column) => ({ database, table, column })),
    ),
  );
}

export function findTable(doc: BoardDoc, tableId: string) {
  for (const database of doc.databases) {
    const table = database.tables.find((entry) => entry.id === tableId);
    if (table) return { database, table };
  }
  return null;
}

export function findDatabase(doc: BoardDoc, databaseId: string) {
  return doc.databases.find((entry) => entry.id === databaseId) ?? null;
}

export function findColumn(doc: BoardDoc, columnId: string) {
  for (const database of doc.databases) {
    for (const table of database.tables) {
      const column = table.columns.find((entry) => entry.id === columnId);
      if (column) return { database, table, column };
    }
  }
  return null;
}

export function tableHeight(table: Table) {
  if (table.collapsed) return TABLE_HEADER;
  return TABLE_HEADER + table.columns.length * ROW_HEIGHT + TABLE_FOOTER;
}

export function tableRect(table: Table): Rect {
  return {
    x: table.x,
    y: table.y,
    w: TABLE_WIDTH,
    h: tableHeight(table),
  };
}

export function tableRowCenter(table: Table, columnIndex: number) {
  if (table.collapsed) return table.y + TABLE_HEADER / 2;
  return (
    table.y +
    TABLE_HEADER +
    Math.max(0, columnIndex) * ROW_HEIGHT +
    ROW_HEIGHT / 2
  );
}

export function databaseBounds(database: Database): Rect {
  if (database.tables.length === 0) {
    return {
      x: 0,
      y: 0,
      w: TABLE_WIDTH + DB_PAD * 2,
      h: DB_HEAD + 150,
    };
  }
  const minX = Math.min(...database.tables.map((table) => table.x));
  const minY = Math.min(...database.tables.map((table) => table.y));
  const maxX = Math.max(
    ...database.tables.map((table) => table.x + TABLE_WIDTH),
  );
  const maxY = Math.max(
    ...database.tables.map((table) => table.y + tableHeight(table)),
  );
  return {
    x: minX - DB_PAD,
    y: minY - DB_HEAD - DB_PAD / 2,
    w: maxX - minX + DB_PAD * 2,
    h: maxY - minY + DB_HEAD + DB_PAD * 1.5,
  };
}

export function boardBounds(doc: BoardDoc): Rect | null {
  const tables = allTables(doc);
  if (tables.length === 0) return null;
  const rects = tables.map(({ table }) => tableRect(table));
  const minX = Math.min(...rects.map((rect) => rect.x));
  const minY = Math.min(...rects.map((rect) => rect.y));
  const maxX = Math.max(...rects.map((rect) => rect.x + rect.w));
  const maxY = Math.max(...rects.map((rect) => rect.y + rect.h));
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export function allRelations(doc: BoardDoc): Relation[] {
  const relations: Relation[] = [];
  const byColumn = new Map<
    string,
    { database: Database; table: Table; column: Column }
  >();
  for (const database of doc.databases) {
    for (const table of database.tables) {
      for (const column of table.columns) {
        byColumn.set(column.id, { database, table, column });
      }
    }
  }
  for (const database of doc.databases) {
    for (const table of database.tables) {
      table.columns.forEach((column, index) => {
        if (!column.ref) return;
        const target = byColumn.get(column.ref);
        if (!target) return;
        if (target.database.engine && !engineOf(target.database.engine).supportsRefs)
          return;
        const targetIndex = target.table.columns.findIndex(
          (entry) => entry.id === column.ref,
        );
        relations.push({
          id: column.id,
          source: { database, table, column },
          target,
          sourceRect: tableRect(table),
          targetRect: tableRect(target.table),
          sourceY: tableRowCenter(table, index),
          targetY: tableRowCenter(target.table, targetIndex),
          crossDatabase: target.database.id !== database.id,
        });
      });
    }
  }
  return relations;
}

export function relationCount(doc: BoardDoc) {
  return allRelations(doc).length;
}

export function isLookupColumn(column: Column) {
  return column.key === "primary" || column.key === "partition" || column.unique;
}

export function schemaProblems(doc: BoardDoc): Issue[] {
  const issues: Issue[] = [];
  let issueIndex = 0;
  const add = (issue: Omit<Issue, "id">) => {
    issues.push({ ...issue, id: `issue_${issueIndex++}` });
  };

  const dbNames = doc.databases.map((database) => database.name);
  for (const database of doc.databases) {
    const def = engineOf(database.engine);
    if (!isName(database.name)) {
      add({
        severity: "error",
        scope: "database",
        databaseId: database.id,
        message: `Name the ${def.label} database using letters, digits and underscores.`,
      });
    } else if (
      dbNames.indexOf(database.name) !== dbNames.lastIndexOf(database.name)
    ) {
      add({
        severity: "error",
        scope: "database",
        databaseId: database.id,
        message: `Two databases are called “${database.name}”.`,
      });
    }

    const tableNames = database.tables.map((table) => table.name);
    const columnMap = new Map(
      database.tables.flatMap((table) =>
        table.columns.map((column) => [column.id, { table, column }]),
      ),
    );

    for (const table of database.tables) {
      const tableLabel = table.name || `an unnamed ${def.tableLabel}`;
      if (!isName(table.name)) {
        add({
          severity: "error",
          scope: "table",
          databaseId: database.id,
          tableId: table.id,
          message: `Every ${def.tableLabel} needs a name — letters, digits and underscores.`,
        });
      } else if (
        tableNames.indexOf(table.name) !== tableNames.lastIndexOf(table.name)
      ) {
        add({
          severity: "error",
          scope: "table",
          databaseId: database.id,
          tableId: table.id,
          message: `${database.name} has two ${def.tableLabelPlural} called “${table.name}”.`,
        });
      }

      if (table.columns.length === 0) {
        add({
          severity: "warning",
          scope: "table",
          databaseId: database.id,
          tableId: table.id,
          message: `${tableLabel} has no ${def.columnLabelPlural} yet.`,
        });
      }

      const columnNames = table.columns.map((column) => column.name);
      const seen = new Set<string>();
      table.columns.forEach((column, columnIndex) => {
        if (!isName(column.name)) {
          add({
            severity: "error",
            scope: "column",
            databaseId: database.id,
            tableId: table.id,
            columnId: column.id,
            message: `Every ${def.columnLabel} in ${tableLabel} needs a name — letters, digits and underscores.`,
          });
        } else {
          if (
            columnNames.indexOf(column.name) !==
            columnNames.lastIndexOf(column.name)
          ) {
            const key = `${table.id}:${column.name}`;
            if (!seen.has(key)) {
              seen.add(key);
              add({
                severity: "error",
                scope: "column",
                databaseId: database.id,
                tableId: table.id,
                columnId: column.id,
                message: `${tableLabel} has two ${def.columnLabelPlural} called “${column.name}”.`,
              });
            }
          }
        }

        if (column.ref) {
          const target = findColumn(doc, column.ref);
          if (!target) {
            add({
              severity: "error",
              scope: "relation",
              databaseId: database.id,
              tableId: table.id,
              columnId: column.id,
              message: `${tableLabel}.${column.name || "?"} points at a ${def.columnLabel} that no longer exists.`,
            });
          } else {
            if (target.database.id !== database.id) {
              add({
                severity: "error",
                scope: "relation",
                databaseId: database.id,
                tableId: table.id,
                columnId: column.id,
                message: `${tableLabel}.${column.name || "?"} crosses into another database. Keep references inside one database.`,
              });
            }
            const sourceKind = typeKind(database.engine, column.type);
            const targetKind = typeKind(
              target.database.engine,
              target.column.type,
            );
            if (sourceKind !== targetKind) {
              add({
                severity: "warning",
                scope: "relation",
                databaseId: database.id,
                tableId: table.id,
                columnId: column.id,
                message: `${tableLabel}.${column.name || "?"} and ${target.table.name || "?"}.${target.column.name || "?"} hold different types.`,
              });
            }
            if (!isLookupColumn(target.column)) {
              add({
                severity: "warning",
                scope: "relation",
                databaseId: database.id,
                tableId: table.id,
                columnId: column.id,
                message: `${tableLabel}.${column.name || "?"} references ${target.table.name || "?"}.${target.column.name || "?"}, which is not a key or unique column.`,
              });
            }
          }
        }
      });

      const required = table.columns.filter(
        (column) => column.key === def.requiredKey,
      );
      if (required.length === 0) {
        add({
          severity: "error",
          scope: "table",
          databaseId: database.id,
          tableId: table.id,
          message: `${tableLabel} has no ${def.requiredKey === "primary" ? "primary key" : "partition key"} — every ${def.tableLabel} needs one to find its rows.`,
        });
      }

      if (database.engine === "mongodb") {
        const primary = table.columns.filter(
          (column) => column.key === "primary",
        );
        if (primary.length > 1) {
          add({
            severity: "error",
            scope: "table",
            databaseId: database.id,
            tableId: table.id,
            message: `${tableLabel} can have only one _id.`,
          });
        } else if (primary.length === 1 && primary[0].name !== "_id") {
          add({
            severity: "warning",
            scope: "table",
            databaseId: database.id,
            tableId: table.id,
            message: `Every MongoDB document has an _id. Make _id the primary key of ${tableLabel}.`,
          });
        }
      }

      if (database.engine === "dynamodb") {
        if (
          table.columns.filter((column) => column.key === "partition").length > 1
        ) {
          add({
            severity: "error",
            scope: "table",
            databaseId: database.id,
            tableId: table.id,
            message: `${tableLabel} can have only one partition key.`,
          });
        }
        if (table.columns.filter((column) => column.key === "sort").length > 1) {
          add({
            severity: "error",
            scope: "table",
            databaseId: database.id,
            tableId: table.id,
            message: `${tableLabel} can have only one sort key.`,
          });
        }
      }

      if (def.supportsUnique && table.uniques?.length) {
        const seenGroups = new Set<string>();
        for (const group of table.uniques) {
          const validIds = group.filter((id) => columnMap.has(id));
          if (validIds.length < 2) {
            add({
              severity: "warning",
              scope: "table",
              databaseId: database.id,
              tableId: table.id,
              message: `${tableLabel} has a unique constraint with fewer than two columns.`,
            });
            continue;
          }
          const signature = [...validIds].sort().join(",");
          if (seenGroups.has(signature)) {
            add({
              severity: "warning",
              scope: "table",
              databaseId: database.id,
              tableId: table.id,
              message: `${tableLabel} has the same unique-together constraint twice.`,
            });
            continue;
          }
          seenGroups.add(signature);
        }
      }
    }
  }

  return issues;
}

export function problemsByTable(doc: BoardDoc) {
  const map = new Map<string, Issue[]>();
  for (const issue of schemaProblems(doc)) {
    if (!issue.tableId) continue;
    const list = map.get(issue.tableId) ?? [];
    list.push(issue);
    map.set(issue.tableId, list);
  }
  return map;
}

export function freshName(base: string, names: string[]) {
  if (!names.includes(base)) return base;
  let index = 2;
  while (names.includes(`${base}_${index}`)) index += 1;
  return `${base}_${index}`;
}

export function nextTableSpot(database: Database) {
  if (database.tables.length === 0) return { x: 0, y: 0 };
  const right = Math.max(
    ...database.tables.map((table) => table.x + TABLE_WIDTH),
  );
  const top = Math.min(...database.tables.map((table) => table.y));
  return { x: right + 90, y: top };
}

export function tableDisplayName(table: Table, engine: EngineId) {
  return table.name || `unnamed ${engineOf(engine).tableLabel}`;
}

export function relationSummary(relation: Relation) {
  const source = `${relation.source.table.name || "?"}.${
    relation.source.column.name || "?"
  }`;
  const target = relation.target
    ? `${relation.target.table.name || "?"}.${relation.target.column.name || "?"}`
    : "missing";
  return `${source} → ${target}`;
}

/** A column that is a key or unique can take part in at most one row. */
export function isUniqueEnd(column: Column) {
  return Boolean(column.key) || column.unique;
}

export function relationCardinality(relation: Relation) {
  return {
    source: isUniqueEnd(relation.source.column) ? "one" : "many",
    target:
      relation.target && !isUniqueEnd(relation.target.column) ? "many" : "one",
  } as const;
}

export function cardinalityLabel(relation: Relation) {
  const ends = relationCardinality(relation);
  return `${ends.source === "one" ? "1" : "N"} : ${
    ends.target === "one" ? "1" : "N"
  }`;
}

/* ------------------------------------------------------------------ */
/* Mutations                                                           */
/* ------------------------------------------------------------------ */

function remapRefs(doc: BoardDoc, removedColumnIds: Set<string>): BoardDoc {
  return {
    ...doc,
    databases: doc.databases.map((database) => ({
      ...database,
      tables: database.tables.map((table) => ({
        ...table,
        columns: table.columns.map((column) =>
          column.ref && removedColumnIds.has(column.ref)
            ? { ...column, ref: undefined }
            : column,
        ),
        uniques: table.uniques
          ?.map((group) => group.filter((id) => !removedColumnIds.has(id)))
          .filter((group) => group.length > 1),
      })),
    })),
  };
}

export function deleteTable(doc: BoardDoc, tableId: string): BoardDoc {
  const found = findTable(doc, tableId);
  if (!found) return doc;
  const removedColumns = new Set(
    found.table.columns.map((column) => column.id),
  );
  const next: BoardDoc = {
    ...doc,
    databases: doc.databases.map((database) =>
      database.id === found.database.id
        ? {
            ...database,
            tables: database.tables.filter((table) => table.id !== tableId),
          }
        : database,
    ),
  };
  return remapRefs(next, removedColumns);
}

export function deleteDatabase(doc: BoardDoc, databaseId: string): BoardDoc {
  const database = findDatabase(doc, databaseId);
  if (!database) return doc;
  const removedColumns = new Set(
    database.tables.flatMap((table) =>
      table.columns.map((column) => column.id),
    ),
  );
  const next: BoardDoc = {
    ...doc,
    databases: doc.databases.filter((entry) => entry.id !== databaseId),
  };
  return remapRefs(next, removedColumns);
}

export function deleteColumn(doc: BoardDoc, columnId: string): BoardDoc {
  const found = findColumn(doc, columnId);
  if (!found) return doc;
  const next: BoardDoc = {
    ...doc,
    databases: doc.databases.map((database) => ({
      ...database,
      tables: database.tables.map((table) => {
        if (table.id !== found.table.id) return table;
        return {
          ...table,
          columns: table.columns.filter((column) => column.id !== columnId),
          uniques: table.uniques
            ?.map((group) => group.filter((id) => id !== columnId))
            .filter((group) => group.length > 1),
        };
      }),
    })),
  };
  return remapRefs(next, new Set([columnId]));
}

export function setRelation(
  doc: BoardDoc,
  sourceColumnId: string,
  targetColumnId: string | null,
): BoardDoc {
  if (sourceColumnId === targetColumnId) return doc;
  const source = findColumn(doc, sourceColumnId);
  if (!source) return doc;
  if (targetColumnId) {
    const target = findColumn(doc, targetColumnId);
    if (!target) return doc;
    if (target.database.id !== source.database.id) return doc;
  }
  return {
    ...doc,
    databases: doc.databases.map((database) =>
      database.id === source.database.id
        ? {
            ...database,
            tables: database.tables.map((table) =>
              table.id === source.table.id
                ? {
                    ...table,
                    columns: table.columns.map((column) =>
                      column.id === sourceColumnId
                        ? { ...column, ref: targetColumnId ?? undefined }
                        : column,
                    ),
                  }
                : table,
            ),
          }
        : database,
    ),
  };
}

export function duplicateTable(
  doc: BoardDoc,
  tableId: string,
): { doc: BoardDoc; tableId: string } {
  const found = findTable(doc, tableId);
  if (!found) return { doc, tableId };
  const def = engineOf(found.database.engine);
  const oldNames = found.database.tables.map((table) => table.name);
  const base = found.table.name || def.tableLabel;
  const columnIds = new Map(
    found.table.columns.map((column) => [column.id, uid("col")]),
  );
  const duplicate: Table = {
    ...found.table,
    id: uid("tbl"),
    name: freshName(`${base}_copy`, oldNames),
    x: found.table.x + 56,
    y: found.table.y + 56,
    columns: found.table.columns.map((column) => ({
      ...column,
      id: columnIds.get(column.id) ?? uid("col"),
      ref:
        column.ref && columnIds.has(column.ref)
          ? columnIds.get(column.ref)
          : column.ref,
    })),
    uniques: found.table.uniques?.map((group) =>
      group.map((id) => columnIds.get(id) ?? id),
    ),
  };
  return {
    doc: {
      ...doc,
      databases: doc.databases.map((database) =>
        database.id === found.database.id
          ? { ...database, tables: [...database.tables, duplicate] }
          : database,
      ),
    },
    tableId: duplicate.id,
  };
}

export function convertEngine(
  doc: BoardDoc,
  databaseId: string,
  engine: EngineId,
): BoardDoc {
  const database = findDatabase(doc, databaseId);
  if (!database || database.engine === engine) return doc;
  const def = engineOf(engine);
  const oldEngine = database.engine;
  return {
    ...doc,
    databases: doc.databases.map((entry) => {
      if (entry.id !== databaseId) return entry;
      return {
        ...entry,
        engine,
        tables: entry.tables.map((table) => ({
          ...table,
          columns: table.columns.map((column) => {
            const existing = def.types.some((type) => type.name === column.type);
            const kind = typeKind(oldEngine, column.type);
            const replacement =
              def.types.find((type) => type.kind === kind) ?? def.types[0];
            let key = column.key;
            if (key && !def.keys.includes(key)) {
              key =
                def.keys.includes("primary") && key === "primary"
                  ? "primary"
                  : def.requiredKey;
            }
            return {
              ...column,
              type: existing ? column.type : replacement.name,
              key: def.keys.length ? key : null,
              unique: def.supportsUnique ? column.unique : false,
              ref: def.supportsRefs ? column.ref : undefined,
              length: engine === "postgres" && !existing ? undefined : column.length,
            };
          }),
          uniques: def.supportsUnique ? table.uniques : undefined,
        })),
      };
    }),
  };
}

/* ------------------------------------------------------------------ */
/* Auto layout                                                         */
/* ------------------------------------------------------------------ */

export function layoutTables(database: Database): Record<string, { x: number; y: number }> {
  const tables = database.tables;
  if (tables.length === 0) return {};
  const owner = new Map<string, string>();
  for (const table of tables) {
    for (const column of table.columns) owner.set(column.id, table.id);
  }
  const dependencies = new Map<string, Set<string>>();
  for (const table of tables) {
    const parents = new Set<string>();
    for (const column of table.columns) {
      if (!column.ref) continue;
      const parent = owner.get(column.ref);
      if (parent && parent !== table.id) parents.add(parent);
    }
    dependencies.set(table.id, parents);
  }

  const depth = new Map<string, number>(tables.map((table) => [table.id, 0]));
  for (let pass = 0; pass < tables.length; pass += 1) {
    for (const table of tables) {
      const parents = dependencies.get(table.id) ?? new Set<string>();
      let next = 0;
      for (const parent of parents) {
        next = Math.max(next, Math.min((depth.get(parent) ?? 0) + 1, tables.length));
      }
      depth.set(table.id, Math.max(0, next));
    }
  }

  const maxDepth = Math.max(...[...depth.values()]);
  const layers: Table[][] = Array.from({ length: maxDepth + 1 }, () => []);
  const initialOrder = [...tables].sort((a, b) => a.y - b.y || a.x - b.x);
  initialOrder.forEach((table) => {
    const layer = depth.get(table.id) ?? 0;
    layers[layer].push(table);
  });

  const order = new Map<string, number>();
  for (const layer of layers) {
    const scores = new Map<string, number>();
    for (const table of layer) {
      const parents = [...(dependencies.get(table.id) ?? [])].filter((id) =>
        order.has(id),
      );
      scores.set(
        table.id,
        parents.length
          ? parents.reduce((sum, id) => sum + (order.get(id) ?? 0), 0) /
              parents.length
          : table.x + table.y / 10000,
      );
    }
    layer.sort(
      (a, b) => (scores.get(a.id) ?? 0) - (scores.get(b.id) ?? 0),
    );
    layer.forEach((table, index) => {
      order.set(table.id, index);
    });
  }

  const horizontalGap = 120;
  const verticalGap = 52;
  const columnWidth = TABLE_WIDTH;
  const heights = layers.map((layer) => {
    const total =
      layer.reduce((sum, table) => sum + tableHeight(table), 0) +
      Math.max(0, layer.length - 1) * verticalGap;
    return { total, max: Math.max(0, ...layer.map((table) => tableHeight(table))) };
  });
  const tallest = Math.max(0, ...heights.map((height) => height.total));

  const positions: Record<string, { x: number; y: number }> = {};
  layers.forEach((layer, layerIndex) => {
    let y = (tallest - heights[layerIndex].total) / 2;
    for (const table of layer) {
      positions[table.id] = {
        x: layerIndex * (columnWidth + horizontalGap),
        y,
      };
      y += tableHeight(table) + verticalGap;
    }
  });
  return positions;
}

export function autoLayoutDoc(doc: BoardDoc): BoardDoc {
  let cursorX = 0;
  const positions = new Map<string, { x: number; y: number }>();
  for (const database of doc.databases) {
    const local = layoutTables(database);
    const xs = Object.values(local).map((position) => position.x);
    const ys = Object.values(local).map((position) => position.y);
    const minX = xs.length ? Math.min(...xs) : 0;
    const minY = ys.length ? Math.min(...ys) : 0;
    let maxRight = 0;
    for (const table of database.tables) {
      const position = local[table.id];
      if (!position) continue;
      const x = cursorX + position.x - minX;
      const y = position.y - minY;
      positions.set(table.id, { x: Math.round(x), y: Math.round(y) });
      maxRight = Math.max(maxRight, x + TABLE_WIDTH);
    }
    cursorX = maxRight + 170;
  }
  return {
    ...doc,
    databases: doc.databases.map((database) => ({
      ...database,
      tables: database.tables.map((table) => {
        const position = positions.get(table.id);
        return position ? { ...table, x: position.x, y: position.y } : table;
      }),
    })),
  };
}

/* ------------------------------------------------------------------ */
/* Relation target helpers                                             */
/* ------------------------------------------------------------------ */

export interface LinkTarget {
  database: Database;
  table: Table;
  column: Column;
  label: string;
}

export function linkTargets(
  doc: BoardDoc,
  source: { database: Database; table: Table; column: Column },
): LinkTarget[] {
  const targets: LinkTarget[] = [];
  for (const database of doc.databases) {
    if (database.id !== source.database.id) continue;
    for (const table of database.tables) {
      for (const column of table.columns) {
        if (column.id === source.column.id) continue;
        targets.push({
          database,
          table,
          column,
          label: `${table.name || "unnamed"}.${column.name || "?"}`,
        });
      }
    }
  }
  return targets;
}

export function countByDatabase(database: Database) {
  return {
    tables: database.tables.length,
    columns: database.tables.reduce(
      (sum, table) => sum + table.columns.length,
      0,
    ),
    relations: database.tables.reduce(
      (sum, table) =>
        sum + table.columns.filter((column) => column.ref).length,
      0,
    ),
  };
}

export function totalStats(doc: BoardDoc) {
  const tables = allTables(doc);
  const columns = tables.reduce(
    (sum, { table }) => sum + table.columns.length,
    0,
  );
  return {
    databases: doc.databases.length,
    tables: tables.length,
    columns,
    relations: relationCount(doc),
  };
}

export function removeRef(doc: BoardDoc, columnId: string) {
  return setRelation(doc, columnId, null);
}

export function ensureUniqueTableName(
  doc: BoardDoc,
  databaseId: string,
  desired: string,
) {
  const database = findDatabase(doc, databaseId);
  if (!database) return desired;
  return freshName(desired, database.tables.map((table) => table.name));
}
