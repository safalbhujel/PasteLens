import { clamp } from "./model";
export const adjustmentNames = [
  "Brightness",
  "Contrast",
  "Saturation",
  "Exposure",
  "Vibrance",
  "Temperature",
  "Tint",
  "Hue",
  "Gamma",
  "Opacity",
  "Highlights",
  "Shadows",
  "Whites",
  "Blacks",
  "Sharpness",
  "Blur",
  "Clarity",
  "Noise reduction",
  "Grain",
  "Vignette",
  "Red",
  "Green",
  "Blue",
  "Threshold",
  "Posterization",
] as const;
export const filters: Record<string, number[]> = {
  Original: [],
  Grayscale: [-1],
  "Black and white": [-1, 0, 0, 0, 1],
  Sepia: [-0.75, 38, 0, 0, 0, 0, 1],
  Vintage: [-0.35, 22, -0.16, 14],
  Retro: [-0.22, 25, 0.16, -5],
  Warm: [0.12, 22],
  Cool: [0.06, -24],
  Cinematic: [-0.22, -17, 0.28, -8],
  "High contrast": [0.08, 0, 0.46],
  Matte: [-0.2, 0, -0.23, 10],
  Fade: [-0.32, 0, -0.32, 14],
  Soft: [-0.08, 6, -0.18, 10],
  Vivid: [0.57, 3, 0.19],
  Invert: [0, 0, 0, 0, 0, 1],
  Noir: [-1, -5, 0.42, -7],
  Duotone: [-1, 0, 0, 0, 0, 0, 2],
  Posterize: [0.2, 0, 0.12, 0, 0, 0, 0, 5],
  Dramatic: [0.1, -9, 0.55, -14],
  Pastel: [-0.34, 12, -0.22, 24],
  "Film grain": [-0.12, 8, 0.1, 0, 0, 0, 0, 0, 17],
};
export function adjustPixels(
  image: ImageData,
  values: Record<string, number>,
  filter: string,
  intensity: number,
) {
  const a = (key: string) => values[key] ?? 0;
  const [
    sat = 0,
    warm = 0,
    con = 0,
    bright = 0,
    bw = 0,
    invert = 0,
    toning = 0,
    poster = 0,
    grain = 0,
  ] = filters[filter] ?? [];
  const mix = intensity / 100,
    saturation = 1 + a("Saturation") / 100 + sat * mix;
  const contrast = 1 + a("Contrast") / 100 + con * mix,
    exposure = 2 ** (a("Exposure") / 50);
  const brightness = a("Brightness") * 2 + bright * mix,
    temp = a("Temperature") * 0.75 + warm * mix;
  const radians = (a("Hue") * Math.PI) / 100,
    c = Math.cos(radians),
    s = Math.sin(radians);
  const { data, width, height } = image;
  const edge =
    a("Sharpness") / 120 + a("Clarity") / 200 - a("Noise reduction") / 300;
  if (a("Blur") > 0) gaussian(image, a("Blur") / 12);
  const original = edge ? new Uint8ClampedArray(data) : data;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    let r = original[i],
      g = original[i + 1],
      b = original[i + 2];
    const x = (i / 4) % width,
      y = Math.floor(i / 4 / width);
    if (edge && x > 0 && x < width - 1 && y > 0 && y < height - 1) {
      const spread = (j: number) =>
        edge *
        (original[j] * 4 -
          original[j - 4] -
          original[j + 4] -
          original[j - width * 4] -
          original[j + width * 4]);
      r += spread(i);
      g += spread(i + 1);
      b += spread(i + 2);
    }
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b,
      chroma = Math.max(r, g, b) - Math.min(r, g, b);
    const satFactor = saturation + (a("Vibrance") / 100) * (1 - chroma / 255);
    r = l + (r - l) * satFactor;
    g = l + (g - l) * satFactor;
    b = l + (b - l) * satFactor;
    if (radians) {
      const u = b - l,
        v = r - l;
      r = l + v * c - u * s;
      b = l + u * c + v * s;
      g = (l - 0.2126 * r - 0.0722 * b) / 0.7152;
    }
    const normalized = clamp(l / 255, 0, 1);
    const tone =
      a("Highlights") * normalized ** 2 +
      a("Shadows") * (1 - normalized) ** 2 +
      a("Whites") * normalized ** 5 +
      a("Blacks") * (1 - normalized) ** 5;
    const distance = ((x / width - 0.5) ** 2 + (y / height - 0.5) ** 2) * 2;
    const noise =
      (((Math.imul(i + 1, 2654435761) >>> 16) % 256) / 255 - 0.5) *
      (a("Grain") + grain * mix);
    const add = brightness + tone + noise - distance * a("Vignette") * 2;
    const channel = (v: number) =>
      255 *
      clamp(((v * exposure - 128) * contrast + 128 + add) / 255, 0, 1) **
        (2 ** (-a("Gamma") / 100));
    r = channel(r + temp + a("Red"));
    g = channel(g + a("Tint") * 0.8 + a("Green"));
    b = channel(b - temp + a("Blue"));
    if (toning === 1) {
      r += 24 * mix;
      g += 10 * mix;
      b -= 18 * mix;
    }
    if (toning === 2) {
      const t = clamp((r + g + b) / 765, 0, 1);
      r = r * (1 - mix) + (38 + 202 * t) * mix;
      g = g * (1 - mix) + (25 + 155 * t) * mix;
      b = b * (1 - mix) + (87 + 116 * t) * mix;
    }
    if (bw || a("Threshold") > 0) {
      const tone =
        (r + g + b) / 3 >= (a("Threshold") ? a("Threshold") * 2.55 : 128)
          ? 255
          : 0;
      const m = a("Threshold") ? 1 : mix;
      r += (tone - r) * m;
      g += (tone - g) * m;
      b += (tone - b) * m;
    }
    if (invert) {
      r += (255 - 2 * r) * mix;
      g += (255 - 2 * g) * mix;
      b += (255 - 2 * b) * mix;
    }
    if (poster || a("Posterization") > 0) {
      const levels = a("Posterization")
        ? Math.max(2, Math.round(a("Posterization") / 5))
        : poster;
      const step = 255 / (levels - 1);
      const f = (v: number) =>
        v + (Math.round(v / step) * step - v) * (a("Posterization") ? 1 : mix);
      r = f(r);
      g = f(g);
      b = f(b);
    }
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] *= (100 + a("Opacity")) / 100;
  }
  return image;
}
export function colorData(r: number, g: number, b: number, a: number) {
  const max = Math.max(r, g, b) / 255,
    min = Math.min(r, g, b) / 255,
    d = max - min,
    l = (max + min) / 2;
  const h = !d
    ? 0
    : max === r / 255
      ? ((g - b) / 255 / d + 6) % 6
      : max === g / 255
        ? (b - r) / 255 / d + 2
        : (r - g) / 255 / d + 4;
  return {
    hex: "#" + [r, g, b].map((c) => c.toString(16).padStart(2, "0")).join(""),
    rgb: `rgb(${r}, ${g}, ${b})`,
    hsl: `hsl(${Math.round(h * 60)}, ${Math.round(d ? (100 * d) / (1 - Math.abs(2 * l - 1)) : 0)}%, ${Math.round(l * 100)}%)`,
    alpha: (a / 255).toFixed(2),
  };
}

function gaussian(image: ImageData, radius: number) {
  if (typeof OffscreenCanvas !== "undefined") {
    const raw = new OffscreenCanvas(image.width, image.height);
    const source = raw.getContext("2d");
    const out = new OffscreenCanvas(image.width, image.height).getContext("2d");
    if (source && out && "filter" in out) {
      source.putImageData(image, 0, 0);
      out.filter = "blur(" + radius + "px)";
      out.drawImage(raw, 0, 0);
      image.data.set(out.getImageData(0, 0, image.width, image.height).data);
      return;
    }
  }
  const { data, width, height } = image,
    buffer = new Uint8ClampedArray(data.length),
    windowSize = Math.max(1, Math.round(radius)),
    count = windowSize * 2 + 1;
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < height; y++)
      for (let c = 0; c < 4; c++) {
        const start = y * width * 4 + c;
        let sum = 0;
        for (let j = -windowSize; j <= windowSize; j++)
          sum += data[start + clamp(j, 0, width - 1) * 4];
        for (let x = 0; x < width; x++) {
          buffer[start + x * 4] = sum / count;
          sum +=
            data[start + clamp(x + windowSize + 1, 0, width - 1) * 4] -
            data[start + clamp(x - windowSize, 0, width - 1) * 4];
        }
      }
    const stride = width * 4;
    for (let x = 0; x < stride; x++) {
      let sum = 0;
      for (let j = -windowSize; j <= windowSize; j++)
        sum += buffer[x + clamp(j, 0, height - 1) * stride];
      for (let y = 0; y < height; y++) {
        data[x + y * stride] = sum / count;
        sum +=
          buffer[x + clamp(y + windowSize + 1, 0, height - 1) * stride] -
          buffer[x + clamp(y - windowSize, 0, height - 1) * stride];
      }
    }
  }
}
