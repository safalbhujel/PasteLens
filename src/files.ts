import DOMPurify from "dompurify";
import Dexie, { type Table } from "dexie";
import JSZip from "jszip";
import {
  clamp,
  editOf,
  initialEdit,
  outputSize,
  validateSize,
  type DocumentModel,
  type Edit,
  type Size,
  type Step,
} from "./model";
import { canvas, render } from "./render";
type Stored = {
  id: string;
  name: string;
  blob: Blob;
  steps: Step[];
  cursor: number;
};
class StudioDatabase extends Dexie {
  sessions!: Table<Stored, string>;
  constructor() {
    super("PasteLens");
    this.version(1).stores({ sessions: "id" });
  }
}
export const db = new StudioDatabase();
export function stored(doc: DocumentModel): Stored {
  return {
    id: doc.id,
    name: doc.name,
    blob: doc.blob,
    steps: doc.steps,
    cursor: doc.cursor,
  };
}
export const fileSize = (size: number) =>
  size < 1024
    ? `${size} B`
    : size < 1048576
      ? `${(size / 1024).toFixed(1)} KB`
      : `${(size / 1048576).toFixed(2)} MB`;
export function isImage(name: string, mime: string) {
  return (
    /^image\//i.test(mime) ||
    /\.(png|jpe?g|webp|gif|bmp|svg|avif|ico|tiff?|jxl)$/i.test(name)
  );
}
async function safeSVG(blob: Blob) {
  const xml = new DOMParser().parseFromString(
    await blob.text(),
    "image/svg+xml",
  );
  if (
    xml.documentElement.localName !== "svg" ||
    xml.querySelector("parsererror")
  )
    throw new Error("This SVG is invalid.");
  DOMPurify.sanitize(xml.documentElement, {
    IN_PLACE: true,
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: [
      "style",
      "image",
      "feImage",
      "a",
      "foreignObject",
      "animate",
      "animateMotion",
      "animateTransform",
      "set",
    ],
    FORBID_ATTR: ["style", "xml:base"],
  });
  for (const element of [xml.documentElement, ...xml.querySelectorAll("*")])
    for (const attr of [...element.attributes]) {
      if (
        (/^(?:xlink:)?href$/i.test(attr.name) &&
          !/^#[\w:.-]+$/.test(attr.value)) ||
        (/url\s*\(/i.test(attr.value) &&
          !/^url\(#[\w:.-]+\)$/.test(attr.value.trim()))
      )
        element.removeAttributeNode(attr);
    }
  return new Blob(
    [new XMLSerializer().serializeToString(xml.documentElement)],
    { type: "image/svg+xml" },
  );
}
export async function openImage(
  blob: Blob,
  name: string,
  previous?: Stored,
): Promise<DocumentModel> {
  if (!isImage(name, blob.type))
    throw new Error(
      "Choose a supported image file such as PNG, JPEG, WebP, SVG, GIF or AVIF.",
    );
  if (blob.size > 100 * 1024 * 1024)
    throw new Error("This image exceeds the 100 MB import limit.");
  if (blob.type === "image/svg+xml" || /\.svg$/i.test(name))
    blob = await safeSVG(blob);
  const url = URL.createObjectURL(blob),
    image = new Image();
  let source: HTMLImageElement | ImageBitmap = image;
  let thumbnail = "";
  let size: Size;
  try {
    image.src = url;
    await image.decode();
    size = { width: image.naturalWidth, height: image.naturalHeight };
    validateSize(size);
    if (typeof createImageBitmap === "function") {
      try {
        source = await createImageBitmap(blob);
      } catch {
        /* The decoded HTML image remains available for format fallbacks. */
      }
    }
    const scale = Math.min(1, 160 / Math.max(size.width, size.height));
    const tile = canvas(size.width * scale, size.height * scale);
    tile.getContext("2d")?.drawImage(source, 0, 0, tile.width, tile.height);
    thumbnail = tile.toDataURL("image/webp", 0.8);
  } catch (error) {
    if (error instanceof DOMException)
      throw new Error(
        "This image could not be decoded. Try PNG, JPEG or WebP.",
      );
    throw error;
  } finally {
    URL.revokeObjectURL(url);
  }
  const steps = previous?.steps ?? [
      { label: "Opened image", edit: initialEdit() },
    ],
    cursor = previous?.cursor ?? 0;
  return {
    id: previous?.id ?? crypto.randomUUID(),
    name,
    blob,
    source,
    thumbnail,
    size,
    steps,
    cursor,
    saved: steps[cursor].edit,
  };
}
export async function openUrl(value: string) {
  const url = new URL(value);
  if (
    !["http:", "https:", "data:"].includes(url.protocol) ||
    (url.protocol === "data:" && !url.href.startsWith("data:image/"))
  )
    throw new Error("Enter an HTTP, HTTPS or image data URL.");
  const response = await fetch(url, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok) throw new Error("The server did not return an image.");
  const blob = await response.blob();
  return openImage(
    blob,
    url.protocol === "data:"
      ? "Image from data URL"
      : decodeURIComponent(url.pathname.split("/").at(-1) || "Image from URL"),
  );
}
export const formats: Record<string, string> = {
  "image/png": "PNG",
  "image/jpeg": "JPEG",
  "image/webp": "WebP",
  "image/avif": "AVIF",
};
export const supportedFormats = () =>
  Object.keys(formats).filter((type) =>
    canvas(1, 1)
      .toDataURL(type)
      .startsWith("data:" + type),
  );
export const qualityValue = (quality: number) => clamp(quality / 100, 0.01, 1);
export type ExportOptions = {
  format: string;
  quality: number;
  width: number;
  height: number;
  background: string;
  target: number;
  preserve?: boolean;
};
export const encode = (
  node: HTMLCanvasElement,
  format: string,
  quality: number,
) =>
  new Promise<Blob>((resolve, reject) =>
    node.toBlob(
      (blob) =>
        blob && blob.type === format
          ? resolve(blob)
          : reject(new Error("This browser cannot encode that image format.")),
      format,
      qualityValue(quality),
    ),
  );
export async function exportImage(doc: DocumentModel, options: ExportOptions) {
  validateSize(options);
  const size = outputSize(doc),
    edit = editOf(doc);
  if (
    options.preserve &&
    options.format === doc.blob.type &&
    options.width === doc.size.width &&
    options.height === doc.size.height &&
    !edit.geometry.length &&
    !edit.marks.length &&
    !Object.values(edit.adjustments).some(Boolean) &&
    edit.filter === "Original" &&
    JSON.stringify(edit.frame) === JSON.stringify(initialEdit().frame)
  )
    return doc.blob;
  const rendered = await render(doc);
  const out = canvas(options.width, options.height),
    ctx = out.getContext("2d");
  if (!ctx) throw new Error("Export canvas is unavailable.");
  ctx.imageSmoothingQuality = "high";
  if (options.background !== "transparent" || options.format === "image/jpeg") {
    ctx.fillStyle =
      options.background === "transparent" ? "#ffffff" : options.background;
    ctx.fillRect(0, 0, out.width, out.height);
  }
  ctx.drawImage(
    rendered,
    0,
    0,
    size.width,
    size.height,
    0,
    0,
    out.width,
    out.height,
  );
  let best = await encode(out, options.format, options.quality);
  if (
    options.target > 0 &&
    options.format !== "image/png" &&
    best.size > options.target * 1024
  ) {
    let lo = 1,
      hi = options.quality,
      fit: Blob | undefined;
    for (let i = 0; i < 7 && hi - lo >= 1; i++) {
      const mid = Math.floor((lo + hi) / 2),
        result = await encode(out, options.format, mid);
      if (result.size < best.size) best = result;
      if (result.size <= options.target * 1024) {
        fit = result;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return fit ?? best;
  }
  return best;
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export const cleanName = (name: string) =>
  name
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
    .trim() || "Image";
export const extension = (mime: string) =>
  mime === "image/jpeg" ? "jpg" : mime.split("/")[1];
export async function copyImage(blob: Blob) {
  if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined")
    throw new Error(
      "Image clipboard is unavailable. Download the image instead.",
    );
  await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
}
export const dataURL = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string" ? resolve(reader.result) : reject();
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
export async function saveProject(doc: DocumentModel) {
  const zip = new JSZip();
  zip.file(
    "project.json",
    JSON.stringify({
      version: 1,
      name: doc.name,
      mime: doc.blob.type,
      edit: editOf(doc),
    }),
  );
  zip.file("source", await doc.blob.arrayBuffer());
  return zip.generateAsync({ type: "blob" });
}
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const styleFields = (
  value: unknown,
  keys: string[],
  predicate: (item: unknown) => boolean,
) => record(value) && keys.every((key) => predicate(value[key]));
const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
export function validateProject(
  value: unknown,
): value is { version: 1; name: string; mime: string; edit: Edit } {
  if (
    !record(value) ||
    value.version !== 1 ||
    typeof value.name !== "string" ||
    typeof value.mime !== "string" ||
    !record(value.edit)
  )
    return false;
  const e = value.edit;
  if (
    !Array.isArray(e.geometry) ||
    e.geometry.length > 1000 ||
    !Array.isArray(e.marks) ||
    e.marks.length > 10000 ||
    !record(e.adjustments) ||
    !record(e.frame) ||
    typeof e.filter !== "string" ||
    !finite(e.intensity)
  )
    return false;
  const frame = e.frame;
  if (
    !["padding", "radius", "shadow", "border"].every((key) =>
      finite(frame[key]),
    ) ||
    !["color", "second", "chrome"].every(
      (key) => typeof frame[key] === "string",
    ) ||
    typeof frame.gradient !== "boolean"
  )
    return false;
  return (
    Object.values(e.adjustments).every(finite) &&
    e.geometry.every(
      (g) =>
        record(g) &&
        record(g.size) &&
        finite(g.size.width) &&
        finite(g.size.height) &&
        Array.isArray(g.matrix) &&
        g.matrix.length === 6 &&
        g.matrix.every(finite),
    ) &&
    e.marks.every(
      (m) =>
        record(m) &&
        typeof m.id === "string" &&
        typeof m.kind === "string" &&
        Array.isArray(m.points) &&
        m.points.length > 0 &&
        m.points.every((p) => record(p) && finite(p.x) && finite(p.y)) &&
        styleFields(
          m.style,
          ["color", "fill", "font", "weight", "align", "background"],
          (value) => typeof value === "string",
        ) &&
        styleFields(
          m.style,
          ["width", "opacity", "fontSize", "intensity"],
          finite,
        ) &&
        (!m.asset ||
          (typeof m.asset === "string" &&
            /^data:image\/(png|jpeg|webp);base64,/.test(m.asset))) &&
        (!m.matrix ||
          (Array.isArray(m.matrix) &&
            m.matrix.length === 6 &&
            m.matrix.every(finite))),
    )
  );
}
export async function openProject(blob: Blob) {
  if (blob.size > 120 * 1024 * 1024)
    throw new Error("This project is too large.");
  try {
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const meta = zip.file("project.json"),
      source = zip.file("source");
    if (!meta || !source) throw new Error();
    const raw: unknown = JSON.parse(await meta.async("string"));
    if (!validateProject(raw)) throw new Error();
    const asset = new Blob([await source.async("arraybuffer")], {
      type: raw.mime,
    });
    const doc = await openImage(asset, raw.name, {
      id: crypto.randomUUID(),
      name: raw.name,
      blob: asset,
      steps: [{ label: "Opened project", edit: raw.edit }],
      cursor: 0,
    });
    validateSize(outputSize(doc));
    for (const op of raw.edit.geometry) validateSize(op.size);
    return doc;
  } catch {
    throw new Error(
      "This PasteLens project is damaged or uses an unsupported version.",
    );
  }
}
export async function writeSession(docs: DocumentModel[]) {
  await db.transaction("rw", db.sessions, async () => {
    await db.sessions.clear();
    await db.sessions.bulkPut(docs.map(stored));
  });
}
export async function readSession() {
  const items = await db.sessions.toArray();
  const results = await Promise.allSettled(
    items.map((item) => openImage(item.blob, item.name, item)),
  );
  return results.flatMap((item) =>
    item.status === "fulfilled" ? [item.value] : [],
  );
}
