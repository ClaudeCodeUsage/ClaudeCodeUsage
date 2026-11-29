import { appendFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';

const require = createRequire(import.meta.url);
const { scanAntigravityManifest } = require('../../out/providers/antigravity/antigravityDiscovery.js');
const { createEmptyAntigravityIndex, updateAntigravityIndex } = require('../../out/providers/antigravity/antigravityIndex.js');

const TARGET_TOTAL_BYTES = 50 * 1024 * 1024; // 50 MB synthetic corpus
const LARGE_FILE_BYTES = 16 * 1024 * 1024; // 16 MB single transcript.jsonl

function makeSampleLines(startStep, count, dayIso = '2026-11-29T10:00:00Z') {
  const padding = 'x'.repeat(240);
  const lines = [];
  for (let i = 0; i < count; i += 1) {
    const step = startStep + i;
    lines.push(JSON.stringify({
      step_index: step,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      status: 'DONE',
      created_at: dayIso,
      model: step % 2 === 0 ? 'gemini-2.5-pro' : 'gemini-4-neon-xhigh',
      input_tokens: 1000,
      cache_read_tokens: 500,
      output_tokens: 120,
      content: padding,
    }));
  }
  return lines.join('\n') + '\n';
}

async function generateCorpus(rootDir) {
  const chunk = makeSampleLines(1, 200);
  const largeDir = path.join(rootDir, 'conv-large-16mb', '.system_generated', 'logs');
  await mkdir(largeDir, { recursive: true });
  const largeFile = path.join(largeDir, 'transcript.jsonl');
  const repeatsLarge = Math.ceil(LARGE_FILE_BYTES / Buffer.byteLength(chunk, 'utf8'));
  let largeContent = '';
  for (let i = 0; i < repeatsLarge; i += 1) {
    largeContent += makeSampleLines(i * 200 + 1, 200);
  }
  await writeFile(largeFile, largeContent, 'utf8');

  let remainingBytes = TARGET_TOTAL_BYTES - Buffer.byteLength(largeContent, 'utf8');
  const perSmallRepeats = 10; // ~500 KB per conversation
  let convIndex = 0;
  while (remainingBytes > 0 && convIndex < 85) {
    convIndex += 1;
    const convDir = path.join(rootDir, `conv-${String(convIndex).padStart(3, '0')}`, '.system_generated', 'logs');
    await mkdir(convDir, { recursive: true });
    let content = '';
    for (let j = 0; j < perSmallRepeats; j += 1) {
      content += makeSampleLines(j * 200 + 1, 200);
    }
    await writeFile(path.join(convDir, 'transcript.jsonl'), content, 'utf8');
    remainingBytes -= Buffer.byteLength(content, 'utf8');
  }
  return { largeFile, conversationCount: convIndex + 1 };
}

async function main() {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'ccu-ag-perf-'));
  try {
    const corpus = await generateCorpus(tmpDir);

    const coldStart = performance.now();
    const manifest1 = await scanAntigravityManifest([tmpDir], 'perf-salt');
    const coldResult = await updateAntigravityIndex(
      createEmptyAntigravityIndex('perf-salt'),
      manifest1,
      { maxBytes: 128 * 1024 * 1024, maxFiles: 256 },
    );
    const coldMs = performance.now() - coldStart;

    const warmStart = performance.now();
    const manifest2 = await scanAntigravityManifest([tmpDir], 'perf-salt');
    const warmResult = await updateAntigravityIndex(coldResult.index, manifest2, {
      maxBytes: 128 * 1024 * 1024,
      maxFiles: 256,
    });
    const warmMs = performance.now() - warmStart;

    if (warmResult.bodyReads !== 0) {
      throw new Error(`Expected warm no-op bodyReads === 0, got ${warmResult.bodyReads}`);
    }
    if (warmResult.indexChanged) {
      throw new Error('Expected warm no-op indexChanged === false');
    }

    // Incremental 1-file tail append on the 16 MB file
    await appendFile(
      corpus.largeFile,
      makeSampleLines(1_000_000, 5, '2026-11-29T11:00:00Z'),
      'utf8',
    );
    const tailStart = performance.now();
    const manifest3 = await scanAntigravityManifest([tmpDir], 'perf-salt');
    const tailResult = await updateAntigravityIndex(warmResult.index, manifest3, {
      maxBytes: 128 * 1024 * 1024,
      maxFiles: 256,
    });
    const tailMs = performance.now() - tailStart;

    if (tailResult.bodyReads !== 1) {
      throw new Error(`Expected tail append bodyReads === 1, got ${tailResult.bodyReads}`);
    }
    if (!tailResult.indexChanged) {
      throw new Error('Expected tail append indexChanged === true');
    }

    const report = {
      conversations: corpus.conversationCount,
      totalBytesMB: Number((coldResult.index.coverage.totalBytes / (1024 * 1024)).toFixed(2)),
      coldMs: Number(coldMs.toFixed(1)),
      coldBodyReads: coldResult.bodyReads,
      warmNoopMs: Number(warmMs.toFixed(2)),
      warmBodyReads: warmResult.bodyReads,
      tailAppendMs: Number(tailMs.toFixed(2)),
      tailBodyReads: tailResult.bodyReads,
    };
    console.log(JSON.stringify(report, null, 2));
    if (warmMs > 50) {
      throw new Error(`Warm no-op took ${warmMs.toFixed(1)} ms (> 50 ms budget)`);
    }
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
