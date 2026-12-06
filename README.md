# Schema Board

A local-first visual database designer: sketch tables, wire foreign keys across columns, and export the schema in several dialects. Built with Next.js 16, React 19, and Tailwind CSS 4, with a complete dark interface.

Everything runs in the browser. Boards are saved to `localStorage`; nothing is uploaded.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

```bash
npm run typecheck   # TypeScript, no emit
npm run build       # production build
npm start           # serve the production build
```

## Features

- **Five engines** — PostgreSQL, MySQL, MongoDB, Cassandra, and DynamoDB, each with its own column types, keys, and relation rules.
- **Multi-database boards** — every database gets its own framed canvas; multiple engines can live side by side.
- **Relations** — link any column to another column in the same database. Dotted orthogonal connectors, crow's-foot / one markers that reflect real cardinality (`1:1`, `1:N`, `N:1`), delete/update actions, and a clickable `FK` badge on every referencing column.
- **Schema checks** — duplicate names, missing primary keys, unresolved or cross-database references, and invalid defaults are reported inline.
- **Editing** — add, rename, retype, reorder, and delete columns; double-click a table title to rename it; collapse tables; mark keys, unique columns, composite unique groups, descriptions, and tints.
- **Inline editing** — single-click a column name to open it in the inspector, or double-click it to rename in place; click a type to change it. `Tab` moves from the name field to the type picker, and a newly added column focuses its name immediately. New columns start without optional flags.
- **Panel focus** — selecting anything opens the inspector; clicking empty canvas or pressing `Escape` dismisses it.
- **Clear board** — the toolbar Clear action removes every table and database after a second confirming click.
- **Canvas** — pan, zoom, fit-to-board, drag tables, drag whole database frames, and auto-arrange one or all databases.
- **History** — undo/redo (80 steps), including drags.
- **Command palette** — search tables, databases, and actions; jump to an off-screen object and it is panned into view.
- **Exports** — PostgreSQL DDL, MySQL DDL, `mongosh` setup, CQL, AWS CLI DynamoDB commands, Mermaid ER, and portable JSON.
- **Import/export** — download a board as JSON, or drop/choose a JSON file to restore one.
- **Persistence** — document and camera are saved automatically; reload returns to the same board.

## Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl/Cmd + K` | Command palette |
| `Ctrl/Cmd + Z` | Undo |
| `Ctrl/Cmd + Shift + Z`, `Ctrl/Cmd + Y` | Redo |
| `Ctrl/Cmd + D` | Duplicate selected table |
| `Delete` / `Backspace` | Delete selected table, or remove selected relation |
| `Esc` | Clear selection, cancel linking |
| `?` | Shortcut help |
| Drag empty canvas | Pan |
| Wheel | Pan vertically |
| `Ctrl/Cmd` + wheel | Zoom at pointer |
| Double-click empty canvas | Add a table |

## Project layout

```
app/                 Next.js app shell and global dark theme
components/
  BoardApp.tsx       layout, keyboard shortcuts, empty state
  BoardProvider.tsx  document state, history, persistence, CRUD actions
  Canvas.tsx         pan/zoom, fit, frames, drag, viewport reveal
  TableCard.tsx      table rendering and column affordances
  RelationLayer.tsx  SVG connectors and crow's-foot markers
  Sidebar.tsx        board, database, table, column, relation inspectors
  Toolbar.tsx        top bar, import, inspector toggle
  CommandPalette.tsx search and action launcher
  ExportDialog.tsx   export preview and download
  HelpDialog.tsx     shortcut reference
lib/
  types.ts           board, database, table, column, relation types
  engines.ts         engine metadata, type catalogs, type kinds
  model.ts           CRUD, validation, sample board, auto-layout
  geometry.ts        orthogonal relation routing
  ddl.ts             all export generators
  storage.ts         localStorage, downloads, clipboard
```

## Storage

| Key | Contents |
| --- | --- |
| `dbboard.document.v2` | Board document (databases, tables, columns, relations) |
| `dbboard.view.v2` | Canvas camera (`x`, `y`, `z`) |

Clearing site data resets the board to the bundled five-table commerce demo the next time it loads.
