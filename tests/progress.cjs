const assert=require('node:assert/strict');
const {blank}=require('../exercise-store.js');

module.exports=async function testProgress(browser,url){
 const context=await browser.newContext({timezoneId:'America/New_York',viewport:{width:320,height:750},hasTouch:true});
 try{
  const page=await context.newPage();
  page.setDefaultTimeout(6000);
  // March 31 locally. Exercise month-end clamping, local midnight and the DST transition.
  await page.clock.setFixedTime(new Date('2025-04-01T02:00:00Z'));
  const data=structuredClone(require('./fixtures/repbook-v2.json'));
  const custom=data.custom[0];
  Object.assign(custom,{name:'Custom press',archived:true,primaryMuscles:['triceps'],secondaryMuscles:['chest']});
  const item=(exerciseId,result,weight='')=>({exerciseId,sets:[{...blank(),result:String(result),weight,notes:'Set '+result}]});
  const bench='builtin-001';
  const dates=['2025-03-31T21:00-04:00','2025-03-25T00:00-04:00','2025-03-24T23:59-04:00',
   '2025-02-28T00:00-05:00','2025-02-27T23:59-05:00','2025-01-01T00:00-05:00',
   '2024-12-31T23:59-05:00','2024-03-31T00:00-04:00','2024-03-30T23:59-04:00'];
  data.history=dates.map((stamp,i)=>{
   const start=Date.parse(stamp);
   return {name:'Session '+i,start,end:start+30000,unit:'kg',items:[item(bench,i+5,String(i+20))]};
  });
  data.history[0].items.push(item(bench,4,'18'),item(custom.id,12),item(custom.id,10),item('builtin-024',30));
  data.history[8].items.push(item('builtin-011',9));
  data.edit=null;
  await page.addInitScript(raw=>localStorage.setItem('repbook:v2:'+location.pathname,raw),JSON.stringify(data));
  await page.goto(url+'#progress');
  await page.selectOption('#exercise',bench);
  for(const [period,count] of [['all',9],['year',8],['ytd',6],['month',4],['week',2]]){
   await page.selectOption('#period',period);
   assert.equal(await page.locator('.chart circle').count(),count);
   assert.equal(await page.locator('main details').count(),count);
   assert.equal(await page.innerText('.exercise-chart h2'),(period==='all'?'Personal best':'Best in range')+' · '+(count+4)+' reps');
  }
  await page.selectOption('#metric','weight');
  assert.equal(await page.innerText('.exercise-chart h2'),'Best in range · 21 kg');
  await page.selectOption('#exercise','builtin-011');
  assert.match(await page.innerText('main'),/No workouts for this exercise/);
  await page.locator('[data-i=muscle]').tap();
  await page.selectOption('#muscle','chest');
  const stats=()=>page.locator('.muscle-stats b').allTextContents();
  assert.deepEqual(await stats(),['2','3','2']);
  assert.equal(await page.locator('main details').count(),2);
  assert.equal(await page.locator('.muscle-row').count(),2);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.locator('main summary').first().tap();
  const opened=await page.innerText('main details[open]');
  assert.match(opened,/Set 12/);
  assert.doesNotMatch(opened,/Plank/);
  await page.selectOption('#period','month');
  assert.deepEqual(await stats(),['4','5','2']);
  await page.selectOption('#muscle','quads');
  assert.match(await page.innerText('main'),/No matching sets/);
  await page.selectOption('#muscle','abs');
  await page.locator('.muscle-row').first().tap();
  assert.equal(await page.inputValue('#period'),'month');
  assert.equal(await page.inputValue('#exercise'),'builtin-024');
  assert.equal(await page.inputValue('#metric'),'result');
  assert.equal(await page.innerText('.exercise-chart h2'),'Best in range · 30 sec');
  console.log('Muscle history, primary and secondary sets, duplicate entries, date boundaries, filtered bests and empty views passed');
 }finally{await context.close();}
};
