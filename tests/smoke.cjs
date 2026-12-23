const live=process.argv.includes('--live');
let version=0, custom=false;
const server=live?null:require('node:http').createServer((req,res)=>{
 const file=req.url.slice(1)||'index.html';
 if(!/^(?:framework\/)?[\w.-]+\.(js|css|png|html|webmanifest|svg)$/.test(file)||!require('fs').existsSync(file)){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type',({'js':'text/javascript','css':'text/css','html':'text/html','svg':'image/svg+xml','png':'image/png','webmanifest':'application/manifest+json'})[file.split('.').pop()]||'text/plain');
 if(custom&&file==='pwa.config.js')return res.end(`
   const backend=PWA.storage.indexedDB('custom');
   window.repbookStorage={
     get:key=>backend.get(key),
     async set(key,value){
       if(value.includes('Slow write'))await new Promise(done=>setTimeout(done,100));
       await backend.set(key,value);
     },
     remove:key=>backend.remove(key)
   };
   PWA.install();
 `);
 if(custom&&file==='sw.js')return res.end(`
   importScripts('./pwa-release.js','./framework/pwa-worker.js');
   PWAWorker.initialize({...self.PWA_RELEASE, strategy:'network-first',
     handleFetch(request,fallback){
       return request.url.endsWith('/probe')?new Response('custom worker'):fallback();
     }
   });
 `);
 const data=require('fs').readFileSync(file);
 res.end(file==='pwa-release.js'&&version?data.toString().replace(/"version": "[a-f0-9]+"/, '"version": "test-update"'):data);
}).listen(0,'127.0.0.1');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
async function waitForSave(page){
 await page.locator('main[aria-busy=true]').waitFor({state:'detached'});
}
async function snapshot(page){
 await waitForSave(page);
 return page.evaluate(async()=>{
  const storage=createRepbookStorage();
  return storage.load(()=>{throw Error('Expected existing database');});
 });
}
async function testMigration(browser,url){
 const original=require('node:fs').readFileSync(require.resolve('./fixtures/repbook-v1.json'),'utf8');
 const context=await browser.newContext();
 const page=await context.newPage();
 await page.addInitScript(raw=>{
  const key='repbook:v1:'+location.pathname;
  if(!localStorage.getItem(key))localStorage.setItem(key,raw);
  const put=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(...args){
   if(this.name==='workouts'&&!sessionStorage.allowWrite)throw new DOMException('Simulated quota error','QuotaExceededError');
   return put.apply(this,args);
  };
 },original);
 await page.goto(url);
 await page.locator('[data-action=recover]').waitFor();
 assert.equal(await page.evaluate(()=>localStorage.getItem('repbook:v1:'+location.pathname)),original);
 assert.equal(await page.evaluate(()=>localStorage.getItem('repbook:v2:'+location.pathname)),null);
 await page.evaluate(()=>sessionStorage.allowWrite='yes');
 await page.reload();
 await page.locator('[data-action=library]').waitFor();
 const saved=()=>snapshot(page);
 const data=await saved();
 assert.equal(data.history[0].items[0].sets[0].notes,'Keep me');
 assert.equal(data.custom[1].archived,true);
 await page.reload();
 await page.click('[data-action=settings]');
 const backup=page.waitForEvent('download');
 await page.click('[data-action=legacy]');
 assert.equal(require('fs').readFileSync(await (await backup).path(),'utf8'),original);
 const rejected=page.waitForEvent('dialog');
 const bad={...data,custom:[...data.custom,data.custom[0]]};
 const upload=page.setInputFiles('#restore',{name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bad))});
 const warning=await rejected;
 assert.equal(warning.type(),'alert');
 await warning.accept();await upload;
 assert.deepEqual(await saved(),data);
 assert.equal(await page.evaluate(()=>localStorage.getItem('repbook:v1:'+location.pathname)),original);
 await context.close();
 console.log('Migration, failed storage, pre-migration backup and rejected restore passed');
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
 const url=live?'https://kphan20.github.io/Workout-Tracker/':'http://127.0.0.1:'+server.address().port+'/';
 if(live){
  const page=await browser.newPage();
  const response=await page.goto(url+'pwa-release.js');
  assert(response.ok(),'Could not fetch the published release');
  const version=(await response.text()).match(/"version":\s*"([a-f0-9]+)"/)?.[1];
  assert(version,'Missing release version');
  console.log('Testing published Repbook',url,version);
  await page.close();
 }
 await testMigration(browser,url);
 await require('./frozen.cjs')(browser,url);
 await require('./database.cjs')(browser,url,snapshot);
 await require('./reorder.cjs')(browser,url,snapshot,waitForSave);
 if(live)return;
 await require('./progress.cjs')(browser,url);
 const evening=await browser.newContext({timezoneId:'America/New_York'});
 const local=await evening.newPage();
 await local.clock.setFixedTime(new Date('2027-01-01T02:00:00Z'));
 await local.goto(url);
 await local.click('[data-action=plan]');
 assert.equal(await local.inputValue('#day'),'2026-12-31');
 assert.equal(await local.getAttribute('#day','min'),'2026-12-31');
 await local.click('[data-action=settings]');
 const backup=local.waitForEvent('download');
 await local.click('[data-action=export]');
 assert.equal((await backup).suggestedFilename(),'repbook-2026-12-31.json');
 await evening.close();
 console.log('Local date for planning and backup filenames passed across UTC midnight');
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const p=await context.newPage();
 p.setDefaultTimeout(10000);
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('dialog',d=>d.accept());
 const click=async s=>{
  await p.locator(s).first().click();
  await waitForSave(p);
 };
 const act=s=>click('[data-action="'+s+'"]');
 const fill=(k,v)=>p.locator('[data-field="'+k+'"]').last().fill(v);
 await p.goto(url);
 await p.evaluate(()=>navigator.serviceWorker.ready);
 await p.evaluate(async()=>{
  if(PWA.storageKey('repbook:v1')!=='repbook:v1:/')throw Error('Legacy key changed');
  for(const adapter of [PWA.storage.memory(),PWA.storage.indexedDB('test'),PWA.storage.local()]){
   await adapter.set('probe','ok');
   if(await adapter.get('probe')!=='ok')throw Error('Read failed');
   await adapter.remove('probe');
   if(await adapter.get('probe')!==null)throw Error('Remove failed');
  }
 });
 
 for(const width of [320,375,430,720,768,1024]){await p.setViewportSize({width,height:820});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
 await p.setViewportSize({width:1360,height:940});
 await p.setViewportSize({width:390,height:844});
 if(process.env.PREVIEW)await p.screenshot({path:'preview.png'});
 await act('plan');
 await p.fill('#day','2099-10-10');
 await p.fill('#name','Weekend training');
 await act('add');await act('pick');
 assert.equal(await p.locator('.previous').count(),0);
 for(const k of ['negative','positive','hold'])assert.equal(await p.inputValue('[data-field='+k+']'),'0');
 await act('finish');await p.locator('[data-action=runPlan]').waitFor();await p.reload();
 const planId=(await snapshot(p)).plans[0].id;
 await click('a[href="#progress"]');await p.getByText(/Finish a workout/).waitFor();
 await click('a[href="#workout"]');await click('summary');await act('editPlan');
 await fill('result','9');await act('finish');
 assert.equal((await snapshot(p)).plans[0].id,planId);
 await act('runPlan');await fill('result','10');await act('discard');
 await act('runPlan');assert.equal(await p.inputValue('[data-field=result]'),'9');
 const run=(await snapshot(p)).active;
 assert.equal(run.planId,planId);
 assert.notEqual(run.id,planId);
 await act('finish');await click('a[href="#workout"]');
 const completed=await snapshot(p);
 assert.equal(completed.history[0].id,run.id);
 assert.equal(completed.plans.length,0);
 assert.equal(await p.locator('[data-action=runPlan]').count(),0);
 await act('past');await p.fill('#name','Earlier session');await p.fill('#day','2099-01-01');
 await act('add');await act('pick');await fill('result','7');
 await act('finish');assert(await p.locator('#day:invalid').count());
 await p.fill('#day','2020-02-20');await p.fill('#duration','42');await waitForSave(p);await p.reload();
 assert.equal(await p.locator('.previous').count(),0);
 await act('finish');await p.getByText('Feb 20, 2020 · 42 min').waitFor();
 assert.deepEqual(await p.locator('main h2').allTextContents(),['Weekend training','Earlier session']);
 await click('a[href="#progress"]');await p.getByText(/Personal best · 9/).waitFor();
 await click('a[href="#workout"]');
 console.log('Plan, tempo defaults, cancellation, past logging and ordering passed');
 await act('start');await act('add');await act('pick');
 await click('.previous summary');
 assert.match(await p.innerText('.previous'),/Weekend training/);
 assert.match(await p.innerText('.previous'),/9 reps/);
 assert.equal(await p.inputValue('[data-field=result]'),'');
 await act('finish');assert(await p.locator('input:invalid').count());
 await fill('result','8');await fill('weight','55.5');await fill('rir','2');await click('[data-set] summary');
 for(const k of ['negative','positive','hold','rest'])await fill(k,'2');
 await fill('notes','Test <b>');
 await act('addSet');
 assert(await p.locator('.previous').evaluate(panel=>panel.open));
 for(const field of ['weight','result','rir','negative','positive','hold','rest','notes']){
  const inputs=p.locator('[data-field='+field+']');
  assert.equal(await inputs.last().inputValue(),await inputs.first().inputValue());
 }
 await fill('result','12');
 assert.equal(await p.locator('[data-field=result]').first().inputValue(),'8');
 const submit=()=>click('dialog form button.primary');
 const musclePanel=role=>p.locator('[data-role="'+role+'Muscles"]');
 const toggleMuscle=async(role,id)=>{
  const panel=musclePanel(role);
  if(!await panel.evaluate(el=>el.open))await panel.locator('summary').click();
  await panel.locator('[data-muscle="'+id+'"]').click();
 };
 await act('add');await act('createAdd');await p.fill('form input','Test timed');await p.selectOption('form select',{index:1});
 await toggleMuscle('primary','abs');await toggleMuscle('primary','obliques');
 await toggleMuscle('secondary','obliques');
 assert.equal(await musclePanel('primary').locator('summary span').innerText(),'Abs');
 await submit();
 await p.locator('main .card').filter({hasText:'Test timed'}).locator('[data-field=result]').fill('60');
 await p.locator('[data-action=addSet]').last().click();
 assert.equal(await p.locator('[data-field=result]').last().inputValue(),'60');
 await p.locator('[data-action=deleteSet]').last().click();
 await waitForSave(p);await context.setOffline(true);await p.reload();assert.equal(await p.locator('[data-field=notes]').first().inputValue(),'Test <b>');
 assert.deepEqual(await p.evaluate(()=>MuscleGroups.all),require('../muscle-groups.js').all);
 await act('finish');await click('summary');await p.getByText('60 sec',{exact:false}).first().waitFor();
 await click('a[href="#workout"]');await act('start');await act('add');await act('pick');
 await click('.previous summary');
 assert.equal(await p.locator('.previous .note').count(),2);
 assert.match(await p.innerText('.previous'),/55\.5 lb × 12 reps/);
 assert.match(await p.innerText('.previous'),/Test <b>/);
 await act('discard');
 console.log('Set copying and previous workout dropdown passed');
 await click('a[href="#progress"]');await p.getByText(/Personal best · 12/).waitFor();
 await p.selectOption('#metric','weight');await p.getByText(/Personal best · 55.5/).waitFor();
 await p.selectOption('#exercise',{label:'Test timed'});await p.selectOption('#metric','result');await p.getByText(/Personal best · 60/).waitFor();
 await act('settings');const download=p.waitForEvent('download');await act('export');const file=await (await download).path();
 await act('close');await click('a[href="#history"]');await click('summary');await act('delete');await act('settings');await p.setInputFiles('#restore',file);await click('summary');
 await p.locator('#toast:empty').waitFor({state:'attached'});
 await context.setOffline(false);await click('a[href="#workout"]');await click('.tile');await fill('result','17');
 await click('a[href="#history"]');await click('summary');await act('edit');
 const originalId=(await snapshot(p)).history[0].id;
 await p.fill('#name','Unsaved changes');await act('remove');
 await p.locator('[data-action=discard]').evaluate(button=>button.scrollIntoView({block:'center'}));
 await act('discard');
 assert.equal(await p.locator('main h2').first().innerText(),'Workout');
 await click('summary');await act('edit');
 await p.fill('#name','Updated session');await p.fill('#day','2019-01-05');await p.fill('#duration','55');
 await fill('result','72');await waitForSave(p);await p.reload();
 assert.equal(await p.inputValue('#name'),'Updated session');
 await click('a[href="#progress"]');await p.selectOption('#exercise',{label:'Test timed'});await p.getByText(/Personal best · 60/).waitFor();
 await click('a[href="#history"]');await act('finish');
 assert.equal(await p.locator('main h2').last().innerText(),'Updated session');
 assert.equal((await snapshot(p)).history.at(-1).id,originalId);
 await p.getByText('Jan 5, 2019 · 55 min').waitFor();
 assert.equal(await p.locator('main h2').count(),3);
 await click('a[href="#progress"]');await p.getByText(/Personal best · 72/).waitFor();
 await click('a[href="#workout"]');assert.equal(await p.locator('[data-field=result]').last().inputValue(),'17');
 console.log('History editing, cancellation, draft recovery, ordering and progression passed');
 console.log('Workout, progress, offline, backup and routine passed');
 version++;
 await p.evaluate(async()=>{await (await navigator.serviceWorker.ready).update()});
 await Promise.all([p.waitForEvent('load'),act('update')]);
 assert(await p.evaluate(async()=> (await caches.keys()).some(k=>k.endsWith(':test-update'))));
 await p.reload();assert.equal(await p.locator('[data-field=result]').last().inputValue(),'17');
 console.log('Update passed');
 await act('discard');
 const search=name=>p.fill('dialog input[type=search]',name);
 await act('library');
 await search('Bench Press');
 assert.equal(await p.locator('[data-action=editExercise]').count(),0);
 await act('info');
 assert.match(await p.innerText('dialog'),/Primary muscles\s+Chest\s+Secondary muscles\s+Front delts, Triceps/);
 assert.equal(await p.locator('[data-action=deleteExercise]').count(),0);
 await click('dialog [data-action=library]');
 await search('Calf raisse');
 await act('create');await submit();
 await search('Calf raisse');await act('editExercise');
 await p.fill('form input','  squat  ');await submit();
 assert(await p.locator('dialog form').isVisible());
 await p.fill('form input','Calf hold');await p.selectOption('form select',{index:1});await submit();
 await search('Calf hold');await act('editExercise');
 assert.equal(await p.locator('form select').evaluate(s=>s.selectedIndex),1);
 await act('deleteExercise');await act('close');

 await act('plan');await act('add');await search('Test timed');await act('pick');await act('finish');
 await click('a[href="#history"]');await p.locator('main summary').last().click();
 await click('details[open] [data-action=edit]');await click('a[href="#workout"]');
 await act('runPlan');await act('add');await search('Test timed');await act('editFromPicker');
 assert(await p.locator('form select').isDisabled());
 assert.equal(await musclePanel('secondary').locator('summary span').innerText(),'Obliques');
 await toggleMuscle('primary','glutes');
 await toggleMuscle('secondary','obliques');
 await p.fill('form input','Corrected hold');await submit();await act('close');
 assert.equal(await p.textContent('main h3'),'Corrected hold');
 await p.reload();
 const renamed=await snapshot(p);
 const corrected=renamed.custom.find(e=>e.name==='Corrected hold');
 assert.deepEqual(corrected.primaryMuscles,['abs','glutes']);
 assert.deepEqual(corrected.secondaryMuscles,[]);
 assert.equal(renamed.version,3);
 for(const workout of [renamed.history.at(-1),renamed.edit.draft,renamed.active,renamed.plans[0]]){
  assert.equal(workout.items.at(-1).exerciseId,corrected.id);
 }
 await act('add');await search('Corrected hold');await act('editFromPicker');
 assert.equal(await p.locator('[data-action=deleteExercise]').count(),0);
 await act('archiveExercise');await search('Corrected hold');
 assert.equal(await p.locator('.list .item').count(),0);
 await act('createAdd');await p.fill('form input','  CORRECTED   hold ');await submit();
 assert(await p.locator('dialog form').isVisible());
 await act('backToPicker');await act('toggleArchive');await act('editFromPicker');
 await act('archiveExercise');await search('Corrected hold');await act('editFromPicker');
 await act('transferExercise');
 assert.equal(await p.locator('dialog option[value="builtin-001"]').count(),0);
 await p.selectOption('dialog select','new');await p.fill('dialog form input','Fresh hold');await submit();
 await act('deleteExercise');await search('Fresh hold');await act('editFromPicker');
 assert.equal(await musclePanel('primary').locator('summary span').innerText(),'Abs, Glutes');
 assert.equal(await p.locator('[data-action=deleteExercise]').count(),0);
 await act('transferExercise');
 await p.selectOption('dialog select',{label:'Plank'});await submit();
 await act('deleteExercise');await act('close');
 await p.reload();
 const transferred=await snapshot(p);
 assert.equal(transferred.custom.length,0);
 for(const workout of [transferred.history.at(-1),transferred.edit.draft,transferred.active,transferred.plans[0]]){
  assert.equal(workout.items.at(-1).exerciseId,'builtin-024');
 }
 await click('a[href="#progress"]');await p.selectOption('#exercise',{label:'Plank'});
 await p.getByText(/Personal best · 72 sec/).waitFor();
 console.log('Custom exercise rename, archive, transfer and deletion checks passed');
 await context.close();
 custom=true;
 const other=await browser.newContext();
 const q=await other.newPage();
 q.on('pageerror',e=>errors.push(e.message));
 q.setDefaultTimeout(5000);
 await q.goto(url);
 await q.waitForFunction(()=>!!navigator.serviceWorker.controller);
 assert.equal(await q.evaluate(async()=> (await fetch('./probe')).text()),'custom worker');
 await q.locator('[data-action=start]').first().click();
 await q.fill('#name','Slow write');
 await q.fill('#name','Final write');
 await q.evaluate(async()=>{
  const deadline=Date.now()+5000;
  while(JSON.parse(await repbookStorage.get('repbook:v3:/'))?.active?.name!=='Final write'){
   if(Date.now()>deadline)throw Error('Queued writes did not complete');
   await new Promise(resolve=>setTimeout(resolve,20));
  }
 });
 assert.equal(await q.evaluate(()=>localStorage.getItem('repbook:v3:/')),null);
 await other.setOffline(true);
 await q.reload();
 assert.equal(await q.inputValue('#name'),'Final write');
 assert.deepEqual(errors,[]);
 console.log('Custom async adapter and worker override passed offline');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server?.close())
