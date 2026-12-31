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

for (const persistent of [false,true]) {
  test(persistent ? 'alternating broken builds cannot cause a reload loop' :
    'an interrupted script followed by stale HTML recovers the selected scope',async({page})=>{
    const path='/?track=webfetch&scope=main';
    const response=await page.request.get(path);
    const html=await response.text();
    const documents=[];
    const missing=[];
    let interrupted=false;
    // Replay a deployment edge serving the old document after the first reset.
    await page.route(url=>url.pathname==='/' && url.search==='?track=webfetch&scope=main',route=>{
      documents.push(route.request().url());
      const stale=documents.length===2;
      const body=stale ? html.replace(/data-build="[^"]+"/,'data-build="2020-01-01T00:00:00.000Z"')
        .replaceAll('src="/_next/static/chunks/', 'src="/_next/static/chunks/retired-') : html;
      return route.fulfill({response,body});
    });
    await page.route('**/_next/static/chunks/*.js',route=>{
      if(route.request().url().includes('/retired-')){
        missing.push(route.request().url());
        return route.fulfill({status:404,contentType:'text/html',body:'Not found'});
      }
      if(!interrupted || persistent){
        interrupted=true;
        return route.abort('connectionreset');
      }
      return route.continue();
    });
    await page.goto(path,{waitUntil:'commit'});
    if(persistent){
      await expect.poll(()=>documents.length).toBe(3);
      await page.waitForLoadState('load');
    }else{
      await expect(page.locator('.results-controls button[aria-pressed=true]').filter({hasText:'Main content'})).toBeVisible();
      await expect(page.locator('.wide-table')).toBeVisible();
    }
    expect(missing.length).toBeGreaterThan(0);
    expect(documents).toEqual(Array(3).fill(new URL(path,page.url()).href));
    expect(new URL(page.url()).search).toContain('scope=main');
  });
}
