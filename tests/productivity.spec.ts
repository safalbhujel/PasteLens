import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
const fixture = (name: string, color: string) => ({
  name,
  mimeType: "image/svg+xml",
  buffer: Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="48"><rect width="64" height="48" fill="${color}"/></svg>`,
  ),
});
test("batch conversion and editable collage", async ({ page }) => {
  await page.goto("/");
  await page
    .getByLabel("Image files", { exact: true })
    .setInputFiles([fixture("red.svg", "red"), fixture("blue.svg", "blue")]);
  await expect(
    page.getByRole("button", { name: "Switch to blue.svg" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "File", exact: true }).click();
  await page.getByRole("menuitem", { name: "Batch processing…" }).click();
  await page
    .getByRole("combobox", { name: "Format", exact: true })
    .selectOption("image/png");
  await page.getByLabel("Output width (0 keeps original)").fill("32");
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export ZIP" }).click();
  const download = await downloading,
    path = await download.path();
  if (!path) throw new Error("ZIP was not downloaded");
  const zip = await JSZip.loadAsync(await readFile(path)),
    files = Object.values(zip.files);
  expect(files.map((file) => file.name)).toEqual(["01-red.png", "02-blue.png"]);
  for (const file of files) {
    const bytes = await file.async("nodebuffer");
    expect(bytes.readUInt32BE(16)).toBe(32);
    expect(bytes.readUInt32BE(20)).toBe(24);
  }
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "File", exact: true }).click();
  await page.getByRole("menuitem", { name: "Stitch & collage…" }).click();
  await page.getByRole("button", { name: "Create composition" }).click();
  await expect(
    page.getByRole("button", { name: "Switch to Composition.png" }),
  ).toBeVisible();
  await expect(page.locator(".status")).toContainText("176 × 80 px");
});
test("crop masks remain applied to existing layers and Fabric selection transforms are undoable", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page
    .getByLabel("Image files", { exact: true })
    .setInputFiles(fixture("base.svg", "red"));
  await page.getByRole("button", { name: "Shapes tool" }).click();
  await page.getByLabel("Fill shape").check();
  const stage = page.getByTestId("viewport");
  const box = await stage.boundingBox();
  if (!box) throw new Error("Workspace missing");
  const origin = await stage.evaluate((node) => ({
    x: Number(node.dataset.originX),
    y: Number(node.dataset.originY),
  }));
  const x = box.x + origin.x,
    y = box.y + origin.y;
  await page.mouse.move(x + 10, y + 9);
  await page.mouse.down();
  await page.mouse.move(x + 55, y + 39, { steps: 5 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Move tool" }).click();
  await page.mouse.click(x + 25, y + 24);
  await expect(page.locator(".fabric-handle .upper-canvas")).toBeVisible();
  await page.mouse.move(x + 25, y + 24);
  await page.mouse.down();
  await page.mouse.move(x + 28, y + 26, { steps: 5 });
  await page.mouse.up();
  await page.getByRole("button", { name: "History", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Transformed layer" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Crop tool" }).click();
  await page
    .getByRole("combobox", { name: "Crop shape" })
    .selectOption("circle");
  await page.getByRole("button", { name: "Apply crop" }).click();
  await page.getByRole("button", { name: "Export image", exact: true }).click();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const output = await pending,
    path = await output.path();
  if (!path) throw new Error("No completed export");
  const bytes = await readFile(path);
  const [corner, center] = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = "data:image/png;base64," + data;
    await image.decode();
    const c = document.createElement("canvas");
    c.width = image.width;
    c.height = image.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    return [
      ctx.getImageData(0, 0, 1, 1).data[3],
      ctx.getImageData(32, 24, 1, 1).data[3],
    ];
  }, bytes.toString("base64"));
  expect(corner).toBe(0);
  expect(center).toBe(255);
  expect(errors).toEqual([]);
});
