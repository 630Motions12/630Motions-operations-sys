const imageProcessingError = () => new Error('This image could not be processed. Try another file.');

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(imageProcessingError());
    };
    reader.onerror = () => reject(imageProcessingError());
    reader.readAsDataURL(file);
  });
}

function loadImage(file: File): Promise<{ image: HTMLImageElement; objectUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => resolve({ image, objectUrl });
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(imageProcessingError());
    };
    image.src = objectUrl;
  });
}

function renderImage(source: ImageBitmap | HTMLImageElement, maxSize: number): string | null {
  try {
    const sourceWidth = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
    const sourceHeight = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
    if (!Number.isFinite(sourceWidth) || !Number.isFinite(sourceHeight) || sourceWidth <= 0 || sourceHeight <= 0) return null;
    const scale = Math.min(1, maxSize / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(source, 0, 0, width, height);
    const result = canvas.toDataURL('image/jpeg', 0.82);
    return result.startsWith('data:image/') && result !== 'data:,' ? result : null;
  } catch {
    return null;
  }
}

export async function imageToDataUrl(file: File, maxSize = 480): Promise<string> {
  let source: ImageBitmap | HTMLImageElement | null = null;
  let objectUrl: string | null = null;
  try {
    if (typeof createImageBitmap === 'function') {
      try {
        source = await createImageBitmap(file);
      } catch {
        source = null;
      }
    }
    if (!source) {
      const loaded = await loadImage(file);
      source = loaded.image;
      objectUrl = loaded.objectUrl;
    }
    const resized = renderImage(source, maxSize);
    if (resized) return resized;
  } catch {
    // FileReader provides a safe fallback when image decoding or canvas conversion is unavailable.
  } finally {
    (source as { close?: () => void } | null)?.close?.();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
  return readFileAsDataUrl(file);
}
