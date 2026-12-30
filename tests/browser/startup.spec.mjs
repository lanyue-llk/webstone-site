import { test, expect } from '@playwright/test';
test.use({hasTouch: true});
// Keep the server-rendered page usable while the application chunks are in flight.
async function coldStart(page, url, interact) {
  await page.route(/^https:\/\/(?:cloud|gateway)\.umami\.is\//, route => route.abort());
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route('**/_next/static/chunks/*.js', async route => {
    await pending;
    await route.continue();
  });
  try {
    await page.goto(url, {waitUntil:'commit'});
    await interact();
  } finally {
    release();
  }
  await page.waitForLoadState('load');
}

test('mobile navigation opens before scripts arrive and stays open on the leaderboard', async ({page}, info) => {
  test.skip(!info.project.name.startsWith('phone'));
  const menu = page.locator('.mobile-menu');
  const link = page.locator('.nav-track a[href="/?track=webfetch"]');
  await coldStart(page, '/?track=websearch', async () => {
    await menu.tap();
    await expect(link).toBeVisible();
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(link).toBeHidden();
    await menu.tap();
    await expect(link).toBeVisible();
  });
  await expect(page.locator('tbody tr').first()).toBeAttached();
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/track=webfetch$/);
  await expect(menu).toHaveAttribute('aria-expanded','false');
});

for (const path of ['/', '/versioning']) {
  test('an early language choice survives startup on ' + path, async ({page}, info) => {
    test.skip(info.project.name.startsWith('phone') && path === '/');
    await coldStart(page, path, () => page.locator('.language-control button').last().click());
    await expect(page.locator('html')).toHaveAttribute('lang','zh');
    await expect(page.locator('.language-control button').last()).toHaveAttribute('aria-pressed', 'true');
  });
}

test('an early track selection exposes its examples', async ({page}) => {
  await coldStart(page, '/', () => page.locator('.publication-filters [data-track="webfetch"]').click());
  await page.locator('.example-open').click();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('mobile blog pagination advances exactly one page after startup', async ({page}) => {
  await page.setViewportSize({width:390,height:900});
  const next=page.locator('#blog .report-pagination button').last();
  let advanced=false;
  await coldStart(page, '/', async () => {
    await expect(page.locator('#blog article').first()).toBeVisible();
    await expect(page.locator('#reports')).toHaveCount(0);
    advanced=await next.isVisible();
    if(advanced)await next.click();
  });
  if(!advanced)await next.click();
  await expect(page.locator('#blog .report-pagination [role=status]')).toHaveText(/^2 \/ /);
});

test('an early copy request offers manual copy when clipboard access is denied', async ({page}) => {
  await page.addInitScript(() => Object.defineProperty(navigator,'clipboard',{value:undefined}));
  const panel = page.locator('.prompt-panel').first();
  await coldStart(page, '/', () => panel.locator('button').click());
  await expect(panel.locator('textarea')).toBeVisible();
});

test('copy runs during the gesture and never writes again at startup', async ({page}) => {
  await page.addInitScript(() => {
    window.writes = [];
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text => window.writes.push(text)}});
  });
  const panel = page.locator('.prompt-panel').first();
  await coldStart(page, '/', async () => {
    await panel.locator('button').click();
    expect(await page.evaluate(() => window.writes)).toEqual([expect.stringContaining('Webstone')]);
  });
  await expect(panel.getByRole('status')).toHaveText('Prompt copied');
  expect(await page.evaluate(() => window.writes.length)).toBe(1);
});
