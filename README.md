<div align="center">
  <a href="https://pastelens.vercel.app/">
    <img src="./design/readme-banner.svg" width="880" alt="PasteLens, clipboard image studio">
  </a>

  <h1>PasteLens</h1>
  <p><strong>Paste. Zoom. Edit.</strong></p>
  <p>A local-first image studio for screenshots, reference images, and quick edits.</p>
  <p>
    <a href="https://pastelens.vercel.app/"><strong>Open the live editor</strong></a>
    · <a href="#use-pastelens">How to use it</a>
    · <a href="./TECH_STACK.md">Tech stack</a>
  </p>
</div>

## Use PasteLens

1. **Start a document.** Choose **New blank page** to draw on a whiteboard, or paste a screenshot with <kbd>Ctrl</kbd> + <kbd>V</kbd> or <kbd>⌘</kbd> + <kbd>V</kbd>. You can also drop a file, use **Open**, enter an image URL, or try the sample image.
2. **Inspect and edit.** Scroll to zoom around the pointer. Crop, rotate, resize, adjust colors, or add text, shapes, and redactions as layers. Use **Compare** and **History** to review edits.
3. **Copy, export, or keep editing later.** Copy the rendered image, download it at the resolution and quality you choose, or save an editable `.pastelens` project.

| If you want to… | Use… |
| --- | --- |
| Read a detail in a screenshot | Cursor-centered zoom, the pixel grid, rulers, or the eyedropper |
| Start another whiteboard | **File → New blank page** or the page icon beside the document tabs. Each page opens in a separate tab with the brush ready. |
| Write and edit text | Choose **Text** and click to type on the canvas. Click outside to finish. Click a label with **Text** or double-click it with **Move** to edit it again. |
| Move text | Drag a label with **Text** or **Move**. While typing, drag the blue handle or the edge of the box. |
| Draw and add shapes | Choose an ink color in the Inspector. Draw with **Brush**. With **Shapes** or **Arrow**, click for a default size or drag to set the size. Hold Shift to keep equal proportions or snap a line to 45° increments. |
| Clear a whiteboard | **Edit → Restore original** returns the page to its original size and clears all edits. **Undo** brings them back. |
| Show or hide the toolbar | The button to the left of the document tabs |
| Resize the desktop panels | Drag the toolbar’s right edge or the Inspector’s left edge. A wider toolbar fits more columns of tools. |
| Prepare an image for sharing | Crop, resize, annotation, redaction, and image export |
| Work through several images | Independent tabs, the thumbnail strip, batch conversion, or stitch and collage |
| Clear an image from the workspace | Select its tab or thumbnail and press **Backspace**, use the trash button, or choose **Edit → Remove image from workspace** |
| Reopen an image you just removed | **File → Recent documents** |

## Keyboard shortcuts

Use <kbd>⌘</kbd> in place of <kbd>Ctrl</kbd> on macOS.

| Shortcut | Action |
| --- | --- |
| Ctrl+V / Ctrl+O | Paste or open an image |
| Ctrl+S / Ctrl+Shift+S | Export an image or save an editable project |
| Ctrl+Shift+C | Copy the rendered image |
| Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y | Undo or redo |
| Ctrl+D / Ctrl+A | Duplicate selected layers or select editable layers |
| Ctrl+G / Ctrl+Shift+G | Group or ungroup selected layers |
| Ctrl+Page Up / Ctrl+Page Down | Switch documents |
| Backspace | Remove the image when its tab or thumbnail is focused, or from the viewport in Move mode when no layer is selected |
| Backspace / Delete | Delete selected editable layers |
| + / − / 0 / 1 | Zoom in, zoom out, fit, or view at actual size |
| Space + drag / middle-button drag | Pan |
| H / C / R | Move, crop, or transform |
| B / T / I / E | Brush, text, eyedropper, or eraser |
| Enter | Edit selected text in the viewport, or start a new line while typing |
| Ctrl+Enter / Esc | Finish or cancel an on-canvas text edit |
| Arrow keys / Shift + arrow | Move selected layers by 1 or 10 pixels |
| ← / → on a panel divider | Move the toolbar or Inspector divider left or right |
| Home / End on a panel divider | Set the panel to its minimum or maximum width |
| Esc / F | Cancel or toggle fullscreen |
| ? / Ctrl+K | Open keyboard shortcuts or the command palette |

## How it runs

**React + TypeScript** power the editor. **Canvas 2D**, **Fabric.js**, and a **Web Worker** handle image rendering, layer transforms, and pixel adjustments. **Zustand** manages workspace state and history. **Dexie** stores optional session recovery in IndexedDB, and **Vite PWA** caches the editor for offline use after the first visit.

The [tech stack guide](./TECH_STACK.md) maps each technology to the source files and follows an image from clipboard import through editing and export.

## Browser and project behavior

- Editing and export run in the browser. Remote image URLs require cross-origin permission from the host. Clipboard access and offline installation require HTTPS or localhost and depend on browser permissions.
- PNG, JPEG, WebP, and AVIF export are available according to browser encoding support. GIF editing uses the first frame. Imported SVGs are sanitized and rasterized for editing.
- Solid redaction replaces pixels in a flattened image export. Editable `.pastelens` files retain the source image and current edits, including source pixels underneath redactions.
- Session recovery is opt-in and uses this device’s IndexedDB. Private mode disables persistence and clears the recovery list. The recent-closed list holds up to eight documents in the current session.
