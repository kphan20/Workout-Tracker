const assert=require('node:assert/strict');

module.exports=async function testReorder(browser,url,snapshot,waitForSave){
 const context=await browser.newContext({viewport:{width:320,height:760},hasTouch:true});
 try{
  const page=await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('dialog',dialog=>dialog.accept());
  const action=async (name,scope=page)=>{
   await scope.locator('[data-action="'+name+'"]').first().tap();
   await waitForSave(page);
  };
  const cards=page.locator('[data-exercise-index]');
  const names=()=>cards.locator('h3').allTextContents();
  const add=async(id,result)=>{
   await action('add');
   await page.locator('[data-action=pick][data-i="'+id+'"]').tap();
   await cards.last().locator('[data-field=result]').fill(result);
  };
  await page.goto(url);
  await action('plan');
  await add('builtin-001','8');
  assert.equal(await page.locator('.order').count(),0);
  await cards.first().locator('summary').click();
  await page.locator('[data-field=notes]').fill('Pause at chest');
  await action('addSet');
  await add('builtin-003','6');
  await add('builtin-024','45');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert(await cards.first().getByRole('button',{name:'Move Bench Press up'}).isDisabled());
  assert(await cards.last().getByRole('button',{name:'Move Plank down'}).isDisabled());
  const [bench,incline,plank]=(await snapshot(page)).active.items;
  await action('down',cards.first());
  assert.deepEqual(await names(),['Incline Dumbbell Press','Bench Press','Plank']);
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'Move Bench Press down');
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await cards.first().waitFor();
  assert.deepEqual((await snapshot(page)).active.items,[incline,bench,plank]);
  await action('finish');
  await action('runPlan');
  await action('up',cards.last());
  const running=await snapshot(page);
  assert.deepEqual(running.active.items,[incline,plank,bench]);
  assert.deepEqual(running.plans[0].items,[incline,bench,plank]);
  await action('finish');
  await page.locator('main summary').first().tap();
  await action('edit');
  await action('up',cards.nth(1));
  await action('discard');
  assert.deepEqual((await snapshot(page)).history[0].items,[incline,plank,bench]);
  await page.locator('main summary').first().tap();
  await action('edit');
  await action('up',cards.nth(1));
  await action('finish');
  const history=(await snapshot(page)).history;
  assert.equal(history[0].id,running.active.id);
  assert.deepEqual(history[0].items,[plank,incline,bench]);
  await page.locator('nav a[href="#workout"]').tap();
  await action('past');
  await add('builtin-001','5');
  await add('builtin-001','9');
  await action('down',cards.first());
  assert.deepEqual((await snapshot(page)).active.items.map(i=>i.sets[0].result),['9','5']);
  console.log('Touch reordering, offline recovery, plan isolation, history cancel/save and duplicate exercises passed');
 }finally{await context.close();}
};
