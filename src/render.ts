import { adjustPixels } from "./pixels";
import {
  dimensions,
  editOf,
  identity,
  outputSize,
  validateSize,
  type DocumentModel,
  type Edit,
  type Mark,
  type Point,
} from "./model";
export function canvas(width: number, height: number) {
  const node = document.createElement("canvas");
  node.width = Math.max(1, Math.round(width));
  node.height = Math.max(1, Math.round(height));
  return node;
}
const context = (node: HTMLCanvasElement) => {
  const ctx = node.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is unavailable.");
  return ctx;
};
function pointBounds(mark: Mark) {
  const xs = mark.points.map((p) => p.x),
    ys = mark.points.map((p) => p.y);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return {
    x,
    y,
    width: Math.max(1, Math.max(...xs) - x),
    height: Math.max(1, Math.max(...ys) - y),
  };
}
export const textFont = (style: Mark["style"]) =>
  `${style.italic ? "italic " : ""}${style.weight} ${style.fontSize}px "${style.font}"`;
let textMeasure: CanvasRenderingContext2D | undefined;
export function markBounds(mark: Mark, minWidth = 1) {
  const box = pointBounds(mark);
  if (mark.kind !== "text") return box;
  // A click can place text before its content is known. Select the visible
  // lines while preserving the original box as the alignment anchor.
  const ctx = (textMeasure ??= context(canvas(1, 1)));
  ctx.font = textFont(mark.style);
  ctx.textBaseline = "top";
  const lines = (mark.text ?? "").split("\n");
  const width = lines.reduce(
    (max, line) => Math.max(max, ctx.measureText(line).width),
    minWidth,
  );
  const { align, fontSize } = mark.style;
  // A CSS line centers the font box. Canvas "top" instead uses the top of the em square.
  const { fontBoundingBoxAscent: above, fontBoundingBoxDescent: below } =
    ctx.measureText("M");
  const lineHeight = fontSize * 1.2;
  const leading = (lineHeight - above - below) / 2;
  const anchor = align === "center" ? 0.5 : align === "right" ? 1 : 0;
  return {
    x: box.x + (box.width - width) * anchor,
    y: box.y - above - leading,
    width,
    height: lines.length * lineHeight,
  };
}
const images = new Map<string, Promise<HTMLImageElement>>();
async function asset(src: string) {
  let pending = images.get(src);
  if (!pending) {
    const image = new Image();
    image.src = src;
    pending = image.decode().then(() => image);
    images.set(src, pending);
    if (images.size > 12) {
      const first = images.keys().next().value;
      if (first) images.delete(first);
    }
  }
  return pending;
}
export function trace(ctx: CanvasRenderingContext2D, points: Point[]) {
  ctx.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
}
export async function drawMark(
  ctx: CanvasRenderingContext2D,
  mark: Mark,
  content: HTMLCanvasElement,
  ratio: number,
) {
  if (mark.hidden || !mark.points.length) return;
  const style = mark.style,
    bounds = pointBounds(mark),
    { x, y, width: w, height: h } = bounds;
  const start = mark.points[0],
    end = mark.points.at(-1) ?? start;
  ctx.save();
  for (const clip of mark.clips ?? []) {
    const prior = ctx.getTransform();
    ctx.transform(...clip.matrix);
    ctx.beginPath();
    const { width, height } = clip.size;
    if (clip.circle)
      ctx.ellipse(
        width / 2,
        height / 2,
        width / 2,
        height / 2,
        0,
        0,
        Math.PI * 2,
      );
    else if (clip.radius) ctx.roundRect(0, 0, width, height, clip.radius);
    else ctx.rect(0, 0, width, height);
    ctx.clip();
    ctx.setTransform(prior);
  }
  ctx.transform(...(mark.matrix ?? identity));
  ctx.strokeStyle = style.color;
  ctx.fillStyle = style.fill;
  ctx.lineWidth = style.width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalAlpha = style.opacity / 100;
  if (style.dashed) ctx.setLineDash([style.width * 3, style.width * 2]);
  ctx.beginPath();
  switch (mark.kind) {
    case "image":
      if (mark.asset) ctx.drawImage(await asset(mark.asset), x, y, w, h);
      break;
    case "brush":
    case "highlighter":
    case "pencil":
    case "marker":
      trace(
        ctx,
        mark.points.length > 1
          ? mark.points
          : [start, { x: start.x + 0.01, y: start.y }],
      );
      ctx.stroke();
      break;
    case "text":
    case "number": {
      ctx.font = textFont(style);
      ctx.textAlign = style.align;
      ctx.textBaseline = "top";
      const lines = (mark.text ?? "").split("\n");
      lines.forEach((line, i) => {
        const ty = y + i * style.fontSize * 1.2,
          tw = ctx.measureText(line).width;
        const tx =
          style.align === "center"
            ? x + w / 2
            : style.align === "right"
              ? x + w
              : x;
        const left =
          style.align === "center"
            ? tx - tw / 2
            : style.align === "right"
              ? tx - tw
              : tx;
        if (style.background !== "transparent") {
          ctx.fillStyle = style.background;
          ctx.fillRect(left - 3, ty - 2, tw + 6, style.fontSize * 1.2);
        }
        ctx.fillStyle = style.color;
        ctx.fillText(line, tx, ty);
        if (style.underline)
          ctx.fillRect(
            left,
            ty + style.fontSize,
            tw,
            Math.max(1, style.fontSize / 18),
          );
      });
      break;
    }
    case "blur":
    case "pixelate":
    case "mosaic":
    case "redact": {
      if (mark.text === "circle")
        ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      else if (mark.text === "freehand") {
        trace(ctx, mark.points);
        ctx.closePath();
      } else ctx.rect(x, y, w, h);
      if (mark.kind === "redact") {
        ctx.globalAlpha = 1;
        ctx.fillStyle = style.color;
        ctx.fill();
        break;
      }
      ctx.clip();
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const snapshot = canvas(content.width, content.height);
      const sctx = context(snapshot);
      if (mark.kind === "blur" && "filter" in sctx) {
        sctx.filter = `blur(${Math.max(1, style.intensity) * ratio}px)`;
        sctx.drawImage(content, 0, 0);
      } else {
        const size = Math.max(2, style.intensity * ratio);
        const small = canvas(content.width / size, content.height / size);
        context(small).drawImage(content, 0, 0, small.width, small.height);
        sctx.imageSmoothingEnabled =
          mark.kind === "mosaic" || mark.kind === "blur";
        sctx.drawImage(small, 0, 0, content.width, content.height);
      }
      ctx.drawImage(
        snapshot,
        0,
        0,
        content.width / ratio,
        content.height / ratio,
      );
      break;
    }
    case "ellipse":
    case "circle":
      ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      paint();
      break;
    case "rect":
    case "bubble":
    case "rounded":
      ctx.roundRect(
        x,
        y,
        w,
        h,
        mark.kind === "rect" ? 0 : Math.min(w, h) * 0.18,
      );
      paint();
      if (mark.kind === "bubble") {
        ctx.beginPath();
        trace(ctx, [
          { x: x + w * 0.25, y: y + h },
          { x: x + w * 0.18, y: y + h + h * 0.18 },
          { x: x + w * 0.48, y: y + h },
        ]);
        ctx.stroke();
      }
      break;
    case "triangle":
    case "polygon": {
      const sides = mark.kind === "triangle" ? 3 : 6;
      const points = Array.from({ length: sides }, (_, i) => ({
        x:
          x +
          w / 2 +
          (Math.cos((i * Math.PI * 2) / sides - Math.PI / 2) * w) / 2,
        y:
          y +
          h / 2 +
          (Math.sin((i * Math.PI * 2) / sides - Math.PI / 2) * h) / 2,
      }));
      trace(ctx, points);
      ctx.closePath();
      paint();
      break;
    }
    case "check":
      trace(ctx, [
        { x, y: y + h * 0.55 },
        { x: x + w * 0.38, y: y + h },
        { x: x + w, y },
      ]);
      ctx.stroke();
      break;
    case "cross":
      trace(ctx, [
        { x, y },
        { x: x + w, y: y + h },
      ]);
      trace(ctx, [
        { x: x + w, y },
        { x, y: y + h },
      ]);
      ctx.stroke();
      break;
    default:
      trace(ctx, [start, end]);
      ctx.stroke();
      if (mark.kind === "arrow" || mark.kind === "double arrow")
        arrow(start, end);
      if (mark.kind === "double arrow") arrow(end, start);
  }
  ctx.restore();
  function paint() {
    if (style.fill !== "transparent") ctx.fill();
    ctx.stroke();
  }
  function arrow(a: Point, b: Point) {
    const angle = Math.atan2(b.y - a.y, b.x - a.x),
      length = Math.min(
        Math.hypot(b.x - a.x, b.y - a.y) * 0.45,
        style.width * 4 + 7,
      );
    ctx.setLineDash([]);
    ctx.beginPath();
    trace(ctx, [
      {
        x: b.x - length * Math.cos(angle - 0.55),
        y: b.y - length * Math.sin(angle - 0.55),
      },
      b,
      {
        x: b.x - length * Math.cos(angle + 0.55),
        y: b.y - length * Math.sin(angle + 0.55),
      },
    ]);
    ctx.stroke();
  }
}
async function processImage(image: ImageData, edit: Edit) {
  if (image.width * image.height < 200_000 || typeof Worker === "undefined")
    return adjustPixels(image, edit.adjustments, edit.filter, edit.intensity);
  try {
    return await new Promise<ImageData>((resolve, reject) => {
      const worker = new Worker(new URL("./pixel.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = (e: MessageEvent<ImageData>) => {
        worker.terminate();
        resolve(e.data);
      };
      worker.onerror = (e) => {
        e.preventDefault();
        worker.terminate();
        reject(e);
      };
      try {
        worker.postMessage({
          image,
          values: edit.adjustments,
          filter: edit.filter,
          intensity: edit.intensity,
        });
      } catch (error) {
        worker.terminate();
        reject(error);
      }
    });
  } catch {
    return adjustPixels(image, edit.adjustments, edit.filter, edit.intensity);
  }
}
export async function render(
  doc: DocumentModel,
  edit = editOf(doc),
  max = Infinity,
) {
  const size = outputSize(doc, edit);
  validateSize(size);
  const largest = Math.max(
    size.width,
    size.height,
    doc.size.width,
    doc.size.height,
    ...edit.geometry.flatMap((g) => [g.size.width, g.size.height]),
  );
  const ratio = Math.min(1, max / largest);
  let { width, height } = doc.size;
  let layer: CanvasImageSource = doc.source;
  for (const op of edit.geometry) {
    validateSize(op.size);
    const next = canvas(op.size.width * ratio, op.size.height * ratio),
      ctx = context(next);
    ctx.scale(next.width / op.size.width, next.height / op.size.height);
    if (op.quality) ctx.imageSmoothingQuality = op.quality;
    if (op.circle || op.radius) {
      ctx.beginPath();
      if (op.circle)
        ctx.ellipse(
          op.size.width / 2,
          op.size.height / 2,
          op.size.width / 2,
          op.size.height / 2,
          0,
          0,
          Math.PI * 2,
        );
      else ctx.roundRect(0, 0, op.size.width, op.size.height, op.radius ?? 0);
      ctx.clip();
    }
    if (op.fill) {
      ctx.fillStyle = op.fill;
      ctx.fillRect(0, 0, op.size.width, op.size.height);
    }
    ctx.transform(...op.matrix);
    ctx.drawImage(layer, 0, 0, width, height);
    layer = next;
    ({ width, height } = op.size);
  }
  const work = canvas(width * ratio, height * ratio),
    ctx = context(work);
  ctx.drawImage(layer, 0, 0, work.width, work.height);
  if (
    Object.values(edit.adjustments).some(Boolean) ||
    edit.filter !== "Original"
  ) {
    const data = ctx.getImageData(0, 0, work.width, work.height);
    ctx.putImageData(await processImage(data, edit), 0, 0);
  }
  ctx.scale(work.width / width, work.height / height);
  for (const mark of edit.marks)
    await drawMark(ctx, mark, work, work.width / width);
  const { frame } = edit;
  if (
    !frame.padding &&
    !frame.radius &&
    !frame.shadow &&
    !frame.border &&
    frame.chrome === "none"
  )
    return work;
  const out = canvas(size.width * ratio, size.height * ratio),
    outCtx = context(out);
  outCtx.scale(out.width / size.width, out.height / size.height);
  if (frame.padding || frame.chrome !== "none") {
    const fill = frame.gradient
      ? outCtx.createLinearGradient(0, 0, size.width, size.height)
      : frame.color;
    if (typeof fill !== "string") {
      fill.addColorStop(0, frame.color);
      fill.addColorStop(1, frame.second);
    }
    outCtx.fillStyle = fill;
    outCtx.fillRect(0, 0, size.width, size.height);
  }
  const y = frame.padding + (frame.chrome === "none" ? 0 : 30);
  outCtx.beginPath();
  outCtx.roundRect(
    frame.padding,
    frame.padding,
    width,
    height + y - frame.padding,
    frame.radius,
  );
  if (frame.shadow || frame.chrome !== "none") {
    outCtx.shadowColor = "#0007";
    outCtx.shadowBlur = frame.shadow * ratio;
    outCtx.shadowOffsetY = (frame.shadow * ratio) / 3;
    outCtx.fillStyle = frame.chrome === "none" ? "#ffffff" : "#24242c";
    outCtx.fill();
    outCtx.shadowColor = "transparent";
  }
  if (frame.border) {
    outCtx.lineWidth = frame.border;
    outCtx.strokeStyle = frame.second;
    outCtx.stroke();
  }
  outCtx.clip();
  if (frame.chrome !== "none") {
    outCtx.fillStyle = "#282933";
    outCtx.fillRect(frame.padding, frame.padding, width, 30);
    for (let i = 0; i < 3; i++) {
      outCtx.fillStyle = ["#f78b89", "#e8bd72", "#7acf9f"][i];
      outCtx.beginPath();
      outCtx.arc(frame.padding + 13 + i * 12, frame.padding + 15, 3.5, 0, 7);
      outCtx.fill();
    }
  }
  outCtx.drawImage(work, frame.padding, y, width, height);
  return out;
}
export function contentBounds(node: HTMLCanvasElement) {
  const { width, height } = node,
    { data } = context(node).getImageData(0, 0, width, height);
  let minX = width,
    minY = height,
    maxX = -1,
    maxY = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3]) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
  return maxX < 0
    ? { x: 0, y: 0, width, height }
    : { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}
export function transparent(doc: DocumentModel) {
  return render(doc, {
    ...editOf(doc),
    frame: {
      padding: 0,
      radius: 0,
      color: "#ffffff",
      second: "#ffffff",
      gradient: false,
      border: 0,
      shadow: 0,
      chrome: "none",
    },
  }).then(contentBounds);
}
export function currentSize(doc: DocumentModel) {
  return dimensions(doc);
}
