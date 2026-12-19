import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnnualExport } from '../annualReview/export';

function setup() {
  const file = { scheme: 'file', path: '/synthetic/annual.svg' };
  let current = true;
  const writes: string[] = [];
  const reads: string[] = [];
  const output = {
    choose: async (filename: string): Promise<typeof file | undefined> => {
      assert.equal(filename, 'annual-review-2026.svg');
      return file;
    },
    write: async (uri: typeof file, bytes: Uint8Array) => {
      assert.equal(uri, file);
      writes.push(Buffer.from(bytes).toString());
    },
    read: async (uri: typeof file) => {
      assert.equal(uri, file);
      reads.push(uri.path);
      return Buffer.from(writes[0]);
    },
  };
  const gate = new AnnualExport();
  const frame = { documentId: 'doc', viewId: 'view', year: 2026 };
  const svg = '<svg>年度报告</svg>';
  const preview = gate.preview(frame, svg);
  const request = { ...frame, previewId: preview.previewId, svg: 'private', filename: '/private' };
  const save = (message: Record<string, unknown> = request) => gate.save(message, () => current, output);
  return { gate, request, frame, preview, svg, save, output, writes, reads, file, expire() { current = false; } };
}

test('annual export writes the exact approved preview, verifies bytes, never accepts client content or paths', async () => {
  const f = setup();
  assert.match(f.preview.previewId, /^[a-f0-9]{48}$/);
  assert.equal(f.preview.svg, f.svg);
  assert.equal(await f.save(), 'saved');
  assert.deepEqual(f.writes, [f.svg]);
  assert.deepEqual(f.reads, [f.file.path]);
});

test('annual exports require a live preview for this view, year and document', async () => {
  const f = setup();
  f.output.choose = async () => assert.fail('must reject before showing picker');
  for (const key of ['documentId', 'viewId', 'year', 'previewId']) {
    assert.equal(await f.save({ ...f.request, [key]: undefined }), 'stale');
  }
  f.gate.preview(f.frame, f.svg);
  assert.equal(await f.save(), 'stale');
  f.gate.clear();
  assert.equal(await f.save(), 'stale');
  const expired = setup();
  expired.expire();
  assert.equal(await expired.save(), 'stale');
});

test('an open picker cannot authorize duplicate or stale writes', async () => {
  for (const change of ['clear', 'replace', 'source']) {
    const f = setup();
    let finish!: () => void;
    f.output.choose = () => new Promise(resolve => { finish = () => resolve(f.file); });
    const first = f.save();
    assert.equal(await f.save(), 'busy');
    if (change === 'clear') f.gate.clear();
    if (change === 'replace') f.gate.preview(f.frame, '<svg/>');
    if (change === 'source') f.expire();
    finish();
    assert.equal(await first, 'stale');
    assert.deepEqual(f.writes, []);
  }
});

test('cancellation, nonlocal destinations, wrong extensions, write and verification failures stay local', async () => {
  const f = setup();
  f.output.choose = async () => undefined;
  assert.equal(await f.save(), 'cancelled');
  for (const uri of [{ ...f.file, scheme: 'https' }, { ...f.file, path: '/synthetic/file.jsonl' }]) {
    f.output.choose = async () => uri;
    assert.equal(await f.save(), 'failed');
  }
  assert.deepEqual(f.writes, []);
  const bad = setup();
  bad.output.read = async () => Buffer.from('changed');
  assert.equal(await bad.save(), 'failed');
  bad.output.write = async () => { throw Error('/private'); };
  assert.equal(await bad.save(), 'failed');
});

test('png export requires valid PNG magic bytes, .png extension, and an active preview', async () => {
  const f = setup();
  const validPng = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(32, 0x42),
  ]);
  const pngFile = { scheme: 'file', path: '/synthetic/annual-review-2026.png' };
  const written: Buffer[] = [];
  const pngOutput = {
    choose: async (filename: string, format?: 'svg' | 'png') => {
      assert.equal(filename, 'annual-review-2026.png');
      assert.equal(format, 'png');
      return pngFile;
    },
    write: async (_uri: typeof pngFile, bytes: Uint8Array) => { written.push(Buffer.from(bytes)); },
    read: async () => written[written.length - 1],
  };
  // Invalid payload rejected before picker
  assert.equal(await f.gate.save({ ...f.request, format: 'png', pngBase64: 'not-a-png' }, () => true, {
    choose: async () => assert.fail('must reject invalid PNG before picker'),
    write: async () => assert.fail(),
    read: async () => assert.fail(),
  }), 'failed');
  // Valid PNG writes and verifies bytes
  assert.equal(await f.gate.save({ ...f.request, format: 'png', pngBase64: validPng.toString('base64') }, () => true, pngOutput), 'saved');
  assert.equal(written.length, 1);
  assert.ok(written[0].equals(validPng));
  // Wrong extension rejected
  assert.equal(await f.gate.save({ ...f.request, format: 'png', pngBase64: validPng.toString('base64') }, () => true, {
    ...pngOutput,
    choose: async () => ({ scheme: 'file', path: '/synthetic/annual.svg' }),
  }), 'failed');
});

test('markdownFor returns only host-owned Markdown for the live previewId and rejects stale or forged payloads', () => {
  const gate = new AnnualExport();
  const frame = { documentId: 'doc', viewId: 'view', year: 2026 };
  const fullMd = '![2026 Annual Review](./annual-review-2026-portrait-telemetry.svg)\n\n12M Processed tokens\n';
  const anonMd = '![2026 Annual Review](./annual-review-2026.svg)\n\n5 Active days\n';
  const full = gate.preview(frame, '<svg>full</svg>', 'annual-review-2026-portrait-telemetry', fullMd);
  assert.equal(gate.markdownFor({ ...frame, previewId: full.previewId, markdown: 'forged' }, () => true), fullMd);

  // Switching to anonymous invalidates the full-profile previewId immediately.
  const anon = gate.preview(frame, '<svg>anon</svg>', 'annual-review-2026', anonMd);
  assert.equal(gate.markdownFor({ ...frame, previewId: full.previewId, markdown: fullMd }, () => true), null);
  assert.equal(gate.markdownFor({ ...frame, previewId: anon.previewId, markdown: fullMd }, () => true), anonMd);
  assert.equal(gate.markdownFor({ ...frame, previewId: anon.previewId }, () => false), null);
  assert.equal(gate.markdownFor({ ...frame, viewId: 'other', previewId: anon.previewId }, () => true), null);
  gate.clear();
  assert.equal(gate.markdownFor({ ...frame, previewId: anon.previewId }, () => true), null);
});
