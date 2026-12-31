import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

// Public-release regression runs must not become visitors in the owner's dashboard.
test.beforeEach(async({page})=>{
  await page.route(/^https:\/\/(?:cloud|gateway)\.umami\.is\//,route=>route.abort());
});

// Use published inputs as the oracle; do not import the renderer's sort or winner helpers.
const catalog=JSON.parse(readFileSync('web/public/benchmarks/catalog.json','utf8'));
const {release}=JSON.parse(readFileSync('web/public/release.json','utf8'));
const reports=JSON.parse(readFileSync('web/public/results/reports.json','utf8')).map(item=>item.report);
const reportMetadata=JSON.parse(readFileSync('reports/metadata.json','utf8'));
const sortedBackground='rgb(234, 244, 238)';
const winnerBackground='rgb(238, 248, 241)';
const hoverBackground='rgb(228, 243, 233)';
const winnerText='rgb(27, 107, 69)';
const opposite=direction=>direction==='asc'?'desc':'asc';
const numeric=value=>typeof value==='number';
const columnSelector=id=>`[data-column="${id}"]`;
const reportVersion=version=>`v${version.replace(/^v/,'').split('.').concat(['0','0']).slice(0,3).join('.')}`;
function editionOrder(a,b) {
  const left=reportVersion(a.version).slice(1).split('.').map(Number),right=reportVersion(b.version).slice(1).split('.').map(Number);
  return left[0]-right[0]||left[1]-right[1]||left[2]-right[2];
}
function expectedWinner(rows,column) {
  const values=rows.map(row=>column.value(row)).filter(numeric);
  if(column.allowed===false||new Set(values).size<2)return null;
  return column.direction==='asc'?Math.min(...values):Math.max(...values);
}
// Source labels do not remove numeric ranks, extrema or charts. Descriptive
// output length and non-point billing still have no best-value claim.
function publishedColumns(info,result,...options) {
  const def=definition(info,result);
  return benchmarkColumns(info,result,...options).map(column=>({...column,
    allowed:def.rankable!==false && !column.pricing,
  }));
}
function expectedExtremumLabel(column,language) {
  let labels=['Best in this column','本列最佳'];
  if(column.descriptive)labels=column.direction==='asc'?['Lowest value','本列最低值']:['Highest value','本列最高值'];
  else if(column.reported)labels=column.direction==='asc'?['Lowest reported value','公开结果中的最低值']:['Highest reported value','公开结果中的最高值'];
  return labels[language==='zh'?1:0];
}
function expectedOrder(rows,column,direction,alphabetical=false) {
  return [...rows].sort((a,b)=>{
    const left=column.value(a),right=column.value(b);
    const tie=alphabetical?a.name.localeCompare(b.name):0;
    if(!numeric(left))return numeric(right)?1:tie;
    if(!numeric(right))return -1;
    return (direction==='asc'?left-right:right-left)||tie;
  }).map(row=>row.id);
}
async function open(page,url,language) {
  await page.addInitScript(language=>localStorage.setItem('webstone-language',language),language);
  await page.goto(url);
  await expect(page.locator('html')).toHaveAttribute('lang',language);
  await expect(page.locator('.wide-table')).toBeVisible();
}
async function inspect(page,rows,columns,sort,direction,alphabetical,language) {
  assert(['en','zh'].includes(language),'project language is required');
  await page.mouse.move(0,0);
  // Read layout and table contents together after each sort settles.
  const state=await page.locator('.wide-table').evaluate(async table=>{
    await Promise.all(table.getAnimations({subtree:true}).map(animation=>animation.finished.catch(()=>{})));
    function bounds(selector) {
      const matches=document.querySelectorAll(selector);
      if(matches.length!==1 || !matches[0].checkVisibility({visibilityProperty:true})) throw new Error('Expected one visible '+selector);
      const {x,width,height}=matches[0].getBoundingClientRect();
      if(width<=0 || height<=0) throw new Error("Empty bounds for "+selector);
      return {x,width};
    }
    return {
      toolbar:bounds('.table-toolbar'),
      scroll:bounds('.table-scroll'),
      fits:document.documentElement.scrollWidth<=innerWidth,
      headers:[...table.querySelectorAll('thead [data-column]')].map(cell=>({id:cell.dataset.column,sort:cell.getAttribute('aria-sort'),bg:getComputedStyle(cell).backgroundColor,font:getComputedStyle(cell.querySelector('.sort-button')??cell).fontWeight,color:getComputedStyle(cell.querySelector('.sort-button')??cell).color,position:getComputedStyle(cell).position})),
      rows:[...table.querySelectorAll('tbody tr')].map(row=>({id:row.dataset.provider,
        tags:[...row.querySelectorAll('.provider-label .method-tag')].map(tag=>tag.textContent),
        rank:row.querySelector('.rank-cell')?.innerText,cells:[...row.querySelectorAll('td[data-column]')].map(cell=>({id:cell.dataset.column,text:cell.innerText,title:cell.getAttribute('title'),bg:getComputedStyle(cell).backgroundColor,color:getComputedStyle(cell.querySelector('a')??cell).color,font:getComputedStyle(cell.querySelector('a')??cell).fontWeight,position:getComputedStyle(cell).position,label:cell.querySelector('.sr-only')?.textContent.trim()??''}))})),
    };
  });
  const {toolbar,scroll}=state;
  assert(Math.abs(toolbar.x-scroll.x)<2,'toolbar and table left edges differ');
  assert(Math.abs(toolbar.x+toolbar.width-scroll.x-scroll.width)<2,'toolbar and table right edges differ');
  // Bulk assertions avoid recording hundreds of thousands of duplicate trace steps.
  assert.deepEqual(state.rows.map(row=>row.id),expectedOrder(rows,sort,direction,alphabetical));
  for (const actual of state.rows) {
    assert.ok(actual.tags.length && actual.tags.every(Boolean),actual.id+' needs tags beside its name');
    assert.equal(actual.tags.length,new Set(actual.tags).size);
    const value=sort.value(rows.find(row=>row.id===actual.id));
    const rank=!numeric(value)||sort.rankable===false?'—':String(1+rows.filter(row=>{const other=sort.value(row);return numeric(other)&&(sort.direction==='asc'?other<value:other>value);}).length);
    assert.equal(actual.rank,sort.rankable===false?undefined:rank,`${actual.id}: rank follows the selected metric, shares ties and survives reverse sorting`);
  }
  assert.deepEqual(state.headers.filter(header=>header.sort==='ascending'||header.sort==='descending').map(header=>header.id),[sort.id]);
  assert.deepEqual(state.headers.map(header=>header.id).sort(),columns.map(column=>column.id).sort());
  for(const column of columns) {
    const header=state.headers.find(header=>header.id===column.id);
    assert(header,`missing header ${column.id}`);
    assert.notEqual(header.position,'sticky');
    if(column.id===sort.id){assert.equal(header.sort,direction==='asc'?'ascending':'descending');assert.equal(header.bg,sortedBackground);assert.equal(header.color,'rgb(47, 90, 63)');assert(+header.font>=600);}
    else assert.notEqual(header.bg,sortedBackground);
    const best=expectedWinner(rows,column);
    for(const actual of state.rows) {
      const source=rows.find(row=>row.id===actual.id),cell=actual.cells.find(cell=>cell.id===column.id),value=column.value(source);
      const context=`${actual.id}/${column.id}`;
      assert(cell,context);assert.notEqual(cell.position,'sticky');
      if(column.pricing) {
        const price=source.pricing;
        const expected=price&&numeric(price.min)&&numeric(price.max)?[price.min,...(price.max===price.min?[]:[price.max])]:price&&numeric(price.softwareCost)?[price.softwareCost]:[];
        assert.deepEqual((cell.text.match(/[+-]?\d+(?:\.\d+)?/g)??[]).map(Number),expected,context);
      } else if(!numeric(value))assert.equal(cell.text.trim(),'—',context);
      else {
        const shown=cell.text.match(/[+-]?\d+(?:\.\d+)?/);
        assert(shown,`${context}: displayed number`);
        const expected=column.displayValue?column.displayValue(source):value*(column.scale??1);
        assert.equal(+shown[0],+expected.toFixed(column.precision??2),context);
      }
      const wins=best!==null&&value===best;
      if(wins) {
        assert.equal(cell.bg,winnerBackground,`${context}: winner background`);
        assert.equal(cell.color,winnerText,`${context}: winner text`);assert(+cell.font>=600);
        const label=expectedExtremumLabel(column,language);
        assert.equal(cell.label,label,`${context}: winner accessibility label`);
        assert(cell.title?.includes(label),`${context}: winner hover explanation survives custom count and method details`);
        const counts=source.counts?.[column.id.replace(/^metric:/,'')];
        if(counts)assert(cell.title.includes(`${counts.count} / ${counts.total}`),`${context}: hover retains source counts`);
      } else {assert(![winnerBackground,hoverBackground].includes(cell.bg),context);assert.equal(cell.label,'',context);}
    }
  }
  assert(state.fits,'page overflows horizontally');
}
async function sortEach(page,rows,columns,initial,alphabetical,language) {
  let active=initial.id,direction=initial.direction;
  for(const column of columns.filter(column=>column.sortable!==false)) {
    const button=page.locator(`th${columnSelector(column.id)} button.sort-button`);
    for(let click=0;click<2;click++) {
      direction=active===column.id?opposite(direction):column.direction;active=column.id;
      await button.click();
      await inspect(page,rows,columns,column,direction,alphabetical,language);
    }
  }
  return {column:columns.find(column=>column.id===active),direction};
}
function definition(info,result){return info.definitions.find(definition=>definition.id===result.definitionId);}
function displayScale({unit,displayUnit}) {
  if (unit==='ratio') return 100;
  if (unit==='ms') return displayUnit==='ms'?1:0.001;
  return displayUnit==='ms'?1000:1;
}
function displayPrecision({unit,decimals,displayUnit}) {
  if (displayUnit) return decimals;
  if (unit==='ratio') return Math.max(0,decimals-2);
  if (unit==='ms') return Math.min(6,decimals+3);
  if (unit==='seconds') return Math.max(3,decimals);
  return decimals;
}

function benchmarkColumns(info,result,expanded,categories=true) {
  const def=definition(info,result);
  const metrics=def.metrics.filter(metric=>metric.id===def.primaryMetric||result.providers.some(provider=>numeric(provider.scores[metric.id]))).filter(metric=>expanded||def.keyMetricIds.includes(metric.id));
  return [
    ...metrics.map(metric=>({id:`metric:${metric.id}`,rankable:def.rankable!==false,direction:metric.direction,value:provider=>provider.scores[metric.id],allowed:def.rankable!==false,descriptive:metric.highlightBest===false,reported:def.comparisonMode==='reported'||metric.comparisonMode==='reported',scale:displayScale(metric),precision:displayPrecision(metric)})),
    ...(categories?(def.categories??[]).map(category=>({id:`category:${category.id}`,direction:'desc',value:provider=>provider.categoryPassed?.[category.id],displayValue:provider=>provider.categoryPassed[category.id]/result.categoryTotals[category.id]*100,precision:1,reported:def.comparisonMode==='reported',allowed:def.rankable!==false,sortable:false})):[]),
    ...(result.providers.some(provider=>provider.pricing&&(numeric(provider.pricing.min)&&numeric(provider.pricing.max)||numeric(provider.pricing.softwareCost)))?[{id:'pricing',pricing:true,sortable:false,allowed:false,value:()=>null}]:[]),
    ...(categories&&result.providers.some(provider=>numeric(provider.passed))?[{id:'passed',direction:'desc',value:provider=>provider.passed,reported:def.comparisonMode==='reported',allowed:def.rankable!==false,sortable:false}]:[]),
  ];
}
for(const report of reports) {
  const result=report.benchmarks[0],info=catalog.benchmarks.find(info=>info.id===result.id),def=definition(info,result);
  test(`${result.id} ${report.version}: every metric and visible column`,async({page},testInfo)=>{
    const language=testInfo.project.metadata.language;
    await open(page,`/?benchmark=${result.id}&version=${report.version}`,language);
    await expect(page.locator('label[for="result-version"]')).toHaveText(language==='en'?'Result version':'结果版本');
    const inputLink=page.locator('.benchmark-links a').first();
    await expect(inputLink).toHaveText(language==='zh'?/^题集 .+/:/^Task set .+/);
    await expect(inputLink).toHaveAttribute('href',/^https:\/\//);
    if(result.id==='lexbench-web-extract'){
      await expect(inputLink).toContainText('v1.2.0');
      await expect(inputLink).toHaveAttribute('href',info.datasetUrl+'/tree/fef78a3900ad96eda8f25f8c482c41fed08dee79');
    }
    if(result.id.startsWith('lexbench-captcha-')){
      await expect(inputLink).toHaveAttribute('href',info.datasetUrl.replace('/main/', '/'+report.source.revision+'/'));
    }
    if (result.id==='lexbench-webfetch-api'||result.id==='lexbench-webfetch') {
      let edition='v1.0.0';
      if (result.id==='lexbench-webfetch-api' && result.definitionId==='reported-530') edition='v3.0.0';
      else if (report.version==='v5.0.0') edition='v5.0.0';
      else if (report.source?.revision) edition=report.source.revision;
      await expect(page.locator('h1')).toHaveText('LexBench Web Fetch');
      const dataset=page.locator('.benchmark-links a').first();
      await expect(dataset).toContainText(edition.slice(0,8));
      await expect(dataset).toHaveAttribute('href','https://huggingface.co/datasets/Lexmount/LexBench-Web-Fetch/tree/'+edition);
    }
    if (page.viewportSize().width<=390) {
      const tops=await page.locator('.table-controls button').evaluateAll(buttons=>buttons.map(button=>button.getBoundingClientRect().top));
      expect(new Set(tops).size).toBeLessThanOrEqual(1);
      await expect(page.locator('.benchmark-navigation [aria-current="page"]')).toBeInViewport({ratio:0.99});
    }
    const stats=page.locator('.stats-open');
    await expect(stats).toHaveText(language==='zh'?'数据集统计':'Dataset statistics');
    await stats.click();
    const panel=page.getByRole('dialog');
    await expect(panel).toContainText(reportVersion(report.version));
    await expect(panel.locator('[data-count]')).toHaveAttribute('data-count',String(result.taskCount??'unknown'));
    await expect(panel.locator('.stat-row').first()).toBeVisible();
    expect(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(stats).toBeFocused();
    const key=publishedColumns(info,result,false);
    const primary=key.find(column=>column.id===`metric:${def.primaryMetric}`);
    await inspect(page,result.providers,key,primary,primary.direction,false,language);
    await expect(page.locator('.insights-section')).toHaveCount(def.rankable === false ? 0 : 1);
    if (def.rankable === false) {
      await expect(page.locator('.table-summary')).toContainText(language === 'zh' ? '不参与排名' : 'Unranked');
      await expect(page.locator('.rank-cell, .best-value, a[href="#charts"]')).toHaveCount(0);
    }
    if(result.id==='lexbench-headless-372' && result.categoryTotals){
      await expect(page.locator('#charts .radar-series').first()).toBeVisible();
      await expect(page.locator('#charts .radar-axis')).toHaveCount(2+Object.keys(result.categoryTotals).length);
      expect(await page.locator('#charts .radar-axis + title').allTextContents()).toContain(language==='zh'?'平均耗时':'Mean time');
      await expect(page.locator('#charts figcaption')).toContainText('CPU');
      await expect(page.locator('.table-summary')).not.toContainText(/Mean time unavailable|未披露平均耗时/);
    }
    if(def.comparisonMode==='reported') {
      await expect(page.locator('.table-summary')).toContainText(language==='zh'?'各来源评测口径':'Source-reported protocols');
      await expect(page.locator('.table-summary')).not.toContainText(language==='zh'?'条样本':'cases');
    } else if(typeof result.taskCount==='number') {
      const count=await page.evaluate(value=>value.toLocaleString(),result.taskCount);
      await expect(page.locator('.table-summary')).toContainText(count);
    }
    const method=await page.locator('thead .method-cell').boundingBox(),score=await page.locator(`thead ${columnSelector(primary.id)}`).boundingBox();
    expect(score.x).toBeGreaterThanOrEqual(method.x+method.width-1);
    expect(score.x).toBeLessThan((await page.locator('.table-scroll').boundingBox()).x+(await page.locator('.table-scroll').boundingBox()).width);
    const more=page.locator('.table-controls button').filter({hasText:language==='en'?'More metrics':'更多指标'});
    if(await more.count())await more.click();
    const columns=publishedColumns(info,result,true);
    const final=await sortEach(page,result.providers,columns,primary,false,language);
    if((def.categories??[]).length) {
      await page.locator('.table-controls button').filter({hasText:language==='en'?'Category breakdown':'分类结果'}).click();
      await inspect(page,result.providers,publishedColumns(info,result,true,false),final.column,final.direction,false,language);
    }
    // Winners keep their own direction even while another metric is sorted in reverse.
    const bestColumn=columns.find(column=>expectedWinner(result.providers,column)!==null);
    if(bestColumn) {
      const best=expectedWinner(result.providers,bestColumn),row=result.providers.find(row=>bestColumn.value(row)===best);
      const cell=page.locator(`tr[data-provider="${row.id}"] td${columnSelector(bestColumn.id)}`);
      if(await cell.count()) {await cell.hover();await expect(cell).toHaveCSS('background-color',hoverBackground);}
    }
    if(await more.count())await page.locator('.table-controls button').filter({hasText:language==='en'?'Key metrics':'关键指标'}).click();
    await expect(page.locator('th[data-column^="metric:"]')).toHaveCount(key.filter(column=>column.id.startsWith('metric:')).length);
    const scroll=page.locator('.table-scroll');
    await scroll.evaluate(node=>{node.scrollLeft=node.scrollWidth;});
    const sticky=await page.locator('tbody tr:first-child .method-cell').evaluate(cell=>({position:getComputedStyle(cell).position,left:cell.getBoundingClientRect().left}));
    const ranks=page.locator('tbody tr:first-child .rank-cell'),box=await scroll.boundingBox();
    const width=await ranks.count() ? (await ranks.boundingBox()).width : 0;
    expect(sticky.position).toBe('sticky');expect(sticky.left).toBeCloseTo(box.x+width+1,0);
    const controls=page.locator('#charts .chart-switch button');
    if(def.rankable!==false){
      await expect(controls).toHaveCount(2);
      await expect(page.locator('a[href="#charts"]')).toBeVisible();
      await expect(controls.first()).toHaveText(language==='en'?'Radar':'雷达图');
      if(await controls.first().isEnabled()){
        await expect(controls.first()).toHaveAttribute('aria-pressed','true');
        const plot=page.locator('.radar-scroll');
        await expect(plot.locator('.radar-label').first()).toBeVisible();
        expect(await plot.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
        await controls.last().click();
        await expect(plot.locator('.quality-comparison')).toBeVisible();
        await controls.first().click();
        await expect(plot.locator('.radar-label').first()).toBeVisible();
      }else await expect(controls.first()).toHaveAccessibleDescription(/three|三/);
    }
  });
}
function overview(track,layer) {
  const columns=catalog.benchmarks.filter(info=>info.trackId===track.id&&(!info.outputLayer||info.outputLayer===layer)).map(info=>{
    const report=reports.filter(report=>report.benchmarks[0].id===info.id).sort(editionOrder).at(-1),result=report?.benchmarks[0];
    const def=result?definition(info,result):info.definitions.at(-1),metric=def.metrics.find(metric=>metric.id===def.primaryMetric);
    return {id:`benchmark:${info.id}`,info,report,result,metric,direction:metric.direction,rankable:def.rankable!==false,allowed:def.rankable!==false,reported:def.comparisonMode==='reported',scale:displayScale(metric),precision:displayPrecision(metric),value:row=>row.values[info.id]};
  });
  const rows=new Map();
  for(const column of columns)for(const provider of [...(column.result?.providers??[])].sort((a,b)=>catalog.methods.findIndex(m=>m.providerIds.includes(a.id))-catalog.methods.findIndex(m=>m.providerIds.includes(b.id)))){
    const method=catalog.methods.find(method=>method.providerIds.includes(provider.id));
    expect(method,provider.id).toBeTruthy();
    const row=rows.get(method.id)??{id:method.id,name:method.name,values:{}};
    row.values[column.info.id]??=provider.scores[column.metric.id];rows.set(row.id,row);
  }
  return {columns,rows:[...rows.values()]};
}
const overviewViews=catalog.tracks.filter(track=>track.overview).flatMap(track=>{
  const layers=new Set(catalog.benchmarks.filter(b=>b.trackId===track.id).map(b=>b.outputLayer??'L1'));
  return [...layers].map(layer=>({track,layer}));
});
const populatedOverviews=overviewViews.filter(({track,layer})=>overview(track,layer).rows.length>0);
for(const {track,layer} of overviewViews) {
  test(`${track.id} ${layer}: all Overview columns and coverage filters`,async({page},testInfo)=>{
    const language=testInfo.project.metadata.language;
    await open(page,`/?track=${track.id}&layer=${layer}`,language);
    const {columns,rows}=overview(track,layer);
    if(!rows.length){
      await expect(page.locator(".comparison-empty")).toBeVisible();
      await expect(page.locator(".chart-switch, #reports article")).toHaveCount(0);
    }
    const names=await page.locator('tbody tr').evaluateAll(rows=>Object.fromEntries(rows.map(row=>[row.dataset.provider,row.querySelector('.provider-label strong').textContent])));
    for(const row of rows)expect(names[row.id]).toBe(row.name.split(row.name.includes(' · ')?' · ':' + ')[0]);
    if(['webfetch','trajectory-replay'].includes(track.id)){
      for(const column of columns)for(const provider of column.result.providers){
        const version=provider.name.match(/\b\d+(?:\.\d+)+(?: preview)?\b/)?.[0];
        if(!version)continue;
        const product=catalog.methods.find(m=>m.providerIds.includes(provider.id)).id;
        const cell=page.locator('tr[data-provider="'+product+'"] '+columnSelector(column.id));
        await expect(cell.locator('.measured-configuration')).toContainText(version);
      }
    }
    expect(await page.locator('.track-results thead').evaluate(el=>el.offsetHeight)).toBeLessThanOrEqual(66);
    const tabs=await page.locator('.benchmark-navigation button').allTextContents();
    const headerNames=await page.locator('thead .column-groups a, thead th[data-column^="benchmark:"]:has(.overview-benchmark-link) .sort-button').allTextContents();
    expect(headerNames).toEqual(tabs.slice(1));
    const toggle=page.locator('.table-summary button[aria-expanded]');
    if(await toggle.count()){
      if(columns.length===1){
        await expect(toggle).toHaveAttribute('aria-expanded','false');
        await toggle.click();
      }
      const measures=await page.locator('th[data-column^="measure:"]').count();
      const configs=page.locator('tbody .measured-configuration, tbody .config-choice');
      const count=await configs.count();
      expect(measures+count).toBeGreaterThan(0);
      await toggle.click();
      await expect(configs).toHaveCount(columns.length===1?count:0);
      await expect(page.locator('th[data-column^="measure:"]')).toHaveCount(0);
      await toggle.click();
      await expect(page.locator('th[data-column^="measure:"]')).toHaveCount(measures);
      await expect(configs).toHaveCount(count);
      await toggle.click();
    }
    await inspect(page,rows,columns,columns[0],columns[0].direction,true,language);
    const final=await sortEach(page,rows,columns,columns[0],true,language);
    const complete=rows.filter(row=>columns.every(column=>numeric(column.value(row))));
    const filters=page.locator('.table-toolbar .column-views button');
    if(complete.length<rows.length)await filters.nth(1).click();
    else await expect(filters).toHaveCount(0);
    await inspect(page,complete,columns,final.column,final.direction,true,language);
    await sortEach(page,complete,columns,{...final.column,direction:final.direction},true,language);
    for(const column of columns) {
      const link=page.locator(`th${columnSelector(column.id)} .overview-benchmark-link`);
      const geometry=await link.evaluate(link=>{const icon=link.querySelector('svg').getBoundingClientRect(),text=link.querySelector('span').getBoundingClientRect();return {icon:{x:icon.x,y:icon.y,width:icon.width,height:icon.height},text:{x:text.x,y:text.y,width:text.width,height:text.height}};});
      expect(geometry.icon.x).toBeGreaterThanOrEqual(geometry.text.x+geometry.text.width-1);
      expect(geometry.icon.y).toBeLessThan(geometry.text.y+geometry.text.height);
    }
  });
}

test('reported comparisons distinguish source protocols from a shared cohort',async({page},testInfo)=>{
  const language=testInfo.project.metadata.language;
  for(const id of ['bu-bench-v1','online-mind2web','webvoyager']) {
    await open(page,`/?benchmark=${id}&version=v1.0.0`,language);
    const summary=page.locator('.table-summary');
    await expect(summary).not.toContainText(language==='zh'?'条样本':'cases');
    await summary.getByRole('button').click();
    await expect(page.getByRole('tooltip')).toContainText(language==='zh'?'不同':'different');
    await page.keyboard.press('Escape');
  }
  for(const [id, fraction] of [['online-mind2web','282/300'],['webvoyager','483/512']]) {
    await open(page,`/?benchmark=${id}&version=v1.1.0`,language);
    await page.locator('.table-summary').getByRole('button').click();
    await expect(page.getByRole('tooltip')).toContainText(fraction);
    await page.keyboard.press('Escape');
  }
  await open(page,'/?benchmark=webmainbench&version=v2.1.0',language);
  await expect(page.locator('.table-summary')).toContainText(language==='zh'?'545 条样本':'545 cases');
});

test('source labels and original links retain numeric ranks, extrema and quality charts',async({page},testInfo)=>{
  const language=testInfo.project.metadata.language;
  const browserUseIds=new Set(catalog.benchmarks.filter(info=>info.trackId==='browser-use').map(info=>info.id));
  const annotatedReports=reports.filter(report=>browserUseIds.has(report.benchmarks[0].id)&&Object.hasOwn(reportMetadata.evaluations,report.id));
  expect(annotatedReports.length).toBeGreaterThan(0);
  for(const report of annotatedReports) {
    const result=report.benchmarks[0],info=catalog.benchmarks.find(info=>info.id===result.id);
    await open(page,`/?benchmark=${result.id}&version=${report.version}`,language);
    const extrema=publishedColumns(info,result,false).reduce((count,column)=>{
      const winner=expectedWinner(result.providers,column);
      return count+(winner===null?0:result.providers.filter(row=>column.value(row)===winner).length);
    },0);
    await expect(page.locator('tbody .rank-cell')).toHaveCount(result.providers.length);
    await expect(page.locator('.best-value')).toHaveCount(extrema);
    await expect(page.locator('.insights-section')).toHaveCount(1);
    await expect(page.locator('.evaluation-source-label')).toHaveCount(result.providers.length);
    expect(await page.locator('tbody tr').count()).toBe(report.benchmarks[0].providers.length);
    for(const row of report.benchmarks[0].providers) {
      await page.locator(`tr[data-provider="${row.id}"] .method-open`).click();
      const source=page.locator('.method-dialog > .evaluation-source');
      await expect(source).toBeVisible();
      await expect(source.locator('a')).not.toHaveCount(0);
      const annotation=reportMetadata.evaluations[report.id][row.id];
      const labels={author:['Report author’s evaluation','报告作者实测'],blog:['Official blog','官方博客'],paper:['Research paper','研究论文'],repository:['Public code and results','公开代码与结果'],'model-card':['Model card','模型说明文档'],archive:['Published trajectories','公开评测轨迹']};
      await expect(page.locator(`tr[data-provider="${row.id}"] .evaluation-source-label`)).toHaveText(labels[annotation.origin][language==='zh'?1:0]);
      await expect(source).toContainText(annotation.publisher);
      expect(await source.locator('a').evaluateAll(links=>links.map(link=>link.href))).toEqual(annotation.links.map(link=>link.url));
      await page.keyboard.press('Escape');
    }
  }
  await open(page,'/?track=browser-use',language);
  const expected=overview(catalog.tracks.find(track=>track.id==='browser-use'),'L1');
  await expect(page.locator('tbody .rank-cell')).toHaveCount(expected.rows.length);
  await page.locator('.chart-switch button').last().click();
  await expect(page.locator('.overview-comparisons .quality-comparison section')).toHaveCount(expected.columns.filter(column=>column.rankable!==false&&column.result?.providers.some(row=>numeric(row.scores[column.metric.id]))).length);
});

for(const info of catalog.benchmarks.filter(info=>!reports.some(report=>report.benchmarks[0].id===info.id))) {
  test(`${info.id}: a definition without published results shows an empty state`,async({page},testInfo)=>{
    const language=testInfo.project.metadata.language;
    await page.addInitScript(value=>localStorage.setItem('webstone-language',value),language);
    await page.goto(`/?benchmark=${info.id}`);
    await expect(page.locator('html')).toHaveAttribute('lang',language);
    await expect(page.locator('.empty-state h2')).toHaveText(language==='zh'?'此基准暂无结果':'No results for this benchmark');
    await expect(page.locator('.wide-table')).toHaveCount(0);
  });
}

test('retrieval and extraction link to their current reports and keep separate datasets',async({page},testInfo)=>{
  const language=testInfo.project.metadata.language;
  for(const [id,slug] of [['lexbench-webfetch-api','8Scbpa0GS9Wm'],['lexbench-web-extract','fkqXF3TIH4dt'],['lexbench-swde',language==='zh'?'-eNSiFI3n7XX':'4zbCPswr0h1N']]){
    await open(page,'/?benchmark='+id,language);
    const links=page.locator('#reports article a[data-report]');
    const agentEdition=id==='lexbench-web-extract' && reports.some(r=>r.id==='lexbench-web-extract-v1.1.0');
    await expect(links.first()).toBeVisible();
    if(agentEdition)await expect(links.first()).toHaveAttribute('href','https://github.com/lexmount/lexmount-examples/pull/15#measurement-report');
    if(agentEdition && await links.count()===1) await page.locator('#reports nav button').last().click();
    const target=new URL(await links.last().getAttribute('href'));
    expect(target.pathname).toBe('/artifact-site/s/'+slug);
    if(id==='lexbench-webfetch-api')expect(target.searchParams.has('version')).toBe(false);
    const benchmark=catalog.benchmarks.find(item=>item.id===id);
    if(id!=='lexbench-swde')expect(new URL(benchmark.reportUrl).pathname).toBe(target.pathname);
  }
});

test('the replay report shows both perfect scores and opens the selected language',async({page},testInfo)=>{
  const language=testInfo.project.metadata.language;
  await open(page,'/?benchmark=webarena-verified',language);
  const card=page.locator('#reports article').filter({hasText:'WebArena-Verified'});
  await expect(card).toHaveCount(1);
  await expect(card.locator('h3')).toContainText(language==='zh'?'五款浏览器':'Five browsers');
  await expect(card.locator('p')).toContainText(language==='zh'
    ?'Chromium 153 和 Moli 1.1.33 预览版均通过全部 812 题'
    :'Chromium 153 and Moli 1.1.33 preview passed all 812 tasks');
  await expect(card.locator('h3 a')).toHaveAttribute('href',language==='zh'
    ?'https://yours.lexmount.cn/artifact-site/s/EFLrNgujgsVc'
    :'https://yours.lexmount.cn/artifact-site/s/zoetcudfYXXy');
});

const publications=Object.entries(reportMetadata.reports)
  .filter(([id,item])=>item.blog || reports.some(report=>report.id===(item.resultId??id)))
  .sort(([,a],[,b])=>b.publishedAt.localeCompare(a.publishedAt));

const blogIds=publications.filter(([,item])=>item.blog).map(([id])=>id);
function expectedCards(ids) {
  const cards=[];
  const metadata=reportMetadata.reports;
  for(const id of ids){
    const item=metadata[id];
    const heading=item.title.split(" · ").slice(0,-1).join(" · ");
    const track=catalog.benchmarks.find(b=>b.id===item.benchmarkIds[0]).trackId;
    const group=heading && !item.blog && cards.find(card=>
      card.heading===heading && card.track===track && card.day===item.publishedAt.slice(0,10) &&
      card.official===!!item.official && card.benchmarks===item.benchmarkIds.slice().sort().join(",") &&
      card.ids.every(key=>metadata[key].title!==item.title));
    if(group)group.ids.push(id);
    else cards.push({heading,track,day:item.publishedAt.slice(0,10),official:!!item.official,
      benchmarks:item.benchmarkIds.slice().sort().join(","),ids:[id]});
  }
  return cards.map(card=>card.ids);
}

test('Blog uses the report grid, pages after two rows and clamps after resizing',async({page},testInfo)=>{
  const language=testInfo.project.metadata.language;
  await page.addInitScript(language=>localStorage.setItem('webstone-language',language),language);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang',language);
  await expect(page.locator('.publication-filters [data-track="browser-use"]')).toBeVisible();
  await expect(page.locator('#reports, a[href="#reports"]')).toHaveCount(0);
  const icons=await page.locator('.grouped-navigation .nav-item > svg:first-child').evaluateAll(nodes=>nodes.map(node=>node.innerHTML));
  expect(new Set(icons).size).toBe(catalog.tracks.length);
  const inventory=publications.filter(([,item])=>item.blog).map(([id])=>id);
  const cards=expectedCards(inventory);
  const ids=cards.map(group=>group[0]);
  const grid=page.locator('#blog .article-grid');
  let selectedPage=0;
  for(const width of [390,1000,1600,3840,390]) {
    await page.setViewportSize({width,height:1000});
    const columns=await grid.evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(' ').length);
    const size=columns*2;
    await expect(grid).toHaveAttribute('data-page-size',String(size));
    const pages=Math.ceil(ids.length/size);
    selectedPage=Math.min(selectedPage,pages-1);
    const currentIds=()=>grid.locator('article').evaluateAll(nodes=>nodes.map(node=>node.dataset.report));
    expect(await currentIds()).toEqual(ids.slice(selectedPage*size,(selectedPage+1)*size));
    const previous=page.locator('#blog .report-pagination button').first(),next=page.locator('#blog .report-pagination button').last();
    if(pages>1)await expect(page.locator('#blog .report-pagination [role="status"]')).toHaveText(`${selectedPage+1} / ${pages}`);
    for(let back=0;back<selectedPage;back++)await previous.click();
    selectedPage=0;
    const seen=[], linked=[];
    for(let pageNumber=0;pageNumber<Math.ceil(ids.length/size);pageNumber++) {
      const shown=await grid.locator('article').evaluateAll(nodes=>nodes.map(node=>node.dataset.report));
      expect(shown).toEqual(ids.slice(pageNumber*size,(pageNumber+1)*size));
      expect(shown.length).toBe(Math.min(size,ids.length-pageNumber*size));
      const sizes=await grid.locator('article').evaluateAll(nodes=>nodes.map(node=>({
        positions:['h3','p','.article-date','.article-topic','.article-tags'].map(selector=>Math.round(node.querySelector(selector).getBoundingClientRect().top)),
        height:node.offsetHeight,overflow:node.scrollHeight>node.clientHeight+1||node.scrollWidth>node.clientWidth+1,
      })));
      expect(new Set(sizes.map(card=>card.height)).size).toBe(1);
      expect(sizes.some(card=>card.overflow)).toBe(false);
      for(let i=0;i<sizes.length;i++)expect(sizes[i].positions).toEqual(sizes[i-i%columns].positions);
      const groups=await grid.locator('article').evaluateAll(nodes=>nodes.map(node=>
        Array.from(node.querySelectorAll('a[data-report]'),link=>link.dataset.report)));
      expect(groups).toEqual(cards.slice(pageNumber*size,(pageNumber+1)*size));
      linked.push(...groups.flat());
      seen.push(...shown);selectedPage=pageNumber;
      if(pageNumber+1<Math.ceil(ids.length/size))await next.click();
    }
    expect(seen).toEqual(ids);
    expect(linked.sort()).toEqual([...inventory].sort());
    if(ids.length>size)await expect(next).toBeDisabled();
    else await expect(page.locator('#blog .report-pagination')).toHaveCount(0);
  }
});

test('Resources opens upward beside language controls and track filters expose the matching benchmarks',async({page},testInfo)=>{
  const language=testInfo.project.metadata.language;
  await page.addInitScript(language=>localStorage.setItem('webstone-language',language),language);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang',language);
  await expect(page.locator('.publication-filters [data-track="browser-use"]')).toBeVisible();
  const menu=page.getByRole('button',{name:language==='en'?'Open navigation':'打开导航',exact:true});
  if(await menu.isVisible()) {
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(menu).toBeFocused();
    await menu.press('Enter');
    await expect(page.locator('.sidebar .brand')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();
    await menu.click();
  }
  await expect(page.locator('.sidebar-footer > a')).toHaveCount(0);
  const resources=page.locator('.sidebar-resources summary'),languages=page.locator('.language-control');
  await expect(resources).toBeVisible();
  const rb=await resources.boundingBox(),lb=await languages.boundingBox();
  expect(Math.abs(rb.y+rb.height/2-lb.y-lb.height/2)).toBeLessThan(5);
  await resources.click();
  const panel=page.locator('.sidebar-guides');await expect(panel).toBeVisible();
  expect((await panel.boundingBox()).y+(await panel.boundingBox()).height).toBeLessThanOrEqual(rb.y-4);
  await expect(resources).toHaveText(language==='en'?'Guides & data':'指南与数据');
  await expect(panel.locator('a')).toHaveCount(5);
  const resourceRows=await panel.locator('a').evaluateAll(links=>links.map(link=>{
    const icon=link.firstElementChild.getBoundingClientRect();
    const copy=link.querySelector('span');
    const title=document.createRange();title.selectNode(copy.firstChild);
    return {height:link.getBoundingClientRect().height,iconWidth:icon.width,iconHeight:icon.height,
      titleHeight:title.getBoundingClientRect().height,lineHeight:parseFloat(getComputedStyle(copy).lineHeight),
      subtitle:copy.querySelector('small')?.textContent?.trim(),textX:copy.getBoundingClientRect().x};
  }));
  expect(Math.max(...resourceRows.map(row=>row.height))-Math.min(...resourceRows.map(row=>row.height))).toBeLessThan(1);
  expect(new Set(resourceRows.map(row=>row.iconWidth)).size).toBe(1);
  expect(new Set(resourceRows.map(row=>row.iconHeight)).size).toBe(1);
  expect(new Set(resourceRows.map(row=>row.textX)).size).toBe(1);
  for(const row of resourceRows) {
    expect(row.subtitle).toBeTruthy();
    expect(row.titleHeight).toBeLessThanOrEqual(row.lineHeight+1);
  }
  await testInfo.attach('resources-menu',{body:await panel.screenshot(),contentType:'image/png'});
  const feedback=panel.getByRole('link',{name:language==='en'?'Feedback GitHub Issues':'问题与建议 GitHub Issues'});
  await expect(feedback).toHaveAttribute('href','https://github.com/lexmount/webstone-site/issues');
  await expect(feedback).toBeInViewport();
  await resources.click();await expect(panel).toBeHidden();
  await expect(page.locator('.overview-star')).toContainText('GitHub');
  await expect(page.locator('.overview-star')).toHaveAttribute('href','https://github.com/lexmount/webstone');
  await expect(page.locator('.overview-feedback a')).toHaveAttribute('href','https://github.com/lexmount/webstone-site/issues');
  await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
  const scrim=page.locator('.sidebar-scrim');if(await scrim.count())await scrim.press('Enter');
  for(const track of catalog.tracks.filter(track=>!track.url)) {
    const benchmarks=catalog.benchmarks.filter(benchmark=>benchmark.trackId===track.id&&(!benchmark.outputLayer||benchmark.outputLayer==='L1'));
    if(!benchmarks.length)continue;
    const filters = page.locator('.publication-filters');
    await filters.locator(`[data-track="${track.id}"]`).click();
    expect(await filters.locator('[data-benchmark]').evaluateAll(nodes=>nodes.map(node=>node.dataset.benchmark))).toEqual(benchmarks.map(b=>b.id));
    await filters.locator('[data-benchmark]').last().click();
    const selected = benchmarks.at(-1).id;
    await expect(page.locator('#reports')).toHaveCount(0);
    const section=page.locator("#blog");
    const ids=publications.filter(([,item])=>item.blog&&item.benchmarkIds.includes(selected)).map(([id])=>id);
    const found=[];
    for(let index=0;index<=ids.length;index++){
      const links=await section.locator("a[data-report]").evaluateAll(nodes=>nodes.map(node=>node.dataset.report));
      if(ids.length)expect(links.length).toBeGreaterThan(0);
      found.push(...links);
      const next=section.locator("nav button").last();
      if(!await next.count()||!await next.isEnabled())break;
      expect(found.length).toBeLessThan(ids.length);
      await next.click();
    }
    expect(found).toEqual(ids);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
});

test('ties, zero, negative deltas, missing values and diagnostic tables render correctly',async({page},testInfo)=>{
  const language=testInfo.project.metadata.language;
  const fixtureCatalog=structuredClone(catalog),info=fixtureCatalog.benchmarks.find(info=>info.id==='lexbench-webfetch');
  const metrics=[
    {id:'quality',label:'Quality',unit:'score',decimals:1,direction:'desc'},
    {id:'delta',label:'Signed delta',unit:'points',signed:true,decimals:1,direction:'asc'},
    {id:'constant',label:'Constant',unit:'score',decimals:1,direction:'desc'},
    {id:'single',label:'Single disclosed',unit:'score',decimals:1,direction:'desc'},
    {id:'excluded',label:'Excluded comparison',unit:'score',decimals:1,direction:'desc',highlightBest:false},
    {id:'unknown',label:'Undisclosed',unit:'score',decimals:1,direction:'desc'},
  ];
  const def={id:'browser-fixture',primaryMetric:'quality',metrics,keyMetricIds:metrics.map(metric=>metric.id),categories:[{id:'static',name:'Static',criterion:'Fixture task passed.'}]};
  info.definitions.push(def);
  const providers=reports.find(report=>report.benchmarks[0].id===info.id).benchmarks[0].providers.slice(0,4).map((provider,index)=>({
    id:provider.id,name:provider.name,description:'',mode:'fixture',passed:[2,2,null,0][index],categoryPassed:{static:[2,2,null,0][index]},
    scores:Object.fromEntries(metrics.map((metric,mi)=>[metric.id,[[0,0,-2,null],[0,-1,2,null],[4,4,4,null],[null,null,7,null],[2,3,1,null],[null,null,null,null]][mi][index]])),
  }));
  const result={id:info.id,definitionId:def.id,taskCount:4,categoryTotals:{static:4},providers,notes:[]};
  const snapshot={id:`${info.id}-v99.0.0`,version:'v99.0.0',datasetDifference:'Browser regression fixture.',benchmarks:[result]};
  await page.route('**/bundles/*/webfetch.json*',async route=>{
    const response=await route.fetch();
    const data=await response.json();
    data.definitions[info.id]=info.definitions;
    data.reports=[{file:`${info.id}/${snapshot.id}-report.json`,report:snapshot}];
    await route.fulfill({json:data});
  });
  for(const mode of ['ranked','reported','diagnostic']) {
    def.rankable=mode!=='diagnostic';
    if(mode==='reported')def.comparisonMode='reported';else delete def.comparisonMode;
    await open(page,`/?benchmark=${info.id}&version=${snapshot.version}`,testInfo.project.metadata.language);
    const columns=benchmarkColumns(info,result,false),primary=columns[0];
    await inspect(page,providers,columns,primary,primary.direction,false,language);
    await sortEach(page,providers,columns,primary,false,language);
    if(mode==='diagnostic')await expect(page.locator('.rank-cell')).toHaveCount(0);
  }
});


test('all overviews retain every published chart and keep wide-screen selectors beside the charts',async({page},testInfo)=>{
  await page.setViewportSize({width:3840,height:1500});
  for(const {track,layer} of populatedOverviews) {
    await open(page,`/?track=${track.id}&layer=${layer}`,testInfo.project.metadata.language);
    const overflow=await page.locator('thead th').evaluateAll(cells=>cells.filter(cell=>cell.scrollWidth>cell.clientWidth+1).map(cell=>cell.innerText));
    expect(overflow).toEqual([]);
    const expected=overview(track,layer);
    const chartColumns=expected.columns.filter(column=>column.rankable!==false&&column.result?.providers.some(row=>numeric(row.scores[column.metric.id])));
    await page.locator('.chart-switch button').last().click();
    const headings=await page.locator('.quality-comparison h3').allTextContents();
    if(chartColumns.length===1) expect(headings[0]).toBe(await page.locator('thead .overview-benchmark-link').first().innerText().then(text=>text.trim()));
    else expect([...new Set(headings.map(label=>label.split(' · ')[0]))]).toEqual(chartColumns.map(column=>column.info.name));
    const charts=await page.locator('.radar-figure').boundingBox(),selector=await page.locator('.radar-layout > .method-selector').boundingBox();
    const panel=await page.locator('#charts').boundingBox();
    expect(Math.abs(selector.x+selector.width-panel.x-panel.width)).toBeLessThan(2);
    expect(selector.x-(charts.x+charts.width)).toBeLessThanOrEqual(20);
    expect(selector.x).toBeGreaterThanOrEqual(charts.x+charts.width);
    await expect(page.locator('tbody tr:first-child .rank-cell')).toHaveText('1');
    const firstCell=page.locator('tbody tr:first-child td.numeric').first();
    if(expectedWinner(expected.rows,expected.columns[0])===null)await expect(firstCell).not.toHaveCSS('background-color',winnerBackground);
    else await expect(firstCell).toHaveCSS('background-color',winnerBackground);
  }
});

function publishedVariant(column,methodId) {
  const method=catalog.methods.find(item=>item.id===methodId);
  const provider=column.result.providers.find(item=>method.providerIds.includes(item.id));
  const value=provider.scores[column.metric.id];
  assert(numeric(value),methodId);
  const score=(value*column.scale).toFixed(column.precision)+'%';
  return {name:provider.name,value,score};
}

test('Hosted and local Firecrawl have independent scores, details and chart selections',async({page},testInfo)=>{
  await open(page,'/?track=webfetch-api',testInfo.project.metadata.language);
  const {columns:[column]}=overview({id:'webfetch-api'},'L1');
  const entries=['firecrawl-fetch','firecrawl-local'].map(id=>catalog.methods.find(method=>method.id===id));
  // The default top three change with each edition. Select the two deployments under test.
  await page.locator('.method-selection-actions button').last().click();
  const choices=page.locator('.radar-legend label').filter({hasText:'Firecrawl'}).locator('input');
  await expect(choices).toHaveCount(2);
  for(const choice of await choices.all())await choice.check();
  for(const {id:method,productId:id,name} of entries){
    const measured=publishedVariant(column,method);
    const row=page.locator('tr[data-provider="'+method+'"]');
    await expect(row.locator('.numeric a')).toHaveText(measured.score);
    await expect(page.locator('[data-method="'+method+'"] input')).toBeChecked();
    await expect(page.locator('.radar-series[aria-label^="'+name+' ·"]')).toHaveAttribute('aria-label',new RegExp(': '+measured.score));
    await row.locator('.method-open').click();
    const dialog=page.getByRole('dialog');
    await expect(dialog.locator('.method-identity code')).toHaveText(id);
    await expect(dialog.locator('.method-history li')).toHaveCount(1);
    await expect(dialog.locator('.method-history')).toContainText(method);
    await page.keyboard.press('Escape');
  }
  await page.locator('.chart-switch button').last().click();
  const firecrawl=page.locator('.quality-comparison section').first().locator('.quality-series').filter({hasText:'Firecrawl'});
  await expect(firecrawl).toHaveCount(2);
  await page.locator('.radar-legend label').filter({hasText:'Firecrawl Local'}).locator('input').uncheck();
  await expect(firecrawl).toHaveCount(1);
  await expect(firecrawl.locator('strong')).toHaveText(publishedVariant(column,'firecrawl-fetch').score);
  await page.locator('.chart-switch button').first().click();
  await expect(page.locator('.radar-series[aria-label^="Firecrawl Local"]')).toHaveCount(0);
  await expect(page.locator('.radar-series[aria-label^="Firecrawl ·"]')).toHaveCount(1);
});

test('Overview radar admits products when they cover the chosen benchmarks',async({page},testInfo)=>{
  await open(page,'/?track=browser-use',testInfo.project.metadata.language);
  await page.locator('a[href="#charts"]').click();
  await page.locator('.chart-switch button').first().click();
  const {columns,rows}=overview({id:'browser-use'},'L1');
  const axes=columns.filter(col=>col.rankable && rows.some(row=>numeric(col.value(row))));
  const complete=selection=>rows.filter(row=>selection.every(col=>numeric(col.value(row)))).length;
  const selected=axes.filter(col=>['bu-bench-v1','bu-bench-v2-1','odysseys-v1'].includes(col.info.id));
  const target=selected.find(col=>col.info.id==='bu-bench-v2-1');
  const variant=publishedVariant(target,'browsercode-claude-opus-5-5-high');
  await expect(page.locator('.radar-shape')).toHaveCount(Math.min(3,complete(axes)));
  await page.locator('.metric-selector summary').click();
  for(const axis of axes.filter(col=>!selected.includes(col)))await page.locator('.metric-selector').getByRole('checkbox',{name:axis.info.name,exact:true}).uncheck();
  await expect(page.locator('.radar-shape')).toHaveCount(Math.min(3,complete(selected)));
  await expect(page.locator('.radar-legend')).not.toContainText('BrowserCode');
  await expect(page.locator('.metric-selector input:checked:disabled')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.locator('.chart-switch button').last().click();
  const id='browsercode-claude-opus-5-5-high';
  const cell=page.locator('tr[data-provider="'+id+'"]').locator(columnSelector(target.id));
  await page.locator('.method-selection-actions button').last().click();
  await page.locator('[data-method="'+id+'"] input').check();
  await expect(page.locator('.quality-comparison')).toContainText(variant.score);
  await expect(cell.locator('a')).toHaveText(variant.score);
  await expect(cell.locator('a')).toHaveAttribute('title',variant.name);
});

test('Overview keeps one or two primary scores selected in either chart',async({page},testInfo)=>{
  const {columns}=overview({id:'browser-use'},'L1');
  for(const start of [0,1]){
    await open(page,'/?track=browser-use',testInfo.project.metadata.language);
    const charts=page.locator('#charts'),switches=charts.locator('.chart-switch button');
    await switches.nth(start).click();
    const menu=charts.locator('.metric-selector');
    for(const n of [2,1]){
      await menu.locator('summary').click();
      const checked=menu.locator('input:checked');
      while(await checked.count()>n)await checked.last().uncheck();
      await page.keyboard.press('Escape');
      const selected=columns.slice(0,n);
      await expect(switches.first()).toBeDisabled();
      await expect(switches.last()).toHaveAttribute('aria-pressed','true');
      await expect(charts.locator('.radar-label')).toHaveCount(0);
      expect(await charts.locator('.quality-comparison h3').allTextContents()).toEqual(selected.map(c=>c.info.name));
      await expect(checked).toHaveCount(n);

    }
  }
});

test('Overview radar fits its frame and keeps every axis label visible',async({page},testInfo)=>{
  for(const {track,layer} of populatedOverviews){
    await open(page,`/?track=${track.id}&layer=${layer}`,testInfo.project.metadata.language);
    await page.locator('.chart-switch button').first().click();
    const chart=page.locator('.radar-scroll svg');
    await expect(chart).toBeVisible();
    const {columns,rows}=overview(track,layer);
    const names=columns.filter(col=>col.rankable && rows.some(row=>numeric(col.value(row)))).map(col=>col.info.name);
    const titles=await chart.locator('.radar-axis + title').allTextContents();
    if(names.length>=3)expect(titles).toEqual(names);
    const labels=await chart.locator('.radar-label').evaluateAll(nodes=>nodes.map(node=>[...node.querySelectorAll('tspan')].map(part=>part.textContent).join(' ')));
    expect(labels).toEqual(titles.map(title=>title.replaceAll(' · ',' ')));
    const clipped=await chart.evaluate(svg=>{
      const frame=svg.getBoundingClientRect();
      return [...svg.querySelectorAll('.radar-label')].filter(label=>{
        const box=label.getBoundingClientRect();
        return box.left<frame.left || box.right>frame.right || box.top<frame.top || box.bottom>frame.bottom;
      }).map(label=>label.textContent);
    });
    expect(clipped,track.id+" "+layer).toEqual([]);
  }
});

test('dragging product details onto the backdrop keeps the dialog open',async({page},testInfo)=>{
  const language=testInfo.project.metadata.language;
  await open(page,'/?track=browser-use',language);
  const button=page.locator('tr[data-provider="browsercode-claude-opus-5-5-high"] .method-open').first();
  await expect(button).toHaveAccessibleName(/BrowserCode/);
  await button.click();
  const dialog=page.getByRole('dialog');
  await expect(dialog.locator('.method-identity')).toContainText(language==='zh'?'产品 ID':'Product ID');
  const id=await dialog.locator('.method-identity code').boundingBox();
  await page.mouse.move(id.x+2,id.y+id.height/2);
  await page.mouse.down();
  await page.mouse.move(page.viewportSize().width-3,id.y+id.height/2,{steps:10});
  await page.mouse.up();
  await expect(dialog).toBeVisible({timeout:1000});
  await page.mouse.click(3,3);
  await expect(dialog).toBeHidden();
});

test('Every local overview compares the same product and benchmark matrix in both charts',async({page},testInfo)=>{
  for(const {track,layer} of populatedOverviews){
    await open(page,'/?track='+track.id+'&layer='+layer,testInfo.project.metadata.language);
    const charts=page.locator('#charts'),buttons=charts.locator('.chart-switch button');
    const {columns,rows}=overview(track,layer);
    const scores=columns.filter(c=>c.rankable&&rows.some(row=>numeric(c.value(row))));
    await expect(buttons).toHaveCount(2);
    await expect(charts.locator('select')).toHaveCount(0);
    await expect(page.locator('a[href="#reports"], #reports')).toHaveCount(0);
    const heights=await buttons.evaluateAll(nodes=>nodes.map(el=>el.offsetHeight));
    expect(heights[0]).toBe(heights[1]);
    const names=scores.length===1 ? [(await page.locator('thead .overview-benchmark-link').first().innerText()).trim()] : scores.map(c=>c.info.name);
    await expect(buttons.first()).toHaveAttribute('aria-pressed','true');
    const labels=await charts.locator('.radar-axis + title').allTextContents();
    expect(labels.length).toBeGreaterThanOrEqual(3);
    const groups=labels.map(label=>label.split(' · ')[0]);
    if(names.length===1)expect(labels[0]).toBe(names[0]);
    else expect(groups.filter((name,i)=>name!==groups[i-1])).toEqual(names);
    const primaryLabels=names.map(name=>labels.find(label=>label===name||label.startsWith(name+' · ')));
    if(track.id==='trajectory-replay'){
      expect(labels).toContain('LexBench Headless Browser · '+(testInfo.project.metadata.language==='zh'?'平均耗时':'Mean time'));
      await expect(charts.locator('figcaption')).toContainText('CPU');
      const zh=testInfo.project.metadata.language==='zh';
      const success=zh?'任务成功率':'Task success';
      expect(labels).toEqual(['LexBench Headless Browser · '+success,'LexBench Headless Browser · '+(zh?'浏览器框架':'Frameworks'),
        'LexBench Headless Browser · '+(zh?'平均耗时':'Mean time'),'LexBench WebArena Replay · '+success,
        'LexBench WebArena Replay · '+(zh?'任务平均耗时':'Task mean'),'LexBench WebArena Replay · '+(zh?'单步平均耗时':'Action mean')]);
      const chromium=page.locator('tbody tr').filter({hasText:'Chromium'}).first();
      const [headless,replay]=scores.map(col=>col.result.providers.find(p=>p.id==='chromium'));
      const frameworks=headless.categoryPassed.frameworks/scores[0].result.categoryTotals.frameworks;
      const seconds=value=>value.toFixed(3)+' s';
      const measures=chromium.locator('td[data-column^="measure:"]');
      expect(await measures.evaluateAll(cells=>cells.map(cell=>cell.firstChild.textContent.trim()))).toEqual([
        (frameworks*100).toFixed(1)+'%',seconds(headless.scores.meanTime/1000),
        seconds(replay.scores.taskMean),seconds(replay.scores.actionMean)]);
    }
    for(const row of rows)expect(labels).not.toContain(row.name);
    const choices=charts.locator('.radar-legend input');
    const total=await choices.count();
    expect(await choices.evaluateAll(items=>items.map(el=>el.checked))).toEqual(Array.from({length:total},(_,i)=>i<3));
    const legendColors=()=>charts.locator('.radar-legend label:has(input:checked)').evaluateAll(labels=>
      Object.fromEntries(labels.map(label=>[label.textContent,getComputedStyle(label).color])));
    const radarColors=await legendColors();
    await buttons.last().click();
    expect(await legendColors()).toMatchObject(radarColors);
    await buttons.first().click();
    await charts.locator('.method-selection-actions button').first().click();
    if(scores.length<3){
      await expect(charts.locator('.radar-series')).toHaveCount(rows.length);
      expect(await charts.locator('.radar-dot').count()).toBeGreaterThanOrEqual(scores.reduce((n,c)=>n+rows.filter(row=>numeric(c.value(row))).length,0));
    }
    await buttons.last().click();
    expect(await charts.locator('.quality-comparison h3').allTextContents()).toEqual(labels);
    for(const [i,col] of scores.entries()){
      const bars=charts.locator('.quality-comparison section').nth(labels.indexOf(primaryLabels[i]));
      await expect(bars.locator('.quality-series')).toHaveCount(rows.filter(row=>numeric(col.value(row))).length);
    }
    if(rows.length>3){
      const product=charts.locator('.radar-legend input').first();
      await product.uncheck();
      const barColors=await legendColors();
      await buttons.first().click();
      expect(barColors).toMatchObject(await legendColors());
      await buttons.last().click();
      await expect(product).not.toBeChecked();
    }
  }
});

test('home links are usable before scripts and only result views download scores',async({page})=>{
  const requests=[];
  page.on('request',request=>{
    const path=new URL(request.url()).pathname;
    if(path.startsWith('/bundles/')||path.startsWith('/results/')||path.startsWith('/benchmarks/'))requests.push(path);
  });
  const scripts='**/_next/static/**/*.js*';
  await page.route(scripts,route=>route.abort());
  await page.goto('/');
  await expect(page.locator('.article-topic').first()).toBeVisible();
  await expect(page.locator('.article-card h3 a').first()).toHaveAttribute('href',/^https:/);
  await expect(page.locator('.nav-track a').first()).toHaveAttribute('href',/^\/\?track=/);
  await page.unroute(scripts);
  await page.reload();
  await expect(page.locator('.brand-mark img').first()).toHaveAttribute('src',/stone-64\.png/);
  await expect(page.locator('.publication-filters')).toBeVisible();
  await page.locator('.publication-filters [data-track="webfetch"]').click();
  const examples=page.locator('.publication-filters .example-open').first();
  await examples.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(requests).toEqual([]);
  const link=page.locator('.article-topic').first();
  const track=new URL(await link.getAttribute('href'),page.url()).searchParams.get('track');
  expect(track).toBeTruthy();
  await link.click();
  await expect(page.locator('.wide-table')).toBeVisible();
  expect(requests).toEqual(['/bundles/'+release+'/'+track+'.json']);
});

test('different models from one product can be compared together',async({page},testInfo)=>{
  await open(page,'/?track=browser-use',testInfo.project.metadata.language);
  await page.locator('.chart-switch button').last().click();
  await page.locator('.method-selection-actions button').last().click();
  for(const id of ['browsercode-claude-opus-5-5-high','browsercode-gpt-6-1-sol-high']){
    await expect(page.locator('tr[data-provider="'+id+'"] .method-open')).toBeVisible();
    await page.locator('[data-method="'+id+'"] input').check();
  }
  await expect(page.locator('[data-method] input:checked')).toHaveCount(2);
  await expect(page.locator('.quality-comparison')).toContainText('Claude Opus 5.5');
  await expect(page.locator('.quality-comparison')).toContainText('GPT-6.1');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
});

test('two selected participants share one legend, a scale and aligned bars on both views',async({page},testInfo)=>{
  for(const query of ['track=webfetch-api','benchmark=lexbench-webfetch-api']){
    await open(page,'/?'+query,testInfo.project.metadata.language);
    await page.locator('.chart-switch button').last().click();
    await page.locator('.method-selection-actions button').last().click();
    for(const name of ['Firecrawl','Tavily'])await page.locator('.radar-legend label').filter({hasText:name}).first().locator('input').check();
    const plot=page.locator('.quality-comparison');
    await expect(plot.locator('.bar-key > span')).toHaveCount(2);
    await expect(plot.locator('.quality-scale')).toHaveCount(1);
    const positions=await plot.locator('.quality-bar').evaluateAll(bars=>bars.map(el=>{
      const r=el.getBoundingClientRect();
      return [Math.round(r.x),Math.round(r.width)];
    }));
    expect(positions.length).toBeGreaterThan(4);
    expect(new Set(positions.map(pair=>pair.join(','))).size).toBe(1);
    expect(positions[0][1]).toBeGreaterThan(page.viewportSize().width*0.25);
    const [column]=overview({id:'webfetch-api'},'L1').columns;
    const expected=['Firecrawl','Tavily'].map(name=>{
      const method=catalog.methods.find(item=>catalog.productNames[item.productId]===name && column.result.providers.some(p=>item.providerIds.includes(p.id)));
      return publishedVariant(column,method.id).score;
    });
    await expect(plot.locator('section').first().locator('strong')).toHaveText(expected);
  }
});

test('a transient connection reset recovers on the selected results page',async({page})=>{
  let attempts=0;
  await page.route('**/bundles/*/*.json*',route=>
    ++attempts===1 ? route.abort('connectionreset') : route.continue());
  await page.goto('/?track=webfetch&scope=main');
  await expect(page.locator('.wide-table')).toBeVisible();
  await expect(page.locator('.results-controls .layer-control button').filter({hasText:'Main content'})).toHaveAttribute('aria-pressed','true');
  expect(attempts).toBe(2);
});

test('a truncated 200 response recovers without a page reload',async({page})=>{
  await page.route('**/bundles/*/*.json*',route=>
    route.fulfill({status:200,contentType:'application/json',body:'{"release":'}),{times:1});
  await page.goto('/?benchmark=lexbench-web-extract');
  await expect(page.locator('.wide-table tbody tr').first()).toBeVisible();
  expect(await page.evaluate(()=>performance.getEntriesByType('navigation')[0].type)).toBe('navigate');
});

test('a missing result file is not retried',async({page})=>{
  let attempts=0;
  await page.route('**/bundles/*/*.json*',route=>{
    attempts++;
    return route.fulfill({status:404});
  });
  await page.goto('/?track=webextract');
  await expect(page.locator('main').getByRole('alert')).toBeVisible();
  expect(attempts).toBe(1);
});

test('the same sidebar link retries a failed result load',async({page})=>{
  let attempts=0;
  await page.route('**/bundles/*/*.json*',route=>
    ++attempts<=2 ? route.abort('connectionreset') : route.continue());
  await page.goto('/');
  await page.locator('.publication-filters [data-track="webfetch"]').click();
  await page.locator('.publication-filters .example-open').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  const openTrack=async()=>{
    const menu=page.locator('.mobile-menu');
    if(await menu.isVisible())await menu.click();
    await page.locator('.nav-track a').first().click();
  };
  const error=page.locator('main').getByRole('alert');
  const target=await page.locator('.nav-track a').first().getAttribute('href');
  await openTrack();
  await expect(error).toBeVisible();
  expect(attempts).toBe(2);
  expect(new URL(page.url()).search).toBe(new URL(target,page.url()).search);
  await openTrack();
  await expect(page.locator('.wide-table')).toBeVisible();
  await expect(error).toHaveCount(0);
});

test('short tables stay compact on wide screens and long tables keep names in view on phones',async({page},testInfo)=>{
  const mobile=page.viewportSize().width<=390;
  if(!mobile)await page.setViewportSize({width:1920,height:1080});
  const views=mobile ? ['track=browser-use','benchmark=lexbench-webfetch-api']
    : ['track=webfetch-api','benchmark=simpleqa-verified-excerpts'];
  for(const query of views){
    await open(page,'/?'+query,testInfo.project.metadata.language);
    const table=page.locator('.table-scroll');
    const first=table.locator('tbody tr').first();
    if(!mobile){
      const widths=await first.locator('td[data-column]').evaluateAll(cells=>cells.map(cell=>cell.getBoundingClientRect().width));
      expect(widths.length).toBeGreaterThan(0);
      expect(Math.max(...widths)).toBeLessThanOrEqual(query.startsWith('track=')?350:165);
      expect(Math.max(...widths)-Math.min(...widths)).toBeLessThan(2);
      continue;
    }
    const positions=()=>first.locator('.rank-cell, .method-cell, td[data-column]').evaluateAll(cells=>cells.map(cell=>cell.getBoundingClientRect().x));
    const before=await positions();
    await table.evaluate(el=>{el.scrollLeft=el.scrollWidth;});
    const after=await positions();
    expect(after[2]).toBeLessThan(before[2]);
    expect(after[0]).toBeCloseTo(before[0],0);
    expect(after[1]).toBeCloseTo(before[1],0);
  }
});

test('Product links stay on the homepage and Browser Use stays in Webstone',async({page},info)=>{
  await page.addInitScript(lang=>localStorage.setItem('webstone-language',lang),info.project.metadata.language);
  await page.goto('/');
  await expect(page.locator('.overview-about a[href^="https://livestage.lexmount.io/"]')).toHaveAttribute('href',
    info.project.metadata.language==='zh'?'https://livestage.lexmount.io/zh':'https://livestage.lexmount.io/');
  if (await page.locator('.mobile-menu').isVisible()) await page.locator('.mobile-menu').click();
  const nav=page.locator('.grouped-navigation');
  await expect(nav.locator('h2')).toHaveText(['Web Tools','Browsers','Browser Agents']);
  await expect(nav.locator('a[href*="livestage.lexmount.io"]')).toHaveCount(0);
  await nav.locator('.nav-group').last().getByRole('link',{name:/Browser Use/}).click();
  await expect(page.locator('.benchmark-heading h1')).toContainText('Browser Use');
  await expect(page.locator('.benchmark-navigation button')).toHaveCount(7);
});

test('switching tracks only downloads each visited track once',async({page})=>{
  const requests=[];
  page.on('request',request=>{
    const path=new URL(request.url()).pathname;
    if(path.startsWith('/bundles/')||path.startsWith('/results/')||path.startsWith('/benchmarks/'))requests.push(path);
  });
  await page.goto('/?benchmark=lexbench-web-extract');
  await expect(page.locator('tbody tr').first()).toBeVisible();
  for(const id of ['webfetch-api','webextract']){
    const menu=page.locator('.mobile-menu');
    if(await menu.isVisible())await menu.click();
    await page.locator('.nav-track a[href="/?track='+id+'"]').click();
    await expect(page.locator('.benchmark-navigation button').first()).toHaveAttribute('aria-current','page');
    await expect(page.locator('tbody tr').first()).toBeVisible();
    await expect(page.locator('.nav-track a[aria-current]')).toHaveAttribute('href','/?track='+id);
  }
  expect(requests).toEqual(['/bundles/'+release+'/webextract.json','/bundles/'+release+'/webfetch-api.json']);
});

test('reports stay below results and belong to the active view through repeated navigation',async({page},testInfo)=>{
  await open(page,'/?track=webfetch-api',testInfo.project.metadata.language);
  async function inspectReports(id,benchmarkId) {
    const benches=catalog.benchmarks.filter(b=>b.trackId===id);
    const current=benches.find(b=>b.id===benchmarkId);
    if(benchmarkId)expect(current).toBeDefined();
    const eligible=benches.filter(b=>!current||b===current||(current.searchGroup&&current.searchGroup===b.searchGroup));
    const expected=publications
      .filter(([,report])=>(benchmarkId || report.blog) && eligible.some(b=>report.benchmarkIds.includes(b.id)))
      .sort(([,a],[,b])=>Number(!!b.blog)-Number(!!a.blog)||b.publishedAt.localeCompare(a.publishedAt))
      .map(([source])=>source);
    if(!eligible.some(b=>reports.some(r=>r.benchmarks[0].id===b.id))){
      await expect(page.locator(".comparison-empty, .empty-state h2").first()).toBeVisible();
      await expect(page.locator("#reports article, tbody tr")).toHaveCount(0);
      return;
    }
    await expect(page.locator('tbody tr').first()).toBeVisible();
    const seen=[];
    for(const shelf of ["blog","reports"]){
      const section=page.locator("#"+shelf);
      const ids=expected.filter(key=>!!reportMetadata.reports[key].blog===(shelf==="blog"));
      await expect(section).toHaveCount(ids.length?1:0);
      if(!ids.length)continue;
      expect(await section.evaluate(node=>{
        const previous=document.querySelector("#charts")??document.querySelector("table");
        return Boolean(previous.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING);
      })).toBe(true);
      const grid=section.locator(".article-grid");
      const size=await grid.evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(" ").length);
      await expect(grid).toHaveAttribute("data-page-size",String(size));
      const cards=expectedCards(ids);
      const pages=Math.ceil(cards.length/size);
      for(let index=0;index<pages;index++){
        if(pages>1)await expect(section.getByRole("status")).toHaveText(`${index+1} / ${pages}`);
        const links=await grid.locator("a[data-report]").evaluateAll(nodes=>nodes.map(node=>node.dataset.report));
        expect(links).toEqual(cards.slice(index*size,(index+1)*size).flat());
        await expect(grid.locator(".article-row")).toHaveCount(1);
        for(const link of await grid.locator("a[data-report]").all()){
          const key=await link.getAttribute("data-report");
          expect(ids).toContain(key);
          seen.push(key);
          const report=reportMetadata.reports[key];
          const language=testInfo.project.metadata.language;
          await expect(link).toHaveAttribute("href",report.urls[language]??report.urls[report.originalLanguage]);
          await expect(link).toHaveAttribute("hreflang",report.bilingual||report.urls[language]?language:report.originalLanguage);
        }
        const next=section.locator("nav button").last();
        if(index+1<pages)await next.click();
        else if(pages>1)await expect(next).toBeDisabled();
        else await expect(next).toHaveCount(0);
      }
    }
    expect(seen).toEqual(expected);
  }
  for(const track of catalog.tracks.filter(t=>!t.url).concat([{id:'webfetch-api'}])){
    const menu=page.locator('.mobile-menu');
    if(await menu.isVisible())await menu.click();
    await page.locator('.nav-track a[href="/?track='+track.id+'"]').click();
    await expect(page.locator('.nav-track a[aria-current]')).toHaveAttribute('href','/?track='+track.id);
    const tabs=page.locator('.benchmark-navigation button');
    await inspectReports(track.id);
    for(const tab of (await tabs.all()).slice(1)){
      await tab.click();
      const example=page.locator('.benchmark-links .example-open');
      if(await example.count()){
        await example.click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }
      const benchmarkId=new URL(page.url()).searchParams.get('benchmark');
      expect(benchmarkId).toBeTruthy();
      await inspectReports(track.id,benchmarkId);
    }
    await tabs.first().click();
    await inspectReports(track.id);
  }
});

test('Web Tools retrieval identifies execution mode on every row in both views',async({page},testInfo)=>{
  const language=testInfo.project.metadata.language;
  const result=reports.filter(r=>r.benchmarks[0].id==='lexbench-webfetch-api').sort(editionOrder).at(-1).benchmarks[0];
  await open(page,'/?track=webfetch-api',language);
  for(const detail of [false,true]){
    if(detail)await page.locator('.benchmark-navigation button').nth(1).click();
    await expect(page.locator('.method-coverage')).toHaveCount(0);
    if(!detail)expect(await page.locator('.table-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
    for(const provider of result.providers){
      const product=catalog.methods.find(m=>m.providerIds.includes(provider.id)).id;
      const row=page.locator('tbody tr[data-provider="'+(detail?provider.id:product)+'"]');
      const local=language==='zh'?'本地':'Local';
      const mode=provider.mode==='Local'?local:'API';
      const model=provider.name.split(' · ').slice(1).join(' · ');
      if(!detail) await expect(row.locator('.numeric a')).toHaveAttribute('title',provider.name);
      if(model) await expect(row).toContainText(model);
      await expect(row.locator('.provider-label .method-tag')).toHaveText(mode);
    }
  }
});

test('extraction overview distinguishes product extraction from native URL extraction',async({page},testInfo)=>{
  await open(page,'/?track=webextract',testInfo.project.metadata.language);
  for(const [id,benchmark] of [['scrapfly-json','lexbench-web-extract'],['scrapfly-product','lexbench-zyte-product-extraction']]){
    const row=page.locator('tbody tr[data-provider="'+id+'"]');
    await expect(row.locator('td.numeric a')).toHaveCount(1);
    await expect(row.locator('[data-column="benchmark:'+benchmark+'"] a')).toBeVisible();
  }
});

test('overview and benchmark share an aligned details arrow, separate from the project link',async({page},testInfo)=>{
  await open(page,'/?track=webfetch-api',testInfo.project.metadata.language);
  const arrows=[];
  for(const detail of [false,true]){
    if(detail)await page.locator('.benchmark-navigation button').nth(1).click();
    const row=page.locator('tbody tr').first();
    const button=row.locator('.method-open');
    const arrow=button.locator('svg').last();
    await expect(arrow).toBeVisible();
    const bounds=await arrow.boundingBox();
    arrows.push([bounds.x,bounds.width]);
    if(detail)await expect(row.getByRole('link').first()).toHaveAttribute('target','_blank');
    await arrow.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(button).toBeFocused();
    await button.click();
    await page.mouse.click(2,2);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(button).toBeFocused();
  }
  expect(Math.abs(arrows[0][0]-arrows[1][0])).toBeLessThan(2);
  expect(arrows[0][1]).toBe(arrows[1][1]);
});


test('method tags accompany configuration choices, history and chart selectors',async({page},testInfo)=>{
  const language=testInfo.project.metadata.language;
  await open(page,'/?track=webfetch-api',language);
  for(const detail of [false,true]){
    if(detail)await page.locator('.benchmark-navigation button').nth(1).click();
    const local=language==='zh'?'本地':'Local';
    const row=page.locator('tbody tr').filter({hasText:'Firecrawl Local'});
    await expect(row.locator('.method-tag')).toHaveText(local);
    await expect(page.locator('.radar-legend label').filter({hasText:'Firecrawl Local'}).locator('.method-tag')).toHaveText(local);
    await row.locator('.method-open').click();
    await expect(page.getByRole('dialog').locator('li .method-tag').first()).toHaveText(local);
    await page.keyboard.press('Escape');
  }
});

test('a stale track response during a release recovers without mixing editions',async({page},testInfo)=>{
  await page.route('**/bundles/*/webextract.json*',route=>route.fulfill({json:{release:'stale'}}),{times:1});
  await open(page,'/?track=webextract',testInfo.project.metadata.language);
  await expect(page.locator('tbody tr').first()).toBeVisible();
});

test('selecting a timing exposes its raw value and filtering methods preserves other choices',async({page},testInfo)=>{
  const lang=testInfo.project.metadata.language;
  await open(page,'/?benchmark=webarena-verified',lang);
  const menu=page.locator('#charts .metric-selector');
  const tail=page.locator('th[data-column="metric:taskP95"]');
  await expect(tail).toHaveCount(0);
  await menu.locator('summary').click();
  await menu.locator('label').filter({hasText:/P95/i}).first().locator('input').check();
  await expect(tail).toBeVisible();
  await page.keyboard.press('Escape');
  const legend=page.locator('#charts .method-selector');
  const search=legend.locator('input[type=search]');
  const chosen=()=>legend.locator('label:has(input:checked)').allTextContents();
  const before=await chosen();
  await search.fill(' Chromium ');
  await expect(legend.locator('.radar-legend label')).toHaveCount(1);
  await legend.locator('button').last().click();
  await search.fill('');
  expect(await chosen()).toEqual(before.filter(name=>!name.includes('Chromium')));
});

test('overview timings rank independently and removing the sorted axis restores the primary rank',async({page},testInfo)=>{
  await open(page,'/?track=trajectory-replay',testInfo.project.metadata.language);
  const table=page.locator('.track-results');
  const group=table.locator('th[scope=colgroup] a');
  await expect(group).toHaveText(['LexBench Headless Browser','LexBench WebArena Replay']);
  const scroll=page.locator('.table-scroll');
  for(const index of [0,1]){
    await scroll.evaluate((el,i)=>el.scrollLeft=i*el.scrollWidth,index);
    const box=await group.nth(index).boundingBox(),product=await table.locator('thead .method-cell').boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(product.x+product.width-1);
    expect(box.x+box.width).toBeLessThanOrEqual(page.viewportSize().width);
  }
  const timing=table.locator('th[data-column$=":meanTime"]');
  await expect(timing).toHaveCount(1);
  const {columns}=overview({id:'trajectory-replay'},'L1');
  const {providers}=columns.find(column=>column.info.id==='lexbench-headless-372').result;
  const times=providers.map(row=>row.scores.meanTime).filter(numeric);
  const first=table.locator('tbody tr:first-child');
  for(const [order,time] of [['ascending',Math.min(...times)],['descending',Math.max(...times)]]){
    await timing.locator('.sort-button').click();
    await expect(timing).toHaveAttribute('aria-sort',order);
    const ids=providers.filter(row=>row.scores.meanTime===time).map(row=>row.id);
    const methods=catalog.methods.filter(method=>method.providerIds.some(id=>ids.includes(id)));
    expect(methods.map(method=>method.id)).toContain(await first.getAttribute('data-provider'));
    await expect(first.locator('td[data-column$=":meanTime"]')).toContainText((time/1000).toFixed(3)+' s');
    await expect(first.locator('.rank-cell')).toHaveText(String(1+times.filter(value=>value<time).length));
  }
  const menu=page.locator('#charts .metric-selector');
  await menu.locator('summary').click();
  await menu.locator('label').filter({hasText:/Headless Browser · (Mean time|平均耗时)/}).locator('input').uncheck();
  await expect(timing).toHaveCount(0);
  await expect(table.locator('th[data-column]').first()).toHaveAttribute('aria-sort','descending');
});

test('source information stays available without stacking text in score cells',async({page},testInfo)=>{
  await open(page,'/?track=browser-use',testInfo.project.metadata.language);
  const row=page.locator('.track-results tbody tr').filter({hasText:'Lexmount Browser Agent'}).first();
  await expect(row.locator('.numeric .evaluation-source-label')).toHaveCount(0);
  await expect(row.locator('.method-coverage')).toHaveText(/^6\/6 (benchmarks|个评测基准)$/);
  const {columns}=overview({id:'browser-use'},'L1');
  for(const column of columns){
    const source=reportMetadata.evaluations[column.report.id]['lexmount-browser-agent'];
    const button=row.locator(columnSelector(column.id)).getByRole('button',{name:/Evaluation source|评测来源/});
    await button.scrollIntoViewIfNeeded();
    await button.click();
    const panel=page.locator('.info-tooltip[role=dialog]');
    await expect(panel).toContainText(column.info.name);
    await expect(panel).toContainText(source.publisher);
    await expect(panel.locator('a')).toHaveCount(source.links.length);
    for(const [index,link] of source.links.entries())await expect(panel.locator('a').nth(index)).toHaveAttribute('href',link.url);
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
  }
  if(page.viewportSize().width>760)expect((await row.boundingBox()).height).toBeLessThan(70);
  await row.locator('.method-open').click();
  await expect(page.locator('.product-dialog .evaluation-source a').first()).toBeVisible();
});

test('Resources dismisses outside and Escape closes only the innermost menu',async({page},testInfo)=>{
  await open(page,'/?track=webfetch',testInfo.project.metadata.language);
  const nav=page.locator('.mobile-menu');
  if(await nav.isVisible()) await nav.click();
  const summary=page.locator('.sidebar-resources summary'),panel=page.locator('.sidebar-guides');
  await summary.click();
  await expect(panel).toBeVisible();
  await panel.locator('.site-updated').click();
  await expect(panel).toBeVisible();
  await page.locator('.language-control button[aria-pressed=true]').click();
  await expect(panel).toBeHidden();
  await summary.click();
  await panel.locator('a').first().press('Escape');
  await expect(panel).toBeHidden();
  await expect(summary).toBeFocused();
});

test('Web Fetch overview pairs task success with mean time and keeps request success optional',async({page},testInfo)=>{
  const language=testInfo.project.metadata.language;
  await open(page,'/?track=webfetch',language);
  const mean=language==='zh'?'平均耗时':'Mean time',request=language==='zh'?'请求成功率':'Request success';
  const header=page.locator('thead');
  await expect(header).toContainText(mean);
  await expect(header).not.toContainText(request);
  const current=reports.filter(report=>report.benchmarks[0].id==='lexbench-webfetch').sort(editionOrder).at(-1);
  const timed=current.benchmarks[0].providers.filter(provider=>numeric(provider.scores.totalMean));
  expect(timed.length).toBeGreaterThan(0);
  for(const provider of timed){
    const product=catalog.methods.find(method=>method.providerIds.includes(provider.id)).id;
    const row=page.locator('tbody tr[data-provider="'+product+'"]');
    await expect(row).toContainText((provider.scores.totalMean/1000).toFixed(3)+' s');
  }
  await expect(page.locator('.radar-label').filter({hasText:mean})).toHaveCount(1);
  await page.locator('.metric-selector summary').click();
  await page.locator('.metric-selector label').filter({hasText:request}).locator('input').check();
  await expect(header).toContainText(request);
});

test('both Web Fetch benchmark pages link to the paper',async({page},testInfo)=>{
  const language=testInfo.project.metadata.language;
  for(const id of ['lexbench-webfetch','lexbench-webfetch-api']){
    await open(page,'/?benchmark='+id,language);
    const paper=page.locator('.benchmark-links').getByRole('link',{name:language==='zh'?'论文':'Paper',exact:true});
    await expect(paper).toBeVisible();
    await expect(paper).toHaveAttribute('href','https://arxiv.org/abs/2612.28703');
  }
});

test('Fetch modes have separate overview scores and chart choices',async({page},testInfo)=>{
  await open(page,'/?track=webfetch-api',testInfo.project.metadata.language);
  const result=reports.filter(r=>r.benchmarks[0].id==='lexbench-webfetch-api').sort(editionOrder).at(-1).benchmarks[0];
  for(const [mode,id] of [['auto','lexmount-fetch-auto'],['domstable','lexmount-fetch-dom-stable']]){
    const name='Lexmount Fetch ('+mode+')';
    const row=page.locator('tr[data-provider]').filter({hasText:name});
    await expect(row).toHaveCount(1);
    await expect(row.locator('.config-choice')).toHaveCount(0);
    const value=result.providers.find(p=>p.id===id).scores.passRate;
    await expect(row.locator('.numeric a')).toHaveText(value.toFixed(1)+'%');
    await expect(page.locator('.radar-legend label').filter({hasText:name})).toHaveCount(1);
  }
});

test('changing the result edition switches the linked factual question set',async({page},testInfo)=>{
  await open(page,'/?benchmark=simpleqa-verified&version=v3.0.0',testInfo.project.metadata.language);
  const link=page.locator('.benchmark-links a').first();
  for(const [result,version] of [['v3.0.0','v2.0.0'],['v2.0.0','v1.0.0']]){
    await page.locator('#result-version').selectOption(result);
    await expect(link).toContainText(version);
    await expect(link).toHaveAttribute('href','https://huggingface.co/datasets/Lexmount/LexBench-SimpleQA-Verified/tree/'+version);
  }
});

test('homepage community examples link to the work in both languages', async ({page}, info) => {
  const language=info.project.metadata.language;
  await page.addInitScript(language=>localStorage.setItem('webstone-language',language),language);
  await page.goto('/#community');
  const latest=new Map([...reports].sort(editionOrder).map(report=>[report.benchmarks[0].id,report.benchmarks[0]]));
  const measured=new Set([...latest.values()].flatMap(bench=>bench.providers.map(p=>p.id)));
  const methods=catalog.methods.filter(method=>method.providerIds.some(id=>measured.has(id)));
  await expect(page.locator('.overview-stats dd')).toHaveText(['8','20',String(methods.length),String(blogIds.length)]);
  await expect(page.locator('.overview-stats dt').last()).toHaveText(language==='zh'?'博客':'Blogs');
  const examples=page.getByRole('region',{name:language==='zh'?'社区':'Community',exact:true});
  await expect(examples.getByRole('heading',{level:2})).toBeInViewport();
  await expect(examples.getByRole('img')).toHaveCount(0);
  await expect(examples).toContainText(/\d{4}-\d{2}-\d{2}/);
  const items=examples.getByRole('listitem');
  await expect(items).toHaveCount(24);
  await expect(examples).not.toContainText(/TristanIsK|DX39062/);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  const board=examples.getByRole('region',{name:language==='zh'?'分类':'Category'});
  const next=examples.getByRole('button',{name:language==='zh'?'下一分类':'Next category'});
  await next.click();
  await expect.poll(()=>board.evaluate(el=>el.scrollLeft)).toBeGreaterThan(100);
  await board.evaluate(el=>el.scrollTo({left:el.scrollWidth,behavior:'instant'}));
  await expect(next).toBeDisabled();
  await expect(board.getByRole('heading').last()).toBeInViewport();
  const comparison=board.locator('section').filter({hasText:language==='zh'?'评测结果':'Evaluations'});
  await expect(comparison.getByRole('link',{name:/^Webfold (?!GitHub)/})).toBeVisible();
  await expect(examples).toContainText(language==='zh'?'默认读取整页':'full-page reading');
  await expect(examples.getByRole('link',{name:/^Lightpanda (?!GitHub)/})).toHaveAttribute('href','https://github.com/lightpanda-io/browser/pull/5364');
  const filter=examples.getByRole('combobox',{name:language==='zh'?'来源类型':'Source type'});
  await filter.selectOption({label:language==='zh'?'浏览器引擎':'Browser engine'});
  await expect(examples.getByRole('link',{name:/Lightpanda GitHub/})).toHaveAttribute('href','https://github.com/lightpanda-io/browser');
  await expect(examples).toContainText('Diting');
  await expect(examples).toContainText('Webfold');
  await expect(examples.getByRole('link',{name:/^Moli GitHub/})).toHaveAttribute('href','https://github.com/lexmount/moli');
  await expect.poll(()=>board.evaluate(el=>el.scrollLeft)).toBe(0);
  const category=examples.getByRole('combobox',{name:language==='zh'?'分类':'Category'});
  await category.selectOption('Evaluations');
  await expect(examples.getByRole('link',{name:/Clearcote.*570/})).toHaveAttribute('href','https://github.com/lexmount/webstone/issues/570');
  await expect(items).toHaveCount(3);
  await category.selectOption('Product improvements');
  await expect(items).toHaveCount(1);
  await expect(items).toContainText('Lightpanda');
  await filter.selectOption({label:language==='zh'?'新闻媒体':'News outlet'});
  const news=board.locator('section').filter({hasText:language==='zh'?'新闻与博客':'News & blogs'});
  await expect(news.getByRole('link',{name:/^The Primary/})).toHaveAttribute('href','https://theprimary.com/ai-tech/2026-12-28/web-requests-returning-success-codes-often-deliver-empty-pages-to-automated-agents#arthist');
  await expect(news.filter({hasText:'The Primary'})).toContainText('532');
  await expect(examples).toContainText('Data Phoenix');
  await expect(examples).not.toContainText('Webfold');
  await expect(examples).not.toContainText('TinyFish');
  await filter.selectOption('');
  await expect(examples).toContainText('TinyFish');
  await expect(examples.getByRole('link',{name:/All-Crawl-System GitHub/})).toContainText(/★\s*[0-9]/);
  expect(await examples.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await open(page,'/?benchmark=lexbench-webfetch',language);
  await expect(examples).toHaveCount(0);
});

test('Web Extract shows the local client separately from the subagent run', async ({page},testInfo) => {
  const zh=testInfo.project.metadata.language==='zh';
  const language=zh?'zh':'en';
  const local=zh?'本地':'Local';
  const execution=zh?'子代理':'Subagent';
  async function verify(row) {
    await expect(row.locator('.method-tag')).toHaveText([local]);
    await expect(row.locator('.provider-label sub')).toHaveText(execution);
    await expect(row.locator('.provider-label')).not.toHaveAttribute('title',/subagent|子代理/i);
  }
  await open(page,'/?benchmark=lexbench-web-extract&version=v1.1.0',language);
  for(const id of ['codex-subagent-json','codex-moli-web-search','claude-code','claude-code-moli-web-fetch']){
    await verify(page.locator('tr[data-provider="'+id+'"]'));
  }
  await open(page,'/?track=webextract',language);
  for(const id of ['codex-subagent-json','codex-moli-web-search','claude-code','claude-code-moli-web-fetch'])await verify(page.locator('tr[data-provider="'+id+'"]'));
  await open(page,'/?benchmark=lexbench-web-extract&version=v1.0.0',language);
  await expect(page.locator('tr[data-provider="codex-subagent-json"] .method-tag[data-tag="agent"]')).toBeVisible();
  await expect(page.locator('.provider-label sub')).toHaveCount(0);
});

test('Blog keeps source headlines, chronological order and language-specific links',async({page},info)=>{
  const language=info.project.metadata.language;
  await page.addInitScript(lang=>{if(!localStorage.getItem('webstone-language'))localStorage.setItem('webstone-language',lang);},language);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang',language);
  const titles={
    'webextract-rdm':'WebExtract-RDM：可核查的双系统网页结构化抽取框架（技术博客）',
    'lexbench-webfetch-v5.0.0':'请求成功后，智能体得到了什么？',
    'bu-bench-v1-v2.1.0':'Onsight Web：六大基准 1,387 题评测报告',
    'bu-bench-v1-v1.0.0':'Lexmount Browser Agent · 产品能力评测与真实案例白皮书',
    'lexbench-websearch-v1':'Lexmount Web Search 发布：兼顾检索质量、速度与成本',
    'webmainbench-v1':'Moli 以 89.8% 通过率拿下 Web Fetch 第一',
  };
  const seen=[];
  const blog=page.locator('#blog');
  await expect(blog.locator('article').first()).toBeVisible();
  do {
    await expect(blog.locator('.article-date strong')).toHaveCount(0);
    for(const link of await blog.locator('h3 a').all()){
      const id=await link.getAttribute('data-report');
      const report=reportMetadata.reports[id];
      seen.push(id);
      await expect(link).toContainText(language==='zh'?titles[id]??catalog.translations.zh[report.title]??report.title:report.title);
      await expect(link).toHaveAttribute('href',report.urls[language]??report.urls[report.originalLanguage]);
    }
    const next=blog.locator('nav button').last();
    if(!await next.count()||!await next.isEnabled())break;
    await next.click();
  } while(seen.length<blogIds.length);
  expect(seen).toEqual(blogIds);
  expect(seen).toEqual(expect.arrayContaining(Object.keys(titles)));
  await blog.locator('button[data-track="websearch"]').click();
  await blog.locator('button[data-benchmark="lexbench-websearch"]').click();
  const menu=page.locator('.mobile-menu');
  if(await menu.isVisible())await menu.click();
  const other=language==='en'?'zh':'en';
  await page.locator('.language-control button').nth(other==='zh'?1:0).click();
  for(const [section,id] of [['blog','lexbench-websearch-v1'],['reports','lexbench-websearch-v2']]){
    if(section==='reports'){
      await expect(page.locator('#reports')).toHaveCount(0);
      if(await page.locator('.sidebar.is-open').count())await page.keyboard.press('Escape');
      await expect(blog.locator('.article-tags a').first()).toBeVisible();
      await blog.locator('.article-tags a[href="/?benchmark=lexbench-websearch"]').click();
      await expect(page.locator('#reports article').first()).toBeVisible();
    }
    const shelf=page.locator('#'+section);
    const link=shelf.locator('h3 a[data-report="'+id+'"]');
    for(let index=0;index<publications.length && !await link.count();index++){
      const next=shelf.locator('nav button').last();
      if(!await next.count()||!await next.isEnabled())break;
      await next.click();
    }
    await expect(link).toHaveAttribute('href',reportMetadata.reports[id].urls[other]);
    await expect(link).toContainText(other==='zh'?/[一-鿿]/:reportMetadata.reports[id].title);
  }
});

test('method reports stay with the current provider and result version',async({page},info)=>{
  await open(page,'/?benchmark=lexbench-web-extract',info.project.metadata.language);
  const inspect=async(id,expected)=>{
    await page.locator(`tr[data-provider="${id}"] .method-open`).click();
    const links=page.getByRole('dialog').locator('.method-reports a');
    await expect(links).toHaveCount(expected?1:0);
    if(expected)await expect(links).toHaveAttribute('href',expected);
    await page.keyboard.press('Escape');
  };
  await inspect('claude-code','https://github.com/lexmount/lexmount-examples/pull/15#measurement-report');
  await inspect('oxylabs-json',null);
  await page.locator('#result-version').selectOption('v1.0.0');
  await inspect('codex-subagent-json',null);
  await open(page,'/?benchmark=lexbench-webfetch-api',info.project.metadata.language);
  await inspect('moli-fetch',null);
});

test('keyboard focus stays on the track and benchmark filters after selection',async({page})=>{
  await page.goto('/');
  const filters=page.locator('.publication-filters');
  for(const selector of ['[data-track="webfetch"]','[data-benchmark="webmainbench"]','[data-track="websearch"]']){
    const button=filters.locator(selector);
    await button.press('Enter');
    await expect(button).toHaveAttribute('aria-pressed','true');
    await expect(button).toBeFocused();
  }
});


test('company introduction sits above four responsive product links', async ({page},info)=>{
  const language=info.project.metadata.language;
  await page.addInitScript(lang=>localStorage.setItem('webstone-language',lang),language);
  await page.goto('/');
  await expect(page.locator("html")).toHaveAttribute("lang",language);
  const items=page.locator('.overview-about a');
  const brand=page.locator('.overview-about h2 a');
  await expect(brand).toHaveCount(1);
  const intro=page.locator('.overview-about p');
  await expect(intro).toHaveText(language==='zh'?/基础设施.*智能体.*浏览器.*更快.*更准.*Token.*更少/:/Agent infrastructure.*agents.*browsers.*faster.*accurately.*fewer tokens/);
  await expect(brand.locator('img')).toHaveCount(0);
  await expect(items).toHaveCount(5);
  await expect(page.locator('.overview-about nav a b')).toHaveText(['Lexmount Browser','Moli','Yours','LiveStage']);
  await expect(page.locator('.overview-about nav a img')).toHaveCount(4);
  await expect.poll(()=>items.locator('img').evaluateAll(images=>images.every(img=>img.naturalWidth>0))).toBe(true);
  await expect(brand).toHaveAttribute('href','https://lexmount.com/');
  await expect(items.filter({hasText:'Yours'})).toHaveAttribute('href','https://yours.lexmount.com/artifact-site');
  for(const width of [320,390,640,768,1024,1280,1536,1680,1920]){
    await page.setViewportSize({width,height:920});
    await expect(brand.locator('b')).toHaveText(language==='zh'?'关于 Lexmount':'About Lexmount');
    const sizes=await items.locator('img').evaluateAll(images=>images.flatMap(img=>[img.offsetWidth,img.offsetHeight]));
    expect(new Set(sizes).size,'matching square logos at '+width).toBe(1);
    const products=await page.locator('.overview-about nav a').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().top));
    const title=await brand.boundingBox();
    const copy=await intro.boundingBox();
    expect(copy.y).toBeGreaterThanOrEqual(title.y+title.height);
    if(width>=1280)expect(copy.height).toBeLessThanOrEqual(await intro.evaluate(el=>parseFloat(getComputedStyle(el).lineHeight)+1));
    expect(Math.min(...products)).toBeGreaterThan(copy.y+copy.height);
    const rows=new Set(products).size;
    if(width>=1536)expect(rows).toBe(1);
    else if(width<=768)expect(rows).toBe(4);
    else expect(rows).toBe(2);
    const text=await items.allInnerTexts();
    expect(text[1]).toMatch(/cloud|云端/i);
    expect(text[3]).toMatch(/share|分享/i);
    expect(text[2]).toMatch(/(speed|fast).*(precision|precise).*(memory|RAM)|快.*准.*(内存)/i);
    const slogan=language==='zh' ? '让电脑操作智能体在实时交互任务中同台竞技。' : 'A stage to compare computer-use agents on real-time interactive tasks.';
    await expect(items.filter({hasText:'LiveStage'}).locator('span:visible')).toHaveText(slogan);
    const broken=await page.locator(".overview-about nav a").evaluateAll(nodes=>nodes.filter(node=>{
      const range=document.createRange();
      const copy=[...node.querySelectorAll('span')].find(el=>el.getClientRects().length);
      if(!copy)return true;
      range.setStartBefore(node.querySelector('b'));
      range.setEndAfter(copy);
      const rect=range.getBoundingClientRect();
      const bounds=node.closest('nav').getBoundingClientRect();
      return copy.getBoundingClientRect().top < node.querySelector('b').getBoundingClientRect().bottom ||
        node.scrollWidth>node.clientWidth+1 || node.scrollHeight>node.clientHeight+1 ||
        rect.right>bounds.right+1 || rect.right>innerWidth || rect.width===0;
    }).map(node=>node.textContent));
    expect(broken,'viewport '+width).toEqual([]);
  }
});
