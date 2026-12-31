import { rolloutTests } from '../../web/shared/release/recovery.test.mjs';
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
  await expect(page.locator('.article-topic').first()).toBeVisible();
  expect(documents).toBe(2);
});

test('a script reset before the stylesheet arrives still recovers',async({page})=>{
  const documents=[];
  page.on('request',r=>{if(r.isNavigationRequest())documents.push(r.url());});
  // Keep the first stylesheet pending while the browser reports the script error.
  await page.route('**/_next/static/chunks/*.css',async route=>{
    await new Promise(resolve=>setTimeout(resolve,600));
    await route.continue();
  },{times:1});
  const html=await (await page.request.get('/')).text();
  const entry=html.match(/<script src="([^"]+)"/)[1];
  await page.route('**'+entry,route=>route.abort('connectionreset'),{times:1});
  await page.goto('/?track=webfetch',{waitUntil:'commit'});
  await expect(page.locator('.wide-table')).toBeVisible();
  expect(documents).toHaveLength(2);
  expect(documents[1]).toBe(documents[0]);
});

rolloutTests(test, expect, () => '/?track=webfetch&scope=main', async page => {
  await expect(page.locator('.results-controls button[aria-pressed=true]').filter({hasText:'Main content'})).toBeVisible();
  await expect(page.locator('.wide-table')).toBeVisible();
});
