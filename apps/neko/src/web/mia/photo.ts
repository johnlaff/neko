/**
 * A picture made small before it leaves the device: what a model reads best is about 1568 px on the
 * long side, and drawing it again drops where and when it was taken.
 */
const LONG_SIDE = 1568;
/** Base64 the Worker takes (mia2-routes.ts). */
const MAX = 4_000_000;

/** The JPEG in base64; throws when the browser cannot open the file. */
export const shrink = async (file: Blob): Promise<string> => {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, LONG_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const draw = canvas.getContext("2d");
    if (!draw) throw new Error("canvas");
    // A see-through screenshot would turn black as JPEG.
    draw.fillStyle = "#fff";
    draw.fillRect(0, 0, canvas.width, canvas.height);
    draw.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.6]) {
      const data = canvas.toDataURL("image/jpeg", quality).split(",")[1] ?? "";
      if (data && data.length <= MAX) return data;
    }
    throw new Error("size");
  } finally {
    bitmap.close();
  }
};

export const photoUrl = (data: string) => `data:image/jpeg;base64,${data}`;
