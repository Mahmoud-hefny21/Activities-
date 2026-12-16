// Re-encodes PNG/JPEG photos as WebP in the browser so they take less space in the database.
// Anything else (PDFs, WebP, videos) or any failure returns the original file; WebP is only kept when smaller.
export async function toWebp(file, quality = 0.82) {
  if (!file || !['image/png', 'image/jpeg'].includes(file.type) || typeof createImageBitmap !== 'function') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('2d').drawImage(bitmap, 0, 0);
    bitmap.close?.();
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', quality));
    if (!blob || blob.type !== 'image/webp' || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.webp', { type: 'image/webp' });
  } catch { return file; }
}
