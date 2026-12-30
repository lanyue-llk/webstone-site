import {test,expect} from '@playwright/test';
import {readFileSync,readdirSync} from 'node:fs';
test.setTimeout(30_000);

const config=JSON.parse(readFileSync('web/lib/analytics-config.json','utf8'));
const origin=`https://${config.hostname}`;
const policy=readFileSync('web/out/_headers','utf8').match(/^\s*Content-Security-Policy:\s*(.+)$/m)[1];
const publications=JSON.parse(readFileSync('reports/metadata.json','utf8')).reports;
const publishedResultIds=new Set(readdirSync('results',{recursive:true})
  .filter(file=>file.endsWith('-report.json'))
  .map(file=>JSON.parse(readFileSync(`results/${file}`,'utf8')).id));

async function expectStable(read,expected) {
  const deadline=Date.now()+1000;
  do {
    expect(await read()).toEqual(expected);
    await new Promise(resolve=>setTimeout(resolve,50));
  } while(Date.now()<deadline);
  expect(await read()).toEqual(expected);
}

async function productionPreview(page,baseURL,{blocked=false,delayed=false}={}) {
  // Popup navigation must not depend on a remote publisher responding.
  // Anonymous access to the actual publications is checked separately.
  await page.context().route('https://**/*',route=>{
    const request=route.request();
    if(request.isNavigationRequest() && new URL(request.url()).origin!==origin)
      return route.fulfill({contentType:'text/html',body:'<title>Report</title>'});
    return route.fallback();
  });
  const events=[];let loadTracker;
  const gate=delayed?new Promise(resolve=>{loadTracker=resolve;}):Promise.resolve();
  // The deployment serves its own matching HTML and script hashes. Only the
  // local preview needs to be mapped to the production hostname.
  if (new URL(baseURL).origin !== origin) await page.route(`${origin}/**`,async route=>{
    const incoming=new URL(route.request().url());
    const response=await route.fetch({url:`${baseURL}${incoming.pathname}${incoming.search}`});
    await route.fulfill({response,headers:{...response.headers(),'content-security-policy':policy}});
  });
  await page.route('https://cloud.umami.is/script.js',async route=>{
    if(blocked)return route.abort();
    await gate;
    // Test the site's integration contract without adding CI visits to real analytics.
    await route.fulfill({contentType:'application/javascript',body:`
      const website=document.currentScript.dataset.websiteId;
      const automatic=document.currentScript.dataset.autoTrack!=='false';
      window.__analyticsCalls=[];
      window.umami={track:build=>{
        const payload=build({website});window.__analyticsCalls.push(payload);
        return fetch('https://gateway.umami.is/api/send',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({type:'event',payload})
        });
      }};
      if(automatic)window.umami.track(defaults=>({...defaults,url:location.pathname+location.search}));`});
  });
  await page.route('https://gateway.umami.is/api/send',async route=>{
    if(route.request().method()==='POST')events.push(route.request().postDataJSON().payload);
    await route.fulfill({json:{},headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'content-type'}});
  });
  return {events,loadTracker};
}

test('visits and report clicks survive page navigation without counting table controls',async({page,baseURL})=>{
  const {events,loadTracker}=await productionPreview(page,baseURL,{delayed:true});
  const requested=page.waitForRequest('https://cloud.umami.is/script.js');
  await page.goto(origin,{waitUntil:'domcontentloaded'});
  await requested;
  await expect(page.locator('.article-card')).not.toHaveCount(0);
  loadTracker();
  await expect.poll(()=>events.length).toBe(1);
  await expectStable(()=>events.length,1);
  expect(events[0]).toMatchObject({website:config.websiteId,url:'/',title:'Webstone'});
  expect(config.websiteId).toMatch(/^[0-9a-f-]{36}$/i);

  const article=page.locator('.article-card[data-track="webfetch"]').first();
  for(let index=0;index<10&&!await article.count();index++)await page.locator('#blog').getByRole('button',{name:'Next',exact:true}).click();
  await expect(article).toBeVisible();
  const id=await article.getAttribute('data-report');
  const target=article.locator('h3 a').first();
  const popup=page.waitForEvent('popup');
  await target.press('Enter');await (await popup).close();
  await expect.poll(()=>events.filter(event=>event.name==='report_click').length).toBe(1);
  expect(events.at(-1).data.report_id).toBe(id);
  expect(events.at(-1).data.report).toBeTruthy();

  const nav=page.getByRole('button',{name:'Open navigation',exact:true});
  if(await nav.isVisible())await nav.click();
  await page.getByRole('link',{name:'Web Fetch Content retrieval',exact:true}).click();
  await expect(page.locator('h1')).toHaveText('Web Fetch · Overview');
  await expect.poll(()=>events.filter(event=>!event.name).length).toBe(2);
  expect(events.at(-1).url).toBe('/?track=webfetch');
  await page.getByRole('button',{name:'LexBench Web Fetch',exact:true}).click();
  await expect.poll(()=>events.filter(event=>!event.name).length).toBe(3);
  expect(events.at(-1).url).toBe('/?benchmark=lexbench-webfetch');
  const before=events.length;
  await page.locator('thead .sort-button').first().click();
  await page.getByRole('button',{name:'More metrics',exact:true}).click();
  await expect(page.locator('thead')).toContainText('Passed / Total');
  await expectStable(()=>events.length,before);

  // The same report reached through benchmark cards is the same event identity.
  const report=page.locator(`.article-card[data-report="${id}"] h3 a:first-child`);
  await expect(report).toBeVisible();
  await report.click({button:'middle'});
  await expect.poll(()=>events.filter(event=>event.name==='report_click').length).toBe(2);
  expect(events.at(-1).data.report_id).toBe(id);
  for(const extra of page.context().pages())if(extra!==page)await extra.close();

  const controlsCount=events.length;
  const previous=await page.locator('#result-version option').last().getAttribute('value');
  await page.getByLabel('Result version',{exact:true}).selectOption(previous);
  await expect(page.getByLabel('Result version',{exact:true})).toHaveValue(previous);
  if(await nav.isVisible())await nav.click();
  await page.getByRole('button',{name:'中文',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('lang','zh');
  await expectStable(()=>events.length,controlsCount);
  const close=page.getByRole('button',{name:'关闭导航',exact:true});
  if(await close.isVisible())await close.press('Enter');
  const translated=page.locator(`.article-card[data-report="${id}"] h3 a:first-child`);
  const translatedPopup=page.waitForEvent('popup');await translated.click();await (await translatedPopup).close();
  await expect.poll(()=>events.filter(event=>event.name==='report_click').length).toBe(3);
  expect(events.at(-1).data.report_id).toBe(id);
  await expectStable(()=>events.filter(event=>!event.name).length,3);
  await expectStable(()=>events.filter(event=>event.name==='report_click').length,3);
});

test('a blocked tracker never blocks reports or leaderboard controls',async({page,baseURL})=>{
  const {events}=await productionPreview(page,baseURL,{blocked:true});
  await page.goto(`${origin}/?benchmark=lexbench-webfetch`);
  await expect(page.locator('.wide-table')).toBeVisible();
  await page.locator('thead .sort-button').first().click();
  await expect(page.locator('.wide-table tbody tr')).not.toHaveCount(0);
  const popup=page.waitForEvent('popup');await page.locator('.article-card h3 a').first().click();await (await popup).close();
  await expectStable(()=>events.length,0);
});

test('activity before the delayed tracker loads keeps its original page context',async({page,baseURL})=>{
  const {events,loadTracker}=await productionPreview(page,baseURL,{delayed:true});
  const requested=page.waitForRequest('https://cloud.umami.is/script.js');
  await page.goto(origin,{waitUntil:'domcontentloaded'});
  await requested;
  await expect(page.locator('.article-card')).not.toHaveCount(0);
  const first=page.locator('.article-card').first(),firstId=await first.getAttribute('data-report');
  const homePopup=page.waitForEvent('popup');await first.locator('h3 a').first().press('Enter');await (await homePopup).close();
  const nav=page.getByRole('button',{name:'Open navigation',exact:true});
  if(await nav.isVisible())await nav.click();
  await page.getByRole('link',{name:'Web Fetch Content retrieval',exact:true}).click();
  await expect(page.locator('h1')).toHaveText('Web Fetch · Overview');
  await page.getByRole('button',{name:'LexBench Web Fetch',exact:true}).click();
  await expect(page.locator('h1')).toHaveText('LexBench Web Fetch');
  const second=page.locator('.article-card').first(),secondId=await second.getAttribute('data-report');
  const reportPopup=page.waitForEvent('popup');await second.locator('h3 a').first().click();await (await reportPopup).close();
  await expectStable(()=>events.length,0);
  loadTracker();
  await expect.poll(()=>events.length).toBe(5);
  await expectStable(()=>events.length,5);
  const calls=await page.evaluate(()=>window.__analyticsCalls);
  expect(calls.map(event=>[event.name??'pageview',event.url])).toEqual([
    ['pageview','/'],['report_click','/'],['pageview','/?track=webfetch'],
    ['pageview','/?benchmark=lexbench-webfetch'],['report_click','/?benchmark=lexbench-webfetch'],
  ]);
  expect(calls[1].data.report_id).toBe(firstId);
  expect(calls[4].data.report_id).toBe(secondId);
  expect(events).toEqual(expect.arrayContaining(calls));
});

test('the versioning guide records a pageview and language controls do not add views',async({page,baseURL})=>{
  const {events}=await productionPreview(page,baseURL);
  await page.goto(`${origin}/versioning`);
  await expect(page.locator('h1')).toHaveText('Result versioning');
  await expect.poll(()=>events.length).toBe(1);
  expect(events[0]).toMatchObject({url:'/versioning',title:'Result versioning'});
  await page.getByRole('button',{name:'中文',exact:true}).click();
  await expect(page.locator('h1')).toHaveText('结果版本规范');
  await expectStable(()=>events.length,1);
});

test('every published report is counted once by publication ID from home or its benchmark',async({page,baseURL},testInfo)=>{
  await page.addInitScript(language=>localStorage.setItem('webstone-language',language),testInfo.project.metadata.language);
  const {events}=await productionPreview(page,baseURL);
  await page.goto(origin);
  await expect(page.locator('.article-card')).not.toHaveCount(0);
  // Wait for the responsive grid to settle before enumerating the first page.
  const seen=[];
  const expected=Object.keys(publications).filter(id=>publications[id].blog || publishedResultIds.has(publications[id].resultId??id));
  const benchmarks=new Set(expected.filter(id=>!publications[id].blog).map(id=>publications[id].benchmarkIds[0]));
  for(const benchmark of [null,...benchmarks]) {
    if(benchmark)await page.goto(origin+'/?benchmark='+benchmark);
    const shelf=benchmark?'#reports':'#blog';
    const grid=page.locator(shelf+' .article-grid');
    await expect(grid).toBeVisible();
    await expect.poll(()=>grid.evaluate(el=>Number(el.dataset.pageSize)/getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(benchmark?1:2);
    for(;;) {
      for(const link of await grid.locator('a[data-report]').all()) {
        const id=await link.getAttribute('data-report');
        if(seen.includes(id))continue;
        seen.push(id);
        const popup=page.waitForEvent('popup');await link.click();await (await popup).close();
        await expect.poll(()=>events.filter(event=>event.name==='report_click').length).toBe(seen.length);
        expect(events.at(-1).data).toEqual({report_id:id,report:publications[id].title});
      }
      const next=page.locator(shelf+' .report-pagination button').last();
      if(!await next.count()||!await next.isEnabled())break;
      await next.click();
    }
  }
  expect(seen.sort()).toEqual(expected.sort());
  await expectStable(()=>events.filter(event=>event.name==='report_click').length,seen.length);
  await expectStable(()=>events.filter(event=>!event.name).length,1+benchmarks.size);
});

test('local and preview domains do not load production analytics',async({page,baseURL})=>{
  test.skip(new URL(baseURL).hostname===config.hostname,'This check needs a preview hostname.');
  const requests=[];
  page.on('request',request=>{if(/umami\.is/.test(request.url()))requests.push(request.url());});
  await page.goto('/');
  await expect(page.locator('.publication-filters')).not.toHaveCount(0);
  await expectStable(()=>requests,[]);
});
