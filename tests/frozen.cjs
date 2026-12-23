const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');

async function testFrozen(browser,url){
 for(const version of [1,2]){
  const context=await browser.newContext();
  try{
   const page=await context.newPage();
   page.setDefaultTimeout(15000);
   const key='repbook:v'+version+':'+new URL(url).pathname;
   const raw=readFileSync(join(__dirname,'fixtures','repbook-v'+version+'.json'),'utf8');
   await page.addInitScript(({key,raw})=>{
    if(localStorage.getItem(key)===null)localStorage.setItem(key,raw);
   },{key,raw});
   await page.goto(url);
   const snapshot=async()=>{
    await page.locator('main h1').waitFor();
    return page.evaluate(async key=>{
     if(!window.createRepbookStorage)throw Error('Expected the IndexedDB release');
     const data=await createRepbookStorage().load(()=>{throw Error('Missing migrated data');});
     return {data,original:localStorage.getItem(key)};
    },key);
   };
   const saved=await snapshot();
   assert.equal(saved.original,raw);
   const before=JSON.parse(raw),after=saved.data;
   assert.equal(after.version,3);
   assert.equal(after.unit,before.unit);
   assert.equal(after.history.length,1);
   assert.equal(after.history[0].items[0].exerciseId,after.custom[0].id);
   assert.deepEqual(after.history[0].items.map(i=>i.sets),before.history[0].items.map(i=>i.sets));
   if(version===1){
    assert.equal(after.custom[1].archived,true);
    assert.equal(after.history[0].items[1].exerciseId,after.custom[1].id);
   }else{
    assert.deepEqual(after.custom,before.custom);
    assert.equal(after.active.planId,after.plans[0].id);
    assert.equal(after.edit.workoutId,after.history[0].id);
    assert.equal(after.edit.draft.name,before.edit.draft.name);
    assert.deepEqual(after.plans[0].items,before.plans[0].items);
   }
   await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
   await context.setOffline(true);
   await page.reload();
   assert.deepEqual(await snapshot(),saved);
   console.log('Frozen v'+version+' migration and offline reload passed at '+url);
  }finally{await context.close();}
 }
}
module.exports=testFrozen;
if(require.main===module){
 (async()=>{
  const browser=await require('playwright').chromium.launch({channel:'chrome'});
  try{await testFrozen(browser,process.argv[2]);}
  finally{await browser.close();}
 })().catch(error=>{console.error(error);process.exitCode=1;});
}
