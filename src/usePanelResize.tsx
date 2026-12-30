import { useRef, useState, type PointerEvent } from "react";
import { clamp } from "./model";

export function usePanelResize(
  panel: "toolbar" | "inspector",
  preferred: number | null,
  { min, max }: { min: number; max: number },
  save: (width: number) => void,
) {
  const direction = panel === "toolbar" ? 1 : -1;
  const [preview, setPreview] = useState<number>();
  const width = clamp(preview ?? preferred ?? min, min, max);
  const drag = useRef<{
    pointer: number;
    startX: number;
    startWidth: number;
    width: number;
  }>(undefined);

  function resize(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    const delta = direction * (event.clientX - active.startX);
    active.width = clamp(Math.round(active.startWidth + delta), min, max);
    setPreview(active.width);
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    drag.current = undefined;
    setPreview(undefined);
    if (event.type === "pointerup" && active.width !== active.startWidth) {
      save(active.width);
    }
  }

  const divider = (
    <div
      className={`panel-resize ${panel}-resize`}
      role="separator"
      tabIndex={0}
      aria-label={`Resize ${panel}`}
      aria-controls={`${panel}-panel`}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      aria-valuetext={`${width} pixels`}
      data-resizing={preview !== undefined}
      onPointerDown={(event) => {
        if (event.button !== 0 || drag.current) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {
          pointer: event.pointerId,
          startX: event.clientX,
          startWidth: width,
          width,
        };
        setPreview(width);
      }}
      onPointerMove={resize}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onKeyDown={(event) => {
        const widths: Record<string, number> = {
          ArrowLeft: width - direction * 10,
          ArrowRight: width + direction * 10,
          Home: min,
          End: max,
        };
        if (!(event.key in widths)) return;
        event.preventDefault();
        const next = clamp(widths[event.key], min, max);
        if (next !== width) save(next);
      }}
    />
  );
  return { width, divider };
}
