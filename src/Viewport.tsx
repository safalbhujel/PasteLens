import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointer,
} from "react";
import type { Canvas as FabricInstance } from "fabric";
import {
  clamp,
  dimensions,
  identity,
  outputSize,
  transformPoint,
  multiply,
  zoomAt,
  type Box,
  type DocumentModel,
  type Edit,
  type Mark,
  type Point,
  type Settings,
  type Size,
} from "./model";
import { drawMark, markBounds, render } from "./render";
import { TextEditor } from "./TextEditor";

export type View = { zoom: number; x: number; y: number; fit: boolean };
export type Compare = "off" | "split" | "side" | "stack" | "original";
export const initialView: View = { zoom: 1, x: 0, y: 0, fit: true };
export type ViewApi = {
  fit: (mode?: "width" | "height" | "actual") => void;
  zoom: (value: number) => void;
};
type Props = {
  doc: DocumentModel;
  edit: Edit;
  settings: Settings;
  tool: string;
  view: View;
  setView: (view: View) => void;
  api: (api: ViewApi) => void;
  crop: Box | null;
  setCrop: (box: Box) => void;
  ratio: number;
  cropShape: string;
  drawing: (start: Point) => Mark;
  editingText?: Mark;
  editText: (mark: Mark) => void;
  finishText: (cancel?: boolean) => void;
  add: (mark: Mark) => void;
  select: (id: string, add?: boolean) => void;
  selected: string[];
  move: (id: string, matrix: Mark["matrix"]) => void;
  erase: (id: string) => void;
  inspect: (point: Point, sample: boolean) => void;
  compare: Compare;
  split: number;
  divider: (value: number) => void;
  cancel: () => void;
  fail: (message: string) => void;
};
type Drag = {
  kind: "pan" | "crop" | "draw" | "move" | "guide" | "split";
  start: Point;
  points: Point[];
  view: View;
  box?: Box;
  handle?: string;
  mark?: Mark;
};
const drawingTools = [
  "brush",
  "highlighter",
  "text",
  "shapes",
  "arrow",
  "censor",
];
const canPreview = (mark: Mark) =>
  !["blur", "pixelate", "mosaic", "image"].includes(mark.kind);

function shapePoints(
  kind: string,
  start: Point,
  end: Point,
  zoom: number,
  image: Size,
  constrain: boolean,
): Point[] {
  const line = ["line", "arrow", "double arrow"].includes(kind);
  const dx = end.x - start.x,
    dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  if (length * zoom < 3) {
    const w = Math.min(96 / zoom, image.width * 0.6);
    const h = line
      ? 0
      : Math.min(w * (kind === "circle" ? 1 : 0.7), image.height * 0.6);
    const width = kind === "circle" ? h : w;
    const x = clamp(start.x - width / 2, 0, image.width - width);
    const y = clamp(start.y - h / 2, 0, image.height - h);
    return [
      { x, y },
      { x: x + width, y: y + h },
    ];
  }
  if (constrain && line) {
    const step = Math.PI / 4;
    const angle = Math.round(Math.atan2(dy, dx) / step) * step;
    return [
      start,
      {
        x: start.x + Math.cos(angle) * length,
        y: start.y + Math.sin(angle) * length,
      },
    ];
  }
  if (constrain || kind === "circle") {
    const edge = Math.max(Math.abs(dx), Math.abs(dy));
    return [
      start,
      {
        x: start.x + edge * Math.sign(dx || 1),
        y: start.y + edge * Math.sign(dy || 1),
      },
    ];
  }
  return [start, end];
}

export function Viewport(p: Props) {
  const stage = useRef<HTMLDivElement>(null),
    back = useRef<HTMLCanvasElement>(null),
    overlay = useRef<HTMLCanvasElement>(null),
    fabricNode = useRef<HTMLCanvasElement>(null),
    mini = useRef<HTMLCanvasElement>(null);
  const latest = useRef(p);
  latest.current = p;
  const [area, setArea] = useState({ width: 0, height: 0 }),
    [busy, setBusy] = useState(false);
  const [guide, setGuide] = useState<{ axis: "x" | "y"; value: number } | null>(
    null,
  );
  const preview = useRef<HTMLCanvasElement | null>(null),
    spaces = useRef(false),
    drag = useRef<Drag | null>(null),
    marks = useRef<Mark | null>(null),
    pointers = useRef(new Map<number, Point>()),
    pinch = useRef<{ gap: number; center: Point; view: View } | null>(null);
  const [moving, setMoving] = useState(false),
    [overText, setOverText] = useState(false),
    [movingId, setMovingId] = useState<string>();
  const liftedId = p.editingText?.id ?? movingId;
  const lifted = liftedId && p.edit.marks.find((m) => m.id === liftedId);
  const selected = p.edit.marks.find(
    (mark) => p.selected.includes(mark.id) && !mark.hidden && !mark.locked,
  );
  const size = outputSize(p.doc, p.edit),
    image = dimensions(p.doc, p.edit);
  const offset = {
    x: p.edit.frame.padding,
    y: p.edit.frame.padding + (p.edit.frame.chrome === "none" ? 0 : 30),
  };
  const fitWidth = p.compare === "side" ? area.width / 2 - 38 : area.width - 86;
  const fitHeight =
    p.compare === "stack" ? area.height / 2 - 53 : area.height - 120;
  const zoom = p.view.fit
    ? clamp(
        Math.min(fitWidth / size.width, fitHeight / size.height, 1),
        0.05,
        32,
      )
    : p.view.zoom;
  const center = {
    x: area.width / 2 + p.view.x,
    y: area.height / 2 + p.view.y,
  };
  const origin = {
    x: center.x - (size.width * zoom) / 2,
    y: center.y - (size.height * zoom) / 2,
  };
  const imageOrigin = {
    x: origin.x + offset.x * zoom,
    y: origin.y + offset.y * zoom,
  };
  const live = useRef({ area, zoom, center, origin, offset, size });
  live.current = { area, zoom, center, origin, offset, size };
  const request = useRef(0);
  const api: ViewApi = {
    fit: (mode) => {
      const { area, size } = live.current;
      latest.current.setView({
        x: 0,
        y: 0,
        fit: !mode,
        zoom:
          mode === "width"
            ? clamp((area.width - 60) / size.width, 0.05, 32)
            : mode === "height"
              ? clamp((area.height - 80) / size.height, 0.05, 32)
              : 1,
      });
    },
    zoom: (value) => zoomTo(value),
  };
  useEffect(() => {
    p.api(api);
  }, [p.doc.id, zoom, area.width, area.height]);
  useLayoutEffect(() => {
    if (!stage.current) return;
    const ro = new ResizeObserver(([entry]) => {
      setArea({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      });
    });
    ro.observe(stage.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "Escape" && drag.current) {
        cancelGesture();
        return;
      }
      if (
        e.code === "Space" &&
        !(
          e.target instanceof HTMLElement &&
          e.target.closest(
            "input,textarea,select,[contenteditable],button,dialog",
          )
        )
      ) {
        e.preventDefault();
        spaces.current = true;
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") spaces.current = false;
    };
    const reset = () => {
      spaces.current = false;
      if (drag.current || pinch.current) cancelGesture();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", reset);
    };
  }, []);
  useEffect(() => {
    let valid = true;
    const timer = window.setTimeout(() => {
      if (valid) setBusy(true);
    }, 220);
    // Render the backdrop once per gesture. The active layer moves independently.
    const edit = lifted
      ? { ...p.edit, marks: p.edit.marks.filter((m) => m !== lifted) }
      : p.edit;
    render(p.doc, edit, Math.min(4096, Math.max(1250, 1400 * zoom)))
      .then((result) => {
        if (valid) {
          preview.current = result;
          if (!drag.current) marks.current = null;
          schedule(true);
        }
      })
      .catch(() => {
        if (valid)
          latest.current.fail("The edited image could not be rendered.");
      })
      .finally(() => {
        clearTimeout(timer);
        if (valid) setBusy(false);
      });
    return () => {
      valid = false;
      clearTimeout(timer);
    };
  }, [p.doc.id, p.edit, lifted, zoom >= 1.5]);
  function at(screen: Point): Point {
    const { origin, zoom, offset } = live.current;
    return {
      x: (screen.x - origin.x) / zoom - offset.x,
      y: (screen.y - origin.y) / zoom - offset.y,
    };
  }
  function zoomTo(value: number, screen?: Point) {
    const { area, zoom } = live.current,
      view = latest.current.view;
    const next = clamp(value, 0.05, 32);
    const pivot = screen
      ? { x: screen.x - area.width / 2, y: screen.y - area.height / 2 }
      : { x: 0, y: 0 };
    latest.current.setView({
      ...zoomAt(view, pivot, zoom, next),
      zoom: next,
      fit: false,
    });
  }
  function local(e: { clientX: number; clientY: number }): Point {
    const box = stage.current?.getBoundingClientRect();
    return { x: e.clientX - (box?.left ?? 0), y: e.clientY - (box?.top ?? 0) };
  }
  useEffect(() => {
    const node = stage.current;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const { view, settings, setView } = latest.current,
        { zoom } = live.current;
      if (settings.wheel === "pan" && !e.ctrlKey)
        setView({
          ...view,
          zoom,
          fit: false,
          x: view.x - e.deltaX,
          y: view.y - e.deltaY,
        });
      else
        zoomTo(
          zoom * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.038 : 0.002)),
          local(e),
        );
    };
    node?.addEventListener("wheel", wheel, { passive: false });
    return () => node?.removeEventListener("wheel", wheel);
  }, []);
  const repaintBackground = useRef(false);
  const latestPaint = useRef(paint);
  latestPaint.current = paint;
  function schedule(background = false) {
    if (background) repaintBackground.current = true;
    if (request.current) return;
    request.current = requestAnimationFrame(() => {
      request.current = 0;
      latestPaint.current(repaintBackground.current);
      repaintBackground.current = false;
    });
  }
  useEffect(() => () => cancelAnimationFrame(request.current), []);
  useEffect(() => {
    schedule(true);
  }, [
    area,
    zoom,
    p.view,
    p.crop,
    p.compare,
    p.split,
    p.selected,
    p.tool,
    liftedId,
    guide,
    p.settings,
  ]);
  function paint(background: boolean) {
    const node = back.current,
      top = overlay.current;
    if (!node || !top || !area.width || !area.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (const surface of [node, top]) {
      const w = Math.round(area.width * dpr),
        h = Math.round(area.height * dpr);
      if (surface.width !== w || surface.height !== h) {
        surface.width = w;
        surface.height = h;
      }
    }
    const ctx = node.getContext("2d"),
      ui = top.getContext("2d");
    if (!ctx || !ui) return;
    for (const c of background ? [ctx, ui] : [ui]) {
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, area.width, area.height);
      c.imageSmoothingEnabled = p.settings.smooth && zoom < 7;
    }
    const edited = preview.current;
    const draw = (
      source: CanvasImageSource,
      w: number,
      h: number,
      cx = center.x,
      cy = center.y,
    ) =>
      ctx.drawImage(
        source,
        cx - (w * zoom) / 2,
        cy - (h * zoom) / 2,
        w * zoom,
        h * zoom,
      );
    const clipped = (
      x: number,
      y: number,
      w: number,
      h: number,
      action: () => void,
    ) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      action();
      ctx.restore();
    };
    const original = () =>
      draw(p.doc.source, p.doc.size.width, p.doc.size.height);
    const result = () => {
      if (edited) draw(edited, size.width, size.height);
    };
    if (p.compare === "original") original();
    else if (p.compare === "split") {
      const div = area.width * p.split;
      clipped(0, 0, div, area.height, original);
      clipped(div, 0, area.width - div, area.height, result);
      ui.fillStyle = "#a98fff";
      ui.fillRect(div, 0, 2, area.height);
    } else if (p.compare === "side" || p.compare === "stack") {
      const horizontal = p.compare === "side",
        dw = horizontal ? area.width / 2 : area.width,
        dh = horizontal ? area.height : area.height / 2;
      const x = horizontal ? dw : 0,
        y = horizontal ? 0 : dh;
      clipped(0, 0, dw, dh, () =>
        draw(
          p.doc.source,
          p.doc.size.width,
          p.doc.size.height,
          dw / 2 + p.view.x,
          dh / 2 + p.view.y,
        ),
      );
      if (edited)
        clipped(x, y, dw, dh, () =>
          draw(
            edited,
            size.width,
            size.height,
            x + dw / 2 + p.view.x,
            y + dh / 2 + p.view.y,
          ),
        );
      ui.fillStyle = "#a98fff";
      ui.fillRect(
        horizontal ? x : 0,
        horizontal ? 0 : y,
        horizontal ? 2 : area.width,
        horizontal ? area.height : 2,
      );
    } else if (background) result();
    if (p.compare === "off" && p.settings.grid && zoom >= 8) {
      ui.strokeStyle = "#8887";
      ui.lineWidth = 1;
      ui.beginPath();
      for (
        let x = Math.max(0, Math.floor(-origin.x / zoom));
        x <= Math.min(size.width, (area.width - origin.x) / zoom);
        x++
      ) {
        const xx = origin.x + x * zoom;
        ui.moveTo(xx, Math.max(0, origin.y));
        ui.lineTo(xx, Math.min(area.height, origin.y + size.height * zoom));
      }
      for (
        let y = Math.max(0, Math.floor(-origin.y / zoom));
        y <= Math.min(size.height, (area.height - origin.y) / zoom);
        y++
      ) {
        const yy = origin.y + y * zoom;
        ui.moveTo(Math.max(0, origin.x), yy);
        ui.lineTo(Math.min(area.width, origin.x + size.width * zoom), yy);
      }
      ui.stroke();
    }
    if (p.crop && p.tool === "crop" && p.compare === "off")
      drawCrop(ui, p.crop);
    const draft = marks.current;
    if (draft && canPreview(draft)) {
      ui.save();
      ui.translate(imageOrigin.x, imageOrigin.y);
      ui.scale(zoom, zoom);
      ui.beginPath();
      ui.rect(0, 0, image.width, image.height);
      ui.clip();
      void drawMark(ui, draft, top, dpr * zoom);
      ui.restore();
    }
    const outline = movingId ? draft : selected;
    if (
      outline &&
      !p.editingText &&
      p.compare === "off" &&
      (movingId || (p.tool === "text" && outline.kind === "text"))
    ) {
      const box = markBounds(outline);
      ui.save();
      ui.translate(imageOrigin.x, imageOrigin.y);
      ui.scale(zoom, zoom);
      ui.transform(...(outline.matrix ?? identity));
      ui.strokeStyle = "#1473e6";
      ui.lineWidth = 1.5 / zoom;
      const pad = 4 / zoom;
      ui.strokeRect(
        box.x - pad,
        box.y - pad,
        box.width + 2 * pad,
        box.height + 2 * pad,
      );
      ui.restore();
    }
    if (p.settings.rulers) {
      ui.fillStyle = "#262631";
      ui.fillRect(0, 0, area.width, 20);
      ui.fillRect(0, 0, 23, area.height);
      ui.font = "9px system-ui";
      ui.fillStyle = "#c5c2d3";
      const step = Math.max(1, 10 ** Math.ceil(Math.log10(30 / zoom)));
      for (
        let x = Math.max(0, Math.ceil((24 - origin.x) / zoom / step)) * step;
        x <= Math.min(size.width, (area.width - origin.x) / zoom);
        x += step
      ) {
        const sx = origin.x + x * zoom;
        ui.fillRect(sx, 15, 1, 5);
        ui.fillText(String(x), sx + 2, 12);
      }
      for (
        let y = Math.max(0, Math.ceil((20 - origin.y) / zoom / step)) * step;
        y <= Math.min(size.height, (area.height - origin.y) / zoom);
        y += step
      ) {
        const sy = origin.y + y * zoom;
        ui.fillRect(18, sy, 5, 1);
        ui.fillText(String(y), 2, sy + 9);
      }
    }
    if (guide) {
      ui.fillStyle = "#1fc9cd";
      if (guide.axis === "x") ui.fillRect(guide.value, 0, 1, area.height);
      else ui.fillRect(0, guide.value, area.width, 1);
    }
    const map = mini.current?.getContext("2d");
    if (background && edited && map && mini.current) {
      const { width, height } = mini.current,
        scale = Math.min(width / size.width, height / size.height),
        mx = (width - size.width * scale) / 2,
        my = (height - size.height * scale) / 2;
      map.clearRect(0, 0, width, height);
      map.drawImage(edited, mx, my, size.width * scale, size.height * scale);
      map.strokeStyle = "#a98fff";
      map.lineWidth = 2;
      map.strokeRect(
        mx - (origin.x / zoom) * scale,
        my - (origin.y / zoom) * scale,
        (area.width / zoom) * scale,
        (area.height / zoom) * scale,
      );
    }
  }
  function drawCrop(ui: CanvasRenderingContext2D, box: Box) {
    const x = origin.x + (box.x + offset.x) * zoom,
      y = origin.y + (box.y + offset.y) * zoom,
      w = box.width * zoom,
      h = box.height * zoom;
    ui.fillStyle = "#101018a8";
    ui.beginPath();
    ui.rect(0, 0, area.width, area.height);
    if (p.cropShape === "circle")
      ui.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 7);
    else if (p.cropShape === "rounded")
      ui.roundRect(x, y, w, h, Math.min(w, h) * 0.12);
    else ui.rect(x, y, w, h);
    ui.fill("evenodd");
    ui.strokeStyle = "#fff";
    ui.lineWidth = 1.4;
    ui.strokeRect(x, y, w, h);
    ui.strokeStyle = "#ffffff7a";
    ui.beginPath();
    for (const i of [1, 2]) {
      ui.moveTo(x + (w * i) / 3, y);
      ui.lineTo(x + (w * i) / 3, y + h);
      ui.moveTo(x, y + (h * i) / 3);
      ui.lineTo(x + w, y + (h * i) / 3);
    }
    ui.stroke();
    ui.fillStyle = "#fff";
    for (const [fx, fy] of [
      [0, 0],
      [0.5, 0],
      [1, 0],
      [0, 0.5],
      [1, 0.5],
      [0, 1],
      [0.5, 1],
      [1, 1],
    ])
      ui.fillRect(x + w * fx - 4, y + h * fy - 4, 8, 8);
  }
  const fabric = useRef<FabricInstance | undefined>(undefined);
  useEffect(() => {
    const node = fabricNode.current;
    if (
      !node ||
      !selected ||
      p.editingText ||
      p.tool !== "move" ||
      p.compare !== "off" ||
      p.selected.length !== 1
    )
      return;
    const { x, y, width, height } = markBounds(selected),
      points = [
        { x, y },
        { x: x + width, y },
        { x, y: y + height },
        { x: x + width, y: y + height },
      ].map((point) => transformPoint(point, selected.matrix));
    const left = Math.min(...points.map((point) => point.x)),
      top = Math.min(...points.map((point) => point.y));
    const w = Math.max(8, Math.max(...points.map((point) => point.x)) - left),
      h = Math.max(8, Math.max(...points.map((point) => point.y)) - top);
    const viewLeft = origin.x + (left + offset.x) * zoom,
      viewTop = origin.y + (top + offset.y) * zoom;
    if (
      viewLeft + w * zoom < 0 ||
      viewTop + h * zoom < 0 ||
      viewLeft > area.width ||
      viewTop > area.height
    )
      return;
    const margin = 56,
      fw = Math.min(3200, Math.max(64, w * zoom + margin * 2)),
      fh = Math.min(3200, Math.max(64, h * zoom + margin * 2));
    let canceled = false,
      instance: FabricInstance | undefined;
    void import("fabric")
      .then(({ Canvas: FabricCanvas, Rect: FabricRect }) => {
        if (canceled) return;
        const editor = (instance = new FabricCanvas(node, {
          width: fw,
          height: fh,
          selection: false,
          enableRetinaScaling: false,
          allowTouchScrolling: false,
          enablePointerEvents: true,
        }));
        fabric.current = editor;
        const shape = new FabricRect({
          originX: "left",
          originY: "top",
          left: margin,
          top: margin,
          width: w * zoom,
          height: h * zoom,
          fill: "rgba(0,0,0,0)",
          strokeWidth: 0,
          padding: 5,
          borderColor: "#1473e6",
          cornerColor: "#1473e6",
          cornerStrokeColor: "#fff",
          cornerSize: 9,
          touchCornerSize: 18,
          cornerStyle: "circle",
          transparentCorners: false,
        });
        editor.add(shape);
        editor.setActiveObject(shape);
        editor.requestRenderAll();
        editor.on("object:modified", () => {
          const angle = (shape.angle * Math.PI) / 180,
            c = Math.cos(angle),
            s = Math.sin(angle);
          const a = c * shape.scaleX,
            b = s * shape.scaleX,
            cc = -s * shape.scaleY,
            d = c * shape.scaleY;
          const base = selected.matrix ?? identity;
          const tx = left + (shape.left - margin) / zoom - a * left - cc * top,
            ty = top + (shape.top - margin) / zoom - b * left - d * top;
          latest.current.move(selected.id, [
            a * base[0] + cc * base[1],
            b * base[0] + d * base[1],
            a * base[2] + cc * base[3],
            b * base[2] + d * base[3],
            a * base[4] + cc * base[5] + tx,
            b * base[4] + d * base[5] + ty,
          ]);
        });
        const holder = node.parentElement?.parentElement;
        if (holder) {
          holder.style.left = viewLeft - margin + "px";
          holder.style.top = viewTop - margin + "px";
          holder.style.width = fw + "px";
          holder.style.height = fh + "px";
        }
      })
      .catch(() => latest.current.fail("Layer controls could not be loaded."));
    return () => {
      canceled = true;
      fabric.current = undefined;
      if (instance) void instance.dispose();
    };
  }, [
    selected,
    p.editingText?.id,
    p.tool,
    p.compare,
    p.selected.length,
    origin.x,
    origin.y,
    zoom,
    area.width,
    area.height,
    offset.x,
    offset.y,
  ]);
  function hit(point: Point, textOnly = false) {
    return p.edit.marks.findLast((mark) => {
      if (mark.hidden || mark.locked || (textOnly && mark.kind !== "text"))
        return false;
      const bounds = markBounds(mark),
        matrix = new DOMMatrix(mark.matrix ?? identity).inverse();
      const local = matrix.transformPoint(point),
        pad =
          mark.kind === "text"
            ? 8 / zoom
            : Math.max(7 / zoom, mark.style.width);
      return (
        local.x >= bounds.x - pad &&
        local.x <= bounds.x + bounds.width + pad &&
        local.y >= bounds.y - pad &&
        local.y <= bounds.y + bounds.height + pad
      );
    });
  }
  function down(e: ReactPointer<HTMLDivElement>) {
    const screen = local(e),
      point = at(screen);
    if (e.button !== 0 && e.button !== 1) return;
    if (p.editingText) {
      stage.current?.focus({ preventScroll: true });
      return;
    }
    stage.current?.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, screen);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = {
        gap: Math.hypot(a.x - b.x, a.y - b.y),
        center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        view: { ...p.view, zoom, fit: false },
      };
      marks.current = null;
      drag.current = null;
      setMovingId(undefined);
      schedule();
      return;
    }
    const action: Drag = {
      kind: "pan",
      start: screen,
      points: [point],
      view: { ...p.view, zoom, fit: false },
    };
    if (p.compare === "split" && Math.abs(screen.x - area.width * p.split) < 18)
      action.kind = "split";
    else if (p.settings.rulers && (screen.x < 23 || screen.y < 20)) {
      action.kind = "guide";
      action.handle = screen.x < 23 ? "x" : "y";
    } else if (spaces.current || e.button === 1 || p.compare !== "off")
      action.kind = "pan";
    else if (p.tool === "crop") {
      action.kind = "crop";
      if (p.crop) {
        const { x, y, width: w, height: h } = p.crop,
          tol = (e.pointerType === "touch" ? 19 : 12) / zoom;
        const inside =
          point.x >= x - tol &&
          point.x <= x + w + tol &&
          point.y >= y - tol &&
          point.y <= y + h + tol;
        if (inside) {
          const hdir =
              Math.abs(point.x - x) < tol
                ? "w"
                : Math.abs(point.x - x - w) < tol
                  ? "e"
                  : "",
            vdir =
              Math.abs(point.y - y) < tol
                ? "n"
                : Math.abs(point.y - y - h) < tol
                  ? "s"
                  : "";
          action.handle = hdir + vdir || "inside";
          action.box = p.crop;
        }
      }
    } else if (p.tool === "eyedropper") {
      p.inspect(
        {
          x: Math.floor(point.x + offset.x),
          y: Math.floor(point.y + offset.y),
        },
        true,
      );
      return;
    } else if (p.tool === "eraser") {
      const mark = hit(point);
      if (mark) p.erase(mark.id);
      return;
    } else if (p.tool === "zoom") {
      zoomTo(zoom * (e.altKey ? 0.8 : 1.25), screen);
      return;
    } else if (p.tool === "move" || p.tool === "text") {
      const mark = hit(point, p.tool === "text");
      p.select(mark?.id ?? "", p.tool === "move" && e.shiftKey);
      if (mark) {
        action.kind = "move";
        action.mark = mark;
      } else if (p.tool === "text") action.kind = "draw";
    } else if (drawingTools.includes(p.tool)) {
      action.kind = "draw";
    }
    if (action.kind === "draw") {
      if (["text", "shapes", "arrow"].includes(p.tool) && !insideImage(point))
        return;
      action.mark = p.drawing(point);
    }
    drag.current = action;
    if (action.kind === "pan") setMoving(true);
  }
  function insideImage(point: Point) {
    return (
      point.x >= 0 &&
      point.y >= 0 &&
      point.x < image.width &&
      point.y < image.height
    );
  }
  function cancelGesture() {
    pointers.current.clear();
    pinch.current = null;
    drag.current = null;
    marks.current = null;
    setMoving(false);
    setMovingId(undefined);
    schedule();
  }
  function drawing(mark: Mark, point: Point, shift: boolean): Mark {
    const { kind, points, style } = mark,
      start = points[0];
    const mask = ["redact", "blur", "pixelate", "mosaic"].includes(kind);
    if (
      ["brush", "pencil", "marker", "highlighter"].includes(kind) ||
      (mask && mark.text === "freehand")
    ) {
      const last = points.at(-1)!;
      if (last.x !== point.x || last.y !== point.y) points.push(point);
      return mark;
    }
    if (kind === "number")
      return {
        ...mark,
        points: [
          start,
          { x: start.x + style.fontSize, y: start.y + style.fontSize * 1.2 },
        ],
      };
    if (kind === "text" || mask) return { ...mark, points: [start, point] };
    return {
      ...mark,
      points: shapePoints(kind, start, point, zoom, image, shift),
    };
  }
  function moved(action: Drag, screen: Point) {
    const dx = screen.x - action.start.x,
      dy = screen.y - action.start.y;
    if (!action.mark || Math.hypot(dx, dy) < 3) return;
    return {
      ...action.mark,
      matrix: multiply(
        [1, 0, 0, 1, dx / zoom, dy / zoom],
        action.mark.matrix ?? identity,
      ),
    };
  }
  function move(e: ReactPointer<HTMLDivElement>) {
    const screen = local(e),
      point = at(screen);
    p.inspect(
      { x: Math.floor(point.x + offset.x), y: Math.floor(point.y + offset.y) },
      false,
    );
    if (pointers.current.has(e.pointerId))
      pointers.current.set(e.pointerId, screen);
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()],
        memo = pinch.current;
      const next = clamp(
        (memo.view.zoom * Math.hypot(a.x - b.x, a.y - b.y)) /
          Math.max(1, memo.gap),
        0.05,
        32,
      );
      const pan = zoomAt(
        memo.view,
        {
          x: memo.center.x - area.width / 2,
          y: memo.center.y - area.height / 2,
        },
        memo.view.zoom,
        next,
      );
      p.setView({
        x: pan.x + (a.x + b.x) / 2 - memo.center.x,
        y: pan.y + (a.y + b.y) / 2 - memo.center.y,
        fit: false,
        zoom: next,
      });
      return;
    }
    const action = drag.current;
    if (p.tool === "text" && !p.editingText && !action)
      setOverText(Boolean(hit(point, true)));
    if (!action) return;
    const dx = screen.x - action.start.x,
      dy = screen.y - action.start.y;
    if (action.kind === "pan")
      p.setView({
        ...action.view,
        x: action.view.x + dx,
        y: action.view.y + dy,
      });
    if (action.kind === "split")
      p.divider(clamp(screen.x / area.width, 0.02, 0.98));
    if (action.kind === "guide")
      setGuide(
        action.handle === "x"
          ? { axis: "x", value: screen.x }
          : { axis: "y", value: screen.y },
      );
    if (action.kind === "draw" && action.mark && action.mark.kind !== "text") {
      const sizing = p.tool === "shapes" || p.tool === "arrow";
      marks.current =
        sizing && Math.hypot(dx, dy) < 3
          ? null
          : drawing(action.mark, point, e.shiftKey);
      schedule();
    }
    if (action.kind === "move") {
      const next = moved(action, screen);
      if (next && canPreview(next)) {
        setMovingId(next.id);
        marks.current = next;
      } else {
        setMovingId(undefined);
        marks.current = null;
      }
      schedule();
    }
    if (action.kind === "crop") {
      const start = action.points[0];
      let x = Math.min(start.x, point.x),
        y = Math.min(start.y, point.y),
        width = Math.abs(point.x - start.x),
        height = Math.abs(point.y - start.y);
      const b = action.box,
        handle = action.handle ?? "";
      if (b) {
        ({ x, y, width, height } = b);
        if (handle === "inside") {
          x = clamp(b.x + dx / zoom, 0, image.width - b.width);
          y = clamp(b.y + dy / zoom, 0, image.height - b.height);
        } else {
          if (handle.includes("w")) {
            x = Math.min(b.x + b.width - 1, b.x + dx / zoom);
            width = b.width + b.x - x;
          }
          if (handle.includes("e")) width = b.width + dx / zoom;
          if (handle.includes("n")) {
            y = Math.min(b.y + b.height - 1, b.y + dy / zoom);
            height = b.height + b.y - y;
          }
          if (handle.includes("s")) height = b.height + dy / zoom;
        }
      }
      x = clamp(x, 0, image.width - 1);
      y = clamp(y, 0, image.height - 1);
      width = clamp(width, 1, image.width - x);
      height = clamp(height, 1, image.height - y);
      if (p.ratio && handle !== "inside") {
        width = Math.min(width, (image.height - y) * p.ratio);
        height = width / p.ratio;
      }
      p.setCrop({
        x: Math.round(x),
        y: Math.round(y),
        width: Math.max(1, Math.round(width)),
        height: Math.max(1, Math.round(height)),
      });
    }
  }
  function end(e: ReactPointer<HTMLDivElement>) {
    if (!pointers.current.delete(e.pointerId)) return;
    pinch.current = null;
    const action = drag.current;
    drag.current = null;
    setMoving(false);
    setMovingId(undefined);
    marks.current = null;
    schedule();
    if (!action || e.type === "pointercancel") return;
    const screen = local(e);
    if (action.kind === "draw" && action.mark) {
      const mark = drawing(action.mark, at(screen), e.shiftKey);
      if (mark.kind === "text") p.editText(mark);
      else {
        // Retain the final frame until the committed preview has rendered.
        marks.current = mark;
        p.add(mark);
      }
    }
    if (action.kind === "move" && action.mark) {
      const next = moved(action, screen);
      if (next) {
        marks.current = next;
        p.move(next.id, next.matrix);
      } else if (p.tool === "text") p.editText(action.mark);
    }
  }
  function cursor() {
    if (moving || movingId) return "grabbing";
    if (p.tool === "text") return overText ? "cursor-move" : "text-tool";
    if (p.tool === "move") return "grab";
    if (
      drawingTools.includes(p.tool) ||
      ["crop", "eyedropper", "zoom", "eraser"].includes(p.tool)
    )
      return "crosshair";
    return "";
  }
  return (
    <div
      ref={stage}
      className={`view-stage ${cursor()}`}
      data-testid="viewport"
      tabIndex={0}
      role="region"
      aria-label="Image viewport"
      data-zoom={zoom}
      data-origin-x={origin.x}
      data-origin-y={origin.y}
      onPointerDown={(e) => {
        if (
          e.target === stage.current ||
          e.target === back.current ||
          e.target === overlay.current
        )
          down(e);
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={(e) => {
        if (
          e.target === stage.current &&
          e.key === "Enter" &&
          selected?.kind === "text" &&
          (p.tool === "move" || p.tool === "text") &&
          p.compare === "off"
        ) {
          e.preventDefault();
          p.editText(selected);
        }
      }}
      onDoubleClick={(e) => {
        if (p.editingText || drawingTools.includes(p.tool)) return;
        const screen = local(e);
        if (p.tool === "move" && p.compare === "off") {
          const mark = hit(at(screen));
          if (mark?.kind === "text") {
            p.editText(mark);
            return;
          }
        }
        if (
          e.target === back.current ||
          e.target === overlay.current ||
          e.target === stage.current
        )
          zoomTo(zoom >= 1 ? 0.5 : 1, screen);
      }}
    >
      <canvas ref={back} className="canvas-surface" aria-label="Image canvas" />
      <canvas ref={overlay} className="canvas-surface" aria-hidden="true" />
      {p.editingText && (
        <TextEditor
          mark={p.editingText}
          origin={imageOrigin}
          zoom={zoom}
          change={p.editText}
          finish={p.finishText}
        />
      )}
      {selected &&
        !p.editingText &&
        p.tool === "move" &&
        p.compare === "off" &&
        p.selected.length === 1 && (
          <div
            className="fabric-handle"
            key={selected.id}
            style={{ visibility: movingId ? "hidden" : "visible" }}
            onPointerDownCapture={(e) => {
              const editor = fabric.current;
              if (
                !editor ||
                e.target !== editor.upperCanvasEl ||
                !canPreview(selected)
              )
                return;
              // Let Fabric handle resizing and rotation, and drag the body like any other layer.
              if (
                editor
                  .getActiveObject()
                  ?.findControl(
                    editor.getViewportPoint(e.nativeEvent),
                    e.pointerType === "touch",
                  )
              )
                return;
              e.stopPropagation();
              down(e);
            }}
          >
            <canvas ref={fabricNode} />
          </div>
        )}
      {zoom * size.width > area.width * 1.25 && p.compare === "off" && (
        <canvas
          ref={mini}
          className="navigator"
          width={128}
          height={84}
          aria-label="Navigator"
          onPointerDown={(e) => {
            e.stopPropagation();
            const b = e.currentTarget.getBoundingClientRect();
            p.setView({
              zoom,
              fit: false,
              x: (0.5 - (e.clientX - b.left) / b.width) * size.width * zoom,
              y: (0.5 - (e.clientY - b.top) / b.height) * size.height * zoom,
            });
          }}
        />
      )}
      {p.compare !== "off" && (
        <>
          <span className="comparison-label previous">Original</span>
          {p.compare !== "original" && (
            <span className="comparison-label next">Edited</span>
          )}
          {p.compare === "split" && (
            <button
              aria-label="Comparison divider"
              className="split-handle"
              style={{ left: p.split * 100 + "%" }}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId))
                  p.divider(clamp(local(e).x / area.width, 0.02, 0.98));
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft" || e.key === "ArrowRight")
                  p.divider(
                    clamp(
                      p.split + (e.key === "ArrowLeft" ? -0.03 : 0.03),
                      0.02,
                      0.98,
                    ),
                  );
              }}
            >
              ‹ ›
            </button>
          )}
        </>
      )}
      {busy && (
        <div className="rendering" role="status">
          Rendering image…
        </div>
      )}
    </div>
  );
}
