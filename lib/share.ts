import type { BoardDoc, Database, Table } from "./types";
import { freshName, normalizeDoc, TABLE_WIDTH, uid } from "./model";
import { decodeBoardBinary, encodeBoardBinary } from "./shareCodec";

/**
 * Share links carry the whole board in the URL fragment, so nothing is ever
 * stored on a server. The board is packed into a compact binary form (see
 * shareCodec.ts), gzipped when that makes it smaller, and base64url encoded:
 *
 *   https://app.example/share#b=v2.g.AQAK...
 *
 * `v1` links (gzipped JSON) from earlier builds still decode. The fragment is
 * never sent to the server, which keeps shared boards as private as the link.
 */

const VERSION = "v2";
const LEGACY_VERSION = "v1";
const MAX_PAYLOAD_CHARS = 160_000;
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_DATABASES = 60;
const MAX_TABLES = 1_200;
const MAX_COLUMNS = 12_000;

export class ShareLinkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ShareLinkError";
  }
}

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlToBytes(value: string) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const padding = padded.length % 4 === 0 ? "" : "=".repeat(4 - (padded.length % 4));
  let binary: string;
  try {
    binary = atob(padded + padding);
  } catch {
    throw new ShareLinkError("This share link is not valid.");
  }
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

async function gzip(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === "undefined") return null;
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(
      new CompressionStream("gzip"),
    );
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new ShareLinkError("This browser cannot open compressed share links.");
  }
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(
      new DecompressionStream("gzip"),
    );
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    throw new ShareLinkError("This share link is damaged or incomplete.");
  }
}

/** Encode a board into the code that follows `#b=` in a share link. */
export async function encodeShare(doc: BoardDoc): Promise<string> {
  const raw = encodeBoardBinary(doc);
  const packed = await gzip(raw);
  const useGzip = packed !== null && packed.length < raw.length;
  const payload = useGzip ? packed : raw;
  return `${VERSION}.${useGzip ? "g" : "r"}.${bytesToBase64Url(payload)}`;
}

function decodeLegacyJson(bytes: Uint8Array): BoardDoc {
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new ShareLinkError("This share link is damaged or incomplete.");
  }

  if (!raw || typeof raw !== "object") {
    throw new ShareLinkError("This share link does not contain a board.");
  }
  const source = raw as Record<string, unknown>;
  if (source.version !== 2) {
    throw new ShareLinkError("This share link uses an unsupported board version.");
  }
  if (!Array.isArray(source.databases) || source.databases.length === 0) {
    throw new ShareLinkError("This share link does not contain a board.");
  }

  let tables = 0;
  let columns = 0;
  for (const database of source.databases) {
    if (!database || typeof database !== "object") {
      throw new ShareLinkError("This share link is damaged or incomplete.");
    }
    const entry = database as Record<string, unknown>;
    const tableList = Array.isArray(entry.tables) ? entry.tables : [];
    tables += tableList.length;
    for (const table of tableList) {
      if (!table || typeof table !== "object") {
        throw new ShareLinkError("This share link is damaged or incomplete.");
      }
      const list = (table as Record<string, unknown>).columns;
      columns += Array.isArray(list) ? list.length : 0;
    }
  }
  if (
    source.databases.length > MAX_DATABASES ||
    tables > MAX_TABLES ||
    columns > MAX_COLUMNS
  ) {
    throw new ShareLinkError("This shared board is too large to open.");
  }

  return normalizeDoc(source);
}

/** Decode the `#b=` code from a share link back into a validated board. */
export async function decodeShare(code: string): Promise<BoardDoc> {
  if (!code) throw new ShareLinkError("This link does not contain a board.");
  if (code.length > MAX_PAYLOAD_CHARS) {
    throw new ShareLinkError("This share link is too large to open.");
  }

  const [version, mode, ...rest] = code.split(".");
  if (
    (version !== VERSION && version !== LEGACY_VERSION) ||
    (mode !== "g" && mode !== "r") ||
    rest.length === 0
  ) {
    throw new ShareLinkError("This share link uses an unsupported format.");
  }

  const packed = base64UrlToBytes(rest.join("."));
  const bytes = mode === "g" ? await gunzip(packed) : packed;
  if (bytes.length > MAX_BYTES) {
    throw new ShareLinkError("This shared board is too large to open.");
  }

  if (version === LEGACY_VERSION) return decodeLegacyJson(bytes);

  try {
    return decodeBoardBinary(bytes);
  } catch {
    throw new ShareLinkError("This share link is damaged or incomplete.");
  }
}

/** Read the code out of a location hash such as `#b=v2.g...`. */
export function readShareHash(hash: string): string | null {
  const value = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!value) return null;
  if (value.startsWith("b=")) return value.slice(2);
  return value;
}

/** Build the full share URL for a board. Call from the browser only. */
export async function buildShareLink(doc: BoardDoc): Promise<string> {
  const code = await encodeShare(doc);
  const origin =
    typeof window !== "undefined" && window.location.origin
      ? window.location.origin
      : "";
  return `${origin}/share#b=${code}`;
}

/** Keep a single database from a board for "share this database" links. */
export function shareSubset(doc: BoardDoc, databaseId: string): BoardDoc {
  const database = doc.databases.find((entry) => entry.id === databaseId);
  if (!database) return doc;
  return {
    version: 2,
    name: `${doc.name} — ${database.name}`,
    databases: [database],
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function remapTable(
  table: Table,
  idMap: Map<string, string>,
  dx: number,
): Table {
  const columns = table.columns.map((column) => ({
    ...column,
    id: idMap.get(column.id) ?? uid("col"),
    ref: column.ref ? idMap.get(column.ref) : undefined,
  }));
  const uniques = table.uniques
    ?.map((group) =>
      group
        .map((id) => idMap.get(id))
        .filter((id): id is string => typeof id === "string"),
    )
    .filter((group) => group.length > 1);
  return {
    ...table,
    id: idMap.get(table.id) ?? uid("tbl"),
    x: Math.round(table.x + dx),
    y: Math.round(table.y),
    columns,
    uniques,
  };
}

/**
 * Add a shared board to the current one without touching the existing data.
 * Every identifier is regenerated so relations and unique groups keep working,
 * and the incoming databases are placed to the right of the current layout.
 */
export function mergeSharedDoc(base: BoardDoc, shared: BoardDoc): BoardDoc {
  const idMap = new Map<string, string>();
  for (const database of shared.databases) {
    idMap.set(database.id, uid("db"));
    for (const table of database.tables) {
      idMap.set(table.id, uid("tbl"));
      for (const column of table.columns) idMap.set(column.id, uid("col"));
    }
  }

  const baseTables = base.databases.flatMap((database) => database.tables);
  const sharedTables = shared.databases.flatMap((database) => database.tables);
  const baseRight = baseTables.length
    ? Math.max(...baseTables.map((table) => table.x + TABLE_WIDTH))
    : 0;
  const sharedLeft = sharedTables.length
    ? Math.min(...sharedTables.map((table) => table.x))
    : 0;
  const dx = baseTables.length ? baseRight + 180 - sharedLeft : 0;

  const names = base.databases.map((database) => database.name);
  const databases: Database[] = shared.databases.map((database) => {
    const name = freshName(database.name, names);
    names.push(name);
    return {
      id: idMap.get(database.id) ?? uid("db"),
      engine: database.engine,
      name,
      tables: database.tables.map((table) => remapTable(table, idMap, dx)),
    };
  });

  return {
    ...base,
    version: 2,
    databases: [...base.databases, ...databases],
    updatedAt: new Date().toISOString(),
  };
}

/** Short human-readable description of what a shared board contains. */
export function shareStats(doc: BoardDoc) {
  const tables = doc.databases.reduce(
    (total, database) => total + database.tables.length,
    0,
  );
  const columns = doc.databases.reduce(
    (total, database) =>
      total +
      database.tables.reduce((sum, table) => sum + table.columns.length, 0),
    0,
  );
  const refs = doc.databases.reduce(
    (total, database) =>
      total +
      database.tables.reduce(
        (sum, table) =>
          sum + table.columns.filter((column) => Boolean(column.ref)).length,
        0,
      ),
    0,
  );
  return { tables, columns, refs };
}
