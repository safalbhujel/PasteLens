# PasteLens tech stack

PasteLens is a static, browser-based image editor. The browser decodes images, renders edits, and builds exports. A service worker caches the app shell so the editor can open offline after the first visit.

| Responsibility | Technology | Where to look |
| --- | --- | --- |
| Editor interface | React, TypeScript, Tailwind CSS v4, and CSS custom properties | [App](./src/App.tsx), [Inspector](./src/Inspector.tsx), [styles](./src/styles.css) |
| Menus, dialogs, icons, and feedback | Radix UI, Lucide, Sonner, and React Hotkeys Hook | [UI components](./src/ui.tsx), [dialogs](./src/Dialogs.tsx), [app shell](./src/App.tsx) |
| Workspace and edit history | Zustand holds the open documents, preferences, and per-document history cursor | [Document model and store](./src/model.ts) |
| Canvas and layer transforms | Canvas 2D renders the composition. Fabric.js provides handles for transforming selected layers | [Viewport](./src/Viewport.tsx), [renderer](./src/render.ts) |
| Pixel operations | A Web Worker processes larger adjustment and filter jobs, with a synchronous path for small images and fallback | [Pixel worker](./src/pixel.worker.ts), [filters and color utilities](./src/pixels.ts) |
| Import, export, and project archives | Clipboard and Canvas APIs handle browser I/O. DOMPurify sanitizes imported SVGs. JSZip packages editable projects and batch exports | [File handling](./src/files.ts), [export and batch dialogs](./src/Dialogs.tsx) |
| Local recovery | Dexie wraps IndexedDB for optional session recovery. Local storage holds preferences and presets | [Session storage](./src/files.ts), [preferences](./src/model.ts), [presets](./src/Inspector.tsx) |
| Build, offline install, and verification | Vite and Vite PWA produce the static build and service worker. Vitest and Playwright exercise the editor | [Vite config](./vite.config.ts), [Playwright config](./playwright.config.ts), [tests](./tests/) |

## From clipboard to export

1. **Import.** Paste, drop, or open a file. PasteLens decodes it into a browser image source, makes a thumbnail, and opens a document with its own history.
2. **Edit.** Crop and resize operations, color settings, layers, and framing become edit steps. Undo and redo move through those steps while preserving the source image.
3. **Preview.** The viewport renders the composition for the current view. Pan and zoom change what you see on screen. Export uses the document’s output dimensions.
4. **Deliver.** Raster export renders and encodes the edited image at the requested dimensions. A `.pastelens` archive includes the original source and current editable state so the document can be reopened for editing.

[Project README](./README.md) · [Live editor](https://pastelens.vercel.app/)
