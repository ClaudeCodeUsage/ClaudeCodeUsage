import { randomBytes } from 'node:crypto';
import type { ReleaseCopy } from './copy';
import type { VersionRange } from './range';
import type { Activity } from './story';
import { divider, escapeText as esc, recapContent, type PublicNames } from './share';

export const releaseStyles = `
* { box-sizing:border-box }
body { margin:0; padding:0; color:var(--vscode-editor-foreground); background:var(--vscode-editor-background);
  font:var(--vscode-font-size)/1.55 var(--vscode-font-family); display:flex; flex-direction:column;
  height:100vh; overflow-wrap:anywhere }
header,footer { display:flex; align-items:center; flex-wrap:wrap; padding:10px 16px; gap:6px 12px;
  border-bottom:1px solid var(--vscode-panel-border); color:var(--vscode-foreground) }
header { justify-content:space-between }
header div { display:flex; align-items:center; flex-wrap:wrap; gap:4px 14px }
header #range { padding:3px 8px; background:transparent; color:var(--vscode-foreground); border-color:var(--vscode-panel-border) }
header #range:hover { background:var(--vscode-button-secondaryHoverBackground); color:var(--vscode-button-secondaryForeground) }
header strong { color:var(--vscode-editor-foreground); font-size:1.1em }
main { position:relative; overflow:auto; flex:1; display:flex; min-height:90px; padding:0 18px }
main.rolling { overflow:clip }
article { position:relative; flex-shrink:0; margin:auto; padding:clamp(24px,6vh,64px) 0; text-align:center; width:min(740px,100%); min-width:0 }
h1 { display:flex; align-items:center; justify-content:center; gap:22px; font-weight:500 }
article h1 { font:500 clamp(26px,5vw,48px)/1.2 Georgia,"Songti SC","Noto Serif CJK SC",serif; letter-spacing:.08em; margin:0 }
article h1::before,article h1::after { content:''; height:1px; width:14%; background:var(--vscode-charts-yellow) }
header h1 { margin:0; font-size:1.1em; font-weight:600 }
dl { display:grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
  gap:14px clamp(18px,6vw,54px); text-align:left; font-size:clamp(16px,2.35vw,23px);
  margin:clamp(30px,6vh,64px) 0; font-variant-numeric:tabular-nums }
dt { text-align:right; color:var(--vscode-foreground) }
dd { margin:0; font-weight:500; grid-column:2 }
svg { display:block; width:100%; height:auto }
article svg { color:var(--vscode-charts-yellow); margin:0 0 20px }
p { margin:5px auto; max-width:65ch; font-size:1.06em; color:var(--vscode-foreground) }
details { margin:18px auto 0; max-width:65ch; color:var(--vscode-foreground) }
summary { cursor:pointer; padding:6px; color:color-mix(in srgb,var(--vscode-charts-yellow) 55%,var(--vscode-editor-foreground)) }
details p { font-size:1em }
section { margin:24px auto; width:min(740px,100%); min-width:0 }
pre { padding:16px; white-space:pre-wrap; overflow-wrap:anywhere; font:inherit;
  background:var(--vscode-textCodeBlock-background) }
footer { border:0; border-top:1px solid var(--vscode-panel-border); justify-content:center }
button { color:var(--vscode-button-secondaryForeground); background:var(--vscode-button-secondaryBackground);
  font:inherit; cursor:pointer; padding:7px 14px; border:1px solid transparent; border-radius:2px; max-width:100% }
button:hover { background:var(--vscode-button-secondaryHoverBackground) }
button.primary { background:var(--vscode-button-background); color:var(--vscode-button-foreground) }
button.primary:hover { background:var(--vscode-button-hoverBackground) }
button:disabled { opacity:.65; cursor:default }
:focus-visible { outline:2px solid var(--vscode-focusBorder); outline-offset:-2px }
@media(max-width:480px) {
  header,footer { padding:8px; gap:6px }
  h1 { gap:12px }
  dl { grid-template-columns:minmax(0,1fr); gap:0; text-align:center; margin:24px 0 }
  dt { font-size:.9em; text-align:center }
  dd { grid-column:1; margin:0 0 12px }
  button { padding:5px 9px }
}
@media(min-width:361px) and (max-width:480px) {
  :lang(zh) dl { gap:14px; grid-template-columns:minmax(0,1fr) minmax(0,1.55fr) }
  :lang(zh) dd { grid-column:2; text-align:left; margin:0 }
  :lang(zh) dt { font-size:1em; text-align:right }
}
@media(max-width:480px) and (max-height:760px) {
  article { padding:18px 0 }
  dl { margin:18px 0 }
  dd { margin-bottom:9px }
  article svg { margin-bottom:14px }
  details { margin-top:12px }
}
@media(max-height:380px) { footer { max-height:36vh; overflow:auto } }
`;

// Fixed script. Only presentation state survives webview re-creation. Reopening never autoplays.
const client = `
(() => {
  const api = acquireVsCodeApi();
  const main = document.querySelector('main');
  const token = document.body.dataset.token;
  const play = document.getElementById('play');
  const details = document.querySelector('details');
  const article = document.querySelector('article');
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const saved = api.getState() || {};
  if (document.body.hasAttribute('data-names-changed')) {
    delete saved.preview;
    api.setState(saved);
  }
  const state = (play ? saved.credits : saved.preview) || {};
  let animation;
  let staticScroll = state.scroll || 0;
  if (details) details.open = !!state.expanded;
  main.scrollTop = staticScroll;
  document.getElementById(state.focus)?.focus({preventScroll:true});

  const position = () => animation ? animation.currentTime / animation.effect.getTiming().duration : null;
  function persist() {
    if (!animation) staticScroll = main.scrollTop;
    const view = { focus: document.activeElement?.id || '', scroll: staticScroll };
    if (play) saved.credits = { ...view, position: position(), expanded: !!details?.open };
    else saved.preview = view;
    api.setState(saved);
  }
  function update() {
    play.textContent = animation ? (animation.playState === 'paused' ? play.dataset.resume : play.dataset.pause) : play.dataset.play;
    persist();
  }
  function pause() {
    if (animation) animation.pause();
    if (play) update();
    else persist();
  }
  function reset() {
    if (animation) animation.cancel();
    animation = undefined;
    main.classList.remove('rolling');
    main.scrollTop = staticScroll;
    update();
  }
  function roll(fraction, paused) {
    if (animation) animation.cancel();
    main.scrollTop = 0;
    main.classList.add('rolling');
    const height = main.clientHeight;
    const offset = article.offsetTop;
    // Keep real content on screen at both ends, even on a short panel.
    const first = article.querySelector('h1');
    const last = article.querySelector(':scope > p:last-of-type');
    const from = Math.max(0, Math.min(height * .62, height - first.offsetHeight - 8)) - first.offsetTop;
    const to = Math.min(height * .22, height - last.offsetHeight - 8) - last.offsetTop;
    const duration = Math.max(12000, (from - to) * 23);
    animation = article.animate([
      { transform:'translateY(' + (from - offset) + 'px)' },
      { transform:'translateY(' + (to - offset) + 'px)' }
    ], { duration, easing:'linear' });
    if (paused) animation.pause();
    animation.currentTime = fraction * duration;
    animation.onfinish = reset;
    update();
  }
  if (play) {
    const motion = () => {
      const reduced = media.matches || document.body.classList.contains('vscode-reduce-motion');
      play.disabled = reduced;
      document.getElementById('reduced').hidden = !reduced;
      if (reduced && animation) reset();
    };
    motion();
    media.addEventListener('change', motion);
    new MutationObserver(motion).observe(document.body,{ attributes:true, attributeFilter:['class'] });
    if (!play.disabled && typeof state.position === 'number' && state.position >= 0 && state.position < 1) {
      roll(state.position, true);
    }
    play.onclick = () => {
      if (!animation) return roll(0, false);
      if (animation.playState === 'paused') animation.play();
      else animation.pause();
      update();
    };
    document.getElementById('static').onclick = reset;
    document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
    window.addEventListener('blur', pause);
    window.addEventListener('resize', () => {
      if (animation) roll(position(), animation.playState === 'paused');
    });
    // The range can be outside the clipped viewport during playback. Keyboard
    // navigation must always reveal it and keep it still while reading.
    details?.addEventListener('focusin', event => {
      if (!animation) return;
      reset();
      event.target.scrollIntoView({ block: 'nearest' });
    });
    details?.addEventListener('toggle', persist);
  }
  document.querySelectorAll('[data-action]').forEach(button => button.onclick = () => {
    pause();
    api.postMessage({ action: button.dataset.action, token });
  });
  main.addEventListener('scroll', persist);
  document.addEventListener('focusin', persist);
  window.addEventListener('pagehide', pause);
  api.postMessage({ action: 'ready', token });
})();
`;

interface RecapView {
  copy: ReleaseCopy;
  locale: string;
  range: VersionRange;
  activity: Activity;
  names: PublicNames;
  namesChanged?: boolean;
  token: string;
}

export function renderReleaseView(input: RecapView, preview?: Readonly<{ svg: string; markdown: string }>): string {
  const { copy: c, locale, range, activity, names, token } = input;
  const nonce = randomBytes(18).toString('base64');
  const { rows, notes } = recapContent(range, activity, c, names);
  let details = '';
  if (range.window.kind === 'overlap') {
    const { startDayKey, endDayKey, fullDays } = range.window;
    const dates = [startDayKey + ' · ' + c[range.startSource], endDayKey + ' · ' + c[range.endSource]].join(' → ');
    const days = fullDays ? ' · ' + fullDays.startDayKey
      + (fullDays.endDayKey === fullDays.startDayKey ? '' : ' – ' + fullDays.endDayKey) : '';
    const summary = c.scopeDetails + days + ' · ' + range.timeZone;
    const hint = activity.tools.some(t => t.provider === 'claude') ? '<p>' + esc(c.explainClaude) + '</p>' : '';
    details = '<details><summary id="scope">' + esc(summary) + '</summary><p>' + esc(dates) + '</p>' + hint + '</details>';
  }
  const button = (action: string, label: string, primary = false) =>
    `<button id="${action}" data-action="${action}" class="${primary ? 'primary' : ''}">${esc(label)}</button>`;
  const anonymous = !names.project && !names.start && !names.credits;
  const heading = preview ? c.preview : c.recap;
  const content = preview
    ? `<section>${preview.svg}<pre>${esc(preview.markdown)}</pre></section>`
    : `<article><h1>· ${esc(c.title)} ·</h1>
      <dl>${rows.map(([label, value], i) => (label === rows[i - 1]?.[0] ? '' : '<dt>' + esc(label) + '</dt>') + '<dd>' + esc(value) + '</dd>').join('')}</dl>
      <svg aria-hidden="true" viewBox="0 0 800 20"><path d="${divider}" stroke="currentColor" stroke-width="2" fill="none"/></svg>
      ${notes.map(note => '<p>' + esc(note) + '</p>').join('')}
      ${details}</article>`;
  const actions = preview
    ? button('back', c.back) + button('copy', c.copyMarkdown) + button('save', c.saveCard + '…', true)
    : `<span id="reduced" hidden>${esc(c.reduced)}</span>
       <button id="play" data-play="${esc(c.play)}" data-pause="${esc(c.pause)}" data-resume="${esc(c.resume)}">${esc(c.play)}</button>
       <button id="static">${esc(c.staticView)}</button>` + button('names', c.privacy + '…') + button('preview', c.preview, true);
  return `<!doctype html><html lang="${esc(locale)}"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${esc(heading)}</title><style nonce="${nonce}">${releaseStyles}</style></head>
    <body data-token="${esc(token)}"${input.namesChanged ? ' data-names-changed' : ''}>
    <header><div>${preview ? '<h1>' + esc(heading) + '</h1>' : '<strong>' + esc(heading) + '</strong>'}
      ${anonymous ? esc(c.anonymous) : ''}</div>${preview ? '' : button('range', c.reselectTags + '…')}</header>
    <main tabindex="0" aria-label="${esc(heading)}">${content}</main><footer>${actions}</footer>
    <script nonce="${nonce}">${client}</script></body></html>`;
}
