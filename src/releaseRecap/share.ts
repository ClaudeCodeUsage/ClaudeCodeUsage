import type { ReleaseCopy } from './copy';
import type { VersionRange } from './range';
import type { Activity } from './story';

export interface PublicNames {
  project?: string;
  start?: string;
  end?: string;
  credits?: string;
}

export function isPublicName(value: string): boolean {
  if (!value) return true;
  if (value.length > 36 || value !== value.trim()) return false;
  if (/^(?:v|V)?\d+(?:\.\d+){1,3}(?:-[a-zA-Z]+\d*)?$/.test(value)) return true;
  return /^[\p{L}\p{N}][\p{L}\p{N}\p{M} ’-]*$/u.test(value)
    && !/(?:^|[ -])[a-f0-9]{7,}(?:$|[ -])/i.test(value) && !/[a-z0-9]{24}/i.test(value);
}

export function escapeText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

type Row = readonly [string, string];
const brands = { claude: 'Claude Code', codex: 'Codex', antigravity: 'Antigravity' };

/** All three surfaces consume the same ordered, allowlisted rows. Never spread a host object. */
export function recapContent(range: VersionRange, activity: Activity, c: ReleaseCopy, names: PublicNames) {
  const rows: Row[] = [];
  if (names.project) rows.push([c.project, names.project]);
  if (names.start && names.end) rows.push([c.tags, names.start + ' → ' + names.end]);
  if (range.commitCount !== null) rows.push([c.commits, String(range.commitCount)]);
  const days = (count: number) => count + ' ' + c.dayUnit;
  if (range.commitDays !== null) rows.push([c.commitDays, days(range.commitDays)]);
  if (activity.activeDays) rows.push([c.activityDays, days(activity.activeDays)]);
  for (const { provider, days: n } of activity.tools) {
    const inferred = provider !== 'codex' ? ' (' + c.inferred + ')' : '';
    rows.push([c.tools, brands[provider] + inferred + ' · ' + days(n)]);
  }
  if (names.credits) rows.push([c.credits, names.credits]);
  const notes: string[] = [];
  if (activity.status === 'observed') notes.push(c.scope);
  else if (activity.status === 'absent') notes.push(c.noActivity);
  else notes.push(c[activity.status]);
  if (activity.status === 'observed' && activity.boundaryDays) notes.push(c.boundary);
  if (activity.partial) notes.push(c.partial);
  return { rows, notes };
}

export const divider = 'M70 10H378M422 10H730M394 10L400 4L406 10L400 16Z';

// Approximate em widths for the static, font-independent card. Avoid breaking
// tool names away from short counts while reserving space for wide aliases.
function glyphWidth(ch: string): number {
  if (/[ .,:;ilI'()]/.test(ch)) return 0.33;
  if (/[MWmw]/.test(ch) || ch.charCodeAt(0) > 0x2ff) return 1.05;
  return /[A-Z]/.test(ch) ? 0.78 : 0.59;
}

function wrap(text: string, budget: number): string[] {
  const lines: string[] = [];
  let line = '', width = 0;
  for (const word of text.split(/(?<= )|(?=[^\u0000-\u02ff])/u)) {
    for (const part of word.length > budget ? [...word] : [word]) {
      const n = [...part].reduce((total, ch) => total + glyphWidth(ch), 0);
      if (width + n > budget && line) {
        lines.push(line.trim());
        line = '';
        width = 0;
      }
      line += part;
      width += n;
    }
  }
  lines.push(line.trim());
  return lines;
}

function card(c: ReleaseCopy, rows: Row[], notes: string[]): string {
  const text = (x: number, y: number, size: number, value: string, anchor = 'middle', fill = '#f6f4ef') =>
    `<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" fill="${fill}">${escapeText(value)}</text>`;
  let y = 212;
  let body = '';
  for (const [i, [label, value]] of rows.entries()) {
    const left = rows[i - 1]?.[0] === label ? [] : wrap(label, 15);
    const right = wrap(value, 17);
    left.forEach((line, i) => body += text(424, y + i * 32, 24, line, 'end', '#c7cad2'));
    right.forEach((line, i) => body += text(476, y + i * 32, 24, line, 'start'));
    y += 28 + Math.max(left.length, right.length) * 32;
  }
  body += `<path d="${divider}" transform="translate(80 ${y - 6})" stroke="#efb65f" stroke-width="2" fill="none"/>`;
  y += 64;
  for (const note of notes) {
    for (const line of wrap(note, 42)) {
      body += text(480, y, 18, line, 'middle', '#c7cad2');
      y += 27;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="${y + 22}" viewBox="0 0 960 ${y + 22}" role="img" font-family="system-ui,sans-serif">`
    + `<title>${escapeText(c.recap)}</title><desc>${escapeText([...rows.map(row => row.join(' ')), ...notes].join(' · '))}</desc>`
    + '<rect width="100%" height="100%" fill="#10131b"/>'
    + '<path d="M80 79H206M754 79H880" stroke="#efb65f"/>'
    + '<g font-family="Georgia,serif">' + text(480, 93, 44, '· ' + c.title + ' ·') + '</g>'
    + text(480, 144, 24, c.recap, 'middle', '#efb65f') + body + '</svg>';
}

export function makePreview(range: VersionRange, activity: Activity, copy: ReleaseCopy, names: PublicNames = {}) {
  if (range.direction !== 'forward' || !range.commitCount || !!names.start !== !!names.end ||
      ![names.project, names.start, names.end, names.credits].every(value => value === undefined || isPublicName(value))) return null;
  const { rows, notes } = recapContent(range, activity, copy, names);
  const markdown = ['## ' + copy.recap, '', ...rows.map(([label, value]) => '- **' + label + '** · ' + value),
    '', ...notes.map(note => '> ' + note), ''].join('\n');
  return Object.freeze({ svg: card(copy, rows, notes), markdown });
}
