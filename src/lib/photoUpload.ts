/** Resize real photos in the browser before upload; no external image service. */
export async function preparePhoto(file: Blob): Promise<{ display: Blob; thumbnail: Blob }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const resize = async (max: number, quality: number) => {
    const ratio = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio)); canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not prepare photo preview.');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not compress this photo.')), 'image/webp', quality));
  };
  try { return { display: await resize(2200, 0.84), thumbnail: await resize(640, 0.76) }; }
  finally { bitmap.close(); }
}
