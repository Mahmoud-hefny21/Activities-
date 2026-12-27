// Re-encodes PNG/JPEG photos as WebP in the browser so they take less space in the database.
// Anything else (PDFs, WebP, videos) or any failure returns the original file; WebP is only kept when smaller.
// max: the longest side in pixels, for a photo nobody needs in full size.
export async function toWebp(file, quality = 0.82, max = Infinity) {
  if (!file || !['image/png', 'image/jpeg'].includes(file.type) || typeof createImageBitmap !== 'function') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', quality));
    if (!blob || blob.type !== 'image/webp' || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.webp', { type: 'image/webp' });
  } catch {
    return file;
  }
}
