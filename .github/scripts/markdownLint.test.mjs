import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

function hasSingleFinalNewline(markdown) {
  return markdown === '' || /(?:^|[^\r\n])\r?\n$/.test(markdown);
}

test('MD047 permits one final newline and rejects missing or repeated newlines', () => {
  for (const valid of ['', '# Heading\n', '# Heading\r\n']) {
    assert.equal(hasSingleFinalNewline(valid), true);
  }
  for (const invalid of ['# Heading', '# Heading\n\n', '# Heading\r\n\r\n']) {
    assert.equal(hasSingleFinalNewline(invalid), false);
  }
});

test('MD047: repository Markdown ends with a single newline', () => {
  const files = execFileSync('git', ['ls-files', '-z', '--', '*.md'], {
    cwd: root,
    encoding: 'utf8',
  }).split('\0').filter(Boolean);
  for (const file of files) {
    const path = resolve(root, file);
    if (!lstatSync(path).isFile()) continue;
    assert.ok(hasSingleFinalNewline(readFileSync(path, 'utf8')), file);
  }
});
