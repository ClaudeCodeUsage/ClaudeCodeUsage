import { randomBytes } from 'node:crypto';

export interface AnnualFrame {
  documentId: string;
  viewId: string;
  year: number;
}

interface Output<Uri> {
  choose(filename: string, format?: 'svg' | 'png'): PromiseLike<Uri | undefined>;
  write(uri: Uri, bytes: Uint8Array): PromiseLike<void>;
  read(uri: Uri): PromiseLike<Uint8Array>;
}

export type AnnualSaveResult = 'saved' | 'cancelled' | 'failed' | 'stale' | 'busy';

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_PNG_BYTES = 16 * 1024 * 1024;

export function decodeValidatedPngBase64(raw: unknown): Buffer | null {
  if (typeof raw !== 'string' || !raw.length) return null;
  const cleaned = raw.startsWith('data:image/png;base64,') ? raw.slice('data:image/png;base64,'.length) : raw;
  if (!/^[A-Za-z0-9+/]+=*$/.test(cleaned) || cleaned.length > Math.ceil((MAX_PNG_BYTES * 4) / 3) + 4) {
    return null;
  }
  const bytes = Buffer.from(cleaned, 'base64');
  if (bytes.length < 24 || bytes.length > MAX_PNG_BYTES) return null;
  if (!bytes.subarray(0, 8).equals(PNG_MAGIC)) return null;
  return bytes;
}

/** A single host-owned preview. Client messages supply handles (and validated
 * locally rasterized PNG bytes only for explicit PNG saves). Hold the lock
 * across dialog, write and readback, including on reset. */
export class AnnualExport {
  private accepted?: AnnualFrame & { previewId: string; svg: string; fileStem: string; markdown: string };
  private pending = false;

  preview({ documentId, viewId, year }: AnnualFrame, svg: string, fileStem?: string, markdown = '') {
    const previewId = randomBytes(24).toString('hex');
    const safeStem = fileStem && /^[a-z0-9-]+$/i.test(fileStem) ? fileStem : 'annual-review-' + year;
    this.accepted = { documentId, viewId, year, previewId, svg, fileStem: safeStem, markdown };
    return { previewId, svg };
  }

  clear(): void {
    this.accepted = undefined;
  }

  /** Return host-owned Markdown only for the live accepted preview matching exact handle and frame. */
  markdownFor(message: Record<string, unknown>, current: () => boolean): string | null {
    const accepted = this.accepted;
    if (
      !accepted ||
      message.documentId !== accepted.documentId ||
      message.viewId !== accepted.viewId ||
      message.year !== accepted.year ||
      message.previewId !== accepted.previewId ||
      !current() ||
      !accepted.markdown ||
      accepted.markdown.length > 8192
    ) {
      return null;
    }
    return accepted.markdown;
  }

  async save<Uri extends { scheme: string; path: string }>(
    message: Record<string, unknown>, current: () => boolean, output: Output<Uri>,
  ): Promise<AnnualSaveResult> {
    const accepted = this.accepted;
    if (!accepted || message.documentId !== accepted.documentId || message.viewId !== accepted.viewId ||
        message.year !== accepted.year || message.previewId !== accepted.previewId || !current()) return 'stale';
    if (this.pending) return 'busy';
    const format: 'svg' | 'png' = message.format === 'png' ? 'png' : 'svg';
    const expected = format === 'png'
      ? decodeValidatedPngBase64(message.pngBase64)
      : Buffer.from(accepted.svg, 'utf8');
    if (!expected) return 'failed';
    this.pending = true;
    try {
      const ext = format === 'png' ? '.png' : '.svg';
      const uri = await output.choose(accepted.fileStem + ext, format);
      if (!uri) return 'cancelled';
      if (uri.scheme !== 'file' || !uri.path.toLowerCase().endsWith(ext)) return 'failed';
      if (this.accepted !== accepted || !current()) return 'stale';
      await output.write(uri, expected);
      return expected.equals(await output.read(uri)) ? 'saved' : 'failed';
    } catch {
      return 'failed';
    } finally {
      this.pending = false;
    }
  }
}
