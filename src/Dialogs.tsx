import { useEffect, useState } from "react";
import JSZip from "jszip";
import {
  ArrowUpRight,
  Clipboard,
  Download,
  Search,
  Share2,
} from "lucide-react";
import { toast } from "sonner";
import {
  db,
  cleanName,
  copyImage,
  dataURL,
  download,
  encode,
  exportImage,
  extension,
  fileSize,
  formats,
  openImage,
  supportedFormats,
  type ExportOptions,
} from "./files";
import {
  clamp,
  editOf,
  initialEdit,
  outputSize,
  rotation,
  useStudio,
  validateSize,
  defaults,
  type DocumentModel,
} from "./model";
import { geometry } from "./Inspector";
import { canvas, render } from "./render";
import {
  Button,
  Check,
  Field,
  Modal,
  NumberField,
  Select,
  Slider,
  type Action,
} from "./ui";
import { filters } from "./pixels";

export function ExportDialog({
  doc,
  onClose,
  saveProject,
}: {
  doc: DocumentModel;
  onClose: () => void;
  saveProject: () => void;
}) {
  const settings = useStudio((s) => s.settings),
    size = outputSize(doc),
    available = supportedFormats();
  const [name, setName] = useState(cleanName(doc.name)),
    [opts, setOpts] = useState<ExportOptions>({
      ...size,
      format: available.includes(settings.format)
        ? settings.format
        : "image/png",
      quality: settings.quality,
      background: "transparent",
      target: 0,
    });
  const [lock, setLock] = useState(true),
    [preview, setPreview] = useState(""),
    [result, setResult] = useState<Blob>(),
    [error, setError] = useState(""),
    [working, setWorking] = useState(false);
  const patch = (change: Partial<ExportOptions>) => {
    setResult(undefined);
    setOpts((previous) => ({ ...previous, ...change }));
  };
  useEffect(() => {
    let alive = true,
      url = "";
    setError("");
    const timer = setTimeout(() => {
      exportImage(doc, opts)
        .then((blob) => {
          if (alive) {
            url = URL.createObjectURL(blob);
            setPreview(url);
            setResult(blob);
          }
        })
        .catch((error) => {
          if (alive)
            setError(
              error instanceof Error
                ? error.message
                : "Unable to generate preview.",
            );
        });
    }, 240);
    return () => {
      alive = false;
      clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [doc, opts]);
  async function send(kind: "download" | "copy" | "data" | "share") {
    setWorking(true);
    try {
      const blob = result ?? (await exportImage(doc, opts)),
        filename = cleanName(name) + "." + extension(blob.type);
      if (kind === "download") {
        download(blob, filename);
        useStudio
          .getState()
          .change(doc.id, (d) => ({ ...d, saved: editOf(doc) }));
        toast.success("Image exported.");
      }
      if (kind === "copy") {
        const png =
          blob.type === "image/png"
            ? blob
            : await exportImage(doc, {
                ...opts,
                format: "image/png",
                preserve: false,
              });
        await copyImage(png);
        toast.success("Image copied.");
      }
      if (kind === "data") {
        await navigator.clipboard.writeText(await dataURL(blob));
        toast.success("Data URL copied.");
      }
      if (kind === "share") {
        const files = [new File([blob], filename, { type: blob.type })];
        if (!navigator.canShare?.({ files }))
          throw new Error("This device cannot share image files.");
        await navigator.share({ files });
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "The export action was unavailable.",
      );
    } finally {
      setWorking(false);
    }
  }
  const originalEligible =
    !editOf(doc).geometry.length &&
    !editOf(doc).marks.length &&
    !Object.values(editOf(doc).adjustments).some(Boolean) &&
    editOf(doc).filter === "Original" &&
    JSON.stringify(editOf(doc).frame) === JSON.stringify(initialEdit().frame) &&
    doc.blob.type === opts.format &&
    doc.size.width === opts.width &&
    doc.size.height === opts.height;
  return (
    <Modal title="Export image" open onClose={onClose} wide>
      <div className="export-grid">
        <div className="export-preview">
          {preview ? (
            <img alt="Export preview" src={preview} />
          ) : (
            <span>{error || "Preparing preview…"}</span>
          )}
          <div className="export-meta">
            <span>
              {opts.width} × {opts.height}
            </span>
            <span>{result ? fileSize(result.size) : "Calculating…"}</span>
          </div>
        </div>
        <div className="dialog-fields">
          <Field label="Filename">
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Select
            label="Format"
            value={opts.format}
            options={available.map((mime) => [mime, formats[mime]])}
            onChange={(format) => patch({ format, preserve: false, target: 0 })}
          />
          <div className="field-row">
            <NumberField
              label="Output width"
              min={1}
              value={opts.width}
              onChange={(width) =>
                patch({
                  width,
                  ...(lock
                    ? {
                        height: Math.max(
                          1,
                          Math.round((width * size.height) / size.width),
                        ),
                      }
                    : {}),
                })
              }
            />
            <NumberField
              label="Output height"
              min={1}
              value={opts.height}
              onChange={(height) =>
                patch({
                  height,
                  ...(lock
                    ? {
                        width: Math.max(
                          1,
                          Math.round((height * size.width) / size.height),
                        ),
                      }
                    : {}),
                })
              }
            />
          </div>
          <NumberField
            label="Scale percentage"
            value={Math.round((opts.width / size.width) * 100)}
            min={1}
            max={3200}
            onChange={(n) =>
              patch({
                width: Math.max(1, Math.round((size.width * n) / 100)),
                height: Math.max(1, Math.round((size.height * n) / 100)),
              })
            }
          />
          <Check
            label="Maintain aspect ratio"
            checked={lock}
            onChange={setLock}
          />
          {opts.format !== "image/png" && (
            <>
              <Slider
                label="Quality"
                min={1}
                value={opts.quality}
                onChange={(quality) => patch({ quality })}
                reset={92}
              />
              <NumberField
                label="Target size in KB (0 for automatic)"
                value={opts.target}
                max={100000}
                onChange={(target) => patch({ target })}
              />
            </>
          )}
          <Check
            label="Solid export background"
            checked={
              opts.background !== "transparent" || opts.format === "image/jpeg"
            }
            onChange={(solid) =>
              patch({ background: solid ? "#ffffff" : "transparent" })
            }
          />
          {(opts.format === "image/jpeg" ||
            opts.background !== "transparent") && (
            <Field label="Export background color">
              <input
                type="color"
                value={
                  opts.background === "transparent"
                    ? "#ffffff"
                    : opts.background
                }
                onChange={(e) => patch({ background: e.target.value })}
              />
            </Field>
          )}
          {originalEligible && (
            <Check
              label="Keep unedited original and its metadata"
              checked={Boolean(opts.preserve)}
              onChange={(preserve) => patch({ preserve })}
            />
          )}
          <p className="muted">
            Original {fileSize(doc.blob.size)}
            {result
              ? ` · Export ${fileSize(result.size)} · ${Math.round((1 - result.size / Math.max(1, doc.blob.size)) * 100)}% saved`
              : ""}
            . Re-encoding removes original metadata.
          </p>
          {opts.target > 0 && result && result.size > opts.target * 1024 && (
            <p className="muted">
              The target could not be reached at this resolution. Reduce the
              output dimensions to get a smaller file.
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
      <footer>
        <Button onClick={saveProject}>Save project</Button>
        <Button
          icon={Clipboard}
          disabled={working || !!error}
          onClick={() => void send("copy")}
        >
          Copy image
        </Button>
        <Button disabled={working || !!error} onClick={() => void send("data")}>
          Copy data URL
        </Button>
        {typeof navigator.share === "function" && (
          <Button
            icon={Share2}
            disabled={working || !!error}
            onClick={() => void send("share")}
          >
            Share
          </Button>
        )}
        <Button
          className="primary"
          icon={Download}
          disabled={working || !!error}
          onClick={() => void send("download")}
        >
          {working ? "Working…" : "Download"}
        </Button>
      </footer>
    </Modal>
  );
}
export function SearchDialog({
  title,
  actions,
  onClose,
  run,
}: {
  title: string;
  actions: Action[];
  onClose: () => void;
  run?: boolean;
}) {
  const [q, setQ] = useState("");
  const results = actions.filter(
    (a) =>
      a.name.toLowerCase().includes(q.toLowerCase()) ||
      a.key?.toLowerCase().includes(q.toLowerCase()),
  );
  const activate = (action: Action) => {
    onClose();
    action.run();
  };
  return (
    <Modal title={title} open onClose={onClose}>
      <label className="search">
        <Search size={17} />
        <input
          autoFocus
          placeholder={run ? "Search commands…" : "Search shortcuts…"}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (run && e.key === "Enter") {
              const first = results.find((a) => !a.disabled);
              if (first) activate(first);
            }
          }}
        />
      </label>
      <div className="search-list">
        {results.map((a, index) =>
          run ? (
            <button
              key={a.name + index}
              disabled={a.disabled}
              onClick={() => activate(a)}
            >
              {a.name}
              {a.key && <kbd>{a.key}</kbd>}
            </button>
          ) : (
            <div key={a.name + index}>
              {a.name}
              <kbd>{a.key}</kbd>
            </div>
          ),
        )}
        {!results.length && <p className="muted">No matching results.</p>}
      </div>
    </Modal>
  );
}
export function SettingsDialog({
  close,
  install,
}: {
  close: () => void;
  install?: () => void;
}) {
  const { settings: s, prefs } = useStudio();
  const [usage, setUsage] = useState("");
  useEffect(() => {
    void db.sessions
      .toArray()
      .then((items) =>
        setUsage(
          fileSize(items.reduce((size, item) => size + item.blob.size, 0)),
        ),
      )
      .catch(() => setUsage("Unavailable"));
  }, []);
  return (
    <Modal title="Settings" open onClose={close}>
      <div className="dialog-fields">
        <Select
          label="Theme"
          value={s.theme}
          options={["dark", "light", "system"]}
          onChange={(theme) =>
            prefs({
              theme: theme === "dark" || theme === "light" ? theme : "system",
            })
          }
        />
        <Field label="Accent color">
          <input
            type="color"
            value={s.accent}
            onChange={(e) => prefs({ accent: e.target.value })}
          />
        </Field>
        <Select
          label="Mouse wheel"
          options={["zoom", "pan"]}
          value={s.wheel}
          onChange={(wheel) =>
            prefs({ wheel: wheel === "pan" ? "pan" : "zoom" })
          }
        />
        <Select
          label="Default export format"
          options={supportedFormats().map((type) => [type, formats[type]])}
          value={s.format}
          onChange={(format) => prefs({ format })}
        />
        <NumberField
          label="Default export quality"
          min={1}
          max={100}
          value={s.quality}
          onChange={(quality) => prefs({ quality })}
        />
        <NumberField
          label="History limit"
          min={30}
          max={100}
          value={s.history}
          onChange={(history) => prefs({ history })}
        />
        <NumberField
          label="Inspector width"
          min={255}
          max={430}
          value={s.width}
          onChange={(width) => prefs({ width })}
        />
        <Check
          label="Compact toolbar and hide labels"
          checked={s.compact}
          onChange={(compact) => prefs({ compact })}
        />
        <Check
          label="Show status bar"
          checked={s.status}
          onChange={(status) => prefs({ status })}
        />
        <Check
          label="Show thumbnail filmstrip"
          checked={s.filmstrip}
          onChange={(filmstrip) => prefs({ filmstrip })}
        />
        <Check
          label="Animate interface"
          checked={s.motion}
          onChange={(motion) => prefs({ motion })}
        />
        <Check
          label="Restore open images after reload"
          checked={s.autosave && !s.private}
          onChange={(autosave) =>
            prefs({ autosave, private: autosave ? false : s.private })
          }
        />
        <Check
          label="Private session (disable image persistence)"
          checked={s.private}
          onChange={(value) => {
            prefs({ private: value });
            if (value)
              void db.sessions
                .clear()
                .then(() => setUsage("0 B"))
                .catch(() =>
                  toast.error("Stored images could not be cleared."),
                );
          }}
        />
        <p className="muted">
          Stored images use {usage || "…"}. Preferences are stored in this
          browser.
        </p>
        <details>
          <summary>Customize tool shortcuts</summary>
          <div className="dialog-fields">
            {Object.entries({
              move: "h",
              crop: "c",
              transform: "r",
              brush: "b",
              text: "t",
              eyedropper: "i",
              eraser: "e",
            }).map(([tool, key]) => (
              <Field key={tool} label={tool}>
                <input
                  maxLength={1}
                  value={s.shortcutKeys[tool] ?? key}
                  onChange={(e) =>
                    prefs({
                      shortcutKeys: {
                        ...s.shortcutKeys,
                        [tool]: e.target.value.toLowerCase(),
                      },
                    })
                  }
                />
              </Field>
            ))}
          </div>
        </details>
      </div>
      <footer>
        <Button
          onClick={() => {
            if (window.confirm("Clear locally stored images and presets?")) {
              prefs({ ...defaults, autosave: false });
              localStorage.removeItem("pastelens-adjustments");
              localStorage.removeItem("pastelens-filters");
              void db.sessions
                .clear()
                .then(() => {
                  setUsage("0 B");
                  toast.success("Local data cleared.");
                })
                .catch(() =>
                  toast.error("Local storage could not be cleared."),
                );
            }
          }}
        >
          Clear local data
        </Button>
        <Button onClick={() => prefs(defaults)}>Reset preferences</Button>
        {install && (
          <Button className="primary" icon={ArrowUpRight} onClick={install}>
            Install app
          </Button>
        )}
      </footer>
    </Modal>
  );
}
export function ProductivityDialog({
  mode,
  docs,
  close,
  add,
}: {
  mode: "batch" | "compose";
  docs: DocumentModel[];
  close: () => void;
  add: (doc: DocumentModel) => void;
}) {
  const [files, setFiles] = useState(docs),
    [format, setFormat] = useState("image/jpeg"),
    [quality, setQuality] = useState(88),
    [width, setWidth] = useState(0),
    [rotate, setRotate] = useState("0"),
    [flip, setFlip] = useState("none"),
    [filter, setFilter] = useState("Original"),
    [padding, setPadding] = useState(0),
    [watermark, setWatermark] = useState(""),
    [prefix, setPrefix] = useState(""),
    [layout, setLayout] = useState("Horizontal"),
    [gap, setGap] = useState(16),
    [background, setBackground] = useState("#ffffff"),
    [status, setStatus] = useState<Record<string, string>>({}),
    [running, setRunning] = useState(false);
  const [token] = useState({ cancel: false });
  async function run() {
    setRunning(true);
    token.cancel = false;
    setStatus({});
    try {
      const zip = new JSZip(),
        nodes: HTMLCanvasElement[] = [];
      for (let i = 0; i < files.length; i++) {
        if (token.cancel) break;
        const doc = files[i];
        try {
          let result = doc;
          if (mode === "batch") {
            let edit = editOf(doc),
              size = outputSize(doc);
            if (Number(rotate))
              edit = geometry(edit, rotation(size, Number(rotate)));
            size = edit.geometry.at(-1)?.size ?? doc.size;
            if (flip !== "none")
              edit = geometry(edit, {
                size,
                matrix:
                  flip === "horizontal"
                    ? [-1, 0, 0, 1, size.width, 0]
                    : [1, 0, 0, -1, 0, size.height],
              });
            if (filter !== "Original") edit = { ...edit, filter };
            if (padding)
              edit = {
                ...edit,
                frame: { ...edit.frame, padding, color: background },
              };
            if (watermark) {
              const style = {
                color: "#ffffff",
                fill: "transparent",
                width: 2,
                opacity: 65,
                dashed: false,
                font: "Arial",
                fontSize: Math.max(14, Math.round(size.width * 0.035)),
                weight: "700",
                align: "right" as const,
                italic: false,
                underline: false,
                background: "#252535",
                intensity: 10,
              };
              edit = {
                ...edit,
                marks: [
                  ...edit.marks,
                  {
                    id: crypto.randomUUID(),
                    kind: "text",
                    text: watermark,
                    style,
                    points: [
                      { x: 8, y: size.height - style.fontSize * 1.6 },
                      { x: size.width - 12, y: size.height - 4 },
                    ],
                  },
                ],
              };
            }
            result = {
              ...doc,
              steps: [{ label: "Batch operation", edit }],
              cursor: 0,
            };
            const out = outputSize(result),
              w = width || out.width;
            const blob = await exportImage(result, {
              width: w,
              height: Math.max(1, Math.round((out.height * w) / out.width)),
              format,
              quality,
              background: "transparent",
              target: 0,
            });
            zip.file(
              `${prefix}${String(i + 1).padStart(2, "0")}-${cleanName(doc.name)}.${extension(format)}`,
              await blob.arrayBuffer(),
            );
          } else nodes.push(await render(result, editOf(result), 1600));
          setStatus((s) => ({ ...s, [doc.id]: "Ready" }));
        } catch (error) {
          setStatus((s) => ({
            ...s,
            [doc.id]: error instanceof Error ? error.message : "Failed",
          }));
        }
      }
      if (token.cancel) {
        toast.message("Processing canceled.");
        return;
      }
      if (mode === "batch") {
        if (Object.keys(zip.files).length)
          download(
            await zip.generateAsync({ type: "blob" }),
            "pastelens-batch.zip",
          );
        else toast.error("No images could be exported.");
      } else if (nodes.length) {
        const cols =
            layout === "Horizontal"
              ? nodes.length
              : layout === "Vertical"
                ? 1
                : layout === "Three columns"
                  ? 3
                  : 2,
          rows = Math.ceil(nodes.length / cols);
        const cellW = Math.max(...nodes.map((n) => n.width)),
          cellH = Math.max(...nodes.map((n) => n.height));
        const w = cellW * cols + gap * (cols + 1),
          h = cellH * rows + gap * (rows + 1);
        validateSize({ width: w, height: h });
        const out = canvas(w, h),
          ctx = out.getContext("2d");
        if (!ctx) throw new Error("Composition canvas unavailable.");
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, w, h);
        nodes.forEach((n, i) =>
          ctx.drawImage(
            n,
            gap + (i % cols) * (cellW + gap) + (cellW - n.width) / 2,
            gap + Math.floor(i / cols) * (cellH + gap) + (cellH - n.height) / 2,
          ),
        );
        const doc = await openImage(
          await encode(out, "image/png", 100),
          "Composition.png",
        );
        add(doc);
        close();
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Processing failed.",
      );
    } finally {
      setRunning(false);
    }
  }
  return (
    <Modal
      title={mode === "batch" ? "Batch processing" : "Stitch & collage"}
      open
      onClose={() => {
        token.cancel = true;
        close();
      }}
      wide
    >
      <div className="export-grid">
        <div className="batch-list">
          <Field label="Add images to this job">
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={running}
              onChange={async (e) => {
                const selected = [...(e.currentTarget.files ?? [])];
                for (const file of selected) {
                  try {
                    const doc = await openImage(file, file.name);
                    setFiles((old) => [...old, doc]);
                  } catch {
                    toast.error("Could not open " + file.name);
                  }
                }
              }}
            />
          </Field>
          {files.map((doc) => (
            <div key={doc.id} className="batch-item">
              <img src={doc.thumbnail} alt="" />
              <div>
                <strong>{doc.name}</strong>
                <small>
                  {fileSize(doc.blob.size)}
                  {status[doc.id] ? " · " + status[doc.id] : ""}
                </small>
              </div>
              <Button
                disabled={running}
                aria-label={"Remove " + doc.name}
                onClick={() =>
                  setFiles((list) => list.filter((d) => d.id !== doc.id))
                }
              >
                Remove
              </Button>
            </div>
          ))}
        </div>
        <div className="dialog-fields">
          {mode === "batch" ? (
            <>
              <Select
                label="Format"
                value={format}
                options={supportedFormats().map((mime) => [
                  mime,
                  formats[mime],
                ])}
                onChange={setFormat}
              />
              <Slider
                label="Quality"
                value={quality}
                min={1}
                onChange={(n) => setQuality(clamp(n, 1, 100))}
              />
              <NumberField
                label="Output width (0 keeps original)"
                value={width}
                onChange={setWidth}
              />
              <Select
                label="Rotation"
                options={["0", "90", "-90", "180"]}
                value={rotate}
                onChange={setRotate}
              />
              <Select
                label="Flip"
                options={["none", "horizontal", "vertical"]}
                value={flip}
                onChange={setFlip}
              />
              <Select
                label="Filter"
                options={Object.keys(filters)}
                value={filter}
                onChange={setFilter}
              />
              <NumberField
                label="Padding"
                max={500}
                value={padding}
                onChange={setPadding}
              />
              <Field label="Watermark">
                <input
                  value={watermark}
                  onChange={(e) => setWatermark(e.target.value)}
                />
              </Field>
              <Field label="Filename prefix">
                <input
                  value={prefix}
                  onChange={(e) => setPrefix(e.target.value)}
                />
              </Field>
            </>
          ) : (
            <>
              <Select
                label="Layout"
                options={[
                  "Horizontal",
                  "Vertical",
                  "Two columns",
                  "Three columns",
                ]}
                value={layout}
                onChange={setLayout}
              />
              <NumberField
                label="Spacing"
                value={gap}
                max={500}
                onChange={setGap}
              />
            </>
          )}
          <Field label="Background color">
            <input
              type="color"
              value={background}
              onChange={(e) => setBackground(e.target.value)}
            />
          </Field>
        </div>
      </div>
      <footer>
        {running && (
          <Button
            onClick={() => {
              token.cancel = true;
            }}
          >
            Cancel processing
          </Button>
        )}
        <Button
          className="primary"
          icon={Download}
          disabled={running || files.length < (mode === "batch" ? 1 : 2)}
          onClick={() => void run()}
        >
          {running
            ? "Processing…"
            : mode === "batch"
              ? "Export ZIP"
              : "Create composition"}
        </Button>
      </footer>
    </Modal>
  );
}
