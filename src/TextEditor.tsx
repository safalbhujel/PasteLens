import { useLayoutEffect, useRef } from "react";
import { Move } from "lucide-react";
import { identity, transformPoint, type Mark, type Point } from "./model";
import { markBounds, textFont } from "./render";

type Props = {
  mark: Mark;
  origin: Point;
  zoom: number;
  change: (mark: Mark) => void;
  finish: (cancel?: boolean) => void;
};

export function TextEditor({ mark, origin, zoom, change, finish }: Props) {
  const input = useRef<HTMLTextAreaElement>(null);
  const cancel = useRef(false);
  const drag = useRef<{ start: Point; mark: Mark } | null>(null);
  const { style, matrix = identity } = mark;
  const [a, b, c, d] = matrix;
  const sx = Math.hypot(a, b) || 1,
    sy = Math.hypot(c, d) || 1;
  const bounds = markBounds(mark, 64 / (zoom * sx));
  const anchor =
    style.align === "center" ? 0.5 : style.align === "right" ? 1 : 0;
  const point = transformPoint(bounds, matrix);
  const x = origin.x + point.x * zoom,
    y = origin.y + point.y * zoom;

  useLayoutEffect(() => {
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }, [mark.id]);

  return (
    <div
      className="text-editor"
      style={{
        // Keep the grip and the draggable edges the same size at every zoom.
        transform: `matrix(${a / sx},${b / sx},${c / sy},${d / sy},${x},${y})`,
        width: bounds.width * zoom * sx,
        height: bounds.height * zoom * sy,
      }}
      onPointerDown={(e) => {
        if (e.target === input.current || e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { start: { x: e.clientX, y: e.clientY }, mark };
      }}
      onPointerMove={(e) => {
        if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId))
          return;
        const { start, mark } = drag.current;
        const [a, b, c, d, tx, ty] = mark.matrix ?? identity;
        change({
          ...mark,
          matrix: [
            a,
            b,
            c,
            d,
            tx + (e.clientX - start.x) / zoom,
            ty + (e.clientY - start.y) / zoom,
          ],
        });
      }}
      onPointerCancel={() => {
        if (drag.current) change(drag.current.mark);
        drag.current = null;
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
    >
      <span className="text-grip" title="Drag to move text">
        <Move size={15} aria-hidden="true" />
      </span>
      <textarea
        ref={input}
        aria-label="Edit text on canvas"
        wrap="off"
        spellCheck={false}
        value={mark.text ?? ""}
        style={{
          width: bounds.width + 2,
          height: bounds.height + 1,
          transform: `scale(${zoom * sx},${zoom * sy}) translateX(${-2 * anchor}px)`,
          font: textFont(style),
          lineHeight: 1.2,
          textAlign: style.align,
          textDecoration: style.underline ? "underline" : "none",
          backgroundColor: style.background,
          color: style.color,
          opacity: style.opacity / 100,
        }}
        onChange={(e) => change({ ...mark, text: e.target.value })}
        onBlur={() => finish(cancel.current)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (
            e.key === "Escape" ||
            (e.key === "Enter" && (e.ctrlKey || e.metaKey))
          ) {
            e.preventDefault();
            cancel.current = e.key === "Escape";
            e.currentTarget
              .closest<HTMLElement>(".view-stage")
              ?.focus({ preventScroll: true });
          }
        }}
      />
    </div>
  );
}
