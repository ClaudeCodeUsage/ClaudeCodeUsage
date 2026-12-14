import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { I18n, SUPPORTED_LANGUAGES } from '../i18n';
import { renderAnnualCard } from '../annualReview/card';
import type { AnonymousAnnualCard } from '../annualReview/chapters';

const card: AnonymousAnnualCard = {
  year: 2026, yearToDate: true, coverage: 'partial',
  activeDays: 126, activeMonths: 10, tools: 2, multiToolDays: 38,
};
const regular = {
  title: '年度报告', tagline: '这一年我怎样用 AI 编程', yearToDate: '今年至今',
  partial: '仅含部分记录', local: '仅统计已索引的本地记录',
  activeDays: '活跃天数', activeMonths: '活跃月数', tools: '使用工具数', sameDay: '同日使用多种工具的天数',
};

const copy = { ...regular, peakMonths: '最活跃的月份', oneDay: '我和 AI 编程的一天',
  allMonths: '每个月，我都和 AI 一起写过代码' };

function visible(svg: string) {
  return [...svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].map(match => match[1]);
}

function height(svg: string) {
  return Number(/viewBox="0 0 \d+ (\d+)"/.exec(svg)?.[1]);
}

test('a deterministic standalone portrait shows the four coarse counts, scope and accessible text', () => {
  const svg = renderAnnualCard(card, copy);
  assert.equal(renderAnnualCard(card, copy), svg);
  assert.match(svg, /^<svg [^>]*xmlns="http:\/\/www.w3.org\/2000\/svg"[^>]*role="img"/);
  assert.match(svg, /<title>[^<]*2026[^<]*<\/title>/);
  assert.match(svg, /<desc>[^<]*126[^<]*<\/desc>/);
  assert.match(svg, /<rect [^>]*stroke="#[0-9a-f]{6}"/i);
  assert.ok(height(svg) > 640);
  const labels = visible(svg);
  assert.deepEqual(labels.filter(value => /^\d+$/.test(value)), ['2026', '126', '10', '2', '38']);
  const text = labels.join('').replace(/\s/g, '');
  for (const label of Object.values(regular)) assert.ok(text.includes(label.replace(/\s/g, '')), label);
});

test('unknown co-use disappears, known zero stays visible and complete past years omit both caveats', () => {
  const complete = { ...card, coverage: 'complete' as const, yearToDate: false };
  const none = renderAnnualCard({ ...complete, multiToolDays: null }, copy);
  assert.doesNotMatch(none, /同日|今年至今|仅含部分|undefined|null/);
  assert.ok(!visible(none).includes('0'));
  assert.ok(none.includes(copy.local));
  const zero = renderAnnualCard({ ...complete, multiToolDays: 0 }, copy);
  assert.ok(visible(zero).includes('0'));
  assert.ok(visible(zero).join('').includes(copy.sameDay));
  assert.ok(height(none) < height(zero));
});

test('only allowlisted values and escaped plain text reach the SVG, with no active content or identifiers', () => {
  const source = { ...card, project: 'private-repo', prompt: 'private-prompt', path: '/private/path',
    sessionId: 'private-id', throughDay: '2026-12-12', estimateUSD: 9182, timeZone: 'Europe/Berlin',
    get models(): never { throw Error('no private access'); } };
  const svg = renderAnnualCard(source, { ...copy, title: '<script>&"\'\u0001' });
  assert.match(svg, /&lt;script&gt;&amp;&quot;&apos;/);
  assert.doesNotMatch(svg, /private|2026-12-12|9182|Berlin|\u0001/);
  assert.doesNotMatch(svg, /<(?!(?:svg|title|desc|rect|line|text)\b)[a-z]|\b(?:id|style|href|src|on\w+)=|url\(|https:|file:|data:/i);
});

test('rejects invalid dates, missing counts and nonnumeric input before any interpolation', () => {
  for (const invalid of [
    { year: 999 }, { year: '2026<script>' }, { activeDays: 0 }, { activeDays: 366 },
    { activeMonths: 13 }, { tools: 4 }, { tools: 'private' }, { multiToolDays: 127 },
    { multiToolDays: undefined }, { coverage: 'unavailable' }, { yearToDate: 'true' },
  ]) {
    assert.throws(() => renderAnnualCard({ ...card, ...invalid } as AnonymousAnnualCard, copy), RangeError);
  }
  const leap = { ...card, year: 2024, activeDays: 366, activeMonths: 12, tools: 3, multiToolDays: 366 };
  assert.equal(visible(renderAnnualCard(leap, copy)).filter(label => label === '366').length, 2);
});

test('long translations and unbroken labels grow the card without clipping or elision', () => {
  const long = {
    ...regular, title: 'Retrospectiva anual da programação com inteligência artificial',
    sameDay: 'MehrereEntwicklungswerkzeugeAmSelbenKalendertag'.repeat(2),
    tools: 'Tahun ini saya menggunakan beberapa alat pemrograman AI',
    tagline: '今年はどのように人工知能を使ってプログラミングしたのでしょうか',
    local: 'Yalnızca bu cihazda dizine eklenen yerel kayıtlar dahildir',
  };
  const svg = renderAnnualCard(card, { ...copy, ...long });
  assert.doesNotMatch(svg, /…|\.\.\./);
  const text = visible(svg).join('').replace(/\s/g, '');
  for (const label of Object.values(long)) assert.ok(text.includes(label.replace(/\s/g, '')), label);
  assert.ok(height(svg) > height(renderAnnualCard(card, copy)) + 160);
  for (const [, y] of svg.matchAll(/<text\b[^>]* y="([\d.]+)"/g)) assert.ok(Number(y) < height(svg) - 12);
});

test('all shipped languages preserve complete labels, heading boundaries and readable endings', () => {
  const previous = I18n.getCurrentLanguage();
  try {
    for (const locale of SUPPORTED_LANGUAGES) {
      I18n.setLanguage(locale);
      const labels = I18n.annualReview;
      for (const multiToolDays of [38, 126]) {
        const lines = visible(renderAnnualCard({ ...card, multiToolDays }, labels));
        const body = lines.join('').replace(/\s/g, '');
        for (const key of Object.keys(regular) as (keyof typeof regular)[]) {
          assert.ok(body.includes(labels[key].replace(/\s/g, '')), locale + ' ' + key);
        }
        assert.ok(lines.includes(labels.title + ' · ' + labels.yearToDate) ||
          (lines.includes(labels.title) && lines.includes(labels.yearToDate)), locale + ' heading');
        assert.ok(lines.every(line => !/^[^\d]$|^·|·$/.test(line)), locale + ' orphan line');
      }
    }
  } finally {
    I18n.setLanguage(previous);
  }
});

test('default month marks convey only the count and never read private month observations', () => {
  for (const activeMonths of [1, 6, 12]) {
    const source = {
      ...card, activeMonths,
      get months(): never { throw Error('no private month list'); },
      get activeDatesByMonth(): never { throw Error('no private days'); },
      get peakMonths(): never { throw Error('no inferred highlights'); },
    };
    const svg = renderAnnualCard(source, { ...copy, get peakMonths(): never { throw Error('no peak label'); } });
    assert.equal(svg, renderAnnualCard({ ...card, activeMonths }, copy));
    assert.equal((svg.match(/<rect [^>]*aria-hidden="true"/g) ?? []).length, activeMonths);
    assert.doesNotMatch(svg, /最活跃的月份|\d+月/);
  }
});

test('special closings describe verified single days or completed full-calendar years only', () => {
  const single = { ...card, coverage: 'complete' as const, activeDays: 1, activeMonths: 1, tools: 1, multiToolDays: null };
  const all = { ...card, coverage: 'complete' as const, yearToDate: false, activeMonths: 12 };
  assert.ok(visible(renderAnnualCard(single, copy)).join('').includes(copy.oneDay));
  const fullYear = renderAnnualCard(all, copy);
  assert.ok(visible(fullYear).join('').replace(/\s/g, '').includes(copy.allMonths.replace(/\s/g, '')));
  assert.ok(fullYear.includes(copy.allMonths)); // intact in the accessible description
  for (const source of [{ ...single, coverage: 'partial' as const }, { ...all, coverage: 'partial' as const },
    { ...all, yearToDate: true }, { ...all, activeMonths: 11 }]) {
    const svg = renderAnnualCard(source, copy);
    assert.ok(svg.includes(copy.tagline));
    assert.ok(!svg.includes(copy.oneDay) && !svg.includes(copy.allMonths));
  }
});

test('an explicit highlight adds only translated peak month names in calendar order', () => {
  const summary = { ...card, coverage: 'complete' as const };
  const months = Object.freeze([11, 3]);
  const highlight = { months, locale: 'zh-CN', throughDay: '2026-12-12', provider: 'codex', total: 16542 };
  const svg = renderAnnualCard(summary, copy, highlight);
  assert.ok(visible(svg).includes(copy.peakMonths));
  assert.ok(visible(svg).includes('3月 · 11月'));
  assert.match(svg, /<desc>[^<]*最活跃的月份[^<]*3月 · 11月[^<]*<\/desc>/);
  assert.doesNotMatch(svg, /2026-|codex|16542|zh-CN|claude|antigravity/i);
  assert.ok(svg.includes(copy.yearToDate));
  assert.deepEqual(months, [11, 3]);
  assert.doesNotMatch(renderAnnualCard(summary, copy), /\d+月|最活跃的月份/);
});

test('invalid or unverified peak claims cannot be exported', () => {
  const summary = { ...card, coverage: 'complete' as const, activeMonths: 2 };
  for (const months of [[], [1, 2, 3], [3, 3], [0], [13], [4.5], [NaN], ['3'], [1, ,], null]) {
    assert.throws(() => renderAnnualCard(summary, copy, { months: months as number[], locale: 'en' }), RangeError);
  }
  for (const source of [card, { ...summary, activeMonths: 1 }]) {
    assert.throws(() => renderAnnualCard(source, copy, { months: [3], locale: 'en' }), RangeError);
  }
  assert.throws(() => renderAnnualCard(summary, copy, { months: [3], locale: 'en<script>' }), RangeError);
});

test('every localized tied peak is fully visible, including twelve tied months', () => {
  const previous = I18n.getCurrentLanguage();
  const summary = { ...card, coverage: 'complete' as const, yearToDate: false, activeDays: 120, activeMonths: 12 };
  const months = Array.from({ length: 12 }, (_, i) => i + 1);
  try {
    for (const locale of SUPPORTED_LANGUAGES) {
      I18n.setLanguage(locale);
      const labels = I18n.annualReview;
      const svg = renderAnnualCard(summary, labels, { months, locale });
      const format = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', month: 'short' });
      const names = months.map(m => format.format(Date.UTC(summary.year, m - 1, 1)));
      const text = visible(svg).join('').replace(/[\s·]/g, '');
      assert.ok(text.includes(labels.peakMonths.replace(/\s/g, '') + names.join('')), locale);
      assert.ok(text.includes(labels.allMonths.replace(/\s/g, '')), locale);
      assert.doesNotMatch(svg, /2026-|…/);
      assert.ok(height(svg) > height(renderAnnualCard(summary, labels)));
    }
  } finally {
    I18n.setLanguage(previous);
  }
});
