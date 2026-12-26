import { describe, expect, it } from "vitest";
import {
  clamp,
  cropBox,
  editOf,
  initialEdit,
  multiply,
  rotation,
  transformPoint,
  useStudio,
  validateSize,
  zoomAt,
  type DocumentModel,
} from "../src/model";
import { colorData } from "../src/pixels";
import { isImage, qualityValue, validateProject } from "../src/files";
describe("image geometry", () => {
  it("keeps the zoom pivot fixed", () => {
    const pan = { x: 22, y: -13 },
      pivot = { x: 150, y: 92 },
      next = zoomAt(pan, pivot, 2, 6);
    expect((pivot.x - next.x) / 6).toBe((pivot.x - pan.x) / 2);
    expect((pivot.y - next.y) / 6).toBe((pivot.y - pan.y) / 2);
  });
  it("clips crop coordinates to image bounds", () =>
    expect(
      cropBox(
        { x: 340, y: -6, width: 50, height: 50 },
        { width: 320, height: 20 },
      ),
    ).toEqual({ x: 319, y: 0, width: 1, height: 20 }));
  it("rotates exact right angles without added pixels", () =>
    expect(rotation({ width: 80, height: 40 }, 90).size).toEqual({
      width: 40,
      height: 80,
    }));
  it("composes affine transforms in production order", () =>
    expect(
      transformPoint(
        { x: 1, y: 2 },
        multiply([2, 0, 0, 2, 5, 6], [-1, 0, 0, 1, 8, 0]),
      ),
    ).toEqual({ x: 19, y: 10 }));
  it("rejects fractional or excessive output dimensions", () => {
    expect(() => validateSize({ width: 100.5, height: 100 })).toThrow();
    expect(() => validateSize({ width: 8000, height: 8000 })).toThrow();
    expect(() => validateSize({ width: 800, height: 600 })).not.toThrow();
  });
});
describe("documents and export", () => {
  it("bounds export quality and maintains valid numbers", () => {
    expect(qualityValue(140)).toBe(1);
    expect(qualityValue(0)).toBe(0.01);
    expect(clamp(40, 0, 100)).toBe(40);
  });
  it("supports declared and recognized image formats", () => {
    expect(isImage("TEST.AVIF", "")).toBe(true);
    expect(isImage("clipboard", "image/png")).toBe(true);
    expect(isImage("readme.txt", "text/plain")).toBe(false);
  });
  it("validates project versions, operations, and finite coordinates", () => {
    const edit = initialEdit();
    expect(
      validateProject({
        version: 1,
        name: "image.png",
        mime: "image/png",
        edit,
      }),
    ).toBe(true);
    expect(
      validateProject({
        version: 2,
        name: "image.png",
        mime: "image/png",
        edit,
      }),
    ).toBe(false);
    expect(
      validateProject({
        version: 1,
        name: "image.png",
        mime: "image/png",
        edit: {
          ...edit,
          geometry: [
            { size: { width: NaN, height: 10 }, matrix: [1, 0, 0, 1, 0, 0] },
          ],
        },
      }),
    ).toBe(false);
  });
  it("reports accurate pixel colors and alpha", () =>
    expect(colorData(255, 0, 128, 128)).toEqual({
      hex: "#ff0080",
      rgb: "rgb(255, 0, 128)",
      hsl: "hsl(330, 100%, 50%)",
      alpha: "0.50",
    }));
  it("keeps history per document and invalidates redo after an edit", () => {
    const edit = initialEdit(),
      make = (id: string): DocumentModel => ({
        id,
        name: id,
        blob: new Blob(),
        size: { width: 1, height: 1 },
        source: {} as HTMLImageElement,
        thumbnail: "",
        steps: [{ label: "Opened image", edit }],
        cursor: 0,
        saved: edit,
      });
    useStudio.setState({ docs: [make("a"), make("b")], active: "a" });
    const studio = useStudio.getState();
    studio.edit("Grayscale", (value) => ({ ...value, filter: "Grayscale" }));
    studio.go(0);
    studio.edit("Invert", (value) => ({ ...value, filter: "Invert" }));
    const [a, b] = useStudio.getState().docs;
    expect(a.steps.map((step) => step.label)).toEqual([
      "Opened image",
      "Invert",
    ]);
    expect(editOf(a).filter).toBe("Invert");
    expect(editOf(b).filter).toBe("Original");
  });
});
