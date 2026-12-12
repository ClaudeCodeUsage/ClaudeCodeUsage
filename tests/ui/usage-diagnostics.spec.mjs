import {test,expect,openCodex,openClaude,selectTimeRange} from './support/app.mjs';
const units = {
  en: 'Output tokens/hour', 'de-DE': 'Ausgabe-Token/Stunde',
  'zh-TW': '輸出 Token／小時', 'zh-CN': '输出 Token／小时',
  ja: '出力トークン/時', ko: '출력 토큰/시간', 'pt-BR': 'Tokens de saída/hora',
  id: 'Token keluaran/jam', tr: 'Çıkış belirteci/saat',
};
const locales=Object.keys(units);
const open=(page,provider,options={})=>(provider==='codex'?openCodex:openClaude)(page,{fixture:'usage-diagnostics-on',width:320,...options});
for(const provider of ['claude','codex'])for(const locale of locales){
 test(`${provider} diagnostics ${locale}: real renderer, 320px, no raw identity`,async({page},info)=>{
  await open(page,provider,{locale,theme:'dark'});await selectTimeRange(page,'30d');await page.locator('#tab-insights').click();
  const panel=page.locator(`[data-usage-diagnostics="${provider}"]`);await expect(panel).toBeVisible();
  await expect(panel.locator('[data-diagnostic]')).toHaveCount(2);
  await expect(panel.locator('[data-diagnostic="quota"]')).toHaveCount(0);
  const throughput = panel.locator('[data-diagnostic="throughput"] [data-diagnostic-result]');
  await expect(throughput).toBeVisible();
  await expect(throughput).toContainText(units[locale]);
  await expect(throughput.locator('strong')).toHaveText(/187[.,]5/);
  await expect(panel).not.toContainText(/TPS|Gerçek üretim hızı/);
  if (locale === 'tr') {
    await expect(panel.locator('[data-persist$=":models"] > summary')).toHaveText(/Model · [+-]?[\d.,]+ belirteç/);
  } else {
    await expect(panel).toContainText('Token');
  }
  await panel.locator('details').first().locator('summary').click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  expect(await page.content()).not.toMatch(/SYNTHETIC_ACCOUNT_FINGERPRINT|SYNTHETIC_WINDOW_FINGERPRINT/);
  await panel.screenshot({path:info.outputPath(`diagnostics-${provider}-${locale}-320.png`),animations:'disabled'});
 });
}
for(const provider of ['claude','codex']){
 test(`${provider}: diagnostic defaults remain off with the same numeric evidence`,async({page})=>{
  await open(page,provider,{fixture:'usage-diagnostics-off'});await selectTimeRange(page,'30d');await page.locator('#tab-insights').click();
  await expect(page.locator('[data-usage-diagnostics]')).toHaveCount(0);
 });
 for(const theme of ['light','highContrast'])test(`${provider}: diagnostics ${theme} reuse registered theme tokens`,async({page},info)=>{
  await open(page,provider,{theme,locale:'zh-CN'});await selectTimeRange(page,'30d');await page.locator('#tab-insights').click();
  const panel=page.locator(`[data-usage-diagnostics="${provider}"]`);await expect(panel).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await panel.screenshot({path:info.outputPath(`diagnostics-${provider}-${theme}-320.png`),animations:'disabled'});
 });
 test(`${provider}: evidence disclosure survives numeric patch and reload`,async({page})=>{
  await open(page,provider);await selectTimeRange(page,'30d');await page.locator('#tab-insights').click();
  const detail=page.locator(`details[data-persist="diagnostics:${provider}:models"]`);
  await detail.locator('summary').focus();await detail.locator('summary').press('Enter');
  await page.clock.runFor(100);await expect(detail).toHaveAttribute('open');
  const before=await detail.textContent();const url=new URL(page.url());url.searchParams.set('fixture','usage-diagnostics-updated');url.searchParams.set('timeRange','30d');
  const response=await page.context().request.get(url.href);expect(response.ok()).toBe(true);
  await page.evaluate(({html,provider})=>{
   const next=new DOMParser().parseFromString(html,'text/html').getElementById('provider-panel');
   dispatchEvent(new MessageEvent('message',{data:{command:'dashboardDataPatch',provider,tab:'insights',revision:73,
    html:next.innerHTML,claudeLast30HoursByDay:{},adviceSnapshotIds:{}}}));
  },{html:await response.text(),provider});
  await page.clock.runFor(250);
  await expect.poll(()=>page.evaluate(()=>window.__ccuPostedMessages.some(m=>m.command==='dashboardDataPatchAck'&&m.revision===73&&m.ok))).toBe(true);
  await expect(detail).toHaveAttribute('open');expect(await detail.textContent()).not.toBe(before);
  await page.reload();await expect(detail).toHaveAttribute('open');
  expect(await page.content()).not.toMatch(/SYNTHETIC_ACCOUNT_FINGERPRINT|SYNTHETIC_WINDOW_FINGERPRINT/);
 });
}
