'use strict';
(async function startRepbook(){
const paths = {
 up:'M5 14l7-7 7 7',down:'M5 10l7 7 7-7',
 workout:'M3 8l5-5m-7 3 7 7M5 2l7 7m0 6 7 7m-3-11 7 7m-7 3 5-5M8 8l8 8',
 history:'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l4 2',
 progress:'M3 20h18M5 16v-5m6 5V4m6 12V8',
 settings:'M10 2h4l.6 2.6 2 .9 2.4-1.1 2 3.5-2 1.9v4.4l2 1.9-2 3.5-2.4-1.1-2 .9L14 22h-4l-.6-2.6-2-.9L5 19.6l-2-3.5 2-1.9V9.8L3 7.9l2-3.5 2.4 1.1 2-.9z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
 calendar:'M3 5h18v16H3zM7 3v4m10-4v4M3 10h18',
 plus:'M5 12h14M12 5v14',next:'M9 6l6 6-6 6',close:'M6 6l12 12M6 18 18 6',
 library:'M4 4v16M9 4v16m5-15 5 15',
 push:'M3 7h18M5 4v6m2-7v8m10-8v8m2-7v6M8 14h12v2H8zM10 16l-2 5m10-5 2 5M5 12v9',
 pull:'M4 3h16M12 3v5M3 14l4-3h10l4 3M10 11a2 2 0 1 1 4 0M2 16l4-3m12 0 4 3M8 17h8v3H8z',
 leg:'M8 10C1 0 23 0 16 10M10 9C5 3 19 3 14 9M4 16a8 7 0 1 1 16 0q0 4-4 5H8q-4-1-4-5M8 16l2-3'
};
const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(name==='workout'?2.2:1.8)+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>';
const store=ExerciseStore;
const {routines,blank}=store;
const $ = selector => document.querySelector(selector);
const main = $('main'), modal = $('dialog');
const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const date = (t,opts={month:'short',day:'numeric',year:'numeric'}) => new Date(t).toLocaleDateString('en-US',opts);
const button = (act,title,cls='',i='') => '<button type="button" class="'+cls+'" data-action="'+act+'" data-i="'+i+'">'+title+'</button>';
const key=PWA.storageKey('repbook:v3');
const legacyKeys=['v2','v1'].map(version=>PWA.storageKey('repbook:'+version));
let db, exercise, metric='result';
let progressView='exercise',period='all',muscle;
const periods={all:'All time',year:'1 year',ytd:'Year to date',month:'1 month',week:'1 week'};
const storage=window.repbookStorage;
const {toast,localDay}=PWA;
let original;
async function readLegacy(){
 for(const legacyKey of legacyKeys){
  original=await storage.get(legacyKey);
  if(original!==null)break;
 }
 return original;
}
try {
 if(storage.load)db=await storage.load(readLegacy);
 else {
  original=await storage.get(key);
  if(original!==null)db=store.decode(original);
  else {
   await readLegacy();
   db=original===null?store.empty():store.decode(original);
   if(original!==null)await storage.set(key,JSON.stringify(db));
  }
 }
} catch(error){
 if(original==null)await readLegacy().catch(()=>{});
 main.innerHTML='<h2>Unable to open your workouts</h2><p>Your saved data has been left in place. Check device storage and try again.</p>';
 if(original!=null){
  main.insertAdjacentHTML('beforeend',button('recover','Download original data','soft'));
  main.querySelector('button').onclick=()=>download(original,'original');
 }
 console.error(error);
 return;
}
original=null;
// Snapshot before queuing so a slower adapter cannot reorder autosaves.
let pending=Promise.resolve();
function warnUnsaved(event){
 event.preventDefault();
 event.returnValue=true;
}
let dirty=false;
let retryFullSave=false;
function save(data=db,onlyDrafts=false){
 // Finished sessions and library entries are replaced, never edited in place.
 // Keep shallow lists for a full retry without cloning history on each keystroke.
 const snapshot=storage.save?{
  ...data,history:data.history.slice(),plans:data.plans.slice(),
  active:structuredClone(data.active),edit:structuredClone(data.edit)
 }:JSON.stringify(data);
 dirty=true;
 main.setAttribute('aria-busy','true');
 window.addEventListener('beforeunload',warnUnsaved);
 pending=pending.then(()=>{
  if(!storage.save)return storage.set(key,snapshot);
  return storage.save(snapshot,onlyDrafts&&!retryFullSave);
 }).then(()=>{
  retryFullSave=false;
  return true;
 },error=>{
  retryFullSave=true;
  alert('Changes could not be saved. Export a backup in Settings before leaving this page. '+error.message);
  return false;
 });
 const thisSave=pending;
 thisSave.then(saved=>{
  if(pending===thisSave)main.removeAttribute('aria-busy');
  if(saved&&pending===thisSave){
   dirty=false;
   window.removeEventListener('beforeunload',warnUnsaved);
  }
 });
 return thisSave;
}
function library(archived=false){
 return store.catalog(db).filter(e=>e.archived===archived).sort((a,b)=>a.name.localeCompare(b.name));
}
function show(title,body){
 modal.innerHTML='<div class="row"><h2>'+esc(title)+'</h2><button aria-label="Close" class="icon" data-action="close">'+icon('close')+'</button></div><div class="stack">'+body+'</div>';
 modal.showModal();
 modal.scrollTop=0;
}
function week(){
 const day=new Date();
 day.setHours(0,0,0,0);
 day.setDate(day.getDate()-(day.getDay()+6)%7);
 const start=+day;
 let html='';
 for(let i=0;i<7;i++){
  const d=+day;
  day.setDate(day.getDate()+1);
  const count=db.history.filter(w=>w.start>=d && w.start<day).length;
  html+='<span><small>'+date(d,{weekday:'short'})+'</small><b title="'+count+' workouts" class="'+(date(d)===date(Date.now())?'today ':'')+(count?'done':'')+'">'+new Date(d).getDate()+'</b></span>';
 }
 const n=db.history.filter(w=>w.start>=start && w.start<day).length;
 return '<div class="row section"><h2>This week</h2><small>'+n+' workout'+(n===1?'':'s')+'</small></div><div class="days card">'+html+'</div>';
}
function planList(){
 if(!db.plans.length)return '';
 return '<h2 class="section">Planned workouts</h2>'+db.plans.map((w,i)=>
  '<section class="card"><div class="row"><div><small>'+date(w.day+'T12:00')+'</small><h3>'+esc(w.name)+'</h3></div>'+
  button('runPlan','Start','primary',i)+'</div><details><summary>'+w.items.length+' exercise'+(w.items.length===1?'':'s')+'</summary>'+
  w.items.map(e=>summary(e,w.unit)).join('')+'<div class="row">'+button('editPlan','Edit plan','soft',i)+button('deletePlan','Delete plan','danger',i)+'</div></details></section>'
 ).join('');
}
function home(){
 return '<div class="row"><h1>Workout</h1><span class="date">'+icon('calendar')+date(Date.now(),{weekday:'short',month:'short',day:'numeric'})+'</span></div>'+
 '<div class="actions">'+button('start',icon('plus')+'Start workout','primary')+
 button('plan',icon('calendar')+'Plan workout','soft')+button('past',icon('history')+'Log past workout','soft')+'</div>'+planList()+
 '<div class="row section"><h2>Quick start</h2>'+button('library',icon('library')+'Exercise library')+'</div><div class="grid">'+
 Object.entries(routines).map(([name,names])=>button('start','<span class="art">'+icon(name.toLowerCase())+'</span><span>'+name+' day<small>'+names.length+' exercises</small></span>'+icon('next'),'tile',name)).join('')+'</div>'+week();
}
const tempo=['negative','positive','hold'];
function currentWorkout(){
 return location.hash==='#history'?db.edit?.draft:db.active;
}
function durationMinutes(w){
 return w.end>w.start?String(Math.max(1,Math.round((w.end-w.start)/60000))):'';
}
function datedStart(w){
 const original=w===db.edit?.draft?db.history.find(entry=>entry.id===db.edit.workoutId):null;
 if(original && w.day===localDay(new Date(original.start)))return original.start;
 return Math.min(Date.now(),+new Date(w.day+'T12:00'));
}
function exerciseSets(workout,id){
 return workout.items.filter(item=>item.exerciseId===id).flatMap(item=>item.sets);
}
const expandedHistory=new WeakSet();
function previousWorkout(item,i){
 const current=currentWorkout();
 const editing=current===db.edit?.draft;
 const before=current.mode==='past'?datedStart(current):current.mode==='plan'?Infinity:current.start;
 const previous=db.history.find(w=>
  (!editing||w.id!==db.edit.workoutId) && w.start<before &&
  w.items.some(entry=>entry.exerciseId===item.exerciseId));
 if(!previous)return '';
 const sets=exerciseSets(previous,item.exerciseId);
 return '<details class="previous" data-previous="'+i+'" '+(expandedHistory.has(item)?'open':'')+'>'+
  '<summary>Previous workout · '+date(previous.start)+'</summary>'+
  '<p>'+esc(previous.name)+'</p>'+setSummary({exerciseId:item.exerciseId,sets},previous.unit)+'</details>';
}
function orderControls(name,i,count){
 if(count<2)return '';
 const move=(direction,disabled)=>'<button type="button" class="icon" data-action="'+direction+'" data-i="'+i+
  '" aria-label="Move '+esc(name)+' '+direction+'" '+(disabled?'disabled':'')+'>'+icon(direction)+'</button>';
 return '<div class="order">'+move('up',i===0)+move('down',i===count-1)+'</div>';
}
function moveExercise(items,from,direction){
 const to=from+(direction==='up'?-1:1);
 if(!items[from]||!items[to])return;
 [items[from],items[to]]=[items[to],items[from]];
 save(db,true);
 render();
 const card=main.querySelector('[data-exercise-index="'+to+'"]');
 const control=card.querySelector('[data-action="'+direction+'"]:enabled')||card.querySelector('.order button:enabled');
 control.focus({preventScroll:true});
 control.scrollIntoView({block:'center'});
 toast('Exercise '+(to+1)+' of '+items.length);
}
function editor(item,i,items){
 const e=store.find(db,item.exerciseId);
 return '<section class="card" data-exercise-index="'+i+'"><div class="row exercise-heading"><h3>'+esc(e.name)+'</h3>'+
 orderControls(e.name,i,items.length)+'<button class="icon" aria-label="Remove exercise" data-action="remove" data-i="'+i+'">'+icon('close')+'</button></div>'+
 previousWorkout(item,i)+item.sets.map((s,j)=>{
  const field=(k,label)=>'<label>'+label+'<input type="number" min="'+(k==='result'?(e.time?'0.001':'1'):'0')+'" step="'+(k==='result'&&!e.time?'1':'any')+'" inputmode="'+(k==='result'&&!e.time?'numeric':'decimal')+'" placeholder="–" data-field="'+k+'" value="'+esc(s[k])+'" '+(k==='result'&&currentWorkout().mode!=='plan'?'required':'')+'></label>';
  return '<div data-set="'+i+':'+j+'"><div class="row"><b>Set '+(j+1)+'</b>'+button('deleteSet','Remove','',''+i+':'+j)+'</div><div class="fields">'+field('weight','Weight ('+currentWorkout().unit+')')+field('result',e.time?'Time (sec)':'Reps')+field('rir','RIR')+'</div>'+
  '<details '+(s.open?'open':'')+'><summary>Tempo, rest &amp; notes</summary><div class="fields">'+tempo.map(k=>field(k,k[0].toUpperCase()+k.slice(1)+' (s)')).join('')+'</div>'+field('rest','Rest (seconds)')+'<label>Notes<textarea data-field="notes" rows="2">'+esc(s.notes)+'</textarea></label></details></div>';
 }).join('')+button('addSet',icon('plus')+'Add set','soft wide',i)+'</section>';
}
function newWorkout(exerciseIds,name='Workout'){
 return {id:store.sessionId(db),name,unit:db.unit,start:Date.now(),
  items:exerciseIds.map(exerciseId=>({exerciseId,sets:[blank()]}))};
}
function active(w){
 const editing=w===db.edit?.draft;
 const plan=w.mode==='plan', past=editing||w.mode==='past';
 const title=editing?'Edit workout':plan?'Plan workout':past?'Past workout':'In progress';
 const when=plan||past?'<label>Workout date<input id="day" type="date" required '+
  (past?'max="'+localDay()+'"':'min="'+localDay()+'"')+' value="'+esc(w.day)+'"></label>':'';
 const duration=past?'<label>Duration in minutes (optional)<input id="duration" type="number" min="1" step="1" inputmode="numeric" value="'+esc(w.duration||'')+'"></label>':'';
 const finishLabel=plan?'Save plan':past?'Save':'Finish';
 return '<div class="row"><h1>'+title+'</h1>'+button('finish',finishLabel,'primary')+'</div>'+
  '<div class="stack"><label>Workout name<input id="name" maxlength="80" value="'+esc(w.name)+'"></label>'+when+duration+
  (plan?'<p>Set optional targets now. You can adjust them when you start.</p>':'')+
  w.items.map(editor).join('')+button('add',icon('plus')+'Add exercise','primary wide')+
  button('finish',finishLabel,'primary wide')+
  button('discard',editing?'Cancel edits':plan?'Cancel plan changes':'Discard workout','wide')+'</div>';
}
function summary(item,unit){
 return '<h3>'+esc(store.find(db,item.exerciseId).name)+'</h3>'+setSummary(item,unit);
}
function setSummary(item,unit){
 const e=store.find(db,item.exerciseId);
 return item.sets.map((s,i)=>'<div class="note"><b>'+(i+1)+'. '+(s.weight?s.weight+' '+unit+' × ':'')+(s.result?s.result+(e.time?' sec':' reps'):'Open target')+'</b><p>'+[s.rir&&s.rir+' RIR',...tempo.map(k=>+s[k]>0?s[k]+'s '+k:''),s.rest&&s.rest+'s rest'].filter(Boolean).join(' · ')+'</p>'+esc(s.notes)+'</div>').join('');
}
function historyPage(){
 if(db.edit)return active(db.edit.draft);
 return '<h1>History</h1><div class="stack">'+(db.history.map((w,i)=>'<section class="card"><small>'+date(w.start)+(w.end>w.start?' · '+durationMinutes(w)+' min':'')+'</small><h2>'+esc(w.name)+'</h2><details><summary>'+w.items.length+' exercises · '+w.items.reduce((n,e)=>n+e.sets.length,0)+' sets</summary>'+w.items.map(e=>summary(e,w.unit)).join('')+
  button('template','Use as template','soft wide',i)+'<div class="row">'+button('edit','Edit workout','soft',i)+button('delete','Delete workout','danger',i)+'</div>'+'</details></section>').join('')||'<p>Finished workouts will appear here.</p>')+'</div>';
}
// Use device calendar days, including today, even across daylight saving changes.
function progressHistory(){
 if(period==='all')return db.history;
 const now=new Date();
 const year=now.getFullYear(),month=now.getMonth(),day=now.getDate();
 let start;
 if(period==='week')start=new Date(year,month,day-6);
 else if(period==='ytd')start=new Date(year,0,1);
 else{
  const target=month-(period==='year'?12:1);
  const lastDay=new Date(year,target+1,0).getDate();
  start=new Date(year,target,Math.min(day,lastDay));
 }
 const tomorrow=new Date(year,month,day+1);
 return db.history.filter(w=>w.start>=start&&w.start<tomorrow);
}
function progressSelect(id,label,options,selected){
 return '<select id="'+id+'" aria-label="'+label+'">'+options.map(e=>
  '<option value="'+e.id+'" '+(e.id===selected?'selected':'')+'>'+esc(e.name)+'</option>'
 ).join('')+'</select>';
}
function progress(){
 const title='<h1>Progress</h1>';
 if(!db.history.length)return title+'<p class="stack">Finish a workout to see your exercise history and personal bests.</p>';
 const ranges=Object.entries(periods).map(([id,name])=>({id,name}));
 const history=progressHistory();
 const tabs=[['exercise','Exercise'],['muscle','Muscle group']].map(([key,label])=>
  '<button type="button" data-action="progressView" data-i="'+key+'" aria-pressed="'+(progressView===key)+'">'+label+'</button>'
 ).join('');
 return '<div class="row progress-heading">'+title+progressSelect('period','Date range',ranges,period)+'</div>'+
  '<div class="stack"><div class="progress-tabs" role="group" aria-label="View progress by">'+tabs+'</div>'+
  (progressView==='exercise'?exerciseProgress(history):muscleProgress(history))+'</div>';
}
function exerciseProgress(history){
 const recorded=new Set(db.history.flatMap(w=>w.items.map(e=>e.exerciseId)));
 const options=store.catalog(db).filter(e=>recorded.has(e.id)).sort((a,b)=>a.name.localeCompare(b.name));
 if(!recorded.has(exercise))exercise=options[0]?.id;
 const selector='<label>Exercise'+progressSelect('exercise','Exercise',options,exercise)+'</label>';
 const sessions=history.map(w=>{
  const sets=exerciseSets(w,exercise);
  if(!sets.length)return null;
  const factor=w.unit===db.unit?1:w.unit==='lb'?0.45359237:1/0.45359237;
  const value=Math.max(...sets.map(s=>metric==='result'?+s.result:s.weight*factor));
  return {w,entry:{exerciseId:exercise,sets},value:+value.toFixed(3)};
 }).filter(Boolean);
 if(!sessions.length)return selector+'<p>No workouts for this exercise in this date range.</p>';
 const timed=store.find(db,exercise).time;
 const unit=metric==='weight'?db.unit:timed?'sec':'reps';
 const best=Math.max(...sessions.map(s=>s.value));
 const points=sessions.slice().reverse().map(({value},i)=>[sessions.length===1?250:16+468*i/(sessions.length-1),144-125*value/(best||1)]);
 return selector+
 '<section class="card exercise-chart"><select aria-label="Metric" id="metric"><option value="result">Best '+(timed?'time':'reps')+' per workout</option><option value="weight" '+(metric==='weight'?'selected':'')+'>Heaviest weight per workout</option></select><h2>'+(period==='all'?'Personal best':'Best in range')+' · '+best+' '+unit+'</h2>'+
 '<svg class="chart" viewBox="0 0 500 160" role="img" aria-label="Best '+unit+' by workout, oldest first"><path stroke="#414846" d="M0 19H500M0 82H500M0 144H500"/><polyline stroke="#a2c9be" stroke-width="4" fill="none" points="'+points.join(' ')+'"/>'+points.map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="5" fill="#a2c9be"/>').join('')+'</svg><div class="row"><small>'+date(sessions.at(-1).w.start)+'</small><small>'+date(sessions[0].w.start)+'</small></div></section>'+
 sessions.map(({w,entry,value})=>'<details class="card"><summary>'+date(w.start)+' · '+value+' '+unit+' · '+esc(w.name)+'</summary>'+summary(entry,w.unit)+'</details>').join('');
}
function muscleProgress(history){
 const catalog=new Map(store.catalog(db).map(e=>[e.id,e]));
 if(!muscle){
  for(const w of db.history){
   for(const item of w.items){
    const e=catalog.get(item.exerciseId);
    muscle=e.primaryMuscles?.[0]||e.secondaryMuscles?.[0];
    if(muscle)break;
   }
   if(muscle)break;
  }
  muscle??=MuscleGroups.all[0].id;
 }
 const options=[...MuscleGroups.all].sort((a,b)=>a.name.localeCompare(b.name));
 const selector='<label>Muscle group'+progressSelect('muscle','Muscle group',options,muscle)+'</label>';
 const totals={Primary:0,Secondary:0};
 const exercises=new Map(),sessions=[];
 for(const w of history){
  const matches=[];
  let count=0;
  for(const item of w.items){
   const e=catalog.get(item.exerciseId);
   const role=e.primaryMuscles?.includes(muscle)?'Primary':e.secondaryMuscles?.includes(muscle)?'Secondary':null;
   if(!role)continue;
   const sets=item.sets.length;
   totals[role]+=sets;
   count+=sets;
   if(!exercises.has(e.id))exercises.set(e.id,{e,role,sets:0});
   exercises.get(e.id).sets+=sets;
   matches.push({item,role});
  }
  if(count)sessions.push({w,matches,count});
 }
 if(!sessions.length)return selector+'<p>No matching sets in this date range. Custom exercises count once you assign their muscles in the exercise library.</p>';
 const rows=[...exercises.values()].sort((a,b)=>b.sets-a.sets||a.e.name.localeCompare(b.e.name));
 const setCount=n=>n+(n===1?' set':' sets');
 const stats=[[sessions.length,'Workouts'],[totals.Primary,'Primary sets'],[totals.Secondary,'Secondary sets']];
 return selector+'<section class="card muscle-report"><div class="muscle-stats">'+
  stats.map(([value,label])=>'<div><b>'+value+'</b><small>'+label+'</small></div>').join('')+'</div>'+
  '<h3>Sets by exercise · '+(totals.Primary+totals.Secondary)+'</h3>'+rows.map(({e,role,sets})=>
   '<button type="button" class="muscle-row" data-action="showExercise" data-i="'+e.id+'">'+
   '<span>'+esc(e.name)+'<small>'+role+'</small></span><b>'+setCount(sets)+'</b>'+icon('next')+
   '<span class="set-track"><span style="width:'+(100*sets/rows[0].sets)+'%"></span></span></button>'
  ).join('')+'</section><h2>Workouts</h2>'+
  sessions.map(({w,matches,count})=>'<details class="card"><summary>'+date(w.start)+' · '+setCount(count)+' · '+esc(w.name)+'</summary>'+
   matches.map(({item,role})=>'<div><small>'+role+'</small>'+summary(item,w.unit)+'</div>').join('')+'</details>').join('');
}
function render(){
 const tabs=['workout','history','progress'];
 const page=PWA.navigation(tabs,icon);
 main.innerHTML=page==='history'?historyPage():page==='progress'?progress():db.active?active(db.active):home();
}
function picker(add,query='',archived=false){
 const all=library(archived);
 const archivedCount=db.custom.filter(e=>e.archived).length;
 const toggle=archivedCount?button('toggleArchive',archived?'Back to active exercises':'Archived ('+archivedCount+')','soft wide'):'';
 show(archived?'Archived exercises':add?'Add exercise':'Exercise library',
  '<input type="search" placeholder="Search exercises" aria-label="Search exercises"><div class="list"></div>'+
  (archived?'':button(add?'createAdd':'create',icon('plus')+'New exercise','primary wide'))+toggle);
 const search=modal.querySelector('input');
 search.value=query;
 if(toggle)modal.querySelector('[data-action=toggleArchive]').onclick=()=>picker(add,'',!archived);
 function refresh(){
  const term=store.normalize(search.value);
  $('.list').innerHTML=all.map(e=>{
   if(!store.normalize(e.name).includes(term))return '';
   const custom=db.custom.includes(e);
   const action=archived?(add?'editFromPicker':'editExercise'):add?'pick':custom?'editExercise':'info';
   const row=button(action,
    '<span>'+esc(e.name)+(custom?'<small class="custom-label">'+(archived?'Archived':'Custom')+'</small>':'')+'</span>'+
    '<small>'+(e.time?'Time':'Reps')+'</small>'+(custom&&(!add||archived)?'<span class="edit-label">Edit</span>':''),'item',e.id);
   if(!add||!custom||archived)return row;
   return '<div class="row">'+row+button('editFromPicker','Edit','soft',e.id)+'</div>';
  }).join('')||'<p>No exercises found.</p>';
 }
 search.oninput=refresh;
 refresh();
}

// Apply library changes to a separate snapshot until its single write succeeds.
async function commitLibrary(change,done){
 const next=JSON.parse(JSON.stringify(db));
 let result;
 try {
  result=change(next);
  if(result===false)return;
  store.validate(next);
 }catch(error){alert(error.message);return;}
 modal.inert=true;
 try {
  if(!await save(next))return;
  db=next;
  render();
  done(result);
 } finally {modal.inert=false;}
}
function usageText(stats){
 return [[stats.history,'workout'],[stats.plans,'plan'],[stats.drafts,'draft'],[stats.sets,'set']]
  .filter(([count])=>count).map(([count,label])=>count+' '+label+(count===1?'':'s')).join(' · ');
}
const muscleRoles={primaryMuscles:'Primary muscles',secondaryMuscles:'Secondary muscles'};
const muscleNames=ids=>ids.map(id=>MuscleGroups.find(id).name).join(', ');
function muscleInfo(entry){
 return Object.entries(muscleRoles).map(([key,label])=>
  '<div><small>'+label+'</small><div>'+esc(muscleNames(entry[key])||'None')+'</div></div>'
 ).join('');
}
function musclePicker(form,entry){
 const container=form.querySelector('.muscle-picker');
 const roles=Object.keys(muscleRoles);
 const selected=Object.fromEntries(roles.map(key=>[key,new Set(entry?.[key])]));
 const regions=new Map();
 for(const group of MuscleGroups.all){
  if(!regions.has(group.region))regions.set(group.region,[]);
  regions.get(group.region).push(group);
 }
 container.innerHTML=roles.map(key=>
  '<details name="muscles" data-role="'+key+'"><summary>'+muscleRoles[key]+'<span></span></summary>'+
  [...regions].map(([region,groups])=>'<fieldset><legend>'+esc(region)+'</legend><div>'+
   groups.map(group=>'<button type="button" data-muscle="'+group.id+'">'+esc(group.name)+'</button>').join('')+
  '</div></fieldset>').join('')+'</details>'
 ).join('');
 function refresh(){
  for(const panel of container.querySelectorAll('details')){
   const ids=selected[panel.dataset.role];
   panel.querySelector('summary span').textContent=muscleNames([...ids])||'Optional';
   for(const chip of panel.querySelectorAll('button')){
    chip.setAttribute('aria-pressed',String(ids.has(chip.dataset.muscle)));
   }
  }
 }
 container.onclick=event=>{
  const chip=event.target.closest('[data-muscle]');
  if(!chip)return;
  const id=chip.dataset.muscle;
  const current=selected[chip.closest('details').dataset.role];
  const remove=current.has(id);
  for(const ids of Object.values(selected))ids.delete(id);
  if(!remove)current.add(id);
  refresh();
 };
 refresh();
 return ()=>Object.fromEntries(roles.map(key=>[key,[...selected[key]]]));
}
function transferForm(add,source,query){
 const targets=library().filter(e=>e.id!==source.id&&e.time===source.time);
 const counts=usageText(store.usage(db,source.id));
 show('Transfer data',
  '<p>From <b>'+esc(source.name)+'</b></p><p>'+counts+'</p>'+
  '<form><label>Transfer to<select required><option value="">Choose an exercise</option><option value="new">Create a new exercise…</option>'+
  targets.map(e=>'<option value="'+e.id+'">'+esc(e.name)+'</option>').join('')+
  '</select></label><label style="display:none">New exercise name<input maxlength="80" disabled required></label>'+
  '<div class="muscle-picker" hidden></div>'+
  '<p>Only active exercises with the same tracking type are shown. Sets in the same workout will be combined. The original exercise will remain in the library.</p>'+
  '<button class="primary wide">Transfer data</button></form>'+button('cancelTransfer','Cancel','wide'));
 const form=modal.querySelector('form');
 const select=form.querySelector('select'),input=form.querySelector('input');
 const groups=musclePicker(form,source);
 select.onchange=()=>{
  input.disabled=select.value!=='new';
  form.querySelector('.muscle-picker').hidden=input.disabled;
  input.parentElement.style.display=input.disabled?'none':'block';
 };
 modal.querySelector('[data-action=cancelTransfer]').onclick=()=>exerciseForm(add,source,query);
 form.onsubmit=event=>{
  event.preventDefault();
  commitLibrary(next=>{
   const target=select.value==='new'
    ?store.writeExercise(next,{name:input.value,time:source.time,...groups()})
    :store.find(next,select.value);
   if(!confirm('Transfer all data from “'+source.name+'” to “'+target.name+'”?\n'+counts+'\nThis cannot be undone.'))return false;
   store.transfer(next,source.id,target.id);
   return target;
  },target=>{
   if(exercise===source.id)exercise=target.id;
   exerciseForm(add,store.find(db,source.id),query);
   modal.querySelector('form').insertAdjacentHTML('beforebegin','<p>Transferred to <b>'+esc(target.name)+'</b>. You can now delete the original exercise.</p>');
  });
 };
}
function exerciseForm(add,entry=null,query=modal.querySelector('input').value){
 if(entry&&!db.custom.includes(entry))return;
 const stats=entry&&store.usage(db,entry.id);
 const archived=entry?.archived??false;
 show(entry?'Edit exercise':'New exercise',
  '<form><label>Name<input required maxlength="80" value="'+esc(entry?.name??query)+'"></label>'+
  '<label>Track by<select '+(stats?.locked?'disabled':'')+'><option>Reps</option><option '+(entry?.time?'selected':'')+'>Time (seconds)</option></select></label>'+
  (stats?.locked?'<p>Tracking is locked because reps or time have been entered.</p>':'')+
  '<div class="muscle-picker"></div>'+
  '<button class="primary wide">'+(entry?'Save changes':add?'Create and add':'Create exercise')+'</button></form>'+
  (entry?button('archiveExercise',archived?'Restore exercise':'Archive exercise','soft wide')+
   (stats.used?'<p>'+usageText(stats)+'<br>Transfer these records before deleting this exercise.</p>'+button('transferExercise','Transfer data','soft wide'):button('deleteExercise','Delete exercise','danger wide')):'')+
  button('backToPicker','Cancel','wide'));
 const form=modal.querySelector('form');
 const groups=musclePicker(form,entry);
 modal.querySelector('[data-action=backToPicker]').onclick=()=>picker(add,query,archived);
 if(entry){
  modal.querySelector('[data-action=archiveExercise]').onclick=()=>commitLibrary(next=>{
   store.find(next,entry.id).archived=!archived;
  },()=>picker(add));
  if(stats.used){
   modal.querySelector('[data-action=transferExercise]').onclick=()=>transferForm(add,entry,query);
  }else{
   modal.querySelector('[data-action=deleteExercise]').onclick=()=>{
    if(confirm('Permanently delete “'+entry.name+'”?'))commitLibrary(next=>store.remove(next,entry.id),()=>picker(add));
   };
  }
 }
 form.onsubmit=event=>{
  event.preventDefault();
  const name=form.querySelector('input').value;
  const time=stats?.locked?entry.time:!!form.querySelector('select').selectedIndex;
  commitLibrary(next=>store.writeExercise(next,{id:entry?.id,name,time,...groups()}),created=>{
   if(!entry&&add)appendExercise(created);
   else picker(add,'',archived);
  });
 };
}
function appendExercise(entry){
 currentWorkout().items.push({exerciseId:entry.id,sets:[blank()]});
 modal.close();
 save();render();
 $('main section:last-of-type').scrollIntoView({block:'center'});
}
function download(raw,label){
 const link=document.createElement('a');
 link.href=URL.createObjectURL(new Blob([raw],{type:'application/json'}));
 link.download=label+'-'+localDay()+'.json';
 link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}
function settings(){
 show('Settings','<label>Weight unit for new workouts and charts<select id="unit"><option>lb</option><option>kg</option></select></label><p>Existing workouts keep their original units. Data stays in this browser. Export a backup before clearing storage or switching devices.</p>'+button('export','Export backup','soft wide')+'<label>Restore from backup<input id="restore" type="file" accept=".json,application/json"></label>');
 const exportButton=modal.querySelector('[data-action=export]');
 legacyKeys.forEach((legacyKey,i)=>storage.get(legacyKey).then(raw=>{
  if(raw===null||!exportButton.isConnected)return;
  exportButton.insertAdjacentHTML('afterend',button('legacy','Download pre-migration backup (v'+(2-i)+')','soft wide'));
  exportButton.nextElementSibling.onclick=()=>download(raw,'original-v'+(2-i));
 }).catch(()=>{}));
 $('#unit').value=db.unit;
 $('#unit').onchange=e=>{db.unit=e.target.value;save();render();};
 $('#restore').onchange=async e=>{
  const file=e.target.files[0];
  if(!file)return;
  try {
   const data=store.decode(await file.text());
   if(confirm('Replace all local workouts and exercises with this backup?')){
    modal.inert=true;
    try{if(!await save(data))return;}
    finally{modal.inert=false;}
    db=data;
    modal.close();render();toast('Backup restored');
   }
  }catch{alert('Invalid backup. Check exercise names, IDs and workout references. No changes were made.');}
 };
}
async function saveHistoryEdit(w){
 const original=db.history.find(entry=>entry.id===db.edit.workoutId);
 const start=datedStart(w);
 const elapsed=w.duration===durationMinutes(original)
  ?original.end-original.start:Number(w.duration||0)*60000;
 const history=db.history.slice();
 history[history.indexOf(original)]={...w,start,end:start+elapsed};
 history.sort((a,b)=>b.start-a.start);
 const previous=db;
 db={...db,history,edit:null};
 if(!await save()){db=previous;return;}
 render();
 window.scrollTo(0,0);
 toast('Workout updated');
}
async function finish(w){
 if(!w.items.length)return toast('Add an exercise first');
 const editing=w===db.edit?.draft;
 const plan=w.mode==='plan', past=editing||w.mode==='past';
 if(past)$('#day').max=localDay();
 if(plan)$('#day').min=localDay();
 for(const input of main.querySelectorAll('input')){
  if(!input.validity.valid){
   const details=input.closest('details');
   if(details)details.open=true;
   input.reportValidity();return;
  }
 }
 if(editing){
  w.name=w.name.trim()||'Workout';
  return saveHistoryEdit(w);
 }
 if(!plan&&!confirm(past?'Save this past workout?':'Finish and save this workout?'))return;
 const next={...db,plans:db.plans.slice(),history:db.history.slice(),active:null};
 w=structuredClone(w);
 w.name=w.name.trim()||'Workout';
 if(w.planId!==undefined)next.plans=db.plans.filter(plan=>plan.id!==w.planId);
 delete w.planId;
 if(plan){
  next.plans.push(w);
  next.plans.sort((a,b)=>a.day.localeCompare(b.day));
 }else{
  if(past){
   w.start=datedStart(w);
   w.end=w.start+Number(w.duration||0)*60000;
  }else w.end=Date.now();
  next.history.unshift(w);
  next.history.sort((a,b)=>b.start-a.start);
 }
 document.body.inert=true;
 try{if(!await save(next))return;}
 finally{document.body.inert=false;}
 db=next;
 location.hash=plan?'workout':'history';render();window.scrollTo(0,0);
}
main.oninput=({target:t})=>{
 if(['name','day','duration'].includes(t.id)) currentWorkout()[t.id]=t.value;
 else if(t.dataset.field){
  const [i,j]=t.closest('[data-set]').dataset.set.split(':');
  currentWorkout().items[i].sets[j][t.dataset.field]=t.value;
 }else return;
 save(db,true);
};
main.addEventListener('toggle',({target:t})=>{
 if(!t.isConnected)return;
 if(t.hasAttribute('data-previous')){
  const item=currentWorkout().items[t.dataset.previous];
  if(t.open)expandedHistory.add(item);
  else expandedHistory.delete(item);
  return;
 }
 if(!t.closest('[data-set]'))return;
 const [i,j]=t.closest('[data-set]').dataset.set.split(':');
 currentWorkout().items[i].sets[j].open=t.open;
},true);
main.onchange=({target:t})=>{
 if(t.id==='day' && currentWorkout().mode==='past' && currentWorkout().items.length)return render();
 if(t.id==='exercise')exercise=t.value;
 else if(t.id==='metric')metric=t.value;
 else if(t.id==='period')period=t.value;
 else if(t.id==='muscle')muscle=t.value;
 else return;
 render();
 document.getElementById(t.id)?.focus({preventScroll:true});
};
document.onclick=event=>{
 const b=event.target.closest('[data-action]');
 if(!b)return;
 const {action,i}=b.dataset;
 const w=currentWorkout();
 switch(action){
  case 'progressView':
   progressView=i;
   render();
   main.querySelector('[aria-pressed=true]').focus({preventScroll:true});
   return;
  case 'showExercise':
   exercise=i;
   metric='result';
   progressView='exercise';
   render();
   $('#exercise').focus({preventScroll:true});
   window.scrollTo(0,0);
   return;
  case 'close':return modal.close();
  case 'settings':return settings();
  case 'library':return picker(false);
  case 'add':return picker(true);
  case 'create':case 'createAdd':return exerciseForm(action==='createAdd');
  case 'editExercise':case 'editFromPicker':return exerciseForm(action==='editFromPicker',store.find(db,i));
  case 'pick':return appendExercise(store.find(db,i));
  case 'info':{
   const e=store.find(db,i);
   return show(e.name,'<p>Tracked by '+(e.time?'time in seconds':'reps')+' and optional weight.</p>'+muscleInfo(e)+button('library','Back to library','soft wide'));
  }
  case 'export':return download(JSON.stringify(db),'repbook');
  case 'plan':case 'past':
   db.active={id:store.sessionId(db),name:'Workout',mode:action,day:localDay(),unit:db.unit,start:Date.now(),items:[]};
   break;
  case 'runPlan':case 'editPlan':
   db.active={...structuredClone(db.plans[i]),planId:db.plans[i].id};
   if(action==='runPlan'){
    db.active.id=store.sessionId(db);
    delete db.active.mode;
    delete db.active.day;
    db.active.start=Date.now();
   }
   window.scrollTo(0,0);
   break;
  case 'deletePlan':
   if(confirm('Delete this planned workout?'))db.plans.splice(i,1);
   break;
  case 'start':
   db.active=newWorkout((routines[i]||[]).map(number=>'builtin-'+number),i?i+' day':'Workout');
   break;
  case 'template':
   if(db.active)return toast('Finish or discard your current workout first');
   db.active=newWorkout(db.history[i].items.map(item=>item.exerciseId));
   location.hash='workout';
   break;
  case 'addSet':{
   const sets=w.items[i].sets;
   sets.push({...sets.at(-1)});
   break;
  }
  case 'deleteSet':{
   const [a,j]=i.split(':');
   const sets=w.items[a].sets;
   if(sets.length===1){if(confirm('Remove this exercise and its only set?'))w.items.splice(a,1);}
   else if(confirm('Remove this set?'))sets.splice(j,1);
   break;
  }
  case 'up':case 'down':return moveExercise(w.items,Number(i),action);
  case 'remove':if(confirm('Remove this exercise and its sets?'))w.items.splice(i,1);break;
  case 'edit':{
   const original=db.history[i];
   const draft=JSON.parse(JSON.stringify(original));
   draft.mode='past';
   draft.day=localDay(new Date(original.start));
   draft.duration=durationMinutes(original);
   db.edit={workoutId:original.id,draft};
   window.scrollTo(0,0);
   break;
  }
  case 'discard':
   if(db.edit&&w===db.edit.draft){
    if(!confirm('Discard your edits?'))return;
    db.edit=null;
    window.scrollTo(0,0);
   }else if(confirm('Discard this workout?'))db.active=null;
   break;
  case 'delete':if(confirm('Permanently delete this workout?'))db.history.splice(i,1);break;
  case 'finish':return finish(w);
  default:return;
 }
 save();render();
};
window.onhashchange=()=>{modal.close();render();window.scrollTo(0,0);};
const refresh=()=>{if(!dirty)location.reload();};
if(storage.load)storage.subscribe?.(refresh);
else storage.subscribe?.(key,refresh);
$('.icon').innerHTML=icon('settings');
render();
})();
