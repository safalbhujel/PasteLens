import { adjustPixels } from "./pixels";
self.onmessage = (
  event: MessageEvent<{
    image: ImageData;
    values: Record<string, number>;
    filter: string;
    intensity: number;
  }>,
) => {
  const { image, values, filter, intensity } = event.data;
  adjustPixels(image, values, filter, intensity);
  self.postMessage(image, { transfer: [image.data.buffer] });
};
