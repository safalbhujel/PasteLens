import { create } from "zustand";

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
export type Box = Point & Size;
export type Geometry = {
  size: Size;
  matrix: [number, number, number, number, number, number];
  radius?: number;
  circle?: boolean;
  clip?: boolean;
  fill?: string;
  quality?: ImageSmoothingQuality;
};
export type Brush = {
  color: string;
  fill: string;
  width: number;
  opacity: number;
  dashed: boolean;
  font: string;
  fontSize: number;
  weight: string;
  align: CanvasTextAlign;
  italic: boolean;
  underline: boolean;
  background: string;
  intensity: number;
};
export type Mark = {
  id: string;
  kind: string;
  points: Point[];
  style: Brush;
  text?: string;
  hidden?: boolean;
  locked?: boolean;
  name?: string;
  matrix?: Geometry["matrix"];
  group?: string;
  clips?: Geometry[];
  asset?: string;
};
export type Frame = {
  padding: number;
  radius: number;
  color: string;
  second: string;
  gradient: boolean;
  shadow: number;
  border: number;
  chrome: string;
};
export type Edit = {
  geometry: Geometry[];
  adjustments: Record<string, number>;
  filter: string;
  intensity: number;
  marks: Mark[];
  frame: Frame;
};
export type Step = { label: string; edit: Edit };
export type DocumentModel = {
  id: string;
  name: string;
  blob: Blob;
  source: HTMLImageElement | ImageBitmap;
  thumbnail: string;
  size: Size;
  steps: Step[];
  cursor: number;
  saved: Edit;
};
export const emptyFrame: Frame = {
  padding: 0,
  radius: 0,
  color: "#ffffff",
  second: "#8b7cf6",
  gradient: false,
  shadow: 0,
  border: 0,
  chrome: "none",
};
export const initialEdit = (): Edit => ({
  geometry: [],
  adjustments: {},
  filter: "Original",
  intensity: 100,
  marks: [],
  frame: { ...emptyFrame },
});
export const editOf = (doc: DocumentModel) => doc.steps[doc.cursor].edit;
export const dimensions = (doc: DocumentModel, edit = editOf(doc)): Size =>
  edit.geometry.at(-1)?.size ?? doc.size;
export const outputSize = (doc: DocumentModel, edit = editOf(doc)): Size => {
  const { width, height } = dimensions(doc, edit);
  return {
    width: width + edit.frame.padding * 2,
    height:
      height + edit.frame.padding * 2 + (edit.frame.chrome === "none" ? 0 : 30),
  };
};
export const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));
export function validateSize({ width, height }: Size) {
  if (
    ![width, height].every((n) => Number.isInteger(n) && n > 0 && n <= 16384) ||
    width * height > 48_000_000
  )
    throw new Error(
      "Use dimensions up to 16,384 pixels per side and 48 megapixels.",
    );
}
export function rotation(size: Size, degrees: number): Geometry {
  const radians = (degrees * Math.PI) / 180;
  const c = Math.cos(radians),
    s = Math.sin(radians);
  const width = Math.ceil(
    Math.abs(c) * size.width + Math.abs(s) * size.height - 1e-8,
  );
  const height = Math.ceil(
    Math.abs(s) * size.width + Math.abs(c) * size.height - 1e-8,
  );
  return {
    size: { width, height },
    matrix: [
      c,
      s,
      -s,
      c,
      (width - c * size.width + s * size.height) / 2,
      (height - s * size.width - c * size.height) / 2,
    ],
  };
}
export function cropBox(box: Box, size: Size): Box {
  const x = clamp(Math.round(box.x), 0, size.width - 1),
    y = clamp(Math.round(box.y), 0, size.height - 1);
  return {
    x,
    y,
    width: clamp(Math.round(box.width), 1, size.width - x),
    height: clamp(Math.round(box.height), 1, size.height - y),
  };
}
export function multiply(
  a: Geometry["matrix"],
  b: Geometry["matrix"],
): Geometry["matrix"] {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}
export const identity: Geometry["matrix"] = [1, 0, 0, 1, 0, 0];
export const transformPoint = (p: Point, m = identity): Point => ({
  x: m[0] * p.x + m[2] * p.y + m[4],
  y: m[1] * p.x + m[3] * p.y + m[5],
});
export const zoomAt = (
  pan: Point,
  pivot: Point,
  old: number,
  next: number,
): Point => ({
  x: pivot.x - ((pivot.x - pan.x) * next) / old,
  y: pivot.y - ((pivot.y - pan.y) * next) / old,
});
export type Settings = {
  theme: "light" | "dark" | "system";
  background: string;
  custom: string;
  autosave: boolean;
  private: boolean;
  compact: boolean;
  left: boolean;
  right: boolean;
  status: boolean;
  width: number;
  toolbarWidth: number | null;
  smooth: boolean;
  grid: boolean;
  rulers: boolean;
  wheel: "zoom" | "pan";
  history: number;
  format: string;
  quality: number;
  accent: string;
  motion: boolean;
  filmstrip: boolean;
  shortcutKeys: Record<string, string>;
};
export const inspectorWidthLimits = { min: 255, max: 430 };
export function toolbarWidthLimits(compact: boolean, availableWidth: number) {
  const min = compact ? 54 : 80;
  // Leave room for the canvas and its zoom controls on smaller screens.
  return { min, max: clamp(availableWidth - 260, min, 224) };
}
export const defaults: Settings = {
  theme: "dark",
  background: "checker",
  custom: "#92949e",
  autosave: false,
  private: false,
  compact: false,
  left: true,
  right: true,
  status: true,
  width: 300,
  toolbarWidth: null,
  smooth: true,
  grid: false,
  rulers: false,
  wheel: "zoom",
  history: 40,
  format: "image/png",
  quality: 92,
  accent: "#00e80f",
  motion: true,
  filmstrip: true,
  shortcutKeys: {},
};
function settingsFromStorage(): Settings {
  if (typeof window === "undefined") return { ...defaults };
  try {
    const stored: Partial<Settings> | null = JSON.parse(
      window.localStorage.getItem("pastelens-preferences") ?? "{}",
    );
    return {
      ...defaults,
      ...stored,
      // Previous shipped defaults represented the built-in palette.
      accent:
        stored?.accent === "#8b7cf6" || stored?.accent === "#edb76a"
          ? defaults.accent
          : stored?.accent ?? defaults.accent,
    };
  } catch {
    return { ...defaults };
  }
}
type Store = {
  docs: DocumentModel[];
  active: string;
  settings: Settings;
  setActive: (id: string) => void;
  add: (docs: DocumentModel[]) => void;
  change: (id: string, fn: (doc: DocumentModel) => DocumentModel) => void;
  edit: (label: string, fn: (edit: Edit) => Edit) => void;
  go: (index: number) => void;
  prefs: (patch: Partial<Settings>) => void;
  close: (id: string) => void;
};
export const useStudio = create<Store>((set) => ({
  docs: [],
  active: "",
  settings: settingsFromStorage(),
  setActive: (active) => set({ active }),
  add: (docs) =>
    set((s) => ({
      docs: [...s.docs, ...docs],
      active: docs.at(-1)?.id ?? s.active,
    })),
  change: (id, fn) =>
    set((s) => ({
      docs: s.docs.map((doc) => (doc.id === id ? fn(doc) : doc)),
    })),
  edit: (label, fn) =>
    set((s) => ({
      docs: s.docs.map((doc) => {
        if (doc.id !== s.active) return doc;
        const current = editOf(doc),
          next = fn(current);
        if (next === current) return doc;
        const steps = [
          ...doc.steps.slice(0, doc.cursor + 1),
          { label, edit: next },
        ].slice(-s.settings.history - 1);
        return { ...doc, steps, cursor: steps.length - 1 };
      }),
    })),
  go: (index) =>
    set((s) => ({
      docs: s.docs.map((doc) =>
        doc.id === s.active
          ? { ...doc, cursor: clamp(index, 0, doc.steps.length - 1) }
          : doc,
      ),
    })),
  close: (id) =>
    set((s) => {
      const docs = s.docs.filter((doc) => doc.id !== id);
      return {
        docs,
        active: s.active === id ? (docs.at(-1)?.id ?? "") : s.active,
      };
    }),
  prefs: (patch) =>
    set((s) => {
      const settings = { ...s.settings, ...patch };
      try {
        localStorage.setItem("pastelens-preferences", JSON.stringify(settings));
      } catch {
        /* In-memory preferences still work. */
      }
      return { settings };
    }),
}));
