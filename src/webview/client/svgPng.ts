/**
 * Pure local SVG → PNG rasterizer using an offscreen Canvas.
 * Uses only data:image/svg+xml (permitted by the existing CSP) — zero network requests.
 */
export async function rasterizeSvgToPng(
  svgMarkup: string,
  scale = 2,
): Promise<{ blob: Blob; base64: string; width: number; height: number }> {
  const vbMatch = /viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/.exec(svgMarkup);
  const wMatch = /\bwidth="(\d+(?:\.\d+)?)"/.exec(svgMarkup);
  const hMatch = /\bheight="(\d+(?:\.\d+)?)"/.exec(svgMarkup);
  const baseW = Math.max(1, Math.round(Number(vbMatch?.[1] ?? wMatch?.[1] ?? 640)));
  const baseH = Math.max(1, Math.round(Number(vbMatch?.[2] ?? hMatch?.[2] ?? 800)));
  const pixelW = Math.min(4096, Math.round(baseW * scale));
  const pixelH = Math.min(4096, Math.round(baseH * scale));

  const encoded = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgMarkup);
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode SVG'));
    img.src = encoded;
  });

  const canvas = document.createElement('canvas');
  canvas.width = pixelW;
  canvas.height = pixelH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.scale(pixelW / baseW, pixelH / baseH);
  ctx.drawImage(image, 0, 0, baseW, baseH);

  const dataUrl = canvas.toDataURL('image/png');
  const prefix = 'data:image/png;base64,';
  if (!dataUrl.startsWith(prefix)) throw new Error('PNG encoding failed');
  const base64 = dataUrl.slice(prefix.length);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(result => (result ? resolve(result) : reject(new Error('PNG blob failed'))), 'image/png');
  });
  return { blob, base64, width: pixelW, height: pixelH };
}

export async function copyPngBlobToClipboard(blob: Blob): Promise<boolean> {
  try {
    if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
      return false;
    }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}

export async function copyPngPromiseToClipboard(blobPromise: Promise<Blob>): Promise<boolean> {
  try {
    if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
      return false;
    }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPromise })]);
    return true;
  } catch {
    try {
      const blob = await blobPromise;
      return await copyPngBlobToClipboard(blob);
    } catch {
      return false;
    }
  }
}
