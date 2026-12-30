import {test,expect} from '@playwright/test';

test('both agent prompts surface optional recording and the submission refresh step',async({page},info)=>{
  const zh=info.project.metadata.language==='zh';
  await page.route(/umami\.is/,r=>r.abort());
  await page.addInitScript(()=>{
    window.copies=[];
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copies.push(text)}});
  });
  await page.addInitScript(lang=>localStorage.setItem('webstone-language',lang),info.project.metadata.language);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang',info.project.metadata.language);
  for(const id of ['run-evaluation','submit-results']){
    await page.locator('#'+id+' .prompt-panel button').click();
    await expect(page.locator('#'+id+' [role="status"]')).not.toBeEmpty();
  }
  const [plan,submit]=await page.evaluate(()=>window.copies);
  expect(plan).toContain('example.taskId');
  expect(plan).toMatch(zh?/录屏可选/:/optional/);
  expect(submit).toContain('npm run demos');
  expect(submit).toMatch(zh?/更新成绩/:/each result update/);
  expect(submit).toMatch(zh?/没有录屏也能提交/:/optional/);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
