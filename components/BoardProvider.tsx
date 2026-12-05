"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import type {
  BoardDoc,
  Column,
  Database,
  EngineId,
  Selection,
  Table,
  ViewState,
} from "@/lib/types";
import {
  autoLayoutDoc,
  convertEngine,
  deleteColumn,
  deleteDatabase,
  deleteTable,
  duplicateTable,
  emptyDoc,
  ensureUniqueTableName,
  findDatabase,
  findTable,
  freshName,
  newColumn,
  newDatabase,
  newTable,
  nextTableSpot,
  normalizeDoc,
  sampleDoc,
  setRelation,
  uid,
} from "@/lib/model";
import { engineOf } from "@/lib/engines";
import {
  loadDocument,
  loadView,
  saveDocument,
  saveView,
} from "@/lib/storage";

const HISTORY_LIMIT = 80;

interface HistoryState {
  doc: BoardDoc;
  past: BoardDoc[];
  future: BoardDoc[];
}

type HistoryAction =
  | { type: "load"; doc: BoardDoc }
  | { type: "commit"; next: BoardDoc }
  | { type: "transient"; next: BoardDoc }
  | { type: "pushPast"; previous: BoardDoc }
  | { type: "undo" }
  | { type: "redo" };

function historyReducer(state: HistoryState, action: HistoryAction): HistoryState {
  switch (action.type) {
    case "load":
      return { doc: action.doc, past: [], future: [] };
    case "commit": {
      if (action.next === state.doc) return state;
      return {
        doc: action.next,
        past: [...state.past, state.doc].slice(-HISTORY_LIMIT),
        future: [],
      };
    }
    case "transient": {
      if (action.next === state.doc) return state;
      return { ...state, doc: action.next };
    }
    case "pushPast": {
      if (action.previous === state.doc) return state;
      return {
        ...state,
        past: [...state.past, action.previous].slice(-HISTORY_LIMIT),
        future: [],
      };
    }
    case "undo": {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      return {
        doc: previous,
        past: state.past.slice(0, -1),
        future: [state.doc, ...state.future].slice(0, HISTORY_LIMIT),
      };
    }
    case "redo": {
      if (state.future.length === 0) return state;
      const [next, ...rest] = state.future;
      return {
        doc: next,
        past: [...state.past, state.doc].slice(-HISTORY_LIMIT),
        future: rest,
      };
    }
    default:
      return state;
  }
}

export interface BoardContextValue {
  doc: BoardDoc;
  ready: boolean;
  view: ViewState;
  selection: Selection;
  linking: string | null;
  toast: { id: number; message: string } | null;
  canUndo: boolean;
  canRedo: boolean;
  fitToken: number;
  setView: (view: ViewState) => void;
  select: (selection: Selection) => void;
  setLinking: (columnId: string | null) => void;
  notify: (message: string) => void;
  beginGesture: () => void;
  endGesture: () => void;
  undo: () => void;
  redo: () => void;
  mutate: (fn: (doc: BoardDoc) => BoardDoc) => void;
  mutateTransient: (fn: (doc: BoardDoc) => BoardDoc) => void;
  resetDoc: (doc: BoardDoc) => void;
  setBoardName: (name: string) => void;
  updateDatabase: (databaseId: string, patch: Partial<Database>) => void;
  updateTable: (tableId: string, patch: Partial<Table>) => void;
  updateColumn: (
    tableId: string,
    columnId: string,
    patch: Partial<Column>,
  ) => void;
  moveTable: (tableId: string, x: number, y: number) => void;
  moveDatabase: (databaseId: string, dx: number, dy: number) => void;
  addDatabase: (engine: EngineId) => string;
  addTable: (databaseId: string, at?: { x: number; y: number }) => string;
  addColumn: (tableId: string) => string;
  removeTable: (tableId: string) => void;
  removeDatabase: (databaseId: string) => void;
  removeColumn: (tableId: string, columnId: string) => void;
  duplicate: (tableId: string) => void;
  link: (sourceColumnId: string, targetColumnId: string | null) => void;
  changeEngine: (databaseId: string, engine: EngineId) => void;
  runAutoLayout: () => void;
  addUniqueGroup: (tableId: string) => void;
  removeUniqueGroup: (tableId: string, index: number) => void;
  toggleUniqueColumn: (tableId: string, groupIndex: number, columnId: string) => void;
  clearBoard: () => void;
  importBoard: (raw: unknown) => boolean;
}

const BoardContext = createContext<BoardContextValue | null>(null);

export function useBoard() {
  const value = useContext(BoardContext);
  if (!value) throw new Error("useBoard must be used inside BoardProvider");
  return value;
}

export function BoardProvider({ children }: { children: React.ReactNode }) {
  const [history, dispatch] = useReducer(historyReducer, {
    doc: sampleDoc(),
    past: [],
    future: [],
  });
  const [ready, setReady] = useState(false);
  const [view, setViewState] = useState<ViewState>({ x: 80, y: 80, z: 1 });
  const [selection, setSelection] = useState<Selection>(null);
  const [linking, setLinkingState] = useState<string | null>(null);
  const [fitToken, setFitToken] = useState(0);
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const toastTimer = useRef<number | null>(null);
  const gestureRef = useRef<BoardDoc | null>(null);
  const docRef = useRef(history.doc);
  docRef.current = history.doc;
  const saveTimer = useRef<number | null>(null);

  useEffect(() => {
    const loaded = loadDocument() ?? sampleDoc();
    dispatch({ type: "load", doc: loaded });
    const storedView = loadView();
    if (storedView) setViewState(storedView);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveDocument(history.doc);
    }, 300);
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, [history.doc, ready]);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => saveView(view), 260);
    return () => window.clearTimeout(timer);
  }, [view, ready]);

  const setView = useCallback((next: ViewState) => {
    setViewState({
      x: next.x,
      y: next.y,
      z: Math.min(2.4, Math.max(0.18, next.z)),
    });
  }, []);

  const notify = useCallback((message: string) => {
    setToast({ id: Date.now(), message });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const select = useCallback((next: Selection) => setSelection(next), []);
  const setLinking = useCallback((columnId: string | null) => {
    setLinkingState(columnId);
    if (columnId) setSelection({ kind: "relation", id: columnId });
  }, []);

  const mutate = useCallback((fn: (doc: BoardDoc) => BoardDoc) => {
    dispatch({ type: "commit", next: fn(docRef.current) });
  }, []);
  const mutateTransient = useCallback((fn: (doc: BoardDoc) => BoardDoc) => {
    dispatch({ type: "transient", next: fn(docRef.current) });
  }, []);

  const beginGesture = useCallback(() => {
    gestureRef.current = docRef.current;
  }, []);
  const endGesture = useCallback(() => {
    const previous = gestureRef.current;
    gestureRef.current = null;
    if (previous) dispatch({ type: "pushPast", previous });
  }, []);

  const undo = useCallback(() => {
    dispatch({ type: "undo" });
    setSelection(null);
    setLinkingState(null);
  }, []);
  const redo = useCallback(() => {
    dispatch({ type: "redo" });
    setSelection(null);
    setLinkingState(null);
  }, []);

  const resetDoc = useCallback((doc: BoardDoc) => {
    dispatch({ type: "load", doc });
    setSelection({ kind: "database", id: doc.databases[0]?.id ?? "" });
    setLinkingState(null);
    setFitToken((token) => token + 1);
  }, []);

  const setBoardName = useCallback(
    (name: string) => {
      mutate((doc) => ({ ...doc, name }));
    },
    [mutate],
  );

  const updateDatabase = useCallback(
    (databaseId: string, patch: Partial<Database>) => {
      mutate((doc) => ({
        ...doc,
        databases: doc.databases.map((database) =>
          database.id === databaseId ? { ...database, ...patch, id: database.id } : database,
        ),
      }));
    },
    [mutate],
  );

  const updateTable = useCallback(
    (tableId: string, patch: Partial<Table>) => {
      mutate((doc) => ({
        ...doc,
        databases: doc.databases.map((database) => ({
          ...database,
          tables: database.tables.map((table) =>
            table.id === tableId ? { ...table, ...patch, id: table.id } : table,
          ),
        })),
      }));
    },
    [mutate],
  );

  const updateColumn = useCallback(
    (tableId: string, columnId: string, patch: Partial<Column>) => {
      mutate((doc) => ({
        ...doc,
        databases: doc.databases.map((database) => ({
          ...database,
          tables: database.tables.map((table) => {
            if (table.id !== tableId) return table;
            return {
              ...table,
              columns: table.columns.map((column) => {
                if (column.id !== columnId) return column;
                const next: Column = { ...column, ...patch, id: column.id };
                if (patch.key !== undefined) {
                  next.nullable = patch.key ? false : next.nullable;
                  if (patch.key === "primary") next.unique = false;
                }
                if (patch.ref === null) next.ref = undefined;
                return next;
              }),
            };
          }),
        })),
      }));
    },
    [mutate],
  );

  const moveTable = useCallback(
    (tableId: string, x: number, y: number) => {
      mutateTransient((doc) => ({
        ...doc,
        databases: doc.databases.map((database) => ({
          ...database,
          tables: database.tables.map((table) =>
            table.id === tableId
              ? { ...table, x: Math.round(x), y: Math.round(y) }
              : table,
          ),
        })),
      }));
    },
    [mutateTransient],
  );

  const moveDatabase = useCallback(
    (databaseId: string, dx: number, dy: number) => {
      mutateTransient((doc) => ({
        ...doc,
        databases: doc.databases.map((database) =>
          database.id === databaseId
            ? {
                ...database,
                tables: database.tables.map((table) => ({
                  ...table,
                  x: Math.round(table.x + dx),
                  y: Math.round(table.y + dy),
                })),
              }
            : database,
        ),
      }));
    },
    [mutateTransient],
  );

  const addDatabase = useCallback(
    (engine: EngineId) => {
      const id = uid("db");
      mutate((doc) => {
        const label = engineOf(engine).label.toLowerCase();
        const name = freshName(
          label,
          doc.databases.map((database) => database.name),
        );
        const right = doc.databases.reduce((max, database) => {
          for (const table of database.tables) {
            max = Math.max(max, table.x + 400);
          }
          return max;
        }, 0);
        const database = newDatabase(engine, name);
        const table = newTable(engine, engineOf(engine).tableLabel, right + 140, 0);
        database.id = id;
        database.tables = [table];
        return { ...doc, databases: [...doc.databases, database] };
      });
      setSelection({ kind: "database", id });
      notify("Database added");
      return id;
    },
    [mutate, notify],
  );

  const addTable = useCallback(
    (databaseId: string, at?: { x: number; y: number }) => {
      const id = uid("tbl");
      mutate((doc) => {
        const database = findDatabase(doc, databaseId);
        if (!database) return doc;
        const spot = at ?? nextTableSpot(database);
        const name = ensureUniqueTableName(
          doc,
          databaseId,
          engineOf(database.engine).tableLabel,
        );
        const table = newTable(database.engine, name, spot.x, spot.y);
        table.id = id;
        return {
          ...doc,
          databases: doc.databases.map((entry) =>
            entry.id === databaseId
              ? { ...entry, tables: [...entry.tables, table] }
              : entry,
          ),
        };
      });
      setSelection({ kind: "table", id });
      notify("Table added");
      return id;
    },
    [mutate, notify],
  );

  const addColumn = useCallback(
    (tableId: string) => {
      const id = uid("col");
      mutate((doc) => {
        const found = findTable(doc, tableId);
        if (!found) return doc;
        const names = found.table.columns.map((column) => column.name);
        const column = newColumn(found.database.engine, {
          name: freshName(engineOf(found.database.engine).columnLabel, names),
          nullable: true,
        });
        column.id = id;
        return {
          ...doc,
          databases: doc.databases.map((database) =>
            database.id === found.database.id
              ? {
                  ...database,
                  tables: database.tables.map((table) =>
                    table.id === tableId
                      ? { ...table, columns: [...table.columns, column] }
                      : table,
                  ),
                }
              : database,
          ),
        };
      });
      return id;
    },
    [mutate],
  );

  const removeTable = useCallback(
    (tableId: string) => {
      mutate((doc) => deleteTable(doc, tableId));
      setSelection(null);
      setLinkingState(null);
      notify("Table deleted");
    },
    [mutate, notify],
  );

  const removeDatabase = useCallback(
    (databaseId: string) => {
      mutate((doc) => deleteDatabase(doc, databaseId));
      setSelection(null);
      setLinkingState(null);
      notify("Database deleted");
    },
    [mutate, notify],
  );

  const removeColumn = useCallback(
    (tableId: string, columnId: string) => {
      mutate((doc) => deleteColumn(doc, columnId));
      if (selection?.kind === "relation" && selection.id === columnId) {
        setSelection(null);
      }
      setLinkingState(null);
    },
    [mutate, notify, selection],
  );

  const duplicate = useCallback(
    (tableId: string) => {
      let createdId = tableId;
      mutate((doc) => {
        const result = duplicateTable(doc, tableId);
        createdId = result.tableId;
        return result.doc;
      });
      setSelection({ kind: "table", id: createdId });
      notify("Table duplicated");
    },
    [mutate, notify],
  );

  const link = useCallback(
    (sourceColumnId: string, targetColumnId: string | null) => {
      mutate((doc) => setRelation(doc, sourceColumnId, targetColumnId));
      setLinkingState(null);
      if (targetColumnId) {
        notify("Relation wired");
      } else {
        notify("Relation removed");
      }
    },
    [mutate, notify],
  );

  const changeEngine = useCallback(
    (databaseId: string, engine: EngineId) => {
      mutate((doc) => convertEngine(doc, databaseId, engine));
      notify(`Switched to ${engineOf(engine).label}`);
    },
    [mutate, notify],
  );

  const runAutoLayout = useCallback(() => {
    mutate((doc) => autoLayoutDoc(doc));
    notify("Board auto-arranged");
  }, [mutate, notify]);

  const addUniqueGroup = useCallback(
    (tableId: string) => {
      mutate((doc) => ({
        ...doc,
        databases: doc.databases.map((database) => ({
          ...database,
          tables: database.tables.map((table) => {
            if (table.id !== tableId) return table;
            const candidates = table.columns
              .filter((column) => column.key === null)
              .slice(0, 2)
              .map((column) => column.id);
            if (candidates.length < 2) return table;
            return {
              ...table,
              uniques: [...(table.uniques ?? []), candidates],
            };
          }),
        })),
      }));
    },
    [mutate],
  );

  const removeUniqueGroup = useCallback(
    (tableId: string, index: number) => {
      mutate((doc) => ({
        ...doc,
        databases: doc.databases.map((database) => ({
          ...database,
          tables: database.tables.map((table) =>
            table.id === tableId
              ? {
                  ...table,
                  uniques: (table.uniques ?? []).filter((_, i) => i !== index),
                }
              : table,
          ),
        })),
      }));
    },
    [mutate],
  );

  const toggleUniqueColumn = useCallback(
    (tableId: string, groupIndex: number, columnId: string) => {
      mutate((doc) => ({
        ...doc,
        databases: doc.databases.map((database) => ({
          ...database,
          tables: database.tables.map((table) => {
            if (table.id !== tableId) return table;
            const groups = [...(table.uniques ?? [])];
            const group = groups[groupIndex] ?? [];
            const next = group.includes(columnId)
              ? group.filter((id) => id !== columnId)
              : [...group, columnId];
            groups[groupIndex] = next;
            return {
              ...table,
              uniques: groups.filter((entry) => entry.length > 0),
            };
          }),
        })),
      }));
    },
    [mutate],
  );

  const clearBoard = useCallback(() => {
    const doc = emptyDoc("Untitled schema");
    dispatch({ type: "load", doc });
    setSelection(null);
    setLinkingState(null);
    setFitToken((token) => token + 1);
    notify("Board cleared");
  }, [notify]);

  const importBoard = useCallback(
    (raw: unknown) => {
      try {
        const doc = normalizeDoc(raw);
        dispatch({ type: "load", doc });
        setSelection(null);
        setLinkingState(null);
        setFitToken((token) => token + 1);
        notify("Board imported");
        return true;
      } catch {
        notify("That file is not a valid board");
        return false;
      }
    },
    [notify],
  );

  const value = useMemo<BoardContextValue>(
    () => ({
      doc: history.doc,
      ready,
      view,
      selection,
      linking,
      toast,
      canUndo: history.past.length > 0,
      canRedo: history.future.length > 0,
      fitToken,
      setView,
      select,
      setLinking,
      notify,
      beginGesture,
      endGesture,
      undo,
      redo,
      mutate,
      mutateTransient,
      resetDoc,
      setBoardName,
      updateDatabase,
      updateTable,
      updateColumn,
      moveTable,
      moveDatabase,
      addDatabase,
      addTable,
      addColumn,
      removeTable,
      removeDatabase,
      removeColumn,
      duplicate,
      link,
      changeEngine,
      runAutoLayout,
      addUniqueGroup,
      removeUniqueGroup,
      toggleUniqueColumn,
      clearBoard,
      importBoard,
    }),
    [
      history.doc,
      history.past.length,
      history.future.length,
      ready,
      view,
      selection,
      linking,
      toast,
      fitToken,
      setView,
      select,
      setLinking,
      notify,
      beginGesture,
      endGesture,
      undo,
      redo,
      mutate,
      mutateTransient,
      resetDoc,
      setBoardName,
      updateDatabase,
      updateTable,
      updateColumn,
      moveTable,
      moveDatabase,
      addDatabase,
      addTable,
      addColumn,
      removeTable,
      removeDatabase,
      removeColumn,
      duplicate,
      link,
      changeEngine,
      runAutoLayout,
      addUniqueGroup,
      removeUniqueGroup,
      toggleUniqueColumn,
      clearBoard,
      importBoard,
    ],
  );

  if (!ready) {
    return (
      <div className="boot-screen">
        <div className="boot-mark">
          <span />
          <span />
          <span />
        </div>
        <div className="boot-copy">
          <strong>Schema Board</strong>
          <span>Loading your workspace…</span>
        </div>
      </div>
    );
  }

  return <BoardContext.Provider value={value}>{children}</BoardContext.Provider>;
}
