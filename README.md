# PasteLens

PasteLens is a local-first clipboard image studio. Paste, drop, or open an image to inspect it, edit it, and export the full-resolution result.

## Run and verify

Use Node.js 22.12+ or a current LTS release.

```sh
npm install
npm run dev
npm run test
npm run build
npx playwright install chromium
npm run test:e2e
npm run preview
```

The browser suite launches a production preview and checks clipboard import and output, drag and drop, zoom and pan, editing and history, document switching, exported image pixels, project files, mobile layout, and offline recovery. Set `PLAYWRIGHT_CHANNEL=chrome` or `msedge` to use an already installed browser.

## Deploy

Run `npm run build` and publish the contents of `dist/`. Set the build command to `npm run build` and the publish directory to `dist` on Netlify or Vercel. On GitHub Pages, upload `dist` as the Pages artifact. On InfinityFree, upload its contents to the site's document root. The app uses relative asset URLs for project subpaths.

HTTPS or localhost is required for service workers and clipboard APIs. After the service worker caches the app, the editor and bundled sample are available offline. When the browser offers PWA installation, an install action appears in Settings. [Vite static deployment guide](https://vite.dev/guide/static-deploy.html)

## Keyboard shortcuts

Use Command in place of Ctrl on macOS. Search the built-in guide with `?` or open the command palette with Ctrl+K.

| Shortcut                        | Action                                              |
| ------------------------------- | --------------------------------------------------- |
| Ctrl+V / Ctrl+O                 | Paste or open an image                              |
| Ctrl+S / Ctrl+Shift+S           | Export an image or save an editable project         |
| Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y  | Undo or redo                                        |
| Ctrl+Shift+C                    | Copy the rendered image                             |
| Ctrl+D / Ctrl+A                 | Duplicate selected layers or select editable layers |
| Ctrl+G / Ctrl+Shift+G           | Group or ungroup selected layers                    |
| Ctrl+Page Up / Ctrl+Page Down   | Switch documents                                    |
| + / − / 0 / 1                   | Zoom in, zoom out, fit, or view at actual size      |
| Space+drag / middle-button drag | Pan                                                 |
| H / C / R                       | Move, crop, or transform                            |
| B / T / I / E                   | Brush, text, eyedropper, or eraser                  |
| Delete / Esc                    | Delete selected layers or cancel                    |
| Arrow keys / Shift+arrow        | Move selected layers by 1 or 10 pixels              |
| F                               | Fullscreen                                          |

## Browser behavior and limits

- Paste and clipboard permissions vary by browser. Use the system paste gesture or file picker when the clipboard button is unavailable. HTTP image URLs require cross-origin access from the host. Data URLs work locally.
- Export offers PNG and the formats the browser can encode, including JPEG, WebP, and AVIF where available. Target sizes are approximate. The editor imports browser-decodable formats, rasterizes sanitized SVGs, and edits the first frame of animated files.
- Solid redaction replaces pixels in a flattened image export. A `.pastelens` project is a ZIP containing `project.json` and the source asset. It preserves the original image, including information covered by redaction. Re-encoded exports strip source metadata. The export dialog can retain the source file for eligible unedited images.
- Session recovery is opt-in. It stores open images and edit history in IndexedDB on this device. Private mode disables persistence and clears the recovery list. The recent-closed list is limited to eight documents in the current session.
- The browser suite covers Chromium desktop and mobile-sized layouts. System-level PWA installation is browser-controlled. Safari and Firefox require independent validation for their clipboard dialogs and touch behavior.
- The current editor provides affine transforms, a basic layer tree, system-font text, resolution and quality controls, gradient framing, collage grids, and batch ZIP output. Drag-corner perspective correction, arbitrary editable collage layouts, image/tiled watermark presets, advanced layer alignment and distribution, live RGB histograms, per-job batch retry, and local OCR or background-removal models are outside the current implementation. Layer selection uses Fabric.js handles on a Canvas-rendered composition. Embedded metadata inspection covers common EXIF markers and color profile presence, with fuller metadata support left open.

## Assets

The original PasteLens logo and empty-state illustration are SVG. The offline sample, `public/alpine-lake.webp`, was created with built-in ImageGen. The prompt requested a photorealistic Dolomites lake with a limestone peak, teal reflections, two wooden rowboats, and quiet early morning light.
