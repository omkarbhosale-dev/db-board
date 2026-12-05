import type {
  BoardDoc,
  Column,
  Database,
  EngineId,
  Table,
} from "./types";
import { engineOf, typeKind } from "./engines";

export type ExportFormat =
  | "postgres"
  | "mysql"
  | "mongodb"
  | "cassandra"
  | "dynamodb"
  | "mermaid"
  | "json";

export interface ExportOption {
  id: ExportFormat;
  label: string;
  hint: string;
  language: string;
  extension: string;
}

export const EXPORT_OPTIONS: ExportOption[] = [
  {
    id: "postgres",
    label: "PostgreSQL",
    hint: "CREATE TABLE statements with constraints",
    language: "sql",
    extension: "sql",
  },
  {
    id: "mysql",
    label: "MySQL",
    hint: "CREATE TABLE statements with foreign keys",
    language: "sql",
    extension: "sql",
  },
  {
    id: "mongodb",
    label: "MongoDB",
    hint: "mongosh collections, validators and indexes",
    language: "javascript",
    extension: "js",
  },
  {
    id: "cassandra",
    label: "Cassandra",
    hint: "CQL keyspaces and tables",
    language: "sql",
    extension: "cql",
  },
  {
    id: "dynamodb",
    label: "DynamoDB",
    hint: "AWS CLI create-table commands",
    language: "bash",
    extension: "sh",
  },
  {
    id: "mermaid",
    label: "Mermaid ER",
    hint: "Entity relationship diagram source",
    language: "mermaid",
    extension: "mmd",
  },
  {
    id: "json",
    label: "JSON",
    hint: "Portable board document",
    language: "json",
    extension: "json",
  },
];

const SQL_RESERVED = new Set([
  "all",
  "and",
  "as",
  "asc",
  "between",
  "by",
  "case",
  "check",
  "column",
  "constraint",
  "create",
  "default",
  "delete",
  "desc",
  "distinct",
  "drop",
  "else",
  "end",
  "exists",
  "false",
  "from",
  "group",
  "having",
  "in",
  "index",
  "insert",
  "into",
  "is",
  "join",
  "key",
  "left",
  "like",
  "limit",
  "not",
  "null",
  "on",
  "or",
  "order",
  "primary",
  "references",
  "right",
  "select",
  "set",
  "table",
  "then",
  "true",
  "union",
  "unique",
  "update",
  "user",
  "using",
  "values",
  "when",
  "where",
]);

function simpleIdent(name: string) {
  return /^[a-z_][a-z0-9_]*$/.test(name) && !SQL_RESERVED.has(name);
}

function pgIdent(name: string) {
  const value = name || "unnamed";
  return simpleIdent(value) ? value : `"${value.replace(/"/g, '""')}"`;
}

function myIdent(name: string) {
  const value = name || "unnamed";
  return simpleIdent(value) ? value : `\`${value.replace(/`/g, "``")}\``;
}

function cqlIdent(name: string) {
  const value = name || "unnamed";
  return simpleIdent(value) ? value : `"${value.replace(/"/g, '""')}"`;
}

function stringLiteral(value: string) {
  return `'${value.replace(/'/g, "''")}'`;
}

function postgresType(column: Column) {
  const type = column.type || "text";
  if (type === "varchar" && column.length) return `varchar(${column.length})`;
  if (type === "char" && column.length) return `char(${column.length})`;
  return type;
}

function mysqlType(column: Column) {
  const map: Record<string, string> = {
    bigserial: "BIGINT",
    smallserial: "SMALLINT",
    serial: "INT",
    integer: "INT",
    bigint: "BIGINT",
    smallint: "SMALLINT",
    boolean: "BOOLEAN",
    timestamptz: "DATETIME",
    timestamp: "TIMESTAMP",
    date: "DATE",
    numeric: "DECIMAL(14,2)",
    real: "FLOAT",
    jsonb: "JSON",
    json: "JSON",
    "text[]": "JSON",
    bytea: "BLOB",
    uuid: "CHAR(36)",
    text: "TEXT",
  };
  let type = column.type || "TEXT";
  if (type === "varchar" && column.length) type = `VARCHAR(${column.length})`;
  else if (type === "varchar") type = "VARCHAR(255)";
  else if (type === "char" && column.length) type = `CHAR(${column.length})`;
  else if (type === "char") type = "CHAR(36)";
  else type = map[type] ?? type.toUpperCase();
  if (
    (type.startsWith("VARCHAR") || type.startsWith("TEXT")) &&
    column.length &&
    !type.includes("(")
  ) {
    type = `${type}(${column.length})`;
  }
  return type;
}

function mysqlAutoIncrement(type: string) {
  return type === "BIGINT" || type === "INT" || type === "SMALLINT";
}

function defaultClause(column: Column, quote: boolean) {
  if (column.defaultValue === undefined || column.defaultValue === "") return "";
  const raw = column.defaultValue;
  if (quote) {
    const upper = raw.trim().toUpperCase();
    if (
      upper === "NULL" ||
      upper === "TRUE" ||
      upper === "FALSE" ||
      upper === "NOW()" ||
      upper === "CURRENT_TIMESTAMP" ||
      /^-?\d+(\.\d+)?$/.test(upper) ||
      /^'.*'$/.test(raw.trim())
    ) {
      return ` DEFAULT ${raw}`;
    }
    return ` DEFAULT ${stringLiteral(raw)}`;
  }
  return ` DEFAULT ${raw}`;
}

function mysqlDefaultClause(column: Column) {
  const raw = column.defaultValue?.trim();
  if (!raw) return "";
  if (raw.toUpperCase() === "NOW()") return " DEFAULT CURRENT_TIMESTAMP";
  return defaultClause(column, true);
}

function columnMapOf(table: Table) {
  return new Map(table.columns.map((column) => [column.id, column]));
}

function foreignTarget(
  database: Database,
  column: Column,
): { table: Table; column: Column } | null {
  if (!column.ref) return null;
  for (const table of database.tables) {
    const target = table.columns.find((entry) => entry.id === column.ref);
    if (target) return { table, column: target };
  }
  return null;
}

function constraintName(parts: string[], suffix: string) {
  const base = parts
    .filter(Boolean)
    .join("_")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .slice(0, 48);
  return `${base}_${suffix}`;
}

function actionSql(column: Column) {
  if (!column.onDelete) return "";
  const upper = column.onDelete.toUpperCase();
  return ` ON DELETE ${upper}`;
}

/* ------------------------------------------------------------------ */
/* PostgreSQL                                                          */
/* ------------------------------------------------------------------ */

export function postgresSql(database: Database, header = true): string {
  const lines: string[] = [];
  if (header) {
    lines.push(`-- ${database.name} · PostgreSQL`);
    lines.push(`-- Generated schema · ${new Date().toISOString().slice(0, 10)}`);
    lines.push("");
  }
  if (database.tables.length === 0) {
    lines.push("-- No tables yet.");
    return lines.join("\n");
  }
  for (const table of database.tables) {
    const body: string[] = [];
    for (const column of table.columns) {
      let line = `  ${pgIdent(column.name)} ${postgresType(column)}`;
      if (column.key === "primary") line += " PRIMARY KEY";
      if (column.unique) line += " UNIQUE";
      if (!column.nullable && column.key !== "primary") line += " NOT NULL";
      line += defaultClause(column, true);
      body.push(line);
    }
    if (table.uniques?.length) {
      for (const group of table.uniques) {
        const map = columnMapOf(table);
        const names = group
          .map((id) => map.get(id)?.name)
          .filter((name): name is string => Boolean(name));
        if (names.length < 2) continue;
        body.push(
          `  CONSTRAINT ${pgIdent(
            constraintName([table.name, ...names], "key"),
          )} UNIQUE (${names.map(pgIdent).join(", ")})`,
        );
      }
    }
    for (const column of table.columns) {
      const target = foreignTarget(database, column);
      if (!target) continue;
      const name = constraintName([table.name, column.name], "fkey");
      body.push(
        `  CONSTRAINT ${pgIdent(name)} FOREIGN KEY (${pgIdent(
          column.name,
        )}) REFERENCES ${pgIdent(target.table.name)} (${pgIdent(
          target.column.name,
        )})${actionSql(column)}`,
      );
    }
    lines.push(`CREATE TABLE ${pgIdent(table.name)} (`);
    lines.push(body.join(",\n"));
    lines.push(");");
    if (table.description) {
      lines.push(
        `COMMENT ON TABLE ${pgIdent(table.name)} IS ${stringLiteral(
          table.description,
        )};`,
      );
    }
    for (const column of table.columns) {
      if (column.comment) {
        lines.push(
          `COMMENT ON COLUMN ${pgIdent(table.name)}.${pgIdent(
            column.name,
          )} IS ${stringLiteral(column.comment)};`,
        );
      }
    }
    lines.push("");
  }
  return lines.join("\n").trimEnd() + "\n";
}

/* ------------------------------------------------------------------ */
/* MySQL                                                               */
/* ------------------------------------------------------------------ */

export function mysqlSql(database: Database, header = true): string {
  const lines: string[] = [];
  if (header) {
    lines.push(`-- ${database.name} · MySQL`);
    lines.push(`-- Generated schema · ${new Date().toISOString().slice(0, 10)}`);
    lines.push("");
  }
  if (database.tables.length === 0) {
    lines.push("-- No tables yet.");
    return lines.join("\n");
  }
  for (const table of database.tables) {
    const body: string[] = [];
    for (const column of table.columns) {
      const type = mysqlType(column);
      let line = `  ${myIdent(column.name)} ${type}`;
      if (!column.nullable) line += " NOT NULL";
      if (
        column.key === "primary" &&
        mysqlAutoIncrement(type) &&
        column.defaultValue === undefined
      ) {
        line += " AUTO_INCREMENT";
      }
      line += mysqlDefaultClause(column);
      body.push(line);
    }
    const primary = table.columns.filter((column) => column.key === "primary");
    if (primary.length > 0) {
      body.push(
        `  PRIMARY KEY (${primary.map((column) => myIdent(column.name)).join(", ")})`,
      );
    }
    for (const column of table.columns) {
      if (column.unique) {
        body.push(
          `  UNIQUE KEY ${myIdent(
            constraintName([table.name, column.name], "unique"),
          )} (${myIdent(column.name)})`,
        );
      }
    }
    if (table.uniques?.length) {
      const map = columnMapOf(table);
      for (const group of table.uniques) {
        const names = group
          .map((id) => map.get(id)?.name)
          .filter((name): name is string => Boolean(name));
        if (names.length < 2) continue;
        body.push(
          `  UNIQUE KEY ${myIdent(
            constraintName([table.name, ...names], "unique"),
          )} (${names.map(myIdent).join(", ")})`,
        );
      }
    }
    for (const column of table.columns) {
      const target = foreignTarget(database, column);
      if (!target) continue;
      body.push(
        `  CONSTRAINT ${myIdent(
          constraintName([table.name, column.name], "fkey"),
        )} FOREIGN KEY (${myIdent(column.name)}) REFERENCES ${myIdent(
          target.table.name,
        )} (${myIdent(target.column.name)})${actionSql(column)}`,
      );
    }
    lines.push(`CREATE TABLE ${myIdent(table.name)} (`);
    lines.push(body.join(",\n"));
    lines.push(
      `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4${
        table.description
          ? ` COMMENT=${stringLiteral(table.description.slice(0, 200))}`
          : ""
      };`,
    );
    lines.push("");
  }
  return lines.join("\n").trimEnd() + "\n";
}

/* ------------------------------------------------------------------ */
/* MongoDB                                                             */
/* ------------------------------------------------------------------ */

function mongoBsonType(column: Column) {
  const type = (column.type || "").toLowerCase();
  if (
    [
      "int",
      "int32",
      "int64",
      "bigint",
      "bigserial",
      "integer",
      "smallint",
      "serial",
      "counter",
      "n",
    ].includes(type)
  ) {
    return type === "int64" || type === "bigint" || type === "bigserial"
      ? "long"
      : "int";
  }
  if (
    ["double", "decimal", "decimal128", "numeric", "real", "float", "number"].includes(
      type,
    )
  ) {
    return "double";
  }
  if (["boolean", "bool"].includes(type)) return "bool";
  if (
    ["date", "timestamp", "timestamptz", "datetime", "timeuuid"].includes(type)
  ) {
    return "date";
  }
  if (["json", "jsonb", "object", "m", "map<text,text>"].includes(type)) {
    return "object";
  }
  if (
    ["array", "l", "list<text>", "set<text>", "text[]"].includes(type)
  ) {
    return "array";
  }
  if (["binary", "blob", "bytea", "bindata", "b"].includes(type)) {
    return "binData";
  }
  if (["uuid", "objectid"].includes(type)) {
    return column.name === "_id" ? "objectId" : "string";
  }
  return "string";
}

export function mongoScript(database: Database, header = true): string {
  const lines: string[] = [];
  if (header) {
    lines.push(`// ${database.name} · MongoDB`);
    lines.push("// Run with mongosh inside the target database.");
    lines.push("");
  }
  if (database.tables.length === 0) {
    lines.push("// No collections yet.");
    return lines.join("\n");
  }
  for (const table of database.tables) {
    const name = table.name || "unnamed";
    const required = table.columns.filter(
      (column) => !column.nullable && column.name !== "_id",
    );
    const properties = table.columns
      .filter((column) => column.name && column.name !== "_id")
      .map((column) => {
        let spec = `        ${quoteKey(column.name)}: { bsonType: "${mongoBsonType(
          column,
        )}"`;
        if (column.comment) {
          spec += `, description: ${JSON.stringify(column.comment)}`;
        }
        return `${spec} }`;
      });
    const body: string[] = [];
    if (properties.length > 0) {
      body.push(`  validator: {`);
      body.push(`    $jsonSchema: {`);
      body.push(`      bsonType: "object",`);
      if (table.description) {
        body.push(
          `      description: ${JSON.stringify(table.description)},`,
        );
      }
      if (required.length > 0) {
        body.push(
          `      required: [${required
            .map((column) => JSON.stringify(column.name))
            .join(", ")}],`,
        );
      }
      body.push(`      properties: {`);
      body.push(properties.join(",\n"));
      body.push(`      }`);
      body.push(`    }`);
      body.push(`  },`);
    }
    body.push(`  validationLevel: "moderate"`);
    lines.push(`db.createCollection(${JSON.stringify(name)}, {`);
    lines.push(body.join("\n"));
    lines.push(`});`);
    lines.push("");

    for (const column of table.columns) {
      if (!column.unique || column.key === "primary") continue;
      lines.push(
        `db.${name}.createIndex({ ${quoteKey(column.name)}: 1 }, { unique: true, name: ${JSON.stringify(
          constraintName([name, column.name], "unique"),
        )} });`,
      );
    }
    if (table.uniques?.length) {
      const map = columnMapOf(table);
      for (const group of table.uniques) {
        const names = group
          .map((id) => map.get(id)?.name)
          .filter((value): value is string => Boolean(value));
        if (names.length < 2) continue;
        lines.push(
          `db.${name}.createIndex({ ${names
            .map((columnName) => `${quoteKey(columnName)}: 1`)
            .join(", ")} }, { unique: true, name: ${JSON.stringify(
            constraintName([name, ...names], "unique"),
          )} });`,
        );
      }
    }
    for (const column of table.columns) {
      const target = foreignTarget(database, column);
      if (!target) continue;
      lines.push(
        `// reference: ${name}.${column.name} → ${target.table.name}.${target.column.name}`,
      );
      lines.push(
        `db.${name}.createIndex({ ${quoteKey(column.name)}: 1 }, { name: ${JSON.stringify(
          constraintName([name, column.name], "ref"),
        )} });`,
      );
    }
    lines.push("");
  }
  return lines.join("\n").trimEnd() + "\n";
}

function quoteKey(name: string) {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : JSON.stringify(name);
}

/* ------------------------------------------------------------------ */
/* Cassandra                                                           */
/* ------------------------------------------------------------------ */

function cqlType(column: Column) {
  const map: Record<string, string> = {
    ObjectId: "uuid",
    String: "text",
    Int32: "int",
    Int64: "bigint",
    Double: "double",
    Decimal128: "decimal",
    Boolean: "boolean",
    Date: "timestamp",
    Object: "map<text,text>",
    Array: "list<text>",
    BinData: "blob",
    bigserial: "bigint",
    bigint: "bigint",
    integer: "int",
    smallint: "smallint",
    text: "text",
    varchar: "text",
    char: "text",
    uuid: "uuid",
    boolean: "boolean",
    timestamptz: "timestamp",
    timestamp: "timestamp",
    date: "date",
    numeric: "decimal",
    real: "float",
    jsonb: "map<text,text>",
    json: "map<text,text>",
    "text[]": "list<text>",
    bytea: "blob",
    S: "text",
    N: "decimal",
    B: "blob",
    BOOL: "boolean",
    M: "map<text,text>",
    L: "list<text>",
    SS: "set<text>",
    NS: "set<decimal>",
    BS: "set<blob>",
    NULL: "text",
  };
  return map[column.type] ?? column.type?.toLowerCase() ?? "text";
}

export function cassandraCql(database: Database, header = true): string {
  const lines: string[] = [];
  const keyspace = database.name || "board";
  if (header) {
    lines.push(`-- ${keyspace} · Cassandra`);
    lines.push("");
    lines.push(`CREATE KEYSPACE IF NOT EXISTS ${cqlIdent(keyspace)}`);
    lines.push(
      `  WITH replication = {'class': 'SimpleStrategy', 'replication_factor': 1};`,
    );
    lines.push("");
    lines.push(`USE ${cqlIdent(keyspace)};`);
    lines.push("");
  }
  if (database.tables.length === 0) {
    lines.push("-- No tables yet.");
    return lines.join("\n");
  }
  for (const table of database.tables) {
    const partition = table.columns.filter(
      (column) => column.key === "partition",
    );
    const clustering = table.columns.filter(
      (column) => column.key === "clustering",
    );
    const partitions = partition.length
      ? partition
      : table.columns.slice(0, 1);
    const body = table.columns.map((column) => {
      const parts = [`  ${cqlIdent(column.name)} ${cqlType(column)}`];
      if (!column.nullable && column.key !== "partition" && column.key !== "clustering")
        parts.push("static".replace("static", ""));
      return parts.join(" ").replace(/\s+$/, "");
    });
    const keyParts = `(${partitions
      .map((column) => cqlIdent(column.name))
      .join(", ")})`;
    const primary =
      clustering.length > 0
        ? `(${keyParts}, ${clustering
            .map((column) => cqlIdent(column.name))
            .join(", ")})`
        : keyParts;
    body.push(`  PRIMARY KEY ${primary}`);
    lines.push(`CREATE TABLE IF NOT EXISTS ${cqlIdent(table.name)} (`);
    lines.push(body.join(",\n"));
    lines.push(`);`);
    if (table.description) {
      lines.push(`-- ${table.description}`);
    }
    if (clustering.length > 0) {
      lines.push(
        `-- Clustering order: ${clustering
          .map((column) => column.name)
          .join(", ")}`,
      );
    }
    lines.push("");
  }
  return lines.join("\n").trimEnd() + "\n";
}

/* ------------------------------------------------------------------ */
/* DynamoDB                                                            */
/* ------------------------------------------------------------------ */

function dynamoAttrType(column: Column) {
  switch (typeKind("dynamodb", column.type)) {
    case "decimal":
    case "integer":
      return "N";
    case "binary":
      return "B";
    default:
      return "S";
  }
}

function shellQuote(value: string) {
  if (/^[A-Za-z0-9_./:-]+$/.test(value)) return value;
  return `"${value.replace(/"/g, '\\"')}"`;
}

export function dynamoCommands(database: Database, header = true): string {
  const lines: string[] = [];
  if (header) {
    lines.push(`# ${database.name} · DynamoDB`);
    lines.push("# Requires the AWS CLI and configured credentials.");
    lines.push("");
  }
  if (database.tables.length === 0) {
    lines.push("# No tables yet.");
    return lines.join("\n");
  }
  for (const table of database.tables) {
    const partition = table.columns.find(
      (column) => column.key === "partition",
    );
    const sort = table.columns.find((column) => column.key === "sort");
    const hash = partition ?? table.columns[0];
    if (!hash) continue;
    const definitions = [
      `AttributeName=${hash.name},AttributeType=${dynamoAttrType(hash)}`,
    ];
    const schema = [`AttributeName=${hash.name},KeyType=HASH`];
    if (sort && sort.id !== hash.id) {
      definitions.push(
        `AttributeName=${sort.name},AttributeType=${dynamoAttrType(sort)}`,
      );
      schema.push(`AttributeName=${sort.name},KeyType=RANGE`);
    }
    const indexes: Record<string, unknown>[] = [];
    for (const column of table.columns) {
      if (column.key === "partition" || column.key === "sort") continue;
      if (!column.unique) continue;
      indexes.push({
        IndexName: constraintName([table.name, column.name], "gsi"),
        KeySchema: [{ AttributeName: column.name, KeyType: "HASH" }],
        Projection: { ProjectionType: "ALL" },
      });
      definitions.push(
        `AttributeName=${column.name},AttributeType=${dynamoAttrType(column)}`,
      );
    }
    lines.push(`aws dynamodb create-table \\`);
    lines.push(`  --table-name ${shellQuote(table.name)} \\`);
    lines.push(
      `  --attribute-definitions ${definitions.map(shellQuote).join(" ")} \\`,
    );
    lines.push(`  --key-schema ${schema.map(shellQuote).join(" ")} \\`);
    if (indexes.length > 0) {
      lines.push(
        `  --global-secondary-indexes '${JSON.stringify(indexes)}' \\`,
      );
    }
    lines.push(`  --billing-mode PAY_PER_REQUEST`);
    lines.push("");
  }
  return lines.join("\n").trimEnd() + "\n";
}

/* ------------------------------------------------------------------ */
/* Mermaid                                                             */
/* ------------------------------------------------------------------ */

function mermaidType(type: string) {
  return (type || "text")
    .replace(/[^A-Za-z0-9_]/g, "_")
    .replace(/^(\d)/, "t_$1");
}

function mermaidName(name: string) {
  return (name || "unnamed").replace(/[^A-Za-z0-9_]/g, "_");
}

function mermaidLabel(name: string) {
  return (name || "?").replace(/"/g, "#quot;");
}

export function mermaidEr(doc: BoardDoc): string {
  const lines: string[] = ["erDiagram"];
  for (const database of doc.databases) {
    for (const table of database.tables) {
      const name = mermaidName(table.name);
      lines.push(`  ${name} {`);
      for (const column of table.columns) {
        const marks: string[] = [];
        if (column.key === "primary" || column.key === "partition")
          marks.push("PK");
        if (column.ref) marks.push("FK");
        if (column.unique) marks.push("UK");
        lines.push(
          `    ${mermaidType(column.type)} ${mermaidName(column.name)}${
            marks.length ? ` ${marks.join(", ")}` : ""
          }`,
        );
      }
      lines.push(`  }`);
    }
  }
  lines.push("");
  for (const database of doc.databases) {
    for (const table of database.tables) {
      for (const column of table.columns) {
        if (!column.ref) continue;
        const target = foreignTarget(database, column);
        if (!target) continue;
        lines.push(
          `  ${mermaidName(target.table.name)} ||--o{ ${mermaidName(
            table.name,
          )} : "${mermaidLabel(column.name)}"`,
        );
      }
    }
  }
  return lines.join("\n") + "\n";
}

/* ------------------------------------------------------------------ */
/* Document dispatch                                                   */
/* ------------------------------------------------------------------ */

export function databaseSource(
  database: Database,
  format: ExportFormat,
): string {
  switch (format) {
    case "postgres":
      return postgresSql(database);
    case "mysql":
      return mysqlSql(database);
    case "mongodb":
      return mongoScript(database);
    case "cassandra":
      return cassandraCql(database);
    case "dynamodb":
      return dynamoCommands(database);
    case "mermaid":
      return mermaidEr({
        version: 2,
        name: database.name,
        databases: [database],
      });
    default:
      return JSON.stringify(database, null, 2);
  }
}

export function generateSource(doc: BoardDoc, format: ExportFormat): string {
  if (format === "json") return JSON.stringify(doc, null, 2);
  if (format === "mermaid") return mermaidEr(doc);
  const sections = doc.databases.map((database) =>
    databaseSource(database, format),
  );
  return sections.join("\n");
}

export function exportFilename(doc: BoardDoc, format: ExportFormat) {
  const base =
    doc.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "schema";
  const option = EXPORT_OPTIONS.find((entry) => entry.id === format);
  return `${base}.${option?.extension ?? "txt"}`;
}

export function engineSourceLabel(engine: EngineId) {
  return engineOf(engine).label;
}
