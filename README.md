# FreeDB

[中文说明](README.zh-CN.md)

FreeDB is a static browser workspace for SQLite and Turso. It has no application server, account system, telemetry or configuration sync. The current interface is in Chinese.

## Run

Use Node 22 and pnpm 9.15.9. Run `pnpm install --frozen-lockfile`, then `pnpm dev`. The first visit creates a sample SQLite database in this browser. Use `pnpm build` and `pnpm preview` for the production build. With Edge installed, run `node scripts/check.mjs` in a second terminal against the default preview URL. Set `BROWSER=chrome` or `BASE_URL` as needed.

Only `dist/` is needed on a trusted HTTPS static host. The repository's CI builds the app without publishing it. The service worker stores only the versioned application files, including SQLite WebAssembly. Reopen online after clearing offline assets before relying on offline access.

## Data and permissions

Open tabs and the selected table are saved independently per connection. Right-click a tab or use the overflow menu to close one, others, or all tabs for the current database.

Quick creation adds a hidden `_id` primary key and two editable columns. Advanced settings allow custom schemas. Review structural changes before executing; back up first, especially when foreign keys may cascade. Turso requires appropriate write privileges.

- SQLite files up to 50 MiB are imported as copies. Download the updated copy from the connection menu. Local writes serialize the database, so use smaller files on mobile.
- Turso uses the database URL and a database token over HTTPS. Edits require a detected primary key.
- Start with read-only credentials. Preview mode is a UI safeguard. Use trusted origins and least privilege. Secrets stay in memory until reload unless you enter a local passphrase for encrypted storage. The browser sends credentials directly to the provider. Same-origin scripts can access unlocked data.
- Connections, view settings (including filters), and local databases live in this browser profile. Clearing site data or browser eviction can erase them. FreeDB's cache button preserves them. Cloud results are paged and not written to the application database. CSV exports, board lanes and drag-fill operate on the current page. Charts aggregate all matching records, with a configurable group limit. Card cover URLs are requested only if you configure a cover field.
- Use the view bar for custom sheets, cards, boards and dashboards. Drag the green handle to fill, or drag the move icon to move (Ctrl to copy). Undo/redo is limited to in-memory updates of existing records. Inserts and deletes reset it.

Run `node scripts/interaction.mjs` for additional spreadsheet and dashboard checks. Browser checks use disposable SQLite data and mock provider responses. Validate provider permissions and browser compatibility with non-production databases before editing live data.
