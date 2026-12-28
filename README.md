# Chukki

**Try it live: [chukki.krishnarajirkal.workers.dev](https://chukki.krishnarajirkal.workers.dev)**

A browser whiteboard for sketching, arranging shapes and drawing with another person. Built with React, TypeScript, HTML Canvas and WebSockets. Hosted on Cloudflare Workers.

## Run locally

Use Node.js 22.21 or newer and npm. From the folder containing `package-lock.json`, run these commands.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. The dev server runs the editor and the real room code in Cloudflare's local runtime. No Cloudflare account is needed. Fonts and icons ship with the app.

## Try it in a minute

1. Choose **Open example** on a blank board. Every label, arrow and box is editable.
2. Press **V** and drag a box around a card and its labels. Move the selection near another card to see the alignment guides. Hold **Alt** to move freely.
3. Undo the move, then reload. The drawing, name, pan position and zoom return.
4. Choose **Share → Start live room**. Open the link in a second tab and edit a label. Both tabs update. Choose **Leave** to return to your personal board.
5. Choose **Export** to download a PNG or SVG of the complete drawing, including shapes outside the viewport. Selection handles and grid dots stay out of the image.

## Controls

| Action | Shortcut or gesture |
| --- | --- |
| Select or move | **V**, then click or drag a shape |
| Select multiple | Shift-click to add or remove shapes, drag an enclosing box, or use Ctrl/Cmd+A |
| Resize | Drag a rectangle corner or line endpoint |
| Pencil, line, rectangle, text | **P**, **L**, **R**, **T** |
| Edit existing text | Click the label with **V**. Enter starts a new line. Click outside or press Ctrl/Cmd+Enter to finish |
| Pan | **H**, Space + drag, middle mouse drag or scroll |
| Zoom | Ctrl/Cmd + scroll at the pointer or use the zoom buttons |
| Fit the drawing | **F** or the board name menu |
| Snap | Open **Snap** to toggle the 20-unit grid and shape alignment separately. Freehand strokes stay free |
| Change colour or width | Pick a drawing tool or select shapes to open the style bar |
| Delete selection | Delete or Backspace |
| Undo and redo | Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z. Ctrl/Cmd+Y also redoes |
| Cancel | Escape |
| Rename or clear | Open the board name menu. Clearing requires confirmation and can be undone |

## How it works

- **Rendering** — The editor stores plain shape data with stable IDs. RoughJS uses a stable seed for lines and rectangles. Perfect Freehand builds pencil outlines. The canvas renderer and SVG exporter share the same paths.
- **Interaction** — Pointer events track each gesture. The renderer previews the move and commits one edit on release. Hit testing starts at the topmost shape. Snapping compares the moving box with other edges and centres using a six-screen-pixel threshold.
- **History** — Each edit records the changes needed to undo it, including the stacking order of deleted shapes. The last 100 actions are available during the session. Text editing uses the browser’s native undo.
- **Saving** — One personal board lives in this browser’s local storage under `chukki.board.v1`. Closing a tab flushes pending changes. Clearing site data removes the board. Export images before clearing storage or switching devices. Open a live room for concurrent editing.
- **Collaboration** — A room starts with a copy of the personal board. The server orders encrypted edits and confirms them to the sender. It stores one encrypted board and the edits made after it. When that list gets long, an editor's browser replaces it with a fresh encrypted board. Different shapes merge independently. For the same shape, the last edit received wins. Remote edits invalidate conflicting undo entries. Pan, zoom and selection stay private. A dropped connection retries by itself and resends unconfirmed edits. The undo list restarts after a reconnect, because others may have edited meanwhile.

## Deploy to Cloudflare

One Worker serves the site and the rooms from the same address. Each room is a Durable Object, which holds one encrypted board and its connections. The setup lives in [cloudflare.config.ts](cloudflare.config.ts).

```sh
npx cf auth login
npm run deploy
```

The command builds the app, uploads it and prints the public URL. It works on the Workers Free plan. When a free daily limit is reached, live rooms stop until midnight UTC and visitors see a message with the restart time in their own time zone. Solo drawing keeps working. The rate limits slow abuse down, but an attacker with many IP addresses can still use up a day's limit.

## Privacy and security

- Personal boards stay in the browser. Starting a room sends an encrypted copy of the whole board to Cloudflare.
- Each room has two links. The edit link lets people draw and erase. The view-only link lets them watch, and the server refuses their edits. There are no accounts, so give the edit link only to people you trust.
- The view-only ID is a one-way SHA-256 hash of the edit ID, so viewers cannot work out the edit link.
- Starting a room needs a secret key that stays out of the links, so an expired link cannot be used to open a new room.
- The room ID sits after the `#` in the link, so it is not sent when the page loads. It is part of the WebSocket address, so request logging is switched off in the config.
- A room is deleted about 30 minutes after the last person leaves.
- Rooms are end-to-end encrypted with AES-256-GCM. The secret is the last part of both links, after the `#`, and the app never sends it to the server. The server can still see IP addresses, room IDs, message sizes, times and how many people are connected. Visitors also have to trust the app code that the site serves.
- Visitor IP addresses are used only for rate limits. A room keeps one while its visitor is connected. An IPv6 /64 block counts as one visitor.
- The server enforces view-only links, size limits and rate limits, and accepts browser connections only from its own site. It cannot read edits, so each browser validates them and skips any that break the rules.
- Limits: 20 editors and 20 viewers per room, about 5 new rooms and 600 edits per visitor per minute, 4 MiB per board, 10,000 shapes, bursts of 300 messages per person, and about 30 new connections per visitor per minute.
- [Security headers](public/_headers) block outside scripts and stop other sites from embedding the app.

## Verification

| Command | What it checks |
| --- | --- |
| `npm test` | Node tests for geometry, gestures, history, saved data, paths, SVG output and real WebSocket clients against the local Cloudflare runtime |
| `npm run lint` | ESLint and React Hooks rules |
| `npm run test:e2e` | Type-check the Playwright suite and run 19 Chromium tests against the local dev server |
| `npm run test:preview` | Build the site and test saving, exporting, sharing and the security policy in Chromium |
| `npm run build` | TypeScript checks and a production build |
| `npm run preview` | Local preview of the latest build |
| `npm run bench` | Repeated pencil path preparation with and without caching |

### Browser tests

After `npm ci`, run `npx playwright install chromium --only-shell` once. Leave ports 5187 and 4187 free. Playwright starts and stops Vite for you. Run `npm run test:e2e`, then `npm run test:preview`. Open the most recent report with `npx playwright show-report`. A failed test includes a screenshot and a trace. The next run replaces the report.

The [browser tests](e2e) check drawing pixels, group undo, text shortcuts, pan, zoom, persistence, snapping, the example, touch emulation and downloaded files. Room tests cover two browser sessions, a dropped connection and an expired link. The [production check](e2e-preview/production.spec.ts) runs the build that gets deployed. The [GitHub Actions workflow](.github/workflows/quality.yml) runs on pull requests and pushes to main.

For the browser export check, run `npm run dev` and open [the export test](http://localhost:5173/tests/export.html) on the dev server. Adjust the host and port to match Vite. The page decodes a real PNG and SVG, checks their dimensions and looks for visible drawing pixels.

## Rendering benchmark

The original renderer rebuilt pencil outlines and parsed a new `Path2D` on every redraw. Chukki now caches both using weak references. Editing a stroke creates a new object, so the next draw builds a fresh path. The renderer skips offscreen shapes and schedules drawing with `requestAnimationFrame`.

The benchmark uses 1,000 unchanged strokes with 48 points each. It warms both paths and reports the median of 11 passes. One local run on Node.js 25.2.1 measured **122.363 ms** to rebuild the paths and **0.084 ms** to reuse them. This measures JavaScript path preparation only. It excludes canvas painting, React updates and network time. Results vary by machine.

## Code map

| Location | Responsibility |
| --- | --- |
| [App.tsx](src/App.tsx) | Board session, editor and controls |
| [Components](src/components) | Toolbar, style controls, board menus and dialogs |
| [useCanvas](src/hooks/useCanvas.ts) | Pointer and keyboard interaction |
| [useHistory](src/hooks/useHistory.ts) | Undo, redo, persistence and room synchronisation |
| [Geometry](src/utils/geometry.ts) and [snapping](src/utils/snapping.ts) | Hit testing, transforms and alignment |
| [Rendering](src/utils/renderBoard.ts) and [export](src/utils/exportBoard.ts) | Visible drawing and image generation |
| [Encryption](src/utils/encryption.ts) and [room links](src/utils/roomLink.ts) | Encrypting room data, edit IDs and view-only IDs |
| [Worker](worker/index.ts) | Request checks and routing to rooms |
| [Room](worker/room.ts) | WebSocket connections, stored boards and room lifecycle |

## Project background

Chukki began with Redhwan Nacef’s drawing-app lessons. The original drawing and manipulation code followed that series. This version extends it with multi-selection, snapping, persistent boards, shared rooms, cached rendering, export and automated tests.

[Video playlist](https://www.youtube.com/playlist?list=PLSxgVLtIB0IFmQGuVMSE_wDHPW5rq4Ik7) · [Tutorial companion source](https://github.com/redhwannacef/youtube-tutorials/tree/main/excalidraw-tutorial)