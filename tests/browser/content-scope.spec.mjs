import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const benchmark = 'lexbench-webfetch';
const reports = JSON.parse(readFileSync('web/public/results/reports.json', 'utf8'))
  .map(({report}) => report).filter(report => report.benchmarks.some(b => b.id === benchmark))
  .sort((a,b) => b.version.localeCompare(a.version, 'en', {numeric:true}));
const latest = definition => reports.find(r => r.benchmarks.some(b => b.definitionId === definition));
const full = latest('full-content'), main = latest('main-content-v5');

test('Web Fetch shares the selected scope between overview and benchmark', async ({ page }, info) => {
  await page.route(/^https:\/\/(?:cloud|gateway)\.umami\.is\//, route => route.abort());
  await page.addInitScript(lang => localStorage.setItem('webstone-language',lang),info.project.metadata.language);
  await page.goto('/?track=webfetch');
  const control = page.locator('.results-controls .layer-control');
  const score = page.locator('.wide-table tbody tr').filter({hasText:'Diting'}).first();
  await expect(score).toBeVisible();
  if (!full || !main || full.source.revision !== main.source.revision) {
    await expect(control).toHaveCount(0);
    return;
  }
  const buttons = control.getByRole('button');
  await expect(buttons).toHaveText(['Full content', 'Main content']);
  async function check(report) {
    const row = report.benchmarks.find(b => b.id === benchmark).providers.find(p => p.id === 'diting');
    await expect(buttons.nth(report===full?0:1)).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('#reports .article-card').first()).toHaveAttribute('data-report',report.id);
    await expect(score).toContainText(row.scores.passRate.toFixed(1)+'%');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
  await check(full);
  await buttons.nth(1).click();
  await check(main);
  await page.reload();
  await check(main);
  await page.locator('a.overview-benchmark-link[href*="benchmark=lexbench-webfetch&"]').first().click();
  await check(main);
  await buttons.first().click();
  await check(full);
  await expect(page.locator('#result-version')).toHaveValue(full.version);
  await buttons.nth(1).click();
  await check(main);
  await expect(page.locator('#result-version')).toHaveValue(main.version);
  await page.goto('/?benchmark='+benchmark);
  await check(full);
});
