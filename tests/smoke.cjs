let version=0;
const server=require('node:http').createServer((req,res)=>{
 const file=req.url.slice(1)||'index.html';
 if(!/^[\w-]+\.(js|css|png|html|webmanifest|svg)$/.test(file)||!require('fs').existsSync(file)){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type',({'js':'text/javascript','css':'text/css','html':'text/html','svg':'image/svg+xml','png':'image/png','webmanifest':'application/manifest+json'})[file.split('.').pop()]||'text/plain');
 const data=require('fs').readFileSync(file);
 res.end(file==='sw.js'&&version?data.toString().replace(/prefix \+ '[a-f0-9]+'/, "prefix + 'test-update'"):data);
}).listen(8792,'127.0.0.1');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const p=await context.newPage();
 p.setDefaultTimeout(3500);
 p.on('pageerror',e=>console.error(e));
 p.on('dialog',d=>d.accept());
 const click=s=>p.locator(s).first().click(), act=s=>click('[data-action="'+s+'"]');
 const fill=(k,v)=>p.locator('[data-field="'+k+'"]').last().fill(v);
 await p.goto('http://127.0.0.1:8792/');
 await p.evaluate(()=>navigator.serviceWorker.ready);
 
 for(const width of [320,375,430,720,768,1024]){await p.setViewportSize({width,height:820});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
 await p.setViewportSize({width:1360,height:940});
 await p.setViewportSize({width:390,height:844});
 if(process.env.PREVIEW)await p.screenshot({path:'preview.png'});
 await act('plan');
 await p.fill('#day','2099-10-10');
 await p.fill('#name','Weekend training');
 await act('add');await act('pick');
 for(const k of ['negative','positive','hold'])assert.equal(await p.inputValue('[data-field='+k+']'),'0');
 await act('finish');await p.reload();
 await click('a[href="#progress"]');await p.getByText(/Finish a workout/).waitFor();
 await click('a[href="#workout"]');await click('summary');await act('editPlan');
 await fill('result','9');await act('finish');
 await act('runPlan');await fill('result','10');await act('discard');
 await act('runPlan');assert.equal(await p.inputValue('[data-field=result]'),'9');
 await act('finish');await click('a[href="#workout"]');
 assert.equal(await p.locator('[data-action=runPlan]').count(),0);
 await act('past');await p.fill('#name','Earlier session');await p.fill('#day','2099-01-01');
 await act('add');await act('pick');await fill('result','7');
 await act('finish');assert(await p.locator('#day:invalid').count());
 await p.fill('#day','2020-02-20');await p.fill('#duration','42');await p.reload();
 await act('finish');await p.getByText('Feb 20, 2020 · 42 min').waitFor();
 assert.deepEqual(await p.locator('main h2').allTextContents(),['Weekend training','Earlier session']);
 await click('a[href="#progress"]');await p.getByText(/Personal best · 9/).waitFor();
 await click('a[href="#workout"]');
 console.log('Plan, tempo defaults, cancellation, past logging and ordering passed');
 await act('start');await act('add');await act('pick');
 await act('finish');assert(await p.locator('input:invalid').count());
 await fill('result','8');await fill('weight','55.5');await fill('rir','2');await click('summary');
 for(const k of ['negative','positive','hold','rest'])await fill(k,'2');
 await fill('notes','Test <b>');
 await act('addSet');await fill('result','12');
 await act('add');await act('createAdd');await p.fill('form input','Test timed');await p.selectOption('form select',{index:1});await click('form button');await fill('result','60');
 await context.setOffline(true);await p.reload();assert.equal(await p.locator('[data-field=notes]').first().inputValue(),'Test <b>');
 await act('finish');await click('summary');await p.getByText('60 sec',{exact:false}).first().waitFor();
 await click('a[href="#progress"]');await p.getByText(/Personal best · 12/).waitFor();
 await p.selectOption('#metric','weight');await p.getByText(/Personal best · 55.5/).waitFor();
 await p.selectOption('#exercise','Test timed');await p.selectOption('#metric','result');await p.getByText(/Personal best · 60/).waitFor();
 await act('settings');const download=p.waitForEvent('download');await act('export');const file=await (await download).path();
 await act('close');await click('a[href="#history"]');await click('summary');await act('delete');await act('settings');await p.setInputFiles('#restore',file);await click('summary');
 await context.setOffline(false);await click('a[href="#workout"]');await click('.tile');await fill('result','17');
 await click('a[href="#history"]');await click('summary');await act('edit');
 await p.fill('#name','Unsaved changes');await act('remove');await act('discard');
 assert.equal(await p.locator('main h2').first().innerText(),'Workout');
 await click('summary');await act('edit');
 await p.fill('#name','Updated session');await p.fill('#day','2019-01-05');await p.fill('#duration','55');
 await fill('result','72');await p.reload();
 assert.equal(await p.inputValue('#name'),'Updated session');
 await click('a[href="#progress"]');await p.selectOption('#exercise','Test timed');await p.getByText(/Personal best · 60/).waitFor();
 await click('a[href="#history"]');await act('finish');
 assert.equal(await p.locator('main h2').last().innerText(),'Updated session');
 await p.getByText('Jan 5, 2019 · 55 min').waitFor();
 assert.equal(await p.locator('main h2').count(),3);
 await click('a[href="#progress"]');await p.getByText(/Personal best · 72/).waitFor();
 await click('a[href="#workout"]');assert.equal(await p.locator('[data-field=result]').last().inputValue(),'17');
 console.log('History editing, cancellation, draft recovery, ordering and progression passed');
 console.log('Workout, progress, offline, backup and routine passed');
 version++;
 await p.evaluate(async()=>{await (await navigator.serviceWorker.ready).update()});
 await act('update');await p.waitForFunction(async()=> (await caches.keys()).some(k=>k.endsWith(':test-update')));
 await p.reload();assert.equal(await p.locator('[data-field=result]').last().inputValue(),'17');
 console.log('Update passed');
 }finally{server.close();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

