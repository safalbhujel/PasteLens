import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useHotkeys } from "react-hotkeys-hook";
import {
  ArrowDownToLine,
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  Blend,
  Brush,
  ChevronDown,
  Clipboard,
  ClipboardPaste,
  Copy,
  Crop,
  Eraser,
  Expand,
  FolderOpen,
  Frame,
  Hand,
  Highlighter,
  Image as ImageIcon,
  Keyboard,
  Layers,
  Link,
  Maximize,
  Menu as MenuIcon,
  Minus,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightOpen,
  Pipette,
  Plus,
  Redo2,
  RotateCw,
  Scan,
  Settings2,
  Shapes,
  ShieldCheck,
  SlidersHorizontal,
  SquareDashed,
  Sun,
  Type,
  Undo2,
  X,
  ZoomIn,
} from "lucide-react";
import { toast } from "sonner";
import { Button, Field, Menu, Modal, type Action } from "./ui";
import { defaultBrush, Inspector, ratios, type Sample } from "./Inspector";
import {
  ExportDialog,
  ProductivityDialog,
  SearchDialog,
  SettingsDialog,
} from "./Dialogs";
import {
  Viewport,
  initialView,
  type Compare,
  type View,
  type ViewApi,
} from "./Viewport";
import {
  clamp,
  dimensions,
  editOf,
  identity,
  initialEdit,
  outputSize,
  useStudio,
  defaults,
  type Box,
  type Brush as BrushStyle,
  type DocumentModel,
  type Edit,
  type Mark,
  type Point,
} from "./model";
import {
  cleanName,
  copyImage,
  download,
  encode,
  exportImage,
  fileSize,
  openImage,
  openProject,
  openUrl,
  readSession,
  saveProject,
  writeSession,
  dataURL,
} from "./files";
import { canvas, render } from "./render";
import { colorData } from "./pixels";
import { Art } from "./Art";

const base = import.meta.env.BASE_URL;
const logo = base + "icon.svg",
  sampleURL = base + "alpine-lake.webp";
const tools = [
  { id: "move", name: "Move", icon: Hand },
  { id: "zoom", name: "Zoom", icon: ZoomIn },
  { id: "crop", name: "Crop", icon: Crop },
  { id: "transform", name: "Transform", icon: RotateCw },
  { id: "resize", name: "Resize", icon: Scan },
  { id: "adjust", name: "Adjust", icon: SlidersHorizontal },
  { id: "filters", name: "Filters", icon: Blend },
  { id: "brush", name: "Brush", icon: Brush },
  { id: "highlighter", name: "Highlight", icon: Highlighter },
  { id: "text", name: "Text", icon: Type },
  { id: "shapes", name: "Shapes", icon: Shapes },
  { id: "arrow", name: "Arrow", icon: ArrowDownRight },
  { id: "eraser", name: "Eraser", icon: Eraser },
  { id: "censor", name: "Redact", icon: ShieldCheck },
  { id: "eyedropper", name: "Eyedropper", icon: Pipette },
  { id: "background", name: "Background", icon: SquareDashed },
  { id: "frame", name: "Framing", icon: Frame },
];
const toolKeys: Record<string, string> = {
  move: "h",
  crop: "c",
  transform: "r",
  brush: "b",
  text: "t",
  eyedropper: "i",
  eraser: "e",
};
type InstallEvent = Event & { prompt: () => Promise<void> };
type DialogName =
  | "export"
  | "settings"
  | "shortcuts"
  | "commands"
  | "url"
  | "batch"
  | "compose"
  | "close"
  | "rename"
  | "watermark"
  | "text"
  | "recent"
  | "";
const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
const message = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;
export function App() {
  const store = useStudio(),
    { settings, docs, active } = store;
  const doc = docs.find((item) => item.id === active);
  const [draft, setDraft] = useState<{
      id: string;
      label: string;
      edit: Edit;
    }>(),
    draftRef = useRef<typeof draft>(undefined);
  const edit = doc && (draft?.id === doc.id ? draft.edit : editOf(doc));
  const [tool, setTool] = useState("move"),
    [dialog, setDialog] = useState<DialogName>(""),
    [views, setViews] = useState<Record<string, View>>({}),
    [zoomText, setZoomText] = useState("100");
  const [crop, setCrop] = useState<Box | null>(null),
    [ratioName, setRatio] = useState("Freeform"),
    [customRatio, setCustomRatio] = useState(1),
    [cropShape, setCropShape] = useState("rectangle");
  const [brush, setBrush] = useState<BrushStyle>(defaultBrush),
    [shape, setShape] = useState("rect"),
    [censor, setCensor] = useState("redact"),
    [mask, setMask] = useState("rectangle"),
    [text, setText] = useState("");
  const [selected, setSelected] = useState<string[]>([]),
    [compare, setCompare] = useState<Compare>("off"),
    [split, setSplit] = useState(0.5);
  const [position, setPosition] = useState<Point>(),
    [sample, setSample] = useState<Sample>(),
    [colors, setColors] = useState<Sample[]>([]);
  const [loading, setLoading] = useState(false),
    [dragging, setDragging] = useState(false),
    [mobilePanel, setMobilePanel] = useState(false),
    [install, setInstall] = useState<InstallEvent>();
  const [value, setValue] = useState(""),
    [closing, setClosing] = useState<string[]>([]),
    [closed, setClosed] = useState<DocumentModel[]>([]),
    [dark, setDark] = useState(true);
  const [pendingText, setPendingText] = useState<Mark>(),
    [fullscreen, setFullscreen] = useState(false);
  const file = useRef<HTMLInputElement>(null),
    layerFile = useRef<HTMLInputElement>(null),
    api = useRef<ViewApi>(undefined),
    app = useRef<HTMLDivElement>(null);
  const pixelCache = useRef<{
      edit: Edit;
      id: string;
      node: HTMLCanvasElement;
    } | null>(null),
    positionFrame = useRef(0),
    latestPoint = useRef<Point | undefined>(undefined),
    restoreDone = useRef(false),
    objectClipboard = useRef<Mark[]>([]),
    pointerDrag = useRef(0);
  const view = views[active] ?? initialView;
  const newDraft = (label: string, fn: (edit: Edit) => Edit) => {
    if (!doc) return;
    const next = {
      id: doc.id,
      label,
      edit: fn(
        draftRef.current?.id === doc.id ? draftRef.current.edit : editOf(doc),
      ),
    };
    draftRef.current = next;
    setDraft(next);
  };
  const commit = () => {
    const pending = draftRef.current;
    if (pending && useStudio.getState().active === pending.id)
      store.edit(pending.label, () => pending.edit);
    draftRef.current = undefined;
    setDraft(undefined);
  };
  const resetInteraction = () => {
    draftRef.current = undefined;
    setDraft(undefined);
    setSelected([]);
    setCompare("off");
    setPosition(undefined);
    setSample(undefined);
    setCrop(null);
    setTool("move");
  };
  const activate = (id: string) => {
    if (id !== active) {
      commit();
      resetInteraction();
      store.setActive(id);
    }
  };
  const setView = (next: View) => {
    setViews((old) => ({ ...old, [active]: next }));
    if (!next.fit) setZoomText(String(Math.round(next.zoom * 100)));
  };
  const fit = (mode?: "width" | "height" | "actual") => api.current?.fit(mode);
  const zoom = (factor: number) =>
    api.current?.zoom(
      clamp(((Number(zoomText) || 100) / 100) * factor, 0.05, 32),
    );
  useEffect(() => {
    const preference = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => {
      const flag =
        settings.theme === "dark" ||
        (settings.theme === "system" && preference.matches);
      setDark(flag);
      document.documentElement.dataset.theme = flag ? "dark" : "light";
    };
    sync();
    preference.addEventListener("change", sync);
    return () => preference.removeEventListener("change", sync);
  }, [settings.theme]);
  useEffect(() => {
    const listener = (e: Event) => {
      e.preventDefault();
      if ("prompt" in e && typeof e.prompt === "function")
        setInstall(e as InstallEvent);
    };
    const full = () => setFullscreen(Boolean(document.fullscreenElement));
    window.addEventListener("beforeinstallprompt", listener);
    document.addEventListener("fullscreenchange", full);
    return () => {
      window.removeEventListener("beforeinstallprompt", listener);
      document.removeEventListener("fullscreenchange", full);
    };
  }, []);
  useEffect(() => {
    const current = useStudio.getState();
    if (current.settings.autosave && !current.settings.private) {
      void readSession()
        .then((saved) => {
          if (!useStudio.getState().docs.length && saved.length)
            useStudio.getState().add(saved);
        })
        .catch(() => toast.error("The local session could not be restored."))
        .finally(() => {
          restoreDone.current = true;
        });
    } else restoreDone.current = true;
  }, []);
  useEffect(() => {
    if (!restoreDone.current || settings.private || !settings.autosave) return;
    const timer = setTimeout(() => {
      void writeSession(docs).catch(() =>
        toast.error(
          "Local autosave failed. The browser may be out of storage.",
        ),
      );
    }, 300);
    return () => clearTimeout(timer);
  }, [docs, settings.autosave, settings.private]);
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (
        docs.some((d) => d.saved !== editOf(d)) &&
        (!settings.autosave || settings.private)
      ) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", unload);
    return () => window.removeEventListener("beforeunload", unload);
  }, [docs, settings.autosave, settings.private]);
  async function importFiles(files: File[]) {
    if (!files.length) return;
    commit();
    setLoading(true);
    const list: DocumentModel[] = [];
    try {
      for (const item of files) {
        try {
          list.push(
            /\.pastelens$/i.test(item.name)
              ? await openProject(item)
              : await openImage(item, item.name),
          );
          if (/\.gif$/i.test(item.name))
            toast.message("GIF editing uses the first frame.");
        } catch (error) {
          toast.error(message(error, "Unable to open " + item.name));
        }
      }
      if (list.length) {
        resetInteraction();
        store.add(list);
      }
    } finally {
      setLoading(false);
    }
  }
  const open = () => file.current?.click();
  const clipboardName = (type: string) =>
    "Clipboard " +
    new Date()
      .toLocaleTimeString("en-GB", { hour12: false })
      .replaceAll(":", "-") +
    "." +
    (type.split("/")[1] || "png").replace("+xml", "");
  const paste = async () => {
    try {
      if (!navigator.clipboard?.read) throw new Error();
      const items = await navigator.clipboard.read(),
        images: File[] = [];
      for (const item of items) {
        const type = item.types.find((t) => t.startsWith("image/"));
        if (type)
          images.push(
            new File([await item.getType(type)], clipboardName(type), { type }),
          );
      }
      if (images.length) await importFiles(images);
      else
        toast.message(
          "The clipboard has no image. Copy an image or choose a file.",
        );
    } catch {
      toast.error(
        "Clipboard access is unavailable. Press " +
          mod +
          " + V or choose an image file instead.",
      );
    }
  };
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (
        event.target instanceof HTMLElement &&
        event.target.closest(
          'input,textarea,select,[contenteditable],[role="dialog"]',
        )
      )
        return;
      const data = event.clipboardData;
      if (!data) return;
      const images = [...data.items]
        .filter(
          (item) => item.kind === "file" && item.type.startsWith("image/"),
        )
        .flatMap((item) => {
          const file = item.getAsFile();
          return file
            ? [new File([file], clipboardName(item.type), { type: item.type })]
            : [];
        });
      if (images.length) {
        event.preventDefault();
        void importFiles(images);
        return;
      }
      const str = data.getData("text/plain").trim();
      if (str.startsWith("data:image/")) {
        event.preventDefault();
        void importURL(str);
      } else if (objectClipboard.current.length && doc) {
        event.preventDefault();
        const copied = objectClipboard.current.map((m) => ({
          ...m,
          id: crypto.randomUUID(),
        }));
        store.edit("Pasted layers", (e) => ({
          ...e,
          marks: [...e.marks, ...copied],
        }));
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });
  async function importURL(url: string) {
    setLoading(true);
    try {
      const item = await openUrl(url);
      commit();
      resetInteraction();
      store.add([item]);
      setDialog("");
    } catch (error) {
      toast.error(
        error instanceof TypeError
          ? "The image could not be fetched. The host may block cross-origin requests."
          : message(error, "The image URL could not be opened."),
      );
    } finally {
      setLoading(false);
    }
  }
  async function sampleImage() {
    setLoading(true);
    try {
      const blob = await (await fetch(sampleURL)).blob();
      commit();
      resetInteraction();
      store.add([await openImage(blob, "Alpine Lake.webp")]);
    } catch {
      toast.error("The sample could not be opened.");
    } finally {
      setLoading(false);
    }
  }
  const show = (which: DialogName, field = "") => {
    commit();
    setValue(field);
    setDialog(which);
  };
  const switchTool = (name: string) => {
    commit();
    setTool(name);
    setSelected([]);
    setCompare("off");
    setMobilePanel(name !== "move");
    if (!settings.right && name !== "move") store.prefs({ right: true });
    if (doc && name === "crop" && !crop) {
      const d = dimensions(doc);
      setCrop({ x: 0, y: 0, ...d });
    }
    if (name === "shapes") setShape("rect");
    if (name === "arrow") setShape("arrow");
    if (name === "brush") setShape("brush");
    if (name === "censor") setBrush((old) => ({ ...old, color: "#111114" }));
    if (["brush", "highlighter", "shapes", "arrow", "text"].includes(name))
      setBrush((old) => ({
        ...old,
        color: old.color === "#111114" ? defaultBrush.color : old.color,
      }));
  };
  function select(id: string, add = false) {
    const mark = edit?.marks.find((m) => m.id === id),
      group = mark?.group;
    const list = group
      ? (edit?.marks.filter((m) => m.group === group).map((m) => m.id) ?? [id])
      : [id];
    setSelected((old) =>
      !id
        ? []
        : add
          ? old.includes(id)
            ? old.filter((x) => !list.includes(x))
            : [...new Set([...old, ...list])]
          : list,
    );
    if (mark) {
      setBrush(mark.style);
      if (mark.text) setText(mark.text);
    }
  }
  function markFor(points: Point[]): Mark {
    const kind =
      tool === "shapes" || tool === "arrow" || tool === "brush"
        ? shape
        : tool === "censor"
          ? censor
          : tool;
    const start = points[0],
      last = points.at(-1) ?? start;
    const style =
      tool === "highlighter"
        ? {
            ...brush,
            width: Math.max(12, brush.width * 2),
            opacity: Math.min(brush.opacity, 38),
          }
        : shape === "pencil" && tool === "brush"
          ? {
              ...brush,
              width: Math.max(1, brush.width / 2),
              opacity: Math.min(brush.opacity, 75),
            }
          : brush;
    let extent =
      ["brush", "pencil", "marker", "highlighter"].includes(kind) ||
      (tool === "censor" && mask === "freehand")
        ? points
        : [start, last];
    if (kind === "circle") {
      const edge = Math.max(
        Math.abs(last.x - start.x),
        Math.abs(last.y - start.y),
      );
      extent = [
        start,
        {
          x: start.x + edge * Math.sign(last.x - start.x || 1),
          y: start.y + edge * Math.sign(last.y - start.y || 1),
        },
      ];
    }
    if (kind === "text" || kind === "number")
      extent = [
        start,
        {
          x:
            start.x +
            Math.max(
              last.x - start.x,
              style.fontSize * Math.max(2, text.length * 0.6),
            ),
          y: start.y + Math.max(last.y - start.y, style.fontSize * 1.2),
        },
      ];
    return {
      id: crypto.randomUUID(),
      kind,
      points: extent,
      style,
      text:
        tool === "censor"
          ? mask
          : kind === "number"
            ? String(
                (edit?.marks.filter((m) => m.kind === "number").length ?? 0) +
                  1,
              )
            : kind === "text"
              ? text
              : undefined,
    };
  }
  const addMark = (mark: Mark) => {
    if (mark.kind === "text" && !mark.text?.trim()) {
      setPendingText(mark);
      show("text");
      return;
    }
    if (
      mark.points.length < 2 &&
      !["brush", "highlighter", "pencil", "marker"].includes(mark.kind)
    )
      return;
    store.edit("Added " + mark.kind, (e) => ({
      ...e,
      marks: [...e.marks, mark],
    }));
  };
  const removeMarks = (ids = selected) => {
    store.edit("Deleted layers", (e) => ({
      ...e,
      marks: e.marks.filter((m) => !ids.includes(m.id) || m.locked),
    }));
    setSelected([]);
  };
  const duplicateMarks = () => {
    if (!edit) return;
    const copies = edit.marks
      .filter((m) => selected.includes(m.id))
      .map((m) => {
        const [a, b, c, d, x, y] = m.matrix ?? identity;
        return {
          ...m,
          id: crypto.randomUUID(),
          matrix: [a, b, c, d, x + 12, y + 12] as Mark["matrix"],
        };
      });
    if (copies.length) {
      store.edit("Duplicated layers", (e) => ({
        ...e,
        marks: [...e.marks, ...copies],
      }));
      setSelected(copies.map((m) => m.id));
    }
  };
  const group = (ungroup = false) => {
    const id = crypto.randomUUID();
    store.edit(ungroup ? "Ungrouped layers" : "Grouped layers", (e) => ({
      ...e,
      marks: e.marks.map((m) =>
        selected.includes(m.id) ? { ...m, group: ungroup ? undefined : id } : m,
      ),
    }));
  };
  const nudge = (dx: number, dy: number) => {
    if (!selected.length) return;
    store.edit("Moved layers", (e) => ({
      ...e,
      marks: e.marks.map((m) => {
        if (!selected.includes(m.id) || m.locked) return m;
        const [a, b, c, d, x, y] = m.matrix ?? identity;
        return { ...m, matrix: [a, b, c, d, x + dx, y + dy] };
      }),
    }));
  };
  const moveMark = (id: string, matrix: Mark["matrix"]) =>
    store.edit("Transformed layer", (e) => ({
      ...e,
      marks: e.marks.map((m) => (m.id === id ? { ...m, matrix } : m)),
    }));
  function inspect(point: Point, sampling: boolean) {
    if (!doc || !edit) return;
    const size = outputSize(doc, edit),
      inside =
        point.x >= 0 &&
        point.y >= 0 &&
        point.x < size.width &&
        point.y < size.height;
    latestPoint.current = inside ? point : undefined;
    if (!positionFrame.current)
      positionFrame.current = requestAnimationFrame(() => {
        positionFrame.current = 0;
        setPosition(latestPoint.current);
      });
    if (!sampling || !inside) return;
    const pending =
      pixelCache.current?.edit === edit && pixelCache.current.id === doc.id
        ? Promise.resolve(pixelCache.current.node)
        : render(doc, edit);
    void pending
      .then((node) => {
        pixelCache.current = { edit, id: doc.id, node };
        const data = node
          .getContext("2d")
          ?.getImageData(point.x, point.y, 1, 1).data;
        if (data) {
          const picked = {
            ...colorData(data[0], data[1], data[2], data[3]),
            ...point,
          };
          setSample(picked);
          setColors((list) =>
            [picked, ...list.filter((c) => c.hex !== picked.hex)].slice(0, 12),
          );
        }
      })
      .catch(() => toast.error("The selected pixel could not be read."));
  }
  useEffect(() => {
    pixelCache.current = null;
  }, [active, edit]);
  const closeDocs = (ids: string[], confirmed = false) => {
    const items = docs.filter((d) => ids.includes(d.id));
    if (!confirmed && items.some((d) => d.saved !== editOf(d))) {
      setClosing(ids);
      show("close");
      return;
    }
    if (items.length) setClosed((old) => [...items, ...old].slice(0, 8));
    for (const id of ids) store.close(id);
    setViews((old) =>
      Object.fromEntries(
        Object.entries(old).filter(([key]) => !ids.includes(key)),
      ),
    );
    if (ids.includes(active)) resetInteraction();
    setDialog("");
  };
  async function project() {
    if (!doc) return;
    try {
      download(await saveProject(doc), cleanName(doc.name) + ".pastelens");
      store.change(doc.id, (d) => ({ ...d, saved: editOf(doc) }));
      toast.success("Editable project saved.");
    } catch {
      toast.error("The editable project could not be saved.");
    }
  }
  async function copyEdited() {
    if (!doc) return;
    try {
      await copyImage(
        await exportImage(doc, {
          ...outputSize(doc),
          format: "image/png",
          background: "transparent",
          quality: 100,
          target: 0,
        }),
      );
      toast.success("Edited image copied.");
    } catch {
      toast.error(
        "Image clipboard is unavailable. Export the image to save it.",
      );
    }
  }
  async function flatten() {
    if (
      !doc ||
      !window.confirm("Flatten this composition into a new document?")
    )
      return;
    try {
      const flattened = await openImage(
        await encode(await render(doc), "image/png", 100),
        cleanName(doc.name) + " flattened.png",
      );
      store.add([flattened]);
      resetInteraction();
    } catch {
      toast.error("The composition could not be flattened.");
    }
  }
  async function addLayer(file: File) {
    if (!doc || !edit) return;
    try {
      const imported = await openImage(file, file.name),
        size = dimensions(doc, edit),
        scale = Math.min(
          size.width / imported.size.width,
          size.height / imported.size.height,
          1,
        ),
        w = imported.size.width * scale,
        h = imported.size.height * scale,
        x = (size.width - w) / 2,
        y = (size.height - h) / 2;
      const surface = canvas(imported.size.width, imported.size.height);
      surface.getContext("2d")?.drawImage(imported.source, 0, 0);
      const asset = await dataURL(await encode(surface, "image/png", 100));
      store.edit("Added image layer", (e) => ({
        ...e,
        marks: [
          ...e.marks,
          {
            id: crypto.randomUUID(),
            kind: "image",
            name: file.name,
            points: [
              { x, y },
              { x: x + w, y: y + h },
            ],
            style: defaultBrush,
            asset,
          },
        ],
      }));
    } catch (error) {
      toast.error(message(error, "The layer could not be opened."));
    }
  }
  const toggleFullscreen = () => {
    if (document.fullscreenElement)
      void document.exitFullscreen().catch(() => {});
    else if (app.current?.requestFullscreen)
      void app.current
        .requestFullscreen()
        .catch(() => toast.error("Fullscreen is unavailable."));
    else toast.message("Fullscreen is unavailable in this browser.");
  };
  const togglePanels = () => {
    const show = !(settings.left && settings.right);
    store.prefs({ left: show, right: show });
    if (!show) setMobilePanel(false);
  };
  const rename = () => {
    if (doc) show("rename", doc.name);
  };
  const duplicateDoc = () => {
    if (doc) {
      commit();
      store.add([
        {
          ...doc,
          id: crypto.randomUUID(),
          name: cleanName(doc.name) + " copy",
        },
      ]);
      resetInteraction();
    }
  };
  const cancel = () => {
    if (dialog) setDialog("");
    else if (tool === "crop") setCrop(null);
    else if (compare !== "off") setCompare("off");
    else setSelected([]);
  };

  const fileActions: Action[] = [
    { name: "Open image…", run: open, key: mod + "+O" },
    { name: "Paste image", run: () => void paste(), key: mod + "+V" },
    { name: "Open image URL…", run: () => show("url") },
    {
      name: "Export image…",
      run: () => show("export"),
      key: mod + "+S",
      disabled: !doc,
    },
    {
      name: "Save editable project",
      run: () => void project(),
      key: mod + "+Shift+S",
      disabled: !doc,
    },
    { name: "Rename document", run: rename, disabled: !doc },
    { name: "Duplicate document", run: duplicateDoc, disabled: !doc },
    { name: "Close document", run: () => closeDocs([active]), disabled: !doc },
    {
      name: "Close all documents",
      run: () => closeDocs(docs.map((d) => d.id)),
      disabled: !docs.length,
    },
    { name: "Recent documents", run: () => show("recent") },
    { name: "Batch processing…", run: () => show("batch") },
    { name: "Stitch & collage…", run: () => show("compose") },
  ];
  const editActions: Action[] = [
    {
      name: "Undo",
      run: () => doc && store.go(doc.cursor - 1),
      key: mod + "+Z",
      disabled: !doc?.cursor,
    },
    {
      name: "Redo",
      run: () => doc && store.go(doc.cursor + 1),
      key: mod + "+Shift+Z",
      disabled: !doc || doc.cursor === doc.steps.length - 1,
    },
    {
      name: "Copy edited image",
      run: () => void copyEdited(),
      key: mod + "+Shift+C",
      disabled: !doc,
    },
    {
      name: "Duplicate selected layers",
      run: duplicateMarks,
      key: mod + "+D",
      disabled: !selected.length,
    },
    {
      name: "Copy selected layers",
      run: () => {
        objectClipboard.current =
          edit?.marks.filter((m) => selected.includes(m.id)) ?? [];
        toast.success("Layers copied.");
      },
      disabled: !selected.length,
    },
    {
      name: "Select editable layers",
      run: () =>
        setSelected(
          edit?.marks.filter((m) => !m.locked).map((m) => m.id) ?? [],
        ),
      key: mod + "+A",
      disabled: !doc,
    },
    {
      name: "Group layers",
      run: () => group(),
      key: mod + "+G",
      disabled: selected.length < 2,
    },
    {
      name: "Ungroup layers",
      run: () => group(true),
      key: mod + "+Shift+G",
      disabled: !selected.length,
    },
    {
      name: "Delete selected layers",
      run: () => removeMarks(),
      key: "Delete",
      disabled: !selected.length,
    },
    {
      name: "Restore original",
      run: () => store.edit("Restored original", () => initialEdit()),
      disabled: !doc,
    },
    {
      name: "Clear history",
      run: () => {
        if (doc)
          store.change(doc.id, (d) => ({
            ...d,
            steps: [{ label: "History cleared", edit: editOf(d) }],
            cursor: 0,
          }));
      },
      disabled: !doc,
    },
  ];
  const viewActions: Action[] = [
    { name: "Fit to screen", run: () => fit(), key: "0", disabled: !doc },
    { name: "Fit width", run: () => fit("width"), disabled: !doc },
    { name: "Fit height", run: () => fit("height"), disabled: !doc },
    { name: "Actual size", run: () => fit("actual"), key: "1", disabled: !doc },
    { name: "Fullscreen", run: toggleFullscreen, key: "F" },
    { name: "Toggle side panels", run: togglePanels, key: "Tab" },
    {
      name: "Toggle rulers",
      run: () => store.prefs({ rulers: !settings.rulers }),
    },
    {
      name: "Toggle pixel grid",
      run: () => store.prefs({ grid: !settings.grid }),
    },
    {
      name: "Toggle status bar",
      run: () => store.prefs({ status: !settings.status }),
    },
    {
      name: "Reset workspace layout",
      run: () =>
        store.prefs({
          left: true,
          right: true,
          status: true,
          width: defaults.width,
          compact: false,
          filmstrip: true,
        }),
    },
    {
      name: "Toggle theme",
      run: () => store.prefs({ theme: dark ? "light" : "dark" }),
    },
    { name: "Settings…", run: () => show("settings") },
    { name: "Keyboard shortcuts", run: () => show("shortcuts"), key: "?" },
  ];
  const toolActions = tools.map((t) => ({
    name: t.name + " tool",
    run: () => switchTool(t.id),
    key: settings.shortcutKeys[t.id] ?? toolKeys[t.id],
    disabled: !doc,
  }));
  const commands = [
    ...fileActions,
    ...editActions,
    ...viewActions,
    ...toolActions,
    {
      name: "Apply grayscale",
      run: () =>
        store.edit("Applied grayscale", (e) => ({ ...e, filter: "Grayscale" })),
      disabled: !doc,
    },
    {
      name: "Export PNG",
      run: () => {
        store.prefs({ format: "image/png" });
        show("export");
      },
      disabled: !doc,
    },
  ];
  useHotkeys(
    "mod+o",
    (e) => {
      e.preventDefault();
      open();
    },
    { enabled: !dialog },
  );
  useHotkeys(
    "mod+k",
    (e) => {
      e.preventDefault();
      show("commands");
    },
    { enabled: !dialog },
  );
  useHotkeys(
    "mod+s",
    (e) => {
      e.preventDefault();
      if (doc) show("export");
    },
    { enabled: !dialog },
    [doc],
  );
  useHotkeys(
    "mod+shift+s",
    (e) => {
      e.preventDefault();
      if (doc) void project();
    },
    { enabled: !dialog },
    [doc],
  );
  useHotkeys(
    "mod+z,mod+shift+z,mod+y",
    (e) => {
      if (doc) {
        e.preventDefault();
        commit();
        store.go(
          doc.cursor + (e.shiftKey || e.key.toLowerCase() === "y" ? 1 : -1),
        );
      }
    },
    { enabled: !dialog },
    [doc],
  );
  useHotkeys(
    "mod+shift+c",
    (e) => {
      if (doc) {
        e.preventDefault();
        void copyEdited();
      }
    },
    { enabled: !dialog },
    [doc],
  );
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLElement &&
        e.target.closest(
          'input,textarea,select,[contenteditable],[role="dialog"],[role="menu"]',
        )
      )
        return;
      if (e.key === "Escape") {
        cancel();
        return;
      }
      if (dialog) return;
      const key = e.key.toLowerCase(),
        modifier = e.ctrlKey || e.metaKey;
      if (modifier && !e.altKey) {
        const actions: Record<string, () => void> = {
          d: duplicateMarks,
          a: () =>
            setSelected(
              edit?.marks.filter((m) => !m.locked).map((m) => m.id) ?? [],
            ),
          g: () => group(e.shiftKey),
        };
        if (doc && key in actions) {
          e.preventDefault();
          actions[key]();
        }
        if (doc && (key === "pageup" || key === "pagedown")) {
          e.preventDefault();
          const i = docs.findIndex((d) => d.id === active);
          activate(
            docs[(i + (key === "pageup" ? -1 : 1) + docs.length) % docs.length]
              .id,
          );
        }
        return;
      }
      if (e.altKey) return;
      if (key === "?") {
        e.preventDefault();
        show("shortcuts");
        return;
      }
      if (key === "f") {
        e.preventDefault();
        toggleFullscreen();
        return;
      }
      if (
        key === "tab" &&
        (e.target === app.current ||
          (e.target instanceof HTMLElement &&
            e.target.dataset.testid === "viewport"))
      ) {
        e.preventDefault();
        togglePanels();
        return;
      }
      if (!doc) return;
      if (key === "+" || key === "=") zoom(1.25);
      else if (key === "-") zoom(0.8);
      else if (key === "0") fit();
      else if (key === "1") fit("actual");
      else if (key === "delete" || key === "backspace") {
        e.preventDefault();
        removeMarks();
      } else if (key.startsWith("arrow") && selected.length) {
        e.preventDefault();
        const amount = e.shiftKey ? 10 : 1;
        nudge(
          key === "arrowleft" ? -amount : key === "arrowright" ? amount : 0,
          key === "arrowup" ? -amount : key === "arrowdown" ? amount : 0,
        );
      } else {
        const match = Object.keys(toolKeys).find(
          (t) => (settings.shortcutKeys[t] ?? toolKeys[t]) === key,
        );
        if (match) {
          e.preventDefault();
          switchTool(match);
        }
      }
    };
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  });
  const zoomInput = (number: string) => {
    const n = parseFloat(number);
    if (Number.isFinite(n)) api.current?.zoom(n / 100);
  };
  const installApp = install
    ? () => {
        void install
          .prompt()
          .then(() => setInstall(undefined))
          .catch(() => toast.error("Installation is unavailable."));
      }
    : undefined;
  const docSize = doc && edit ? outputSize(doc, edit) : undefined;
  return (
    <div
      ref={app}
      tabIndex={-1}
      className={`studio ${settings.compact ? "compact" : ""} ${settings.left ? "" : "hide-left"} ${settings.right ? "" : "hide-right"} ${settings.motion ? "" : "reduced"} ${mobilePanel ? "mobile-panel" : ""}`}
      style={
        {
          "--panel-width": settings.width + "px",
          ...(settings.accent !== defaults.accent
            ? { "--accent": settings.accent }
            : {}),
          "--custom-canvas": settings.custom,
        } as CSSProperties
      }
    >
      <input
        ref={file}
        className="sr-only"
        tabIndex={-1}
        aria-label="Image files"
        type="file"
        multiple
        accept="image/*,.pastelens"
        onChange={(e) => {
          const files = [...(e.currentTarget.files ?? [])];
          e.currentTarget.value = "";
          void importFiles(files);
        }}
      />
      <input
        ref={layerFile}
        className="sr-only"
        tabIndex={-1}
        aria-label="Image layer file"
        type="file"
        accept="image/*"
        onChange={(e) => {
          const item = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (item) void addLayer(item);
        }}
      />
      <header className="app-header">
        <div className="brand">
          <img src={logo} alt="" />
          <span>
            Paste<span>Lens</span>
          </span>
        </div>
        <nav className="menubar" aria-label="Application menus">
          <Menu label="File" actions={fileActions} />
          <Menu label="Edit" actions={editActions} />
          <Menu label="View" actions={viewActions} />
        </nav>
        <div className="header-divider header-desktop" />
        <div className="header-open">
          <Button
            icon={FolderOpen}
            onClick={open}
            aria-label="Open image files"
          >
            <span>Open</span>
          </Button>
          <Button
            icon={Clipboard}
            onClick={() => void paste()}
            aria-label="Paste from clipboard"
          >
            <span>Paste</span>
          </Button>
        </div>
        <div className="header-divider history-buttons" />
        <div className="button-group history-buttons">
          <Button
            icon={Undo2}
            aria-label="Undo"
            disabled={!doc?.cursor}
            onClick={() => doc && store.go(doc.cursor - 1)}
          />
          <Button
            icon={Redo2}
            aria-label="Redo"
            disabled={!doc || doc.cursor === doc.steps.length - 1}
            onClick={() => doc && store.go(doc.cursor + 1)}
          />
        </div>
        <span className="header-spacer" />
        <div className="button-group comparison-tools">
          <Button
            icon={ArrowLeftRight}
            aria-label="Compare"
            disabled={!doc}
            className={compare !== "off" ? "active" : ""}
            onClick={() => setCompare(compare === "off" ? "split" : "off")}
          >
            <span>Compare</span>
          </Button>
          {doc && (
            <Menu
              label="Comparison modes"
              icon={ChevronDown}
              actions={(
                [
                  { name: "Off", id: "off" },
                  { name: "Split view", id: "split" },
                  { name: "Side by side", id: "side" },
                  { name: "Top and bottom", id: "stack" },
                  { name: "Original only", id: "original" },
                ] as { name: string; id: Compare }[]
              )
                .map((o) => ({
                  name: o.name,
                  run: () => {
                    setCompare(o.id);
                    if (o.id === "side" || o.id === "stack") fit();
                  },
                }))
                .concat([{ name: "Fit comparison", run: () => fit() }])}
            />
          )}
        </div>
        <Button
          className="copy-header"
          icon={Copy}
          aria-label="Copy edited image"
          disabled={!doc}
          onClick={() => void copyEdited()}
        />
        <div className="header-divider header-desktop" />
        <Button
          className="theme-button"
          icon={dark ? Sun : Moon}
          aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
          onClick={() => store.prefs({ theme: dark ? "light" : "dark" })}
        />
        <Button
          className="settings-button"
          icon={Settings2}
          aria-label="Settings"
          onClick={() => show("settings")}
        />
        <Menu
          label="More actions"
          icon={MenuIcon}
          actions={[...fileActions, ...editActions, ...viewActions]}
          mobile
        />
        <Button
          className="primary export-button"
          icon={ArrowDownToLine}
          aria-label="Export image"
          disabled={!doc}
          onClick={() => show("export")}
        >
          Export
        </Button>
      </header>
      <div className="document-bar">
        <div className="doc-tabs" aria-label="Image documents">
          {docs.length === 0 ? (
            <div className="doc-tab current initial">
              <ImageIcon size={15} />
              <span>Workspace</span>
            </div>
          ) : (
            docs.map((d) => (
              <div
                key={d.id}
                className={`doc-tab ${active === d.id ? "current" : ""}`}
                draggable
                onDragStart={(e) =>
                  e.dataTransfer.setData("text/pastelens-doc", d.id)
                }
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  const id = e.dataTransfer.getData("text/pastelens-doc");
                  if (!id || id === d.id) return;
                  const list = docs.slice(),
                    i = list.findIndex((doc) => doc.id === id),
                    j = list.findIndex((doc) => doc.id === d.id);
                  if (i >= 0) {
                    list.splice(j, 0, ...list.splice(i, 1));
                    useStudio.setState({ docs: list });
                  }
                }}
              >
                <button
                  className="doc-select"
                  aria-label={"Switch to " + d.name}
                  onClick={() => activate(d.id)}
                  onDoubleClick={rename}
                >
                  <ImageIcon size={15} />
                  <span>{d.name}</span>
                  {d.saved !== editOf(d) && <i aria-label="Unsaved changes" />}
                </button>
                <Button
                  icon={X}
                  aria-label={"Close " + d.name}
                  onClick={() => closeDocs([d.id])}
                />
              </div>
            ))
          )}
          <Button icon={Plus} aria-label="Open another image" onClick={open} />
        </div>
        <div className="view-actions">
          {!settings.left && (
            <Button
              icon={PanelLeftOpen}
              aria-label="Show toolbar"
              onClick={() => store.prefs({ left: true })}
            />
          )}
          <Button
            className="mobile-inspector"
            icon={Layers}
            aria-label="Toggle inspector"
            onClick={() => {
              store.prefs({ right: true });
              setMobilePanel(!mobilePanel);
            }}
          />
          {!settings.right && (
            <Button
              className="desktop-inspector"
              icon={PanelRightOpen}
              aria-label="Show inspector"
              onClick={() => store.prefs({ right: true })}
            />
          )}
          <Button
            icon={Expand}
            aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
            onClick={toggleFullscreen}
          />
        </div>
      </div>
      <div className="work-area">
        {settings.left && (
          <nav className="tools" aria-label="Editor tools">
            <div className="tools-scroll">
              {tools.map((t, i) => (
                <button
                  key={t.id}
                  className={`tool ${t.id === tool ? "active" : ""} ${[2, 5, 7, 13, 15].includes(i) ? "tool-section" : ""}`}
                  aria-label={t.name + " tool"}
                  title={
                    t.name +
                    (toolKeys[t.id]
                      ? " (" +
                        (
                          settings.shortcutKeys[t.id] ?? toolKeys[t.id]
                        ).toUpperCase() +
                        ")"
                      : "")
                  }
                  aria-pressed={t.id === tool}
                  onClick={() => switchTool(t.id)}
                >
                  <t.icon size={18} />
                  <span>{t.name}</span>
                </button>
              ))}
            </div>
            <Button
              icon={PanelLeftClose}
              aria-label="Hide toolbar"
              onClick={() => store.prefs({ left: false })}
            />
          </nav>
        )}
        <main
          className={`workspace bg-${settings.background} ${dragging ? "dropping" : ""} ${doc ? "has-image" : ""}`}
          aria-label="Image workspace"
          onDragEnter={(e) => {
            if (e.dataTransfer.types.includes("Files")) {
              e.preventDefault();
              pointerDrag.current++;
              setDragging(true);
            }
          }}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes("Files")) e.preventDefault();
          }}
          onDragLeave={() => {
            pointerDrag.current = Math.max(0, pointerDrag.current - 1);
            if (!pointerDrag.current) setDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            pointerDrag.current = 0;
            setDragging(false);
            void importFiles([...e.dataTransfer.files]);
          }}
        >
          {doc && edit ? (
            <Viewport
              key={doc.id}
              doc={doc}
              edit={edit}
              settings={settings}
              tool={tool}
              view={view}
              setView={setView}
              api={(value) => {
                api.current = value;
                const stage =
                  app.current?.querySelector<HTMLElement>("[data-zoom]");
                if (stage)
                  setZoomText(
                    String(Math.round(Number(stage.dataset.zoom) * 100)),
                  );
              }}
              crop={crop}
              setCrop={setCrop}
              ratio={
                ratioName === "Custom"
                  ? customRatio
                  : ratios[ratioName] === -1
                    ? dimensions(doc, edit).width / dimensions(doc, edit).height
                    : (ratios[ratioName] ?? 0)
              }
              cropShape={cropShape}
              drawing={markFor}
              add={addMark}
              select={select}
              selected={selected}
              move={moveMark}
              erase={(id) => removeMarks([id])}
              inspect={inspect}
              compare={compare}
              split={split}
              divider={setSplit}
              cancel={cancel}
              fail={(msg) => toast.error(msg)}
            />
          ) : (
            <div className="empty-wrap">
              <div className="drop-card">
                <Art />
                <h1>Paste. Zoom. Edit.</h1>
                <p>
                  Copy an image or screenshot and paste it
                  <br className="wide-break" /> anywhere inside PasteLens.
                </p>
                <div className="start-actions">
                  <Button
                    className="primary"
                    icon={ClipboardPaste}
                    onClick={() => void paste()}
                  >
                    Paste image
                  </Button>
                  <Button
                    className="secondary"
                    icon={FolderOpen}
                    onClick={open}
                  >
                    Open image
                  </Button>
                </div>
                <div className="drop-hint">
                  Drag and drop an image or press <kbd>{mod}</kbd>
                  <span>+</span>
                  <kbd>V</kbd>
                </div>
              </div>
              <div className="empty-extras">
                <button
                  className="sample-button"
                  onClick={() => void sampleImage()}
                >
                  <img src={sampleURL} alt="" />
                  <span>Try a sample image</span>
                  <ArrowUpRight size={13} />
                </button>
                <button className="url-button" onClick={() => show("url")}>
                  <Link size={15} /> Open from URL
                </button>
              </div>
              <div className="privacy">
                <ShieldCheck size={14} /> Your images never leave your device.
              </div>
            </div>
          )}
          {dragging && (
            <div className="drop-overlay">
              <ImageIcon size={34} /> Drop images to open
            </div>
          )}
          {loading && (
            <div className="loading" role="status">
              Opening image…
            </div>
          )}
          {doc && (
            <div className="floating-zoom">
              <Button
                icon={Minus}
                aria-label="Zoom out"
                onClick={() => zoom(0.8)}
              />
              <label>
                <input
                  aria-label="Zoom percentage"
                  inputMode="numeric"
                  value={zoomText}
                  onChange={(e) => setZoomText(e.target.value)}
                  onBlur={() => zoomInput(zoomText)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                />
                %
              </label>
              <Button
                icon={Plus}
                aria-label="Zoom in"
                onClick={() => zoom(1.25)}
              />
              <div className="zoom-divider" />
              <Button
                icon={Maximize}
                aria-label="Fit to screen"
                onClick={() => fit()}
              />
              <Menu
                label="Zoom options"
                icon={ChevronDown}
                actions={[
                  ...viewActions.slice(0, 4),
                  { name: "50%", run: () => api.current?.zoom(0.5) },
                  { name: "200%", run: () => api.current?.zoom(2) },
                  { name: "800%", run: () => api.current?.zoom(8) },
                ]}
              />
              {compare !== "off" && (
                <Button
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setCompare("original");
                  }}
                  onPointerUp={() => setCompare("split")}
                  onPointerCancel={() => setCompare("split")}
                  onKeyDown={(e) => {
                    if (e.key === " ") setCompare("original");
                  }}
                  onKeyUp={(e) => {
                    if (e.key === " ") setCompare("split");
                  }}
                >
                  Hold original
                </Button>
              )}
            </div>
          )}
          {doc && docs.length > 1 && settings.filmstrip && (
            <div className="filmstrip" aria-label="Image filmstrip">
              {docs.map((d) => (
                <button
                  key={d.id}
                  className={active === d.id ? "active" : ""}
                  title={d.name}
                  aria-label={"View " + d.name}
                  onClick={() => activate(d.id)}
                >
                  <img src={d.thumbnail} alt="" />
                </button>
              ))}
            </div>
          )}
        </main>
        {settings.right && (
          <Inspector
            doc={doc}
            edit={edit}
            tool={tool}
            crop={crop}
            setCrop={setCrop}
            ratioName={ratioName}
            setRatio={setRatio}
            customRatio={customRatio}
            setCustomRatio={setCustomRatio}
            cropShape={cropShape}
            setCropShape={setCropShape}
            brush={brush}
            setBrush={setBrush}
            shape={shape}
            setShape={setShape}
            censor={censor}
            setCensor={setCensor}
            mask={mask}
            setMask={setMask}
            text={text}
            setText={setText}
            selected={selected}
            select={select}
            sample={sample}
            colors={colors}
            draft={newDraft}
            commit={commit}
            view={api.current}
            shortcuts={() => show("shortcuts")}
            close={() => {
              store.prefs({ right: false });
              setMobilePanel(false);
            }}
            addLayer={() => layerFile.current?.click()}
            watermark={() => show("watermark")}
            flatten={() => void flatten()}
            recentCount={closed.length}
            goRecent={() => show("recent")}
          />
        )}
      </div>
      {settings.status && (
        <footer className="status">
          <div>
            <span className="status-dot" />
            {doc ? doc.name : "Ready"}
            {doc && docSize && (
              <>
                <span className="status-separator" />
                <span>
                  {docSize.width} × {docSize.height} px
                </span>
                {(docSize.width !== doc.size.width ||
                  docSize.height !== doc.size.height) && (
                  <span className="status-original">
                    Original {doc.size.width} × {doc.size.height}
                  </span>
                )}
                <span className="status-size">{fileSize(doc.blob.size)}</span>
              </>
            )}
          </div>
          <div>
            {position && (
              <span>
                {position.x}, {position.y}
              </span>
            )}
            {sample && tool === "eyedropper" && <span>{sample.hex}</span>}
            {doc ? (
              <span>{zoomText}%</span>
            ) : (
              <span className="local-status">
                <ShieldCheck size={13} /> Local processing
              </span>
            )}
            <button
              aria-label="Keyboard shortcuts"
              onClick={() => show("shortcuts")}
            >
              <Keyboard size={15} />
            </button>
          </div>
        </footer>
      )}
      {dialog === "export" && doc && (
        <ExportDialog
          doc={doc}
          onClose={() => setDialog("")}
          saveProject={() => void project()}
        />
      )}
      {dialog === "settings" && (
        <SettingsDialog close={() => setDialog("")} install={installApp} />
      )}
      {dialog === "commands" && (
        <SearchDialog
          title="Command palette"
          actions={commands}
          onClose={() => setDialog("")}
          run
        />
      )}
      {dialog === "shortcuts" && (
        <SearchDialog
          title="Keyboard shortcuts"
          actions={[
            ...commands.filter((a) => a.key),
            { name: "Command palette", key: mod + "+K", run: () => {} },
            { name: "Zoom in / out", key: "+ / −", run: () => {} },
            { name: "Pan", key: "Space + drag", run: () => {} },
            { name: "Move selected object", key: "Arrow keys", run: () => {} },
            { name: "Cancel or deselect", key: "Esc", run: () => {} },
          ]}
          onClose={() => setDialog("")}
        />
      )}
      {(dialog === "batch" || dialog === "compose") && (
        <ProductivityDialog
          mode={dialog}
          docs={docs}
          close={() => setDialog("")}
          add={(item) => {
            resetInteraction();
            store.add([item]);
          }}
        />
      )}
      {dialog === "close" && (
        <Modal title="Close edited images?" open onClose={() => setDialog("")}>
          <p className="muted modal-copy">
            These documents have edits that haven’t been exported or saved as a
            project.
          </p>
          <footer>
            <Button onClick={() => setDialog("")}>Keep editing</Button>
            <Button
              className="primary"
              onClick={() => closeDocs(closing, true)}
            >
              Close documents
            </Button>
          </footer>
        </Modal>
      )}
      {dialog === "recent" && (
        <Modal title="Recent documents" open onClose={() => setDialog("")}>
          <div className="search-list">
            {closed.length ? (
              closed.map((item) => (
                <div key={item.id}>
                  <button
                    onClick={() => {
                      store.add([item]);
                      setClosed((old) => old.filter((d) => d.id !== item.id));
                      setDialog("");
                    }}
                  >
                    {item.name}
                  </button>
                  <Button
                    icon={X}
                    aria-label={"Forget " + item.name}
                    onClick={() =>
                      setClosed((old) => old.filter((d) => d.id !== item.id))
                    }
                  />
                </div>
              ))
            ) : (
              <p className="muted">
                Recently closed images will appear here during this session.
              </p>
            )}
          </div>
          <footer>
            <Button disabled={!closed.length} onClick={() => setClosed([])}>
              Clear recent history
            </Button>
          </footer>
        </Modal>
      )}
      {(["rename", "url", "watermark", "text"] as DialogName[]).includes(
        dialog,
      ) && (
        <Modal
          title={
            dialog === "url"
              ? "Open image URL"
              : dialog === "rename"
                ? "Rename document"
                : dialog === "watermark"
                  ? "Add watermark"
                  : "Add text"
          }
          open
          onClose={() => setDialog("")}
        >
          <form
            className="dialog-fields"
            onSubmit={(e) => {
              e.preventDefault();
              const next = value.trim();
              if (!next) return;
              if (dialog === "url") {
                void importURL(next);
                return;
              }
              if (dialog === "rename" && doc)
                store.change(doc.id, (d) => ({ ...d, name: next }));
              if (dialog === "text" && pendingText)
                addMark({ ...pendingText, text: next });
              if (dialog === "watermark" && doc) {
                const size = dimensions(doc);
                addMark({
                  id: crypto.randomUUID(),
                  kind: "text",
                  name: "Watermark",
                  text: next,
                  style: {
                    ...defaultBrush,
                    color: "#ffffff",
                    background: "#21212b",
                    opacity: 72,
                    align: "right",
                    fontSize: Math.max(12, Math.round(size.width * 0.03)),
                  },
                  points: [
                    {
                      x: 10,
                      y: size.height - Math.max(28, size.width * 0.055),
                    },
                    { x: size.width - 12, y: size.height - 5 },
                  ],
                });
              }
              setDialog("");
            }}
          >
            <Field
              label={
                dialog === "url"
                  ? "Image URL"
                  : dialog === "rename"
                    ? "Document name"
                    : "Text"
              }
            >
              {dialog === "text" ? (
                <textarea
                  autoFocus
                  rows={4}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                />
              ) : (
                <input
                  autoFocus
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder={
                    dialog === "url"
                      ? "https://example.com/image.png"
                      : undefined
                  }
                />
              )}
            </Field>
            {dialog === "url" && (
              <p className="muted">
                The image host must allow browser access. Image data URLs work
                offline.
              </p>
            )}
            <footer>
              <Button onClick={() => setDialog("")}>Cancel</Button>
              <Button
                type="submit"
                className="primary"
                disabled={!value.trim() || loading}
              >
                {dialog === "url"
                  ? "Open image"
                  : dialog === "rename"
                    ? "Rename"
                    : "Add to image"}
              </Button>
            </footer>
          </form>
        </Modal>
      )}
    </div>
  );
}
