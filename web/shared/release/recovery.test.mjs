export function rolloutTests(test, expect, entryPath, ready) {
  for (const persistent of [false,true]) {
    test(persistent ? 'alternating broken builds cannot cause a reload loop' :
      'an interrupted script followed by stale HTML recovers the selected results',async({page})=>{
      const path=entryPath(test.info().project.metadata.language);
      const response=await page.request.get(path);
      const html=await response.text();
      const documents=[];
      const missing=[];
      let interrupted=false;
      // Replay a deployment edge serving the old document after the first reset.
      await page.route(url=>url.pathname+url.search===path,route=>{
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
        await ready(page);
      }
      expect(missing.length).toBeGreaterThan(0);
      expect(documents).toEqual(Array(3).fill(new URL(path,page.url()).href));
      const current=new URL(page.url());
      const original=new URL(path,current);
      expect(current.pathname).toBe(original.pathname);
      for(const [key,value] of original.searchParams) expect(current.searchParams.get(key)).toBe(value);
    });
  }
}
