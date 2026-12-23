const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {blank}=require('../exercise-store.js');

function fixture(){
 const custom=[
  {id:randomUUID(),name:'Tempo Çurl',archived:false,time:false},
  {id:randomUUID(),name:'Paused hold',archived:true,time:true}
 ];
 const history=Array.from({length:120},(_,i)=>{
  const start=Date.UTC(2025,10,1)-Math.floor(i/2)*86400000;
  const items=['builtin-001',custom[1].id,custom[0].id].map((exerciseId,j)=>({
   exerciseId,sets:Array.from({length:4},(_,k)=>({
    ...blank(),weight:j===1?'':'22.5',result:j===1?'15.5':String(k+5),
    negative:'2',positive:'1',hold:'0.5',rest:'60',rir:'1',open:k===2,
    notes:'🏋️ Session '+i+'\n'+j+' set '+k
   }))
  }));
  return {start,end:start+130001,name:'Workout '+i,unit:i%2?'lb':'kg',items};
 });
 const plans=history.slice(0,2).map((w,i)=>({...w,mode:'plan',day:'2099-02-01',name:'Plan '+i}));
 const active=structuredClone(history[1]);
 active.source=1;
 active.items[0].sets.push(blank());
 const edit={index:7,draft:{...history[7],mode:'past',day:'2025-01-01',duration:'19',name:'Pending changes'}};
 return {version:2,unit:'kg',custom,history,plans,active,edit};
}

function checkMigration(data,before){
 const sessions=[...data.history,...data.plans,data.active];
 assert.equal(new Set(sessions.map(w=>w.id)).size,sessions.length);
 assert.equal(data.version,3);
 assert.equal(data.active.planId,data.plans[1].id);
 assert.equal(data.edit.workoutId,data.history[7].id);
 assert.equal(data.edit.draft.id,data.edit.workoutId);
 // Reverse only the documented schema changes and compare every original field.
 const copy=structuredClone(data);
 copy.version=2;
 copy.active.source=copy.plans.findIndex(w=>w.id===copy.active.planId);
 delete copy.active.planId;
 copy.edit.index=copy.history.findIndex(w=>w.id===copy.edit.workoutId);
 delete copy.edit.workoutId;
 for(const w of [...copy.history,...copy.plans,copy.active,copy.edit.draft])delete w.id;
 assert.deepEqual(copy,before);
}

async function testPortable(page,before){
 const frozen=[1,2].map(v=>require('./fixtures/repbook-v'+v+'.json'));
 for(const backend of ['local','memory','indexedDB']){
  for(const [i,source] of [...frozen,before].entries()){
   const result=await page.evaluate(async({backend,i,source})=>{
    const name='portable-'+backend+i;
    const database=PWA.storage[backend](name,repbookSchema);
    const legacy=PWA.storage.local();
    const create=()=>repbookDatabase({name,database,legacy});
    const app=create();
    const raw=JSON.stringify(source);
    await legacy.set(name,raw);
    const data=await app.load(()=>legacy.get(name));
    const reopened=create();
    const reloaded=await reopened.load(()=>{throw Error('Unexpected second migration');});
    const edited=structuredClone(data);
    edited.history[0].items[0].sets[0].notes='Changed after migration';
    await app.save(edited);
    let conflict=false;
    try{await reopened.save(reloaded);}
    catch(error){conflict=error.message.includes('Another window');}
    const saved=await create().load();
    const matches=await database.getAllByIndex('workouts','exerciseIds',data.custom[0].id);
    return {data,reloaded,conflict,original:await legacy.get(name),matches:matches.length,
     note:saved.history[0].items[0].sets[0].notes};
   },{backend,i,source});
   assert.deepEqual(result.reloaded,result.data);
   assert.deepEqual(JSON.parse(result.original),source);
   assert.equal(result.conflict,true);
   assert.equal(result.matches,source.history.length);
   assert.equal(result.note,'Changed after migration');
   if(i===2)checkMigration(result.data,source);
   else if(i===1){
    assert.deepEqual(result.data.custom,source.custom);
    assert.equal(result.data.active.planId,result.data.plans[0].id);
    assert.equal(result.data.edit.workoutId,result.data.history[0].id);
   }else{
    assert.equal(result.data.custom[1].archived,true);
    assert.deepEqual(result.data.history[0].items.map(item=>item.sets),source.history[0].items.map(item=>item.sets));
   }
  }
  console.log(backend+' passed frozen v1/v2 and large migration, indexed lookup, saving and stale writes');
 }
}

module.exports=async function testDatabase(browser,url,snapshot){
 const context=await browser.newContext();
 const page=await context.newPage();
 page.setDefaultTimeout(15000);
 const before=fixture();
 const old={version:1,unit:'lb',custom:[],history:[],active:null};
 const v1=JSON.stringify(old),v2=JSON.stringify(before);
 await context.addInitScript(({v1,v2})=>{
  if(localStorage.getItem('repbook:v1:'+location.pathname)===null){
   localStorage.setItem('repbook:v1:'+location.pathname,v1);
   localStorage.setItem('repbook:v2:'+location.pathname,v2);
  }
  window.writes=[];
  const put=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(row,...args){
   writes.push(this.name);
   if(this.name==='meta'&&sessionStorage.abortRestore==='yes'){
    delete sessionStorage.abortRestore;
    throw new DOMException('Restore interrupted','QuotaExceededError');
   }
   if(this.name==='workouts'&&sessionStorage.damage==='yes'){
    row=structuredClone(row);
    row.value.items[0].sets[0].notes='corrupted';
   }
   return put.call(this,row,...args);
  };
 },{v1,v2});
 // First exercise verification rollback, then simultaneous migration.
 await page.addInitScript(()=>{
  if(!sessionStorage.damage)sessionStorage.damage='yes';
 });
 await page.goto(url);
 await page.locator('[data-action=recover]').waitFor();
 await page.evaluate(()=>sessionStorage.damage='no');
 const peer=await context.newPage();
 await Promise.all([page.reload(),peer.goto(url)]);
 await Promise.all([page,peer].map(p=>p.locator('#name').waitFor()));
 const data=await snapshot(page);
 checkMigration(data,before);
 assert.deepEqual(await snapshot(peer),data);
 await peer.close();
 const originals=()=>page.evaluate(()=>['v1','v2'].map(v=>localStorage.getItem('repbook:'+v+':'+location.pathname)));
 assert.deepEqual(await originals(),[v1,v2]);
 const indexInfo=await page.evaluate(async id=>{
  const db=await new Promise(resolve=>{
   const request=indexedDB.open('repbook:'+location.pathname);
   request.onsuccess=()=>resolve(request.result);
  });
  const names=Array.from(db.objectStoreNames);
  const tx=db.transaction(names);
  const unique=tx.objectStore('exercises').index('normalizedName').unique;
  const index=tx.objectStore('workouts').index('exerciseIds');
  const count=await new Promise(resolve=>{
   const request=index.count(id);
   request.onsuccess=()=>resolve(request.result);
  });
  db.close();
  return {names,unique,count};
 },data.custom[0].id);
 assert.deepEqual(indexInfo,{names:['drafts','exercises','meta','plans','workouts'],unique:true,count:120});

 await page.evaluate(()=>{writes.length=0;});
 await page.fill('#name','Changed offline');
 await page.waitForFunction(()=>writes.includes('meta'));
 assert.deepEqual(await page.evaluate(()=>writes),['drafts','meta']);
 await page.evaluate(()=>navigator.serviceWorker.ready);
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await context.setOffline(true);
 await page.reload();
 assert.equal(await page.inputValue('#name'),'Changed offline');
 data.active.name='Changed offline';
 assert.deepEqual(await snapshot(page),data);
 await context.setOffline(false);
 // An outdated client must not overwrite newer records.
 const rejected=await page.evaluate(async()=>{
  const stale=createRepbookStorage();
  const copy=await stale.load();
  await repbookStorage.save(structuredClone(copy));
  copy.history=[];
  copy.edit=null;
  try{await stale.save(copy);return false;}
  catch(error){return error.message.includes('Another window');}
 });
 assert.equal(rejected,true);
 assert.deepEqual(await snapshot(page),data);
 const alerts=[];
 page.on('dialog',dialog=>{
  if(dialog.type()==='alert')alerts.push(dialog.message());
  return dialog.accept();
 });
 await page.click('[data-action=settings]');
 const restore=async raw=>{
  await page.setInputFiles('#restore',{name:'backup.json',mimeType:'application/json',buffer:Buffer.from(raw)});
  await page.locator('dialog').waitFor({state:'hidden'});
 };
 await page.evaluate(()=>sessionStorage.abortRestore='yes');
 await page.setInputFiles('#restore',{name:'interrupted.json',mimeType:'application/json',buffer:Buffer.from(v1)});
 await page.waitForFunction(()=>!sessionStorage.abortRestore&&!document.querySelector('dialog').inert);
 assert.match(alerts.pop(),/Restore interrupted/);
 assert.deepEqual(await snapshot(page),data);
 await restore(v1);
 await page.reload();
 await page.locator('[data-action=library]').waitFor();
 assert.deepEqual(await snapshot(page),{...old,plans:[],version:3});
 await page.click('[data-action=settings]');
 await restore(v2);
 checkMigration(await snapshot(page),before);
 assert.deepEqual(await originals(),[v1,v2]);
 assert.deepEqual(alerts,[]);
 await testPortable(page,before);
 await context.close();
 const invalid=await browser.newPage();
 await invalid.addInitScript(raw=>{
  localStorage.setItem('repbook:v1:'+location.pathname,raw);
  localStorage.setItem('repbook:v2:'+location.pathname,'{truncated');
 },v1);
 await invalid.goto(url);
 await invalid.locator('[data-action=recover]').waitFor();
 assert.equal(await invalid.evaluate(()=>localStorage.getItem('repbook:v2:'+location.pathname)),'{truncated');
 await invalid.close();
 console.log('Verified rollback, concurrent migration, 1440 historical sets, indexes, draft-only writes, offline reload, stale writes and v1/v2 restores');
};
