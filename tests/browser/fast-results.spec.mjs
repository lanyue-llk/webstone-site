import {test, expect} from '@playwright/test';

test.beforeEach(async ({page}, info) => {
  await page.addInitScript(lang => localStorage.setItem('webstone-language', lang), info.project.metadata.language);
  await page.route(/^https:\/\/(?:cloud|gateway)\.umami\.is\//, route => route.abort());
});

test('a slow homepage logo cannot block a direct results visit', async ({page}) => {
  const logos = [];
  page.on('request', request => {
    if (/\/brand\/(moli|browser|livestage|yours)\.png$/.test(request.url())) logos.push(request.url());
  });
  let resume;
  const blocked = new Promise(resolve => { resume = resolve; });
  await page.route('**/brand/moli.png', async route => {
    await blocked;
    await route.continue();
  });
  try {
    await page.goto('/?track=websearch', {timeout: 10000});
    await expect(page.locator('#results tbody tr').first()).toBeVisible();
    expect(logos).toEqual([]);
  } finally {
    resume();
  }
});

test('open a score and return without downloading the page or results again', async ({page}) => {
  const requests = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (request.isNavigationRequest() || path.startsWith('/bundles/') || path === '/results/dashboard.json' || path === '/cache-reset') requests.push(path);
  });
  await page.goto('/?track=websearch');
  const score = page.locator('#results tbody a[href*="benchmark=simpleqa-verified&"]').first();
  await expect(score).toBeVisible();
  expect(requests).not.toContain('/cache-reset');
  const initial = requests.length;
  const target = new URL(await score.getAttribute('href'), page.url());
  await score.click();
  await expect(page.locator('.benchmark-heading h1')).toBeVisible();
  expect(new URL(page.url()).searchParams.get('benchmark')).toBe(target.searchParams.get('benchmark'));
  await expect(page.locator('#result-version')).toHaveValue(target.searchParams.get('version'));
  await page.goBack();
  await expect(score).toBeVisible();
  await page.goForward();
  await expect(page.locator('.benchmark-heading h1')).toBeVisible();
  await expect(page.locator('#result-version')).toHaveValue(target.searchParams.get('version'));
  expect(requests.slice(initial)).toEqual([]);
});

test('search editions are distinct names on both the track and benchmark', async ({page}) => {
  await page.goto('/?track=websearch');
  for (const view of ['track','benchmark']) {
    for (const tier of ['Standard','Lite']) {
      const row = page.locator('#results tr[data-provider="yuanbao-'+tier.toLowerCase()+'"]');
      await expect(row.locator('.method-title strong')).toHaveText('Yuanbao Search '+tier);
      await expect(row.locator('.provider-label small').filter({hasText:tier})).toHaveCount(0);
    }
    if (view === 'track') await page.locator('#results tbody a[href*="benchmark=lexbench-websearch&"]').first().click();
  }
});
