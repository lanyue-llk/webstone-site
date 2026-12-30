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
  const chartButtons=page.locator('#charts .layer-control button');
  const modes=page.locator('#charts .chart-switch button');
  const rate = report => report.benchmarks.find(b => b.id === benchmark).providers.find(p => p.id === 'diting').scores.passRate.toFixed(1)+'%';
  async function check(report) {
    await expect(buttons.nth(report===full?0:1)).toHaveAttribute('aria-pressed','true');
    if(new URL(page.url()).searchParams.has('benchmark')){
      await expect(page.locator('#reports .article-card').first()).toHaveAttribute('data-report',report.id);
      const links=page.locator('#reports .article-card').first().locator('h3 a');
      await expect(links).toHaveCount(2);
      await expect(links.first()).toHaveAttribute('href',report.benchmarks[0].reportUrl);
      await expect(links.last()).toHaveAttribute('href',(report===full?main:full).benchmarks[0].reportUrl);
    } else {
      await expect(page.locator('#reports')).toHaveCount(0);
    }
    await expect(chartButtons.nth(report===full?0:1)).toHaveAttribute('aria-pressed','true');
    await expect(score).toContainText(rate(report));
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
  const radar=page.locator('#charts svg desc').first();
  await check(full);
  await expect(radar).toContainText(rate(full));
  await buttons.nth(1).click();
  await check(main);
  await expect(radar).toContainText(rate(main));
  await modes.last().click();
  await chartButtons.first().click();
  await check(full);
  await expect(page.locator('.quality-series[title^="Diting"]').first()).toContainText(rate(full));
  await chartButtons.last().click();
  await check(main);
  await expect(page.locator('.quality-series[title^="Diting"]').first()).toContainText(rate(main));
  await page.reload();
  await check(main);
  await page.locator('a.overview-benchmark-link[href*="benchmark=lexbench-webfetch&"]').first().click();
  await check(main);
  await modes.last().click();
  const moli=page.locator('.radar-legend label').filter({hasText:'Moli'}).locator('input').first();
  await moli.uncheck();
  await chartButtons.first().click();
  await expect(page.locator('.quality-comparison')).toBeVisible();
  await expect(moli).not.toBeChecked();
  await check(full);
  await expect(page.locator('#result-version')).toHaveValue(full.version);
  await buttons.nth(1).click();
  await check(main);
  await expect(page.locator('#result-version')).toHaveValue(main.version);
  await page.goto('/?benchmark='+benchmark);
  await check(full);
});
