# FreeDB

[中文说明](README.zh-CN.md)

[Open FreeDB](https://semisquare.github.io/FreeDB/)

FreeDB is a static browser workspace for SQLite and Turso. It has no application server, account system or telemetry. Settings stay local unless you explicitly share views. The current interface is in Chinese.

## Run

Use Node 22 and pnpm 9.15.9. Run `pnpm install --frozen-lockfile`, then `pnpm dev`. On first visit, connect to Turso or create or import a SQLite database. Use `pnpm build` and `pnpm preview` for the production build. With Edge installed, run `node scripts/check.mjs` in a second terminal against the default preview URL. Set `BROWSER=chrome` or `BASE_URL` as needed.

Only `dist/` is needed on a trusted HTTPS static host. GitHub Actions checks the build and publishes `dist/` to GitHub Pages from `main`. Pull requests run checks only. Never commit credentials, data exports, or private files, including in `public/`. The service worker stores only the versioned application files, including SQLite WebAssembly. Reopen online after clearing offline assets before relying on offline access.

Pages projects under `semisquare.github.io` share a browser origin. For sensitive databases, use a dedicated trusted origin. Enter credentials only in the running application, never in the repository or build settings.

The production app checks for updates on launch, reconnect and return to the foreground. You can also check in Settings. Navigation prefers the network and falls back to the installed shell offline. Open tabs only reload on request; the previous release stays cached for lazy-loaded modules. Run `node scripts/updates.mjs` after building to test upgrade and offline behavior.

## Data and permissions

### v0.3.4 · Mobile choices

- In Add Record or Edit Record, use the native dropdown for a single choice or check boxes for multiple choices. To add and select a new option, enter its name and tap +. Tap Save Record to write the changes.
- In edit mode, tap a choice cell to edit it directly. For multiple choices, tap Done to apply or close the panel to cancel.

### v0.3.1 · Sheets

- New rows stay in memory until submitted with Ctrl+Enter or the check mark. Enter and Tab stage the current cell. Submit before reloading or changing connections. Existing cells still save on blur. Multi-row paste still writes a batch.
- Date cells and forms share a calendar, shortcuts and per-view date defaults and display formats. Drag view tabs to reorder (long press on touch); resize the right edge or double-click it to reset. Use the wheel, arrows or list to reach hidden views.
- Toggle summaries between Sort and Fields. Click a cell below the header to set its operation or ∑ to switch between all matches, the whole table, the current page and checked rows. Hiding the row preserves settings and stops summary queries.
- Run `node scripts/drafts.mjs` against the preview server to check inserts, date handling and view tabs.

### v0.3.0 · Analytics

- Add read-only computed columns under Fields → Formula fields. Reference physical columns with `{name}`; use double quotes for text. Arithmetic, comparisons, `IF`, `ABS`, `ROUND`, `COALESCE`, `YEAR`, `MONTH`, and `DAY` run in the database. Division by zero returns NULL. Sort, filter, chart or summarize these columns across pages. New views inherit a copy of the formulas. Legacy local arithmetic columns remain available.
- `ROLLUP("Lines","order_id",{id},"quantity")` sums related values in this database. Add `"status","done"` as the last two arguments to match a specific value. Index large related tables and review references after schema changes.
- Dashboard dates apply even to full-table panels. Week, month and year presets end today. Use ISO dates. Cartesian charts and summary tables can display multiple independently filtered series. An expression such as `(A-B)/A` displays only the calculated result. Letters refer to the panel's metrics in order.
- KPI cards support number formats, units, targets, conditional colors and comparisons. Select a global range and a cross-page scope. Year-over-year shifts a year back. Period-over-period shifts calendar weeks, months or years for those presets, otherwise an equal number of days. Previous period always takes the immediately preceding equal number of days. Other filters still apply.
- v0.3.2: use the sidebar menu next to a table or connected database to upload, download or merge settings. Database scope includes unopened tables, favorites, table order and optionally open tabs. Upload from the configured device, then download on other devices. Automatic sync is opt-in per connection. Resolve conflicts manually; the latest local backup is available under sync settings. Run `node scripts/sync.mjs` against the preview server to test.
- Writes create `_freedb_views_v1`. Shared settings can contain filters, formulas and external links. Records and credentials are excluded. Only sync trusted databases. SQLite writes stay in the browser copy. Renaming or deleting tables leaves old shared copies. Manage views still offers JSON import and export.

Run `node scripts/analytics.mjs` for SQLite query checks and `node scripts/dashboard.mjs` against the preview server for end-to-end analytics checks.

### Editing and views

Open tabs and the selected table are saved independently per connection. Right-click a tab or use the overflow menu to close one, others, or all tabs for the current database.

Quick creation adds a hidden `_id` primary key and two editable columns. Advanced settings allow custom schemas. Review structural changes before executing; back up first, especially when foreign keys may cascade. Turso requires appropriate write privileges.

- SQLite files up to 50 MiB are imported as copies. Download the updated copy from the connection menu. Local writes serialize the database, so use smaller files on mobile.
- Turso uses the database URL and a database token over HTTPS. Edits require a detected primary key.
- Start with read-only credentials. Preview mode is a UI safeguard. After connecting, the browser stores the token encrypted with a non-extractable AES-GCM key in IndexedDB. Older password-protected credentials migrate on successful unlock. You can replace or forget the token in connection settings. Automatic access applies to everyone using that browser profile, including same-origin scripts. Use a trusted origin and a private device.
- Single-select menus show colored tags. Use field settings to edit the palette and order. Sort and filter rules can be reordered per view; later sort keys break ties. Run `node scripts/views.mjs` against the preview server to check these interactions.
- Connections, view settings (including filters), and local databases live in this browser profile. Clearing site data or browser eviction can erase them. FreeDB's cache button preserves them. Cloud results are paged and not written to the application database. CSV exports, board lanes and drag-fill operate on the current page. Charts aggregate all matching records, with a configurable group limit. Card cover URLs are requested only if you configure a cover field.
- Use the view bar for custom sheets, cards, boards and dashboards. Drag the green handle to fill, or drag the move icon to move (Ctrl to copy). Undo/redo is limited to in-memory updates of existing records. Inserts and deletes reset it.

Run `node scripts/interaction.mjs` for additional spreadsheet and dashboard checks. Browser checks use disposable SQLite data and mock provider responses. Validate provider permissions and browser compatibility with non-production databases before editing live data.
