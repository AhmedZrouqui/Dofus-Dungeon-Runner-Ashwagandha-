export interface CompressedImageResult {
  file: File;
  originalBytes: number;
  compressedBytes: number;
  savedPercent: number;
  previewUrl: string;
}

const MAX_DIMENSION = 1280;
const WEBP_QUALITY = 0.78;

export async function compressScreenshot(
  inputFile: File,
): Promise<CompressedImageResult> {
  const originalBytes = inputFile.size;

  const objectUrl = URL.createObjectURL(inputFile);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Impossible de lire l'image"));
      el.src = objectUrl;
    });

    const scale = Math.min(
      1,
      MAX_DIMENSION / Math.max(img.naturalWidth || 1, img.naturalHeight || 1),
    );
    const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
    const targetH = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return {
        file: inputFile,
        originalBytes,
        compressedBytes: originalBytes,
        savedPercent: 0,
        previewUrl: await fileToDataUrl(inputFile),
      };
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), "image/webp", WEBP_QUALITY);
    });

    if (!blob || blob.size >= originalBytes) {
      return {
        file: inputFile,
        originalBytes,
        compressedBytes: originalBytes,
        savedPercent: 0,
        previewUrl: await fileToDataUrl(inputFile),
      };
    }

    const baseName = inputFile.name.replace(/\.[^.]+$/, "") || "screenshot";
    const compressedFile = new File([blob], `${baseName}.webp`, {
      type: "image/webp",
      lastModified: Date.now(),
    });

    const savedPercent = Math.max(
      0,
      Math.round((1 - blob.size / originalBytes) * 100),
    );

    return {
      file: compressedFile,
      originalBytes,
      compressedBytes: blob.size,
      savedPercent,
      previewUrl: await fileToDataUrl(compressedFile),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("File read failed"));
    reader.readAsDataURL(file);
  });
}

export function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}
