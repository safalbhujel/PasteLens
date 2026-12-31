import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check as Tick,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  History,
  Image as ImageIcon,
  Keyboard,
  Layers,
  Lock,
  LockOpen,
  PanelRightClose,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { adjustmentNames, colorData, filters } from "./pixels";
import {
  clamp,
  cropBox,
  dimensions,
  editOf,
  identity,
  initialEdit,
  multiply,
  outputSize,
  rotation,
  useStudio,
  validateSize,
  type Box,
  type Brush,
  type DocumentModel,
  type Edit,
  type Geometry,
  type Mark,
} from "./model";
import { contentBounds, render, transparent } from "./render";
import { download, fileSize } from "./files";
import {
  Button,
  Check,
  Field,
  NumberField,
  Section,
  Select,
  Slider,
} from "./ui";
import type { ViewApi } from "./Viewport";

export const ratios: Record<string, number> = {
  Freeform: 0,
  Original: -1,
  "1:1": 1,
  "4:3": 4 / 3,
  "3:2": 1.5,
  "16:9": 16 / 9,
  "9:16": 9 / 16,
  "4:5": 0.8,
  "2:1": 2,
  "21:9": 21 / 9,
  "Instagram square": 1,
  "Instagram portrait": 0.8,
  "Instagram Story": 9 / 16,
  "YouTube thumbnail": 16 / 9,
  "YouTube banner": 2560 / 1440,
  "Profile photo": 1,
  "Desktop wallpaper": 16 / 9,
  "Mobile wallpaper": 9 / 16,
  Custom: 0,
};
export const defaultBrush: Brush = {
  color: "#a997ff",
  fill: "transparent",
  width: 7,
  opacity: 100,
  dashed: false,
  font: "Arial",
  fontSize: 38,
  weight: "600",
  align: "left",
  italic: false,
  underline: false,
  background: "transparent",
  intensity: 12,
};
const inkColors = {
  Black: "#19212b",
  Blue: "#1d4ed8",
  Green: "#08734d",
  Red: "#c32439",
  Yellow: "#f8c827",
  Purple: "#7533bc",
  White: "#ffffff",
};
export const whiteboardBrush: Brush = {
  ...defaultBrush,
  color: inkColors.Black,
  width: 5,
};
export type Sample = ReturnType<typeof colorData> & { x: number; y: number };
type Props = {
  doc?: DocumentModel;
  edit?: Edit;
  tool: string;
  crop: Box | null;
  setCrop: (box: Box | null) => void;
  ratioName: string;
  setRatio: (name: string) => void;
  customRatio: number;
  setCustomRatio: (n: number) => void;
  cropShape: string;
  setCropShape: (name: string) => void;
  brush: Brush;
  setBrush: (style: Brush) => void;
  shape: string;
  setShape: (shape: string) => void;
  censor: string;
  setCensor: (censor: string) => void;
  mask: string;
  setMask: (mask: string) => void;
  text: string;
  setText: (text: string) => void;
  editingText?: Mark;
  selected: string[];
  select: (id: string, add?: boolean) => void;
  sample?: Sample;
  colors: Sample[];
  draft: (label: string, fn: (edit: Edit) => Edit) => void;
  commit: () => void;
  view?: ViewApi;
  shortcuts: () => void;
  close: () => void;
  addLayer: () => void;
  watermark: () => void;
  flatten: () => void;
  recentCount: number;
  goRecent: () => void;
};
export function geometry(edit: Edit, op: Geometry): Edit {
  validateSize(op.size);
  return {
    ...edit,
    geometry: [...edit.geometry, op],
    marks: edit.marks.map((m) => ({
      ...m,
      matrix: multiply(op.matrix, m.matrix ?? identity),
      clips: [
        ...(m.clips ?? []).map((clip) => ({
          ...clip,
          matrix: multiply(op.matrix, clip.matrix),
        })),
        ...(op.clip ? [{ ...op, matrix: identity }] : []),
      ],
    })),
  };
}
export function Inspector(p: Props) {
  const { doc, edit } = p;
  const store = useStudio();
  const settings = store.settings;
  const [tab, setTab] = useState("Properties");
  const d = doc && edit ? dimensions(doc, edit) : { width: 0, height: 0 };
  const [width, setWidth] = useState(d.width),
    [height, setHeight] = useState(d.height),
    [lock, setLock] = useState(true),
    [noUpscale, setNoUpscale] = useState(false),
    [resizeMode, setResizeMode] = useState("Image"),
    [anchor, setAnchor] = useState("Center"),
    [resampling, setResampling] = useState("high");
  const [angle, setAngle] = useState(0),
    [skew, setSkew] = useState(0),
    [palette, setPalette] = useState<string[]>([]),
    [bins, setBins] = useState<number[]>([]),
    [hasAlpha, setHasAlpha] = useState<boolean>(),
    [paletteCount, setPaletteCount] = useState(6),
    [metadata, setMetadata] = useState<string[]>([]);
  const [presets, setPresets] = useState<
    Record<string, Record<string, number>>
  >(() => {
    try {
      return JSON.parse(localStorage.getItem("pastelens-adjustments") ?? "{}");
    } catch {
      return {};
    }
  });
  const [filterPresets, setFilterPresets] = useState<
    Record<string, { name: string; intensity: number }>
  >(() => {
    try {
      return JSON.parse(localStorage.getItem("pastelens-filters") ?? "{}");
    } catch {
      return {};
    }
  });
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  useEffect(() => {
    setWidth(d.width);
    setHeight(d.height);
  }, [d.width, d.height, doc?.id]);
  useEffect(() => {
    if (p.tool !== "move" || !doc) setTab("Properties");
  }, [p.tool, doc?.id]);
  useEffect(() => {
    if (p.tool !== "filters" || !doc || !edit) return;
    let alive = true;
    Promise.all(
      Object.keys(filters).map(
        async (name) =>
          [
            name,
            (
              await render(
                doc,
                {
                  ...edit,
                  filter: name,
                  intensity: 100,
                  marks: [],
                  frame: initialEdit().frame,
                },
                150,
              )
            ).toDataURL("image/webp", 0.75),
          ] as const,
      ),
    )
      .then((items) => {
        if (alive) setThumbs(Object.fromEntries(items));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [p.tool, doc?.id, edit?.geometry, edit?.adjustments]);
  const change = store.edit;
  const apply = (label: string, op: Geometry) => {
    try {
      validateSize(op.size);
      change(label, (e) => geometry(e, op));
      p.view?.fit();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "The selected dimensions are unavailable.",
      );
    }
  };
  const previewSetting = (label: string, fn: (edit: Edit) => Edit) =>
    p.draft(label, fn);
  const mark = edit?.marks.find((mark) => p.selected.includes(mark.id));
  const isText = p.tool === "text" || mark?.kind === "text";
  const update = (patch: Partial<Mark>) =>
    change("Updated layer", (e) => ({
      ...e,
      marks: e.marks.map((m) => (m.id === mark?.id ? { ...m, ...patch } : m)),
    }));
  const reorder = (id: string, target: string) =>
    change("Reordered layers", (e) => {
      const list = e.marks.slice(),
        i = list.findIndex((m) => m.id === id),
        j = list.findIndex((m) => m.id === target);
      if (i < 0 || j < 0 || i === j) return e;
      list.splice(j, 0, ...list.splice(i, 1));
      return { ...e, marks: list };
    });
  const changeBrush = (patch: Partial<Brush>) => {
    p.setBrush({ ...p.brush, ...patch });
    if (mark && !mark.locked) update({ style: { ...mark.style, ...patch } });
  };
  const presetRatio =
    ratios[p.ratioName] === -1
      ? d.width / d.height
      : p.ratioName === "Custom"
        ? p.customRatio
        : ratios[p.ratioName] || 0;
  function setBox(patch: Partial<Box>) {
    if (!p.crop) return;
    let box = { ...p.crop, ...patch };
    if (presetRatio && patch.width)
      box.height = Math.max(1, Math.round(box.width / presetRatio));
    if (presetRatio && patch.height)
      box.width = Math.max(1, Math.round(box.height * presetRatio));
    p.setCrop(cropBox(box, d));
  }
  function crop(box: Box) {
    apply("Cropped image", {
      size: { width: box.width, height: box.height },
      matrix: [1, 0, 0, 1, -box.x, -box.y],
      clip: true,
      circle: p.cropShape === "circle",
      radius:
        p.cropShape === "rounded"
          ? Math.min(box.width, box.height) * 0.12
          : undefined,
    });
    p.setCrop({ x: 0, y: 0, width: box.width, height: box.height });
  }
  async function trim() {
    if (!doc) return;
    try {
      const box = await transparent(doc);
      apply("Trimmed transparent borders", {
        size: { width: box.width, height: box.height },
        matrix: [1, 0, 0, 1, -box.x, -box.y],
        clip: true,
      });
    } catch {
      toast.error("Transparent borders could not be inspected.");
    }
  }
  async function analyze() {
    if (!doc) return;
    try {
      const node = await render(doc, edit, 256),
        data = node
          .getContext("2d")
          ?.getImageData(0, 0, node.width, node.height).data;
      if (!data) return;
      const counts = new Map<string, number>(),
        histogram = Array<number>(28).fill(0);
      let alpha = false;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 255) alpha = true;
        if (data[i + 3] < 32) continue;
        const rgb = [data[i], data[i + 1], data[i + 2]],
          l = Math.min(
            27,
            Math.floor(
              ((rgb[0] * 0.21 + rgb[1] * 0.72 + rgb[2] * 0.07) / 256) * 28,
            ),
          );
        histogram[l]++;
        const color =
          "#" +
          rgb
            .map((n) =>
              Math.min(255, Math.round(n / 32) * 32)
                .toString(16)
                .padStart(2, "0"),
            )
            .join("");
        counts.set(color, (counts.get(color) ?? 0) + 1);
      }
      setHasAlpha(alpha);
      setBins(histogram);
      setPalette(
        [...counts]
          .sort((a, b) => b[1] - a[1])
          .slice(0, paletteCount)
          .map(([value]) => value),
      );
    } catch {
      toast.error("The image could not be analyzed.");
    }
  }
  async function inspectMetadata() {
    if (!doc) return;
    const data = new Uint8Array(await doc.blob.slice(0, 250_000).arrayBuffer());
    const ascii = new TextDecoder("latin1").decode(data),
      start = ascii.indexOf("Exif\0\0");
    const found: string[] = [];
    if (start >= 0) {
      found.push("EXIF metadata present");
      const date = ascii.match(/\b\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}\b/)?.[0];
      if (date) found.push("EXIF date: " + date);
      try {
        const base = start + 6,
          view = new DataView(data.buffer),
          little = view.getUint16(base) === 0x4949,
          offset = base + view.getUint32(base + 4, little),
          count = view.getUint16(offset, little);
        for (let i = 0; i < count; i++) {
          const at = offset + 2 + 12 * i;
          if (view.getUint16(at, little) === 0x112) {
            found.push("Orientation: " + view.getUint16(at + 8, little));
            break;
          }
        }
      } catch {
        /* The APP1 header may be incomplete. */
      }
    }
    if (ascii.includes("ICC_PROFILE") || ascii.includes("iCCP"))
      found.push("Embedded ICC color profile");
    setMetadata(
      found.length ? found : ["No supported embedded metadata found."],
    );
  }
  useEffect(() => {
    setPalette([]);
    setBins([]);
    setHasAlpha(undefined);
    setMetadata([]);
  }, [doc?.id, edit]);
  const bg = (
    <div className="background-options">
      {[
        ["checker", "Checkerboard"],
        ["light", "Light"],
        ["dark", "Dark"],
        ["white", "White"],
        ["black", "Black"],
        ["gray", "Gray"],
        ["custom", "Custom"],
      ]
        .slice(0, doc ? 7 : 3)
        .map(([value, name]) => (
          <button
            key={value}
            aria-label={name + " canvas"}
            aria-pressed={settings.background === value}
            title={name}
            className={`background-choice ${settings.background === value ? "selected" : ""}`}
            onClick={() => store.prefs({ background: value })}
          >
            <span
              className={`background-swatch bg-${value}`}
              style={
                value === "custom" ? { background: settings.custom } : undefined
              }
            />
            {name}
          </button>
        ))}
    </div>
  );
  return (
    <aside className="inspector" id="inspector-panel" aria-label="Inspector">
      <div className="inspector-head">
        <span>
          <Layers size={16} /> Inspector
        </span>
        <Button
          icon={PanelRightClose}
          aria-label="Hide inspector"
          onClick={p.close}
        />
      </div>
      <div className="inspector-tabs">
        {["Properties", "Layers", "History"].map((name) => (
          <button
            key={name}
            className={tab === name ? "active" : ""}
            aria-pressed={tab === name}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="inspector-scroll">
        {!doc || !edit ? (
          <>
            <div className="empty-inspector">
              <div aria-hidden="true">
                <ImageIcon size={20} />
              </div>
              <p>
                <strong>No image selected</strong>
                Open an image, paste one, or start with a blank page.
              </p>
            </div>
            {tab === "Properties" && (
              <Section title="Canvas background">{bg}</Section>
            )}
          </>
        ) : tab === "History" ? (
          <Section title="Edit history">
            <div className="history-list">
              {doc.steps.map((step, i) => (
                <button
                  key={i}
                  className={i === doc.cursor ? "selected" : ""}
                  onClick={() => store.go(i)}
                >
                  <History size={15} />
                  {step.label}
                  {i === doc.cursor && <Tick size={14} />}
                </button>
              ))}
            </div>
            <div className="field-row">
              <Button
                onClick={() => change("Restored original", () => initialEdit())}
              >
                Restore original
              </Button>
              <Button
                onClick={() =>
                  store.change(doc.id, (d) => ({
                    ...d,
                    steps: [{ label: "History cleared", edit: editOf(d) }],
                    cursor: 0,
                  }))
                }
              >
                Clear history
              </Button>
            </div>
          </Section>
        ) : tab === "Layers" ? (
          <Section title="Image layers">
            <div className="layers-list">
              {[...edit.marks].reverse().map((m) => (
                <div
                  key={m.id}
                  className={`layer ${p.selected.includes(m.id) ? "selected" : ""}`}
                  draggable
                  onDragStart={(e) =>
                    e.dataTransfer.setData("text/pastelens-layer", m.id)
                  }
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    reorder(
                      e.dataTransfer.getData("text/pastelens-layer"),
                      m.id,
                    );
                  }}
                >
                  <button onClick={(e) => p.select(m.id, e.shiftKey)}>
                    {m.name ?? m.kind}
                  </button>
                  <Button
                    icon={m.hidden ? EyeOff : Eye}
                    aria-label={m.hidden ? "Show layer" : "Hide layer"}
                    onClick={() =>
                      change("Changed layer visibility", (e) => ({
                        ...e,
                        marks: e.marks.map((item) =>
                          item.id === m.id
                            ? { ...item, hidden: !item.hidden }
                            : item,
                        ),
                      }))
                    }
                  />
                  <Button
                    icon={m.locked ? Lock : LockOpen}
                    aria-label={m.locked ? "Unlock layer" : "Lock layer"}
                    onClick={() =>
                      change("Changed layer lock", (e) => ({
                        ...e,
                        marks: e.marks.map((item) =>
                          item.id === m.id
                            ? { ...item, locked: !item.locked }
                            : item,
                        ),
                      }))
                    }
                  />
                </div>
              ))}
              <div className="layer base">
                <ImageIcon size={15} /> Base image
              </div>
            </div>
            {mark && (
              <>
                <Field label="Layer name">
                  <input
                    value={mark.name ?? mark.kind}
                    onChange={(e) => update({ name: e.target.value })}
                  />
                </Field>
                <Slider
                  label="Layer opacity"
                  value={mark.style.opacity}
                  onChange={(opacity) =>
                    previewSetting("Layer opacity", (e) => ({
                      ...e,
                      marks: e.marks.map((m) =>
                        m.id === mark.id
                          ? { ...m, style: { ...m.style, opacity } }
                          : m,
                      ),
                    }))
                  }
                  onCommit={p.commit}
                  reset={100}
                />
                <div className="field-row">
                  <Button
                    icon={ArrowUp}
                    aria-label="Bring to front"
                    onClick={() =>
                      reorder(mark.id, edit.marks.at(-1)?.id ?? "")
                    }
                  />
                  <Button
                    icon={ArrowDown}
                    aria-label="Send to back"
                    onClick={() => reorder(mark.id, edit.marks[0]?.id ?? "")}
                  />
                  <Button
                    icon={Copy}
                    aria-label="Duplicate layer"
                    onClick={() =>
                      change("Duplicated layer", (e) => ({
                        ...e,
                        marks: [
                          ...e.marks,
                          { ...mark, id: crypto.randomUUID() },
                        ],
                      }))
                    }
                  />
                  <Button
                    icon={Trash2}
                    aria-label="Delete layer"
                    disabled={mark.locked}
                    onClick={() =>
                      change("Deleted layer", (e) => ({
                        ...e,
                        marks: e.marks.filter((m) => m.id !== mark.id),
                      }))
                    }
                  />
                </div>
              </>
            )}
            <Button onClick={p.addLayer}>Add image layer</Button>
            <Button onClick={p.flatten}>Flatten layers</Button>
          </Section>
        ) : (
          <>
            {p.tool === "crop" && (
              <Section title="Crop">
                <Select
                  label="Aspect ratio"
                  options={Object.keys(ratios)}
                  value={p.ratioName}
                  onChange={(name) => {
                    p.setRatio(name);
                    if (p.crop && ratios[name]) {
                      const r =
                        ratios[name] === -1 ? d.width / d.height : ratios[name];
                      const width = Math.min(d.width, d.height * r),
                        height = width / r;
                      p.setCrop(
                        cropBox(
                          {
                            x: (d.width - width) / 2,
                            y: (d.height - height) / 2,
                            width,
                            height,
                          },
                          d,
                        ),
                      );
                    }
                  }}
                />
                {p.ratioName === "Custom" && (
                  <Field label="Custom width / height ratio">
                    <input
                      type="number"
                      min=".05"
                      max="20"
                      step=".05"
                      value={p.customRatio}
                      onChange={(e) =>
                        p.setCustomRatio(
                          clamp(Number(e.target.value), 0.05, 20),
                        )
                      }
                    />
                  </Field>
                )}
                <Select
                  label="Crop shape"
                  options={["rectangle", "circle", "rounded"]}
                  value={p.cropShape}
                  onChange={p.setCropShape}
                />
                {p.crop && (
                  <>
                    <div className="field-row">
                      <NumberField
                        label="Crop X"
                        value={p.crop.x}
                        onChange={(x) => setBox({ x })}
                      />
                      <NumberField
                        label="Crop Y"
                        value={p.crop.y}
                        onChange={(y) => setBox({ y })}
                      />
                    </div>
                    <div className="field-row">
                      <NumberField
                        label="Crop width"
                        min={1}
                        value={p.crop.width}
                        onChange={(width) => setBox({ width })}
                      />
                      <NumberField
                        label="Crop height"
                        min={1}
                        value={p.crop.height}
                        onChange={(height) => setBox({ height })}
                      />
                    </div>
                    <Button
                      className="primary"
                      onClick={() => p.crop && crop(p.crop)}
                    >
                      Apply crop
                    </Button>
                  </>
                )}
                <div className="field-row">
                  <Button onClick={() => p.setCrop({ x: 0, y: 0, ...d })}>
                    Reset crop
                  </Button>
                  <Button onClick={() => p.setCrop(null)}>Cancel crop</Button>
                </div>
                <Button onClick={() => void trim()}>
                  Trim transparent borders
                </Button>
              </Section>
            )}
            {p.tool === "transform" && (
              <Section title="Rotate & transform">
                <div className="field-row">
                  {[-90, 90, 180].map((n) => (
                    <Button
                      key={n}
                      onClick={() =>
                        apply("Rotated " + n + "°", rotation(d, n))
                      }
                    >
                      {n}°
                    </Button>
                  ))}
                </div>
                <Slider
                  label="Rotation angle"
                  min={-180}
                  max={180}
                  value={angle}
                  onChange={setAngle}
                />
                <Button
                  onClick={() => {
                    apply("Rotated image", rotation(d, angle));
                    setAngle(0);
                  }}
                >
                  Apply rotation
                </Button>
                <div className="field-row">
                  <Button
                    onClick={() =>
                      apply("Flipped horizontally", {
                        size: d,
                        matrix: [-1, 0, 0, 1, d.width, 0],
                      })
                    }
                  >
                    Flip horizontal
                  </Button>
                  <Button
                    onClick={() =>
                      apply("Flipped vertically", {
                        size: d,
                        matrix: [1, 0, 0, -1, 0, d.height],
                      })
                    }
                  >
                    Flip vertical
                  </Button>
                </div>
                <Slider
                  label="Horizontal skew"
                  min={-60}
                  max={60}
                  value={skew}
                  onChange={setSkew}
                />
                <Button
                  onClick={() => {
                    const k = Math.tan((skew * Math.PI) / 180);
                    apply("Skewed image", {
                      size: {
                        width: Math.ceil(d.width + Math.abs(k * d.height)),
                        height: d.height,
                      },
                      matrix: [1, 0, k, 1, k < 0 ? -k * d.height : 0, 0],
                    });
                    setSkew(0);
                  }}
                >
                  Apply skew
                </Button>
                <Button
                  onClick={() =>
                    change("Reset geometry", (e) => {
                      const combined = e.geometry.reduce(
                        (a, g) => multiply(g.matrix, a),
                        identity,
                      );
                      const inverse = new DOMMatrix(combined).inverse();
                      return {
                        ...e,
                        geometry: [],
                        marks: e.marks.map((m) => ({
                          ...m,
                          matrix: multiply(
                            [
                              inverse.a,
                              inverse.b,
                              inverse.c,
                              inverse.d,
                              inverse.e,
                              inverse.f,
                            ],
                            m.matrix ?? identity,
                          ),
                        })),
                      };
                    })
                  }
                >
                  Reset transforms
                </Button>
              </Section>
            )}
            {p.tool === "resize" && (
              <Section title="Resize">
                <Select
                  label="Resize mode"
                  value={resizeMode}
                  options={["Image", "Canvas"]}
                  onChange={setResizeMode}
                />
                <div className="field-row">
                  <NumberField
                    label="Width"
                    min={1}
                    value={width}
                    onChange={(n) => {
                      setWidth(n);
                      if (lock)
                        setHeight(
                          Math.max(1, Math.round((n * d.height) / d.width)),
                        );
                    }}
                  />
                  <NumberField
                    label="Height"
                    min={1}
                    value={height}
                    onChange={(n) => {
                      setHeight(n);
                      if (lock)
                        setWidth(
                          Math.max(1, Math.round((n * d.width) / d.height)),
                        );
                    }}
                  />
                </div>
                <NumberField
                  label="Scale percentage"
                  min={1}
                  max={3200}
                  value={Math.round((width / d.width) * 100)}
                  onChange={(n) => {
                    setWidth(Math.max(1, Math.round((d.width * n) / 100)));
                    setHeight(Math.max(1, Math.round((d.height * n) / 100)));
                  }}
                />
                <Select
                  label="Resolution preset"
                  value=""
                  options={[
                    ["", "Choose a preset"],
                    "256",
                    "512",
                    "720",
                    "1080",
                    "1440",
                    "2160",
                  ]}
                  onChange={(n) => {
                    if (n) {
                      setHeight(Number(n));
                      setWidth(Math.round((Number(n) * d.width) / d.height));
                    }
                  }}
                />
                <Check
                  label="Maintain aspect ratio"
                  checked={lock}
                  onChange={setLock}
                />
                {resizeMode === "Image" ? (
                  <>
                    <Check
                      label="Prevent upscaling"
                      checked={noUpscale}
                      onChange={setNoUpscale}
                    />
                    <Select
                      label="Resampling quality"
                      value={resampling}
                      options={["high", "medium", "low"]}
                      onChange={setResampling}
                    />
                  </>
                ) : (
                  <Select
                    label="Canvas anchor"
                    value={anchor}
                    options={[
                      "Top left",
                      "Top",
                      "Top right",
                      "Left",
                      "Center",
                      "Right",
                      "Bottom left",
                      "Bottom",
                      "Bottom right",
                    ]}
                    onChange={setAnchor}
                  />
                )}
                <Button
                  className="primary"
                  onClick={() => {
                    if (
                      noUpscale &&
                      resizeMode === "Image" &&
                      (width > d.width || height > d.height)
                    ) {
                      toast.error("Upscaling is disabled.");
                      return;
                    }
                    const a = anchor.toLowerCase();
                    apply("Resized " + resizeMode.toLowerCase(), {
                      size: { width, height },
                      matrix:
                        resizeMode === "Image"
                          ? [width / d.width, 0, 0, height / d.height, 0, 0]
                          : [
                              1,
                              0,
                              0,
                              1,
                              (width - d.width) *
                                (a.includes("left")
                                  ? 0
                                  : a.includes("right")
                                    ? 1
                                    : 0.5),
                              (height - d.height) *
                                (a.includes("top")
                                  ? 0
                                  : a.includes("bottom")
                                    ? 1
                                    : 0.5),
                            ],
                      quality:
                        resampling === "high"
                          ? "high"
                          : resampling === "medium"
                            ? "medium"
                            : "low",
                    });
                  }}
                >
                  Apply resize
                </Button>
                <Button onClick={() => void trim()}>
                  Trim canvas to content
                </Button>
              </Section>
            )}
            {p.tool === "adjust" && (
              <>
                {[adjustmentNames.slice(0, 9), adjustmentNames.slice(9)].map(
                  (group, i) => (
                    <Section
                      key={i}
                      title={i ? "Advanced adjustments" : "Adjustments"}
                      initial={!i}
                    >
                      {group.map((name) => (
                        <Slider
                          key={name}
                          label={name}
                          min={
                            name === "Opacity"
                              ? -100
                              : [
                                    "Blur",
                                    "Sharpness",
                                    "Grain",
                                    "Noise reduction",
                                    "Vignette",
                                    "Threshold",
                                    "Posterization",
                                  ].includes(name)
                                ? 0
                                : -100
                          }
                          max={name === "Opacity" ? 0 : 100}
                          value={edit.adjustments[name] ?? 0}
                          onChange={(value) =>
                            previewSetting(name, (e) => ({
                              ...e,
                              adjustments: { ...e.adjustments, [name]: value },
                            }))
                          }
                          onCommit={p.commit}
                        />
                      ))}
                    </Section>
                  ),
                )}
                <Section title="Presets">
                  <Button
                    onClick={() =>
                      change("Reset adjustments", (e) => ({
                        ...e,
                        adjustments: {},
                      }))
                    }
                  >
                    Reset all adjustments
                  </Button>
                  <Button
                    onClick={() => {
                      const name = window.prompt("Adjustment preset name");
                      if (name?.trim()) {
                        const next = {
                          ...presets,
                          [name.trim()]: edit.adjustments,
                        };
                        setPresets(next);
                        localStorage.setItem(
                          "pastelens-adjustments",
                          JSON.stringify(next),
                        );
                      }
                    }}
                  >
                    Save adjustment preset
                  </Button>
                  {Object.keys(presets).length > 0 && (
                    <Select
                      label="Apply preset"
                      options={[
                        ["", "Choose a preset"],
                        ...Object.keys(presets),
                      ]}
                      value=""
                      onChange={(name) => {
                        if (presets[name])
                          change("Applied " + name, (e) => ({
                            ...e,
                            adjustments: presets[name],
                          }));
                      }}
                    />
                  )}
                </Section>
              </>
            )}
            {p.tool === "filters" && (
              <Section title="Filters">
                <div className="filter-grid">
                  {Object.keys(filters).map((name) => (
                    <button
                      key={name}
                      className={edit.filter === name ? "selected" : ""}
                      onClick={() =>
                        change("Applied " + name, (e) => ({
                          ...e,
                          filter: name,
                        }))
                      }
                    >
                      {thumbs[name] && <img src={thumbs[name]} alt="" />}
                      <span>{name}</span>
                    </button>
                  ))}
                </div>
                <Slider
                  label="Filter intensity"
                  value={edit.intensity}
                  onChange={(value) =>
                    previewSetting("Filter intensity", (e) => ({
                      ...e,
                      intensity: value,
                    }))
                  }
                  onCommit={p.commit}
                  reset={100}
                />
                <Button
                  onClick={() =>
                    change("Reset filter", (e) => ({
                      ...e,
                      filter: "Original",
                      intensity: 100,
                    }))
                  }
                >
                  Reset filter
                </Button>
                <Button
                  onClick={() => {
                    const name = window.prompt("Filter preset name");
                    if (name?.trim()) {
                      const next = {
                        ...filterPresets,
                        [name.trim()]: {
                          name: edit.filter,
                          intensity: edit.intensity,
                        },
                      };
                      setFilterPresets(next);
                      localStorage.setItem(
                        "pastelens-filters",
                        JSON.stringify(next),
                      );
                    }
                  }}
                >
                  Save filter preset
                </Button>
                {Object.keys(filterPresets).length > 0 && (
                  <Select
                    label="Apply saved filter"
                    value=""
                    options={[
                      ["", "Choose a filter"],
                      ...Object.keys(filterPresets),
                    ]}
                    onChange={(name) => {
                      const saved = filterPresets[name];
                      if (saved)
                        change("Applied " + name, (e) => ({
                          ...e,
                          filter: saved.name,
                          intensity: saved.intensity,
                        }));
                    }}
                  />
                )}
              </Section>
            )}
            {([
              "brush",
              "highlighter",
              "text",
              "shapes",
              "arrow",
              "censor",
            ].includes(p.tool) ||
              (p.tool === "move" && mark)) && (
              <Section
                title={
                  p.tool === "censor"
                    ? "Blur & redact"
                    : p.tool === "text"
                      ? "Text"
                      : p.tool === "move"
                        ? "Selected layer"
                        : "Annotation style"
                }
              >
                {p.tool === "brush" && (
                  <Select
                    label="Brush type"
                    value={p.shape}
                    options={["brush", "pencil", "marker"]}
                    onChange={p.setShape}
                  />
                )}
                {p.tool === "shapes" && (
                  <Select
                    label="Shape"
                    value={p.shape}
                    options={[
                      "rect",
                      "rounded",
                      "circle",
                      "ellipse",
                      "triangle",
                      "polygon",
                      "line",
                      "bubble",
                      "number",
                      "check",
                      "cross",
                    ]}
                    onChange={p.setShape}
                  />
                )}
                {p.tool === "arrow" && (
                  <Select
                    label="Arrow type"
                    value={p.shape}
                    options={["arrow", "double arrow"]}
                    onChange={p.setShape}
                  />
                )}
                {p.tool === "censor" && (
                  <>
                    <Select
                      label="Censor effect"
                      value={p.censor}
                      options={["redact", "blur", "pixelate", "mosaic"]}
                      onChange={p.setCensor}
                    />
                    <Select
                      label="Mask shape"
                      value={p.mask}
                      options={["rectangle", "circle", "freehand"]}
                      onChange={p.setMask}
                    />
                    <p className="muted">
                      {p.censor === "redact"
                        ? "Solid redaction replaces the hidden pixels in image exports. Editable project files retain the original."
                        : "Blur, pixelation and mosaic obscure details visually. Use solid redaction for sensitive information."}
                    </p>
                    {p.censor !== "redact" && (
                      <NumberField
                        label="Effect strength"
                        min={2}
                        max={100}
                        value={p.brush.intensity}
                        onChange={(intensity) => changeBrush({ intensity })}
                      />
                    )}
                  </>
                )}
                {isText && (
                  <>
                    <Field label="Text content">
                      <textarea
                        rows={3}
                        placeholder="Click the canvas to type"
                        disabled={mark?.locked}
                        value={p.editingText?.text ?? (mark?.kind === "text" ? (mark.text ?? "") : p.text)}
                        onChange={(e) => {
                          if (mark?.kind === "text")
                            update({ text: e.target.value });
                          else p.setText(e.target.value);
                        }}
                      />
                    </Field>
                    <Select
                      label="Font family"
                      value={p.brush.font}
                      options={[
                        "Arial",
                        "Georgia",
                        "Segoe UI",
                        "Courier New",
                        "Times New Roman",
                        "Verdana",
                      ]}
                      onChange={(font) => changeBrush({ font })}
                    />
                    <Select
                      label="Weight"
                      value={p.brush.weight}
                      options={[
                        ["400", "Regular"],
                        ["600", "Semibold"],
                        ["700", "Bold"],
                      ]}
                      onChange={(weight) => changeBrush({ weight })}
                    />
                    <Select
                      label="Text alignment"
                      value={p.brush.align}
                      options={["left", "center", "right"]}
                      onChange={(align) =>
                        changeBrush({
                          align:
                            align === "center" || align === "right"
                              ? align
                              : "left",
                        })
                      }
                    />
                    <NumberField
                      label="Font size"
                      min={4}
                      max={500}
                      value={p.brush.fontSize}
                      onChange={(fontSize) => changeBrush({ fontSize })}
                    />
                    <Check
                      label="Italic"
                      checked={p.brush.italic}
                      onChange={(italic) => changeBrush({ italic })}
                    />
                    <Check
                      label="Underline"
                      checked={p.brush.underline}
                      onChange={(underline) => changeBrush({ underline })}
                    />
                    <Check
                      label="Text background"
                      checked={p.brush.background !== "transparent"}
                      onChange={(enabled) =>
                        changeBrush({
                          background: enabled ? "#ffffff" : "transparent",
                        })
                      }
                    />
                    {p.brush.background !== "transparent" && (
                      <Field label="Text background color">
                        <input
                          type="color"
                          value={p.brush.background}
                          onChange={(e) =>
                            changeBrush({ background: e.target.value })
                          }
                        />
                      </Field>
                    )}
                  </>
                )}
                <Field label="Color">
                  <input
                    type="color"
                    value={p.brush.color}
                    onChange={(e) => changeBrush({ color: e.target.value })}
                  />
                </Field>
                <div className="palette ink-colors" role="group" aria-label="Ink colors">
                  {Object.entries(inkColors).map(([name, color]) => (
                    <button
                      key={name}
                      type="button"
                      title={name}
                      aria-label={name + " ink"}
                      aria-pressed={p.brush.color === color}
                      style={{ background: color }}
                      onClick={() => changeBrush({ color })}
                    />
                  ))}
                </div>
                {p.tool === "shapes" && (
                  <>
                    <Check
                      label="Fill shape"
                      checked={p.brush.fill !== "transparent"}
                      onChange={(enabled) =>
                        changeBrush({
                          fill: enabled ? "#8b7cf6" : "transparent",
                        })
                      }
                    />
                    {p.brush.fill !== "transparent" && (
                      <Field label="Fill color">
                        <input
                          type="color"
                          value={p.brush.fill}
                          onChange={(e) =>
                            changeBrush({ fill: e.target.value })
                          }
                        />
                      </Field>
                    )}
                  </>
                )}
                {!isText && (
                  <NumberField
                    label="Stroke width"
                    min={1}
                    max={240}
                    value={p.brush.width}
                    onChange={(width) => changeBrush({ width })}
                  />
                )}
                <NumberField
                  label="Opacity"
                  min={0}
                  max={100}
                  value={p.brush.opacity}
                  onChange={(opacity) => changeBrush({ opacity })}
                />
                {!isText && (
                  <Check
                    label="Dashed stroke"
                    checked={p.brush.dashed}
                    onChange={(dashed) => changeBrush({ dashed })}
                  />
                )}
                {mark && !mark.locked && (
                  <Button
                    icon={Trash2}
                    onClick={() =>
                      change("Deleted layer", (e) => ({
                        ...e,
                        marks: e.marks.filter((m) => m.id !== mark.id),
                      }))
                    }
                  >
                    Delete selected layer
                  </Button>
                )}
              </Section>
            )}
            {p.tool === "eyedropper" && (
              <Section title="Color inspector">
                {p.sample ? (
                  <>
                    <div
                      className="color-sample"
                      style={{ background: p.sample.hex }}
                    />
                    <dl className="info-list">
                      {Object.entries(p.sample).map(([key, val]) => (
                        <div key={key}>
                          <dt>{key.toUpperCase()}</dt>
                          <dd>{val}</dd>
                        </div>
                      ))}
                    </dl>
                    <Button
                      icon={Copy}
                      onClick={() =>
                        navigator.clipboard
                          .writeText(p.sample?.hex ?? "")
                          .then(() => toast.success("Color copied."))
                          .catch(() =>
                            toast.error("Clipboard access is unavailable."),
                          )
                      }
                    >
                      Copy HEX
                    </Button>
                  </>
                ) : (
                  <p className="muted">
                    Select a pixel on the image to sample its exact color.
                  </p>
                )}
                <div className="palette">
                  {p.colors.map((c) => (
                    <button
                      key={c.hex}
                      title={c.hex}
                      aria-label={"Copy " + c.hex}
                      style={{ background: c.hex }}
                      onClick={() =>
                        void navigator.clipboard
                          .writeText(c.hex)
                          .catch(() =>
                            toast.error("Clipboard access is unavailable."),
                          )
                      }
                    />
                  ))}
                </div>
                <NumberField
                  label="Palette colors"
                  min={2}
                  max={20}
                  value={paletteCount}
                  onChange={setPaletteCount}
                />
                <Button onClick={() => void analyze()}>
                  Extract image palette
                </Button>
                {palette.length > 0 && (
                  <>
                    <div className="palette">
                      {palette.map((color) => (
                        <span
                          key={color}
                          title={color}
                          style={{ background: color }}
                        />
                      ))}
                    </div>
                    <div className="field-row">
                      <Button
                        onClick={() =>
                          download(
                            new Blob([JSON.stringify(palette, null, 2)], {
                              type: "application/json",
                            }),
                            "palette.json",
                          )
                        }
                      >
                        Save JSON
                      </Button>
                      <Button
                        onClick={() =>
                          download(
                            new Blob(
                              [
                                ":root {\n" +
                                  palette
                                    .map((c, i) => `  --color-${i + 1}: ${c};`)
                                    .join("\n") +
                                  "\n}",
                              ],
                              { type: "text/css" },
                            ),
                            "palette.css",
                          )
                        }
                      >
                        Save CSS
                      </Button>
                    </div>
                  </>
                )}
                {bins.length > 0 && (
                  <div className="histogram" aria-label="Luminance histogram">
                    {bins.map((v, i) => (
                      <span
                        key={i}
                        style={{
                          height: (100 * v) / Math.max(...bins, 1) + "%",
                        }}
                      />
                    ))}
                  </div>
                )}
              </Section>
            )}
            {p.tool === "frame" && (
              <Section title="Screenshot framing">
                <Select
                  label="Frame preset"
                  value=""
                  options={[
                    ["", "Choose a preset"],
                    "Minimal",
                    "Professional",
                    "Developer",
                    "Social media",
                    "Portfolio",
                    "Documentation",
                  ]}
                  onChange={(name) => {
                    if (name)
                      change("Applied frame preset", (e) => ({
                        ...e,
                        frame: {
                          ...initialEdit().frame,
                          padding: name === "Minimal" ? 24 : 64,
                          radius: 12,
                          shadow: name === "Minimal" ? 0 : 24,
                          color: "#262936",
                          second: "#7460ea",
                          gradient: ["Social media", "Portfolio"].includes(
                            name,
                          ),
                          chrome: name === "Developer" ? "browser" : "none",
                        },
                      }));
                  }}
                />
                <NumberField
                  label="Padding"
                  max={1000}
                  value={edit.frame.padding}
                  onChange={(padding) =>
                    change("Changed frame padding", (e) => ({
                      ...e,
                      frame: { ...e.frame, padding },
                    }))
                  }
                />
                <NumberField
                  label="Corner radius"
                  max={300}
                  value={edit.frame.radius}
                  onChange={(radius) =>
                    change("Changed frame corners", (e) => ({
                      ...e,
                      frame: { ...e.frame, radius },
                    }))
                  }
                />
                <NumberField
                  label="Shadow strength"
                  max={150}
                  value={edit.frame.shadow}
                  onChange={(shadow) =>
                    change("Changed frame shadow", (e) => ({
                      ...e,
                      frame: { ...e.frame, shadow },
                    }))
                  }
                />
                <NumberField
                  label="Border width"
                  max={40}
                  value={edit.frame.border}
                  onChange={(border) =>
                    change("Changed frame border", (e) => ({
                      ...e,
                      frame: { ...e.frame, border },
                    }))
                  }
                />
                <Select
                  label="Window frame"
                  value={edit.frame.chrome}
                  options={["none", "browser", "desktop"]}
                  onChange={(chrome) =>
                    change("Changed window frame", (e) => ({
                      ...e,
                      frame: { ...e.frame, chrome },
                    }))
                  }
                />
                <Field label="Backdrop color">
                  <input
                    type="color"
                    value={edit.frame.color}
                    onChange={(e) => {
                      const color = e.target.value;
                      change("Changed backdrop", (v) => ({
                        ...v,
                        frame: { ...v.frame, color },
                      }));
                    }}
                  />
                </Field>
                <Check
                  label="Gradient backdrop"
                  checked={edit.frame.gradient}
                  onChange={(gradient) =>
                    change("Changed backdrop", (e) => ({
                      ...e,
                      frame: { ...e.frame, gradient },
                    }))
                  }
                />
                <Field label="Accent color">
                  <input
                    type="color"
                    value={edit.frame.second}
                    onChange={(e) => {
                      const second = e.target.value;
                      change("Changed frame accent", (v) => ({
                        ...v,
                        frame: { ...v.frame, second },
                      }));
                    }}
                  />
                </Field>
                <Button onClick={p.watermark}>Add text watermark</Button>
                <Button
                  onClick={() =>
                    change("Removed frame", (e) => ({
                      ...e,
                      frame: initialEdit().frame,
                    }))
                  }
                >
                  Remove frame
                </Button>
              </Section>
            )}
            {p.tool === "zoom" && (
              <Section title="Zoom & view">
                <div className="field-row">
                  <Button onClick={() => p.view?.fit()}>Fit canvas</Button>
                  <Button onClick={() => p.view?.fit("actual")}>
                    Actual size
                  </Button>
                </div>
                <div className="field-row">
                  <Button onClick={() => p.view?.fit("width")}>
                    Fit width
                  </Button>
                  <Button onClick={() => p.view?.fit("height")}>
                    Fit height
                  </Button>
                </div>
                <Check
                  label="Smooth rendering"
                  checked={settings.smooth}
                  onChange={(smooth) => store.prefs({ smooth })}
                />
                <Check
                  label="Pixel grid at high zoom"
                  checked={settings.grid}
                  onChange={(grid) => store.prefs({ grid })}
                />
                <Check
                  label="Rulers and guides"
                  checked={settings.rulers}
                  onChange={(rulers) => store.prefs({ rulers })}
                />
              </Section>
            )}
            <Section title="Image information" initial={p.tool === "move"}>
              <dl className="info-list">
                {Object.entries({
                  Filename: doc.name,
                  Format: doc.blob.type || "Browser image",
                  Original: `${doc.size.width} × ${doc.size.height}`,
                  Current: `${outputSize(doc, edit).width} × ${outputSize(doc, edit).height}`,
                  Size: fileSize(doc.blob.size),
                  "Aspect ratio": (d.width / d.height).toFixed(3),
                  Megapixels: ((d.width * d.height) / 1e6).toFixed(2),
                  Transparency:
                    hasAlpha === undefined
                      ? "Analyze to inspect"
                      : hasAlpha
                        ? "Present"
                        : "Opaque",
                }).map(([name, value]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <Button onClick={() => void inspectMetadata()}>
                Show available metadata
              </Button>
              {metadata.length > 0 && (
                <ul className="muted">
                  {metadata.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
              <Button onClick={() => void analyze()}>Analyze pixels</Button>
              <Button
                icon={Copy}
                onClick={() =>
                  void navigator.clipboard
                    .writeText(
                      `${doc.name}\n${d.width} × ${d.height}\n${doc.blob.type}\n${fileSize(doc.blob.size)}`,
                    )
                    .then(() => toast.success("Image information copied."))
                    .catch(() =>
                      toast.error("Clipboard access is unavailable."),
                    )
                }
              >
                Copy information
              </Button>
            </Section>
            <Section
              title="Canvas background"
              initial={["move", "zoom", "background"].includes(p.tool)}
            >
              {bg}
              {settings.background === "custom" && (
                <Field label="Custom canvas color">
                  <input
                    type="color"
                    value={settings.custom}
                    onChange={(e) => store.prefs({ custom: e.target.value })}
                  />
                </Field>
              )}
            </Section>
          </>
        )}
      </div>
      <button className="inspector-footer" onClick={p.shortcuts}>
        <Keyboard size={16} /> Keyboard shortcuts <kbd>?</kbd>
      </button>
    </aside>
  );
}
