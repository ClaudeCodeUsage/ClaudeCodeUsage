import { randomBytes } from 'node:crypto';

export interface AnnualFrame {
  documentId: string;
  viewId: string;
  year: number;
}

interface Output<Uri> {
  choose(filename: string): PromiseLike<Uri | undefined>;
  write(uri: Uri, bytes: Uint8Array): PromiseLike<void>;
  read(uri: Uri): PromiseLike<Uint8Array>;
}

export type AnnualSaveResult = 'saved' | 'cancelled' | 'failed' | 'stale' | 'busy';

/** A single host-owned preview. Client messages supply handles only.
 * Hold the lock across dialog, write and readback, including on reset. */
export class AnnualExport {
  private accepted?: AnnualFrame & { previewId: string; svg: string };
  private pending = false;

  preview({ documentId, viewId, year }: AnnualFrame, svg: string) {
    const previewId = randomBytes(24).toString('hex');
    this.accepted = { documentId, viewId, year, previewId, svg };
    return { previewId, svg };
  }

  clear(): void {
    this.accepted = undefined;
  }

  async save<Uri extends { scheme: string; path: string }>(
    message: Record<string, unknown>, current: () => boolean, output: Output<Uri>,
  ): Promise<AnnualSaveResult> {
    const accepted = this.accepted;
    if (!accepted || message.documentId !== accepted.documentId || message.viewId !== accepted.viewId ||
        message.year !== accepted.year || message.previewId !== accepted.previewId || !current()) return 'stale';
    if (this.pending) return 'busy';
    this.pending = true;
    try {
      const uri = await output.choose('annual-review-' + accepted.year + '.svg');
      if (!uri) return 'cancelled';
      if (uri.scheme !== 'file' || !/\.svg$/i.test(uri.path)) return 'failed';
      if (this.accepted !== accepted || !current()) return 'stale';
      const expected = Buffer.from(accepted.svg, 'utf8');
      await output.write(uri, expected);
      return expected.equals(await output.read(uri)) ? 'saved' : 'failed';
    } catch {
      return 'failed';
    } finally {
      this.pending = false;
    }
  }
}
