import {test,expect} from '@playwright/test';

test.beforeEach(async({page})=>{
  await page.route(/^https:\/\/(?:cloud|gateway)\.umami\.is\//,route=>route.abort());
});

test('opening results does not clear the browser cache',async({page})=>{
  const paths=[];
  page.on('request',r=>paths.push(new URL(r.url()).pathname));
  await page.goto('/?track=webfetch');
  await expect(page.locator('.wide-table')).toBeVisible();
  expect(paths).not.toContain('/cache-reset');
});

test('an interrupted startup script recovers on the same leaderboard',async({page})=>{
  let failed=false;
  await page.route('**/_next/static/chunks/*.js',route=>{
    if(failed)return route.continue();
    failed=true;
    return route.abort('connectionreset');
  });
  await page.goto('/?track=webfetch&scope=main',{waitUntil:'commit'});
  await expect(page.locator('.results-controls button[aria-pressed=true]').filter({hasText:'Main content'})).toBeVisible();
  expect(failed).toBe(true);
  expect(new URL(page.url()).searchParams.get('scope')).toBe('main');
});

test('persistent startup failures stop after one reload',async({page})=>{
  let documents=0;
  page.on('request',request=>{if(request.isNavigationRequest())documents++;});
  await page.route('**/_next/static/chunks/*.js',route=>route.abort('connectionreset'));
  await page.goto('/',{waitUntil:'commit'});
  await expect.poll(()=>documents).toBe(2);
  await page.waitForLoadState('load');
  await expect(page.locator('.track-card h3 a').first()).toBeVisible();
  expect(documents).toBe(2);
});
