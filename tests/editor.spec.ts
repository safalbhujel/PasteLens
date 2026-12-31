import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><path fill="#f00" d="M0 0h40v60H0z"/><path fill="#00f" d="M40 0h40v60H40z"/></svg>';
const fixture = {
  name: "colors.svg",
  mimeType: "image/svg+xml",
  buffer: Buffer.from(svg),
};
async function open(page: Page) {
  await page.goto("/");
  await page.getByLabel("Image files", { exact: true }).setInputFiles(fixture);
  await expect(page.getByTestId("viewport")).toBeVisible();
}
async function whiteboard(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "New blank page" }).click();
  await expect(page.getByTestId("viewport")).toBeVisible();
  return (name: string) => page.getByRole("button", { name, exact: true });
}
async function viewPoint(page: Page, x: number, y: number) {
  const node = page.getByTestId("viewport"),
    box = await node.boundingBox(),
    attrs = await node.evaluate((el) => [
      Number(el.dataset.originX),
      Number(el.dataset.originY),
      Number(el.dataset.zoom),
    ]);
  if (!box) throw new Error("No workspace bounds");
  return {
    x: box.x + attrs[0] + x * attrs[2],
    y: box.y + attrs[1] + y * attrs[2],
  };
}
async function draw(page: Page, x: number, y: number, x2: number, y2: number) {
  const a = await viewPoint(page, x, y),
    b = await viewPoint(page, x2, y2);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
}
async function exportPNG(page: Page) {
  await page.getByRole("button", { name: "Export image", exact: true }).click();
  const result = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const download = await result,
    path = await download.path();
  if (!path) throw new Error("No download path");
  const bytes = await readFile(path);
  expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  return page.evaluate(async (base64) => {
    const image = new Image();
    image.src = "data:image/png;base64," + base64;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    return {
      width: image.width,
      height: image.height,
      left: [...ctx.getImageData(1, 1, 1, 1).data],
      right: [
        ...ctx.getImageData(image.width - 2, image.height - 2, 1, 1).data,
      ],
    };
  }, bytes.toString("base64"));
}
test("empty workspace, local sample, light theme and URL validation", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Paste. Zoom. Edit." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Switch to light theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Open from URL" }).click();
  await page.getByLabel("Image URL", { exact: true }).fill("file:///test.png");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Open image", exact: true })
    .click();
  await expect(
    page.getByText("Enter an HTTP, HTTPS or image data URL."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Try a sample image" }).click();
  await expect(
    page.getByRole("button", { name: "Switch to Alpine Lake.webp" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
test("blank pages support drawing, text, shapes, undo and opaque PNG export", async ({ page }) => {
  await page.goto("/");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("New blank page").click();
  await expect(button("Switch to Whiteboard 1")).toHaveAttribute("aria-current", "true");
  await expect(button("Brush tool")).toHaveAttribute("aria-pressed", "true");
  await expect(button("Undo")).toBeDisabled();
  await expect(page.getByTestId("viewport")).toBeVisible();
  await draw(page, 1, 1, 250, 200);
  await button("Text tool").click();
  const point = await viewPoint(page, 300, 120);
  await page.mouse.click(point.x, point.y);
  const editor = page.getByRole("textbox", { name: "Edit text on canvas" });
  await expect(editor).toBeFocused();
  await editor.fill("Team ideas");
  await button("Shapes tool").click();
  await button("Blue ink").click();
  await expect(button("Blue ink")).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("combobox", { name: "Shape", exact: true }).selectOption("ellipse");
  await draw(page, 500, 250, 800, 550);
  await button("Layers").click();
  await expect(button("brush")).toBeVisible();
  await expect(button("text")).toBeVisible();
  await expect(button("ellipse")).toBeVisible();
  await button("Undo").click();
  await expect(button("ellipse")).toBeHidden();
  await button("Redo").click();
  await expect(button("ellipse")).toBeVisible();

  const out = await exportPNG(page);
  expect(out.width).toBe(1600);
  expect(out.height).toBe(900);
  expect(out.right).toEqual([255, 255, 255, 255]);
  expect(out.left[0]).toBeLessThan(100);
});
test("saved whiteboards reopen with selectable multiline text", async ({ page }) => {
  const button = await whiteboard(page);
  await button("Text tool").click();
  const start = await viewPoint(page, 160, 140);
  await page.mouse.click(start.x, start.y);
  const text = "Plan\nNext steps for the whiteboard";
  await page.getByRole("textbox", { name: "Edit text on canvas" }).fill(text);
  await page.keyboard.press("Control+Enter");
  await button("Export image").click();
  const saving = page.waitForEvent("download");
  await button("Save project").click();
  const project = await saving;
  await button("Close dialog").click();
  await button("Remove Whiteboard 1 from workspace").click();
  await page.getByLabel("Image files", { exact: true }).setInputFiles({
    name: project.suggestedFilename(),
    mimeType: "application/zip",
    buffer: await readFile(await project.path()),
  });
  await expect(button("Switch to Whiteboard 1")).toBeVisible();
  const secondLine = await viewPoint(page, 495, 204);
  await page.mouse.click(secondLine.x, secondLine.y);
  await expect(page.getByLabel("Text content")).toHaveValue(text);
  await page.getByLabel("Text content").fill("Updated plan");
  await expect(button("Undo")).toBeEnabled();
});
test("inline text moves while typing and reopens without making duplicate layers", async ({ page }) => {
  const button = await whiteboard(page);
  const editor = page.getByRole("textbox", { name: "Edit text on canvas" });
  const content = page.getByLabel("Text content");
  await button("Text tool").click();
  const start = await viewPoint(page, 200, 160);
  await page.mouse.click(start.x, start.y);
  await expect(editor).toBeFocused();
  await page.keyboard.type("First");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Second line");
  await expect(content).toHaveValue("First\nSecond line");
  const old = (await editor.boundingBox())!;
  const grip = (await page.getByTitle("Drag to move text").boundingBox())!;
  await page.mouse.move(grip.x + 10, grip.y + 10);
  await page.mouse.down();
  await page.mouse.move(grip.x + 130, grip.y + 70, { steps: 5 });
  const moved = (await editor.boundingBox())!;
  expect(moved.x - old.x).toBeCloseTo(120, 0);
  expect(moved.y - old.y).toBeCloseTo(60, 0);
  await page.mouse.up();
  await expect(editor).toBeFocused();
  await page.mouse.click(start.x, start.y);
  await expect(editor).toBeHidden();
  await button("Undo").click();
  await expect(button("Undo")).toBeDisabled();
  await button("Redo").click();
  await page.mouse.click(moved.x + 8, moved.y + 8);
  await expect(editor).toHaveValue("First\nSecond line");
  await editor.fill("Discard");
  await editor.press("Escape");
  await expect(content).toHaveValue("First\nSecond line");
  await page.mouse.click(start.x, start.y);
  await expect(editor).toHaveValue("");
  await editor.press("Control+Enter");
  await button("Move tool").click();
  await page.mouse.dblclick(moved.x + 8, moved.y + 8);
  await expect(editor).toBeFocused();
  await editor.fill("New label");
  await editor.press("Control+Enter");
  await expect(content).toHaveValue("New label");
  await button("Undo").click();
  await expect(content).toHaveValue("First\nSecond line");
  await button("Layers").click();
  await expect(button("text")).toHaveCount(1);
});
test("dragging the text itself moves the layer with the Text tool at a different zoom", async ({ page }) => {
  const button = await whiteboard(page);
  const editor = page.getByLabel("Edit text on canvas");
  await button("Text tool").click();
  const start = await viewPoint(page, 450, 350);
  await page.mouse.click(start.x, start.y);
  await editor.fill("Label");
  await editor.press("Control+Enter");
  const zoom = page.getByLabel("Zoom percentage");
  await zoom.fill("100");
  await zoom.press("Enter");
  await draw(page, 470, 370, 820, 570);
  await expect(editor).toBeHidden();
  const target = await viewPoint(page, 820, 570);
  await page.mouse.click(target.x, target.y);
  await expect(editor).toHaveValue("Label");
  await editor.press("Escape");
  await button("Undo").click();
  const origin = await viewPoint(page, 470, 370);
  await page.mouse.click(origin.x, origin.y);
  await expect(editor).toHaveValue("Label");
});
test("the corner resizes a text box without moving its anchor", async ({ page }) => {
  const button = await whiteboard(page);
  const editor = page.getByLabel("Edit text on canvas");
  await button("Text tool").click();
  const start = await viewPoint(page, 330, 210);
  await page.mouse.click(start.x, start.y);
  await editor.fill("Resize this text");
  const before = (await editor.boundingBox())!;
  await button("Purple ink").click();
  await button("Move tool").click();
  await page.mouse.click(start.x + 20, start.y + 10);
  await expect(page.locator(".upper-canvas")).toBeVisible();
  const x = before.x + before.width + 4, y = before.y + before.height + 4;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 90, y + 25, { steps: 5 });
  await page.mouse.up();
  await page.mouse.dblclick(start.x + 20, start.y + 10);
  await expect(editor).toHaveValue("Resize this text");
  const after = (await editor.boundingBox())!;
  expect(after.x).toBeCloseTo(before.x, 0);
  expect(after.y).toBeCloseTo(before.y, 0);
  expect(after.width).toBeGreaterThan(before.width + 50);
  await editor.press("Control+Enter");
  await expect(button("Purple ink")).toHaveAttribute("aria-pressed", "true");
});
test("shapes have a click size, a live constrained preview and an undoable drag", async ({ page }) => {
  const button = await whiteboard(page);
  await button("Shapes tool").click();
  await page.getByLabel("Fill shape").check();
  const pixel = async (x: number, y: number, overlay = false) => {
    const point = await viewPoint(page, x, y);
    return page.locator(".canvas-surface").nth(overlay ? 1 : 0).evaluate((node, point) => {
      const canvas = node as HTMLCanvasElement;
      const box = canvas.getBoundingClientRect();
      const x = (point.x - box.x) * canvas.width / box.width;
      const y = (point.y - box.y) * canvas.height / box.height;
      return [...canvas.getContext("2d")!.getImageData(x, y, 1, 1).data];
    }, point);
  };
  const fill = [139, 124, 246, 255], white = [255, 255, 255, 255];
  const first = await viewPoint(page, 200, 200);
  await page.mouse.move(first.x, first.y);
  await page.mouse.down();
  await page.mouse.move(first.x + 80, first.y + 60);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(button("Undo")).toBeDisabled();
  await page.mouse.click(first.x, first.y);
  await expect.poll(() => pixel(240, 225)).toEqual(fill);
  const second = await viewPoint(page, 700, 200), end = await viewPoint(page, 900, 265);
  await page.keyboard.down("Shift");
  await page.mouse.move(second.x, second.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await expect.poll(() => pixel(810, 370, true)).toEqual(fill);
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await expect.poll(() => pixel(810, 370)).toEqual(fill);
  await button("Move tool").click();
  await page.mouse.click(end.x - 15, end.y);
  await expect(page.locator(".upper-canvas")).toBeVisible();
  const next = await viewPoint(page, 1150, 565);
  await page.mouse.down();
  await page.mouse.move(next.x, next.y, { steps: 4 });
  await expect.poll(() => pixel(810, 370)).toEqual(white);
  await expect.poll(() => pixel(1100, 620, true)).toEqual(fill);
  await page.mouse.up();
  await expect.poll(() => pixel(1100, 620)).toEqual(fill);
  await button("Undo").click();
  await expect.poll(() => pixel(810, 370)).toEqual(fill);
  await expect.poll(() => pixel(1100, 620)).toEqual(white);
});
test("creating additional blank pages preserves edits in other tabs", async ({ page }) => {
  await open(page);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Brush tool").click();
  await draw(page, 10, 10, 30, 30);
  await button("File").click();
  await page.getByRole("menuitem", { name: "New blank page" }).click();
  await expect(button("Switch to Whiteboard 1")).toBeVisible();
  await expect(button("Undo")).toBeDisabled();
  await draw(page, 120, 120, 300, 300);
  await button("New blank page").click();
  await expect(button("Switch to Whiteboard 2")).toHaveAttribute("aria-current", "true");
  await expect(button("Undo")).toBeDisabled();
  await button("Switch to Whiteboard 1").click();
  await expect(button("Undo")).toBeEnabled();
  await button("Edit").click();
  await page.getByRole("menuitem", { name: "Restore original" }).click();
  await button("Layers").click();
  await expect(button("brush")).toBeHidden();
  await button("Undo").click();
  await expect(button("brush")).toBeVisible();
  await button("Switch to colors.svg").click();
  await expect(button("Undo")).toBeEnabled();
  await expect(page.locator(".status")).toContainText("80 × 60 px");
});
test("portrait blank pages start with drawing tools visible on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "New blank page" }).click();
  await expect(page.locator(".status")).toContainText("900 × 1600 px");
  await expect(page.getByRole("button", { name: "Brush tool" })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Shapes tool" })).toBeInViewport();
  await expect(page.getByRole("complementary", { name: "Inspector" })).toBeHidden();
});
test("cursor zoom, panning, precise crop, rotate, flip, undo and full-size PNG pixels", async ({
  page,
}) => {
  await open(page);
  const stage = page.getByTestId("viewport"),
    point = await viewPoint(page, 15, 16);
  await page.mouse.move(point.x, point.y);
  const before = await stage.evaluate((el) => ({
    x: Number(el.dataset.originX),
    z: Number(el.dataset.zoom),
  }));
  await page.mouse.wheel(0, -280);
  await expect
    .poll(() => stage.getAttribute("data-zoom"))
    .not.toBe(String(before.z));
  const fixed = await viewPoint(page, 15, 16);
  expect(Math.abs(fixed.x - point.x)).toBeLessThan(1);
  expect(Math.abs(fixed.y - point.y)).toBeLessThan(1);
  await draw(page, 15, 16, 24, 21);
  const moved = await viewPoint(page, 15, 16);
  expect(moved.x).toBeGreaterThan(fixed.x + 6);
  await page.getByRole("button", { name: "Crop tool" }).click();
  await page.getByLabel("Crop width").fill("60");
  await page.getByLabel("Crop height").fill("40");
  await page.getByRole("button", { name: "Apply crop" }).click();
  await page.getByRole("button", { name: "Transform tool" }).click();
  await page.getByRole("button", { name: "90°", exact: true }).click();
  await page
    .getByRole("button", { name: "Flip vertical", exact: true })
    .click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  const out = await exportPNG(page);
  expect(out).toEqual({
    width: 40,
    height: 60,
    left: [0, 0, 255, 255],
    right: [255, 0, 0, 255],
  });
});
test("adjustments, all filter previews, annotation, redaction and layers", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page);
  await page.getByRole("button", { name: "Adjust tool" }).click();
  await page.getByRole("slider", { name: "Brightness", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(
    page.getByRole("button", { name: "Undo", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Filters tool" }).click();
  await expect(page.locator(".filter-grid img")).toHaveCount(21);
  await page.getByRole("button", { name: "Grayscale", exact: true }).click();
  await page.getByRole("button", { name: "Brush tool" }).click();
  await draw(page, 35, 25, 48, 32);
  await page.getByRole("button", { name: "Text tool" }).click();
  await page.getByLabel("Text content").fill("A");
  const point = await viewPoint(page, 4, 4);
  await page.mouse.click(point.x, point.y);
  await page.getByRole("button", { name: "Shapes tool" }).click();
  await draw(page, 45, 8, 61, 20);
  await page.getByRole("button", { name: "Redact tool" }).click();
  await draw(page, 0, 0, 12, 12);
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "redact", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "text", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "brush", exact: true }).click();
  await page
    .getByRole("button", { name: "Duplicate layer", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "brush", exact: true }),
  ).toHaveCount(2);
  await page
    .getByRole("button", { name: "Hide layer", exact: true })
    .first()
    .click();
  const out = await exportPNG(page);
  expect(out.left).toEqual([17, 17, 20, 255]);
  expect(out.right[0]).toBe(out.right[2]);
  expect(errors).toEqual([]);
});
test("drop, paste event, clipboard read/write and independent documents", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page);
  await page.locator("main").evaluate((node, svg) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(
      new File([svg], "dropped.svg", { type: "image/svg+xml" }),
    );
    node.dispatchEvent(
      new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }),
    );
  }, svg);
  await expect(
    page.getByRole("button", { name: "Switch to dropped.svg" }),
  ).toBeVisible();
  await page.evaluate((svg) => {
    const data = new DataTransfer();
    data.items.add(new File([svg], "copied.svg", { type: "image/svg+xml" }));
    document.body.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  }, svg);
  await expect(
    page.getByRole("button", { name: /Switch to Clipboard/ }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Copy edited image", exact: true })
    .click();
  await expect(page.getByText("Edited image copied.")).toBeVisible();
  await page.getByRole("button", { name: "Paste from clipboard" }).click();
  await expect(
    page.getByRole("button", { name: /Switch to Clipboard/ }),
  ).toHaveCount(2);
  await page.keyboard.press("Control+v");
  const pastedTabs = page.getByRole("button", { name: /Switch to Clipboard/ });
  await expect(pastedTabs).toHaveCount(3);
  await expect(pastedTabs.last()).toBeFocused();
  await page.keyboard.press("Backspace");
  await expect(pastedTabs).toHaveCount(2);

  const zoom = page.getByRole("textbox", { name: "Zoom percentage" });
  await zoom.fill("125");
  await zoom.press("End");
  await zoom.press("Backspace");
  await expect(zoom).toHaveValue("12");
  await expect(pastedTabs).toHaveCount(2);

  await page.getByRole("button", { name: "Filters tool" }).click();
  await page.getByRole("button", { name: "Grayscale", exact: true }).click();
  await pastedTabs.last().click();
  await page.keyboard.press("Backspace");
  const confirmation = page.getByRole("dialog", { name: "Close edited images?" });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole("button", { name: "Keep editing" }).click();
  await expect(pastedTabs).toHaveCount(2);

  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("menuitem", { name: "Remove image from workspace" }).click();
  await confirmation.getByRole("button", { name: "Close documents" }).click();
  await expect(pastedTabs).toHaveCount(1);
  await page.getByRole("button", { name: /Remove Clipboard .* from workspace/ }).click();
  await expect(pastedTabs).toHaveCount(0);

  await page.getByRole("button", { name: "Switch to colors.svg" }).click();
  await expect(
    page.getByRole("button", { name: "Undo", exact: true }),
  ).toBeDisabled();
});
test("upper-left toolbar toggle stays in place and leaves the Inspector alone", async ({ page }) => {
  await open(page);
  const hide = page.getByRole("button", { name: "Hide toolbar" });
  const show = page.getByRole("button", { name: "Show toolbar" });
  const tools = page.getByRole("navigation", { name: "Editor tools" });
  const divider = page.getByRole("separator", { name: "Resize toolbar" });
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const tab = page.getByRole("button", { name: "Switch to colors.svg" });
  const toggle = await hide.boundingBox();
  if (!toggle) throw new Error("Toolbar toggle is missing");
  expect(toggle.x + toggle.width).toBeLessThan((await tab.boundingBox())!.x);
  await expect(hide).toHaveAttribute("aria-expanded", "true");
  await hide.press("Enter");
  await expect(show).toBeFocused();
  await expect(show).toHaveAttribute("aria-expanded", "false");
  expect(await show.boundingBox()).toEqual(toggle);
  await expect(tools).toBeHidden();
  await expect(divider).toBeHidden();
  await expect(inspector).toBeVisible();
  expect((await page.getByTestId("viewport").boundingBox())?.x).toBe(0);
  await page.getByRole("button", { name: "Hide inspector" }).click();
  await show.click();
  await expect(tools).toBeVisible();
  await expect(divider).toBeVisible();
  await expect(inspector).toBeHidden();
  await expect(page.getByRole("button", { name: "Show inspector" })).toBeVisible();
});
test("toolbar reflows, remembers its width and respects the available space", async ({ page }) => {
  await page.goto("/");
  const divider = page.getByRole("separator", { name: "Resize toolbar" });
  const tools = page.getByRole("navigation", { name: "Editor tools" });
  const handle = await divider.boundingBox();
  if (!handle) throw new Error("Toolbar divider is missing");
  const x = handle.x + handle.width / 2, y = handle.y + handle.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 80, y, { steps: 5 });
  await expect(divider).toHaveAttribute("aria-valuenow", "160");
  await page.mouse.up();
  await expect(tools).toHaveCSS("width", "160px");
  const move = await page.getByRole("button", { name: "Move tool" }).boundingBox();
  const zoom = await page.getByRole("button", { name: "Zoom tool" }).boundingBox();
  if (!move || !zoom) throw new Error("Toolbar buttons are missing");
  expect(move.y).toBe(zoom.y);
  expect(zoom.x).toBeGreaterThan(move.x);
  await page.getByRole("button", { name: "Hide toolbar" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Show toolbar" }).click();
  await expect(tools).toHaveCSS("width", "160px");
  await divider.press("ArrowLeft");
  await expect(divider).toHaveAttribute("aria-valuenow", "150");
  await divider.press("ArrowRight");
  await expect(divider).toHaveAttribute("aria-valuenow", "160");
  await divider.press("Home");
  await expect(tools).toHaveCSS("width", "80px");
  await divider.press("End");
  await expect(tools).toHaveCSS("width", "224px");

  await page.getByRole("separator", { name: "Resize inspector" }).press("End");
  await page.setViewportSize({ width: 820, height: 740 });
  await expect(page.getByRole("main")).toHaveCSS("width", "260px");
  await page.getByRole("button", { name: "Hide inspector" }).click();
  await expect(tools).toHaveCSS("width", "224px");
  await page.getByRole("button", { name: "View", exact: true }).click();
  await page.getByRole("menuitem", { name: "Reset workspace layout" }).click();
  await expect(tools).toHaveCSS("width", "80px");
});
test("desktop Inspector resizes by dragging and remembers its width", async ({ page }) => {
  await page.goto("/");
  const divider = page.getByRole("separator", { name: "Resize inspector" });
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const handle = await divider.boundingBox();
  if (!handle) throw new Error("Inspector divider is missing");
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 - 70, handle.y + handle.height / 2, { steps: 5 });
  await expect(divider).toHaveAttribute("aria-valuenow", "370");
  await page.mouse.up();
  await expect.poll(async () => (await inspector.boundingBox())?.width).toBe(370);

  await page.reload();
  await expect(divider).toHaveAttribute("aria-valuenow", "370");
  await divider.press("ArrowRight");
  await expect(divider).toHaveAttribute("aria-valuenow", "360");
  await divider.press("End");
  await expect(divider).toHaveAttribute("aria-valuenow", "430");
  await divider.press("Home");
  await expect(divider).toHaveAttribute("aria-valuenow", "255");
});
test("resize, project round trip, zoom independence and compressed output", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "Resize tool" }).click();
  await page.getByLabel("Width", { exact: true }).fill("40");
  await page.getByRole("button", { name: "Apply resize" }).click();
  const emitted = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export image", exact: true }).click();
  await page.getByRole("button", { name: "Save project", exact: true }).click();
  const project = await emitted,
    projectPath = await project.path();
  if (!projectPath) throw new Error("No project path");
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page
    .getByLabel("Image files", { exact: true })
    .setInputFiles({
      name: "saved.pastelens",
      mimeType: "application/zip",
      buffer: await readFile(projectPath),
    });
  await expect(
    page.getByRole("button", { name: "Switch to colors.svg" }),
  ).toHaveCount(2);
  await page.getByRole("button", { name: "Export image", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Format", exact: true })
    .selectOption("image/jpeg");
  await page.getByLabel("Quality value").fill("65");
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const output = await pending,
    path = await output.path();
  if (!path) throw new Error("No JPEG path");
  const bytes = await readFile(path);
  expect(bytes.subarray(0, 3).toString("hex")).toBe("ffd8ff");
  const size = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = "data:image/jpeg;base64," + data;
    await image.decode();
    return [image.width, image.height];
  }, bytes.toString("base64"));
  expect(size).toEqual([40, 30]);
});
test("mobile layout and recoverable offline session", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await expect(page.getByRole("separator", { name: "Resize toolbar" })).toBeHidden();
  await page.getByRole("button", { name: "Hide toolbar" }).click();
  await expect(page.getByRole("navigation", { name: "Editor tools" })).toBeHidden();
  await page.getByRole("button", { name: "Show toolbar" }).click();
  await expect(page.getByRole("navigation", { name: "Editor tools" })).toHaveCSS("width", "390px");
  await page.getByRole("button", { name: "Toggle inspector" }).click();
  await expect(
    page.getByRole("complementary", { name: "Inspector" }),
  ).toBeVisible();
  await expect(page.getByRole("separator", { name: "Resize inspector" })).toBeHidden();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Settings…" }).click();
  await page.getByLabel("Restore open images after reload").check();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open("PasteLens");
          request.onsuccess = () => resolve(request.result);
          request.onerror = reject;
        });
        if (!db.objectStoreNames.contains("sessions")) {
          db.close();
          return 0;
        }
        const count = await new Promise<number>((resolve, reject) => {
          const req = db
            .transaction("sessions")
            .objectStore("sessions")
            .count();
          req.onsuccess = () => resolve(req.result);
          req.onerror = reject;
        });
        db.close();
        return count;
      }),
    )
    .toBe(1);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Switch to colors.svg" }),
  ).toBeVisible();
  await expect(page.getByTestId("viewport")).toBeVisible();
});
