import type {
  BoardDoc,
  Column,
  Database,
  EngineId,
  KeyKind,
  RefAction,
  Table,
} from "./types";
import { ENGINE_IDS, ENGINES } from "./engines";
import { normalizeDoc } from "./model";

/**
 * Compact binary encoding of a BoardDoc.
 *
 * JSON costs ~3.6 KB for a small 5-table board even before compression. This
 * layout drops every key name, regenerates ids deterministically, stores
 * relations / unique groups as column indexes, maps known column types to a
 * built-in dictionary and puts all remaining strings in one deduplicated
 * string table. The result is several times smaller before gzip.
 */

export class ShareCodecError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ShareCodecError";
  }
}

const KEY_ORDER: KeyKind[] = ["primary", "partition", "clustering", "sort"];
const ON_DELETE_ORDER: RefAction[] = [
  "no action",
  "restrict",
  "cascade",
  "set null",
  "set default",
];

/** Every type name known to any engine, in a stable order. */
const BUILTIN_TYPES: string[] = (() => {
  const seen = new Set<string>();
  const list: string[] = [];
  for (const id of ENGINE_IDS) {
    for (const type of ENGINES[id].types) {
      if (seen.has(type.name)) continue;
      seen.add(type.name);
      list.push(type.name);
    }
  }
  return list;
})();

const TYPE_INDEX = new Map(BUILTIN_TYPES.map((name, index) => [name, index]));

const CAPS = {
  strings: 40_000,
  stringBytes: 2 * 1024 * 1024,
  databases: 60,
  tables: 1_200,
  columns: 12_000,
  uniques: 4_000,
};

/* ------------------------------------------------------------------ */
/* Byte helpers                                                        */
/* ------------------------------------------------------------------ */

class ByteWriter {
  private buffer = new Uint8Array(256);
  private length = 0;

  private ensure(extra: number) {
    if (this.length + extra <= this.buffer.length) return;
    let size = this.buffer.length * 2;
    while (size < this.length + extra) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buffer.subarray(0, this.length));
    this.buffer = next;
  }

  byte(value: number) {
    this.ensure(1);
    this.buffer[this.length] = value & 0xff;
    this.length += 1;
  }

  /** Unsigned LEB128. Values are non-negative integers below 2^53. */
  varint(value: number) {
    let rest = Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
    while (rest >= 0x80) {
      const low = rest % 0x80;
      this.byte(low + 0x80);
      rest = (rest - low) / 0x80;
    }
    this.byte(rest);
  }

  bytes(values: Uint8Array) {
    this.ensure(values.length);
    this.buffer.set(values, this.length);
    this.length += values.length;
  }

  done(): Uint8Array {
    return this.buffer.slice(0, this.length);
  }
}

class ByteReader {
  private position = 0;

  constructor(private readonly buffer: Uint8Array) {}

  byte(): number {
    if (this.position >= this.buffer.length) {
      throw new ShareCodecError("Unexpected end of data");
    }
    const value = this.buffer[this.position];
    this.position += 1;
    return value;
  }

  varint(): number {
    let result = 0;
    let scale = 1;
    for (let index = 0; index < 8; index += 1) {
      const value = this.byte();
      result += (value & 0x7f) * scale;
      if ((value & 0x80) === 0) return result;
      scale *= 0x80;
    }
    throw new ShareCodecError("Invalid varint");
  }

  take(length: number): Uint8Array {
    if (
      !Number.isFinite(length) ||
      length < 0 ||
      this.position + length > this.buffer.length
    ) {
      throw new ShareCodecError("Unexpected end of data");
    }
    const slice = this.buffer.subarray(this.position, this.position + length);
    this.position += length;
    return slice;
  }
}

const zigzag = (value: number) =>
  value >= 0 ? value * 2 : -value * 2 - 1;

const unzigzag = (value: number) =>
  value % 2 === 0 ? value / 2 : -(value + 1) / 2;

const epochMillis = (value: string | undefined) => {
  if (!value) return 0;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.floor(ms);
};

const isoFromEpoch = (value: number) =>
  value > 0 ? new Date(value).toISOString() : undefined;

function concat(left: Uint8Array, right: Uint8Array) {
  const out = new Uint8Array(left.length + right.length);
  out.set(left, 0);
  out.set(right, left.length);
  return out;
}

/* ------------------------------------------------------------------ */
/* Encode                                                              */
/* ------------------------------------------------------------------ */

export function encodeBoardBinary(doc: BoardDoc): Uint8Array {
  const encoder = new TextEncoder();
  const pool: string[] = [];
  const poolIndex = new Map<string, number>();

  const intern = (value: string) => {
    let index = poolIndex.get(value);
    if (index === undefined) {
      index = pool.length;
      pool.push(value);
      poolIndex.set(value, index);
    }
    return index;
  };
  /** 0 = absent, otherwise string-table index + 1. */
  const optionalRef = (value: string | undefined) =>
    value === undefined ? 0 : intern(value) + 1;

  // Every column gets a stable global index; foreign keys point at those.
  const columnIndex = new Map<string, number>();
  let globalColumn = 0;
  for (const database of doc.databases) {
    for (const table of database.tables) {
      for (const column of table.columns) {
        columnIndex.set(column.id, globalColumn);
        globalColumn += 1;
      }
    }
  }

  const body = new ByteWriter();
  body.varint(intern(doc.name || ""));
  body.varint(epochMillis(doc.createdAt));
  body.varint(epochMillis(doc.updatedAt));
  body.varint(doc.databases.length);

  for (const database of doc.databases) {
    const engineIndex = ENGINE_IDS.indexOf(database.engine);
    body.varint(engineIndex < 0 ? 0 : engineIndex);
    body.varint(intern(database.name || ""));
    body.varint(database.tables.length);

    for (const table of database.tables) {
      body.varint(intern(table.name || ""));
      body.varint(zigzag(Math.round(table.x) || 0));
      body.varint(zigzag(Math.round(table.y) || 0));
      body.varint(optionalRef(table.color));

      const groups = (table.uniques ?? [])
        .map((group) =>
          group
            .map((id) => table.columns.findIndex((column) => column.id === id))
            .filter((index) => index >= 0),
        )
        .filter((group) => group.length > 1);

      let flags = 0;
      if (table.collapsed) flags |= 1;
      if (table.description !== undefined) flags |= 2;
      if (groups.length > 0) flags |= 4;
      body.byte(flags);

      if (flags & 2) body.varint(optionalRef(table.description));
      if (flags & 4) {
        body.varint(groups.length);
        for (const group of groups) {
          body.varint(group.length);
          for (const columnPosition of group) {
            body.varint(columnPosition + 1);
          }
        }
      }

      body.varint(table.columns.length);
      for (const column of table.columns) {
        body.varint(intern(column.name || ""));

        const builtin = TYPE_INDEX.get(column.type);
        if (builtin !== undefined) body.varint(builtin * 2);
        else body.varint(intern(column.type || "") * 2 + 1);

        const keyCode = column.key ? KEY_ORDER.indexOf(column.key) + 1 : 0;
        const onDeleteCode = column.onDelete
          ? ON_DELETE_ORDER.indexOf(column.onDelete) + 1
          : 0;
        const kind =
          (keyCode & 7) |
          (column.unique ? 8 : 0) |
          (column.nullable ? 16 : 0) |
          ((onDeleteCode & 7) << 5);
        body.byte(kind);

        body.varint(
          typeof column.length === "number" && column.length > 0
            ? Math.floor(column.length) + 1
            : 0,
        );

        if (!column.ref) {
          body.varint(0);
        } else {
          const target = columnIndex.get(column.ref);
          if (target === undefined) {
            body.varint(1);
            body.varint(intern(column.ref));
          } else {
            body.varint(target + 2);
          }
        }

        body.varint(optionalRef(column.defaultValue));
        body.varint(optionalRef(column.comment));
      }
    }
  }

  // String table first so the decoder can resolve refs while reading the body.
  const head = new ByteWriter();
  head.varint(pool.length);
  for (const value of pool) {
    const bytes = encoder.encode(value);
    head.varint(bytes.length);
    head.bytes(bytes);
  }
  return concat(head.done(), body.done());
}

/* ------------------------------------------------------------------ */
/* Decode                                                              */
/* ------------------------------------------------------------------ */

interface PendingRef {
  column: Column;
  literal: string | null;
  target: number;
}

export function decodeBoardBinary(bytes: Uint8Array): BoardDoc {
  const reader = new ByteReader(bytes);
  const decoder = new TextDecoder();

  const stringCount = reader.varint();
  if (stringCount > CAPS.strings) {
    throw new ShareCodecError("Too many strings");
  }
  const pool: string[] = new Array(stringCount);
  let stringBytes = 0;
  for (let index = 0; index < stringCount; index += 1) {
    const length = reader.varint();
    stringBytes += length;
    if (length > 100_000 || stringBytes > CAPS.stringBytes) {
      throw new ShareCodecError("String table too large");
    }
    pool[index] = decoder.decode(reader.take(length));
  }

  const poolAt = (index: number) => {
    if (index < 0 || index >= pool.length) {
      throw new ShareCodecError("String reference out of range");
    }
    return pool[index];
  };
  const poolRef = (reference: number) => poolAt(reference - 1);

  const name = poolAt(reader.varint());
  const createdAt = isoFromEpoch(reader.varint());
  const updatedAt = isoFromEpoch(reader.varint());

  const databaseCount = reader.varint();
  if (databaseCount < 1 || databaseCount > CAPS.databases) {
    throw new ShareCodecError("Invalid database count");
  }

  const pendingRefs: PendingRef[] = [];
  let tableCount = 0;
  let columnCount = 0;
  const databases: Database[] = [];

  for (let databasePosition = 0; databasePosition < databaseCount; databasePosition += 1) {
    const engineIndex = reader.varint();
    if (engineIndex >= ENGINE_IDS.length) {
      throw new ShareCodecError("Invalid engine");
    }
    const engine: EngineId = ENGINE_IDS[engineIndex];
    const databaseName = poolAt(reader.varint());

    const tableTotal = reader.varint();
    tableCount += tableTotal;
    if (tableCount > CAPS.tables) {
      throw new ShareCodecError("Too many tables");
    }

    const tables: Table[] = [];
    for (let tablePosition = 0; tablePosition < tableTotal; tablePosition += 1) {
      const tableName = poolAt(reader.varint());
      const x = unzigzag(reader.varint());
      const y = unzigzag(reader.varint());
      const colorRef = reader.varint();
      const flags = reader.byte();
      const description = flags & 2 ? poolRef(reader.varint()) : undefined;

      let uniqueGroups: number[][] | null = null;
      if (flags & 4) {
        const groupCount = reader.varint();
        if (groupCount > CAPS.uniques) {
          throw new ShareCodecError("Too many unique groups");
        }
        uniqueGroups = [];
        for (let groupPosition = 0; groupPosition < groupCount; groupPosition += 1) {
          const size = reader.varint();
          if (size > CAPS.columns) {
            throw new ShareCodecError("Unique group too large");
          }
          const group: number[] = [];
          for (let groupIndex = 0; groupIndex < size; groupIndex += 1) {
            const position = reader.varint() - 1;
            if (position < 0) {
              throw new ShareCodecError("Invalid unique group");
            }
            group.push(position);
          }
          uniqueGroups.push(group);
        }
      }

      const columnTotal = reader.varint();
      const columnBase = columnCount;
      columnCount += columnTotal;
      if (columnCount > CAPS.columns) {
        throw new ShareCodecError("Too many columns");
      }

      const columns: Column[] = [];
      for (let columnPosition = 0; columnPosition < columnTotal; columnPosition += 1) {
        const columnName = poolAt(reader.varint());

        const typeCode = reader.varint();
        const type =
          typeCode % 2 === 0
            ? BUILTIN_TYPES[typeCode / 2]
            : poolAt(Math.floor(typeCode / 2));
        if (type === undefined) {
          throw new ShareCodecError("Invalid column type");
        }

        const kind = reader.byte();
        const keyCode = kind & 7;
        const key =
          keyCode >= 1 && keyCode <= KEY_ORDER.length
            ? KEY_ORDER[keyCode - 1]
            : null;
        const unique = (kind & 8) !== 0;
        const nullable = (kind & 16) !== 0;
        const onDeleteCode = (kind >> 5) & 7;
        const onDelete =
          onDeleteCode >= 1 && onDeleteCode <= ON_DELETE_ORDER.length
            ? ON_DELETE_ORDER[onDeleteCode - 1]
            : undefined;

        const lengthCode = reader.varint();

        const column: Column = {
          id: `col_${columnBase + columnPosition}`,
          name: columnName,
          type,
          key,
          unique,
          nullable,
        };
        if (lengthCode > 0) column.length = lengthCode - 1;
        if (onDelete) column.onDelete = onDelete;

        const refCode = reader.varint();
        if (refCode === 1) {
          const literal = poolAt(reader.varint());
          pendingRefs.push({ column, literal, target: -1 });
        } else if (refCode >= 2) {
          pendingRefs.push({ column, literal: null, target: refCode - 2 });
        }

        const defaultRef = reader.varint();
        if (defaultRef > 0) column.defaultValue = poolRef(defaultRef);
        const commentRef = reader.varint();
        if (commentRef > 0) column.comment = poolRef(commentRef);

        columns.push(column);
      }

      const table: Table = {
        id: `tbl_${tableCount - tableTotal + tablePosition}`,
        name: tableName,
        x,
        y,
        columns,
      };
      if (colorRef > 0) table.color = poolRef(colorRef);
      if (description !== undefined) table.description = description;
      if (flags & 1) table.collapsed = true;
      if (uniqueGroups) {
        table.uniques = uniqueGroups
          .map((group) =>
            group
              .map((position) => columns[position]?.id)
              .filter((id): id is string => typeof id === "string"),
          )
          .filter((group) => group.length > 1);
      }
      tables.push(table);
    }

    databases.push({
      id: `db_${databasePosition}`,
      engine,
      name: databaseName,
      tables,
    });
  }

  for (const ref of pendingRefs) {
    if (ref.literal !== null) {
      ref.column.ref = ref.literal;
    } else if (ref.target >= 0 && ref.target < columnCount) {
      ref.column.ref = `col_${ref.target}`;
    }
  }

  return normalizeDoc({
    version: 2,
    name,
    databases,
    createdAt,
    updatedAt,
  });
}
