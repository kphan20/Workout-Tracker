const test = require('node:test');
const assert = require('node:assert/strict');
const store = require('../exercise-store.js');
const muscles = require('../muscle-groups.js');

test('muscle groups have unique permanent IDs and immutable display metadata',()=>{
 const ids=new Set(),names=new Set();
 assert(Object.isFrozen(muscles.all));
 for(const group of muscles.all){
  assert(Object.isFrozen(group));
  assert.match(group.id,/^[a-z]+(-[a-z]+)*$/);
  assert(group.region.trim()&&group.name.trim());
  assert(!ids.has(group.id)&&!names.has(store.normalize(group.name)));
  ids.add(group.id);
  names.add(store.normalize(group.name));
  assert(muscles.has(group.id));
  assert.equal(muscles.find(group.id),group);
 }
 for(const id of ['chest','lats','front-delts','triceps','abs','quads'])assert(muscles.has(id));
 assert.equal(muscles.find('missing'),undefined);
 assert.equal(muscles.has('constructor'),false);
});

const add=(db,name,time=false)=>store.writeExercise(db,{name,time});
const set=notes=>({...store.blank(),notes,result:'8',rir:'1',weight:'22.5',rest:'90',negative:'3'});
const workout=items=>({id:crypto.randomUUID(),name:'Upper',unit:'kg',start:100,end:200,items});
const oldItem=(name,time=false)=>({name,time,sets:[set(name)]});
const decode=data=>store.decode(JSON.stringify(data));

test('all built-ins have valid immutable targets and retain their tracking types',()=>{
 const db=store.empty();
 const entries=store.catalog(db);
 assert.equal(entries.length,29);
 store.validate(db);
 for(const e of entries){
  assert(e.primaryMuscles.length);
  assert(Object.isFrozen(e.primaryMuscles)&&Object.isFrozen(e.secondaryMuscles));
 }
 assert.deepEqual(entries.filter(e=>e.time).map(e=>e.name),['Plank','Side Plank','Wall Sit','Dead Hang','Running','Cycling']);
 assert.deepEqual(store.find(db,'builtin-001').primaryMuscles,['chest']);
});

test('custom targets survive edits and backups and reject invalid or overlapping groups',()=>{
 const db=store.empty();
 const original={name:'Floor press',time:false,primaryMuscles:['chest'],secondaryMuscles:['triceps','front-delts']};
 const entry=store.writeExercise(db,original);
 original.primaryMuscles.length=0;
 store.writeExercise(db,{id:entry.id,name:'Floor Press',time:false});
 assert.deepEqual(entry.primaryMuscles,['chest']);
 assert.deepEqual(decode(db),db);
 for(const primaryMuscles of [['triceps'],['abs','abs'],['unknown'],null,'chest']){
  const invalid={...entry,primaryMuscles};
  assert.throws(()=>store.writeExercise(db,invalid),/muscle/i);
  assert.throws(()=>decode({...db,custom:[invalid]}),/muscle/i);
 }
 assert.deepEqual(entry.primaryMuscles,['chest']);
 store.writeExercise(db,{...entry,primaryMuscles:[],secondaryMuscles:[]});
 assert.deepEqual(decode(db).custom[0].secondaryMuscles,[]);
});

test('legacy names resolve exactly across all records, including deleted entries and normalization conflicts',()=>{
 const history=workout([oldItem('Bench Press'),oldItem('Cable Row'),oldItem('Cable  Row'),oldItem('Removed',true)]);
 const old={version:1,unit:'kg',custom:[{name:'Cable Row',time:false},{name:'Cable  Row',time:false}],
  active:history,history:[history],plans:[{...history,day:'2026-12-31'}],edit:{index:0,draft:{...history,mode:'past'}}};
 const db=decode(old);
 assert.deepEqual(db.custom.map(e=>e.name),['Cable Row','Cable Row (2)','Removed']);
 assert.equal(db.custom[2].archived,true);
 for(const w of [db.active,db.history[0],db.plans[0],db.edit.draft]){
  assert.deepEqual(w.items.map(e=>e.exerciseId),['builtin-001',...db.custom.map(e=>e.id)]);
  assert.deepEqual(w.items.map(e=>e.sets),history.items.map(e=>e.sets));
 }
 assert.deepEqual(decode(db),db);
 assert.equal(old.version,1);
});

test('normalized names are reserved across the catalog and ID collisions fail',t=>{
 const db=store.empty();
 const entry=add(db,'  Cable   Row  ');
 assert.equal(entry.name,'Cable Row');
 assert.throws(()=>add(db,' bench   PRESS ',true),/already in use/);
 assert.throws(()=>add(db,'cABLE\trow'),/already in use/);
 entry.archived=true;
 assert.throws(()=>add(db,'CABLE ROW'),/archived/);
 t.mock.method(crypto,'randomUUID',()=>entry.id);
 assert.throws(()=>add(db,'Unrelated'),/collision/);
 assert.equal(db.custom.length,1);
});

test('renaming preserves IDs and stored references, deletion and tracking changes respect every usage',()=>{
 for(const location of ['active','history','plans','edit']){
  const db=store.empty();
  const {id}=add(db,'Old');
  const w=workout([{exerciseId:id,sets:[set('original')]}]);
  if(location==='active')db.active=w;
  else if(location==='edit')db.edit={draft:w};
  else db[location].push(w);
  const snapshot=JSON.stringify(w);
  const updated=store.writeExercise(db,{id,name:'New',time:false});
  assert.equal(updated.id,id);
  assert.equal(JSON.stringify(w),snapshot);
  assert.throws(()=>store.writeExercise(db,{id,name:'New',time:true}),/tracking/);
  assert.throws(()=>store.remove(db,id),/transfer/);
 }
});

test('transfers coalesce only matching entries and preserve every set and field in order',()=>{
 const db=store.empty();
 const source=add(db,'Source'),target=add(db,'Target'),other=add(db,'Other');
 const entries=[target,other,source,source,target].map((e,i)=>({exerciseId:e.id,sets:[set(String(i))]}));
 db.history.push(workout(entries));
 assert.throws(()=>store.transfer(db,source.id,source.id));
 assert.throws(()=>store.transfer(db,source.id,'builtin-024'));
 assert.throws(()=>store.transfer(db,source.id,'missing'));
 target.archived=true;
 assert.throws(()=>store.transfer(db,source.id,target.id));
 target.archived=false;
 store.transfer(db,source.id,target.id);
 assert.deepEqual(db.history[0].items,[
  {exerciseId:target.id,sets:['0','2','3','4'].map(set)},
  {exerciseId:other.id,sets:[set('1')]}
 ]);
 assert(!store.usage(db,source.id).used);
 store.remove(db,source.id);
 assert.notEqual(add(db,'source').id,source.id);
 assert.throws(()=>store.remove(db,'builtin-001'));
 assert.deepEqual(decode(db),db);
});

test('reject malformed imports and duplicate identities',()=>{
 const db=store.empty();
 const a=add(db,'One'),b=add(db,'Two');
 assert.throws(()=>decode({...db,custom:[a,{...b,id:a.id}]}),/Duplicate exercise ID/);
 assert.throws(()=>decode({...db,custom:[a,{...b,name:' ONE ',archived:true}]}),/Duplicate exercise name/);
 assert.throws(()=>decode({...db,custom:[{...a,name:'Bench  Press'}]}),/Duplicate exercise name/);
 assert.throws(()=>decode({...db,custom:[{...a,id:'builtin-001'}]}),/Invalid exercise UUID/);
 assert.throws(()=>decode({...db,active:workout([{exerciseId:'unknown',sets:[set('')]}])}),/reference/);
 assert.throws(()=>decode({...db,version:99}));
});

test('upgrade plan and history edits to stable references before sorting',()=>{
 const item={exerciseId:'builtin-001',sets:[set('unchanged')]};
 const a=workout([item]),b=workout([item]);
 delete a.id;
 delete b.id;
 const plan={...a,mode:'plan',day:'2027-01-02'};
 const old={version:2,unit:'kg',custom:[],history:[a,b],plans:[plan,{...plan,name:'Other'}],
  active:{...plan,source:0},edit:{index:1,draft:{...b,mode:'past'}}};
 const db=decode(old);
 assert.equal(db.active.id,db.plans[0].id);
 assert.equal(db.active.planId,db.plans[0].id);
 assert.equal(db.edit.workoutId,db.history[1].id);
 db.plans.reverse();
 db.history.reverse();
 assert.deepEqual(decode(db),db);
 assert.throws(()=>decode({...old,active:{...plan,source:2}}));
 assert.throws(()=>decode({...old,edit:{...old.edit,index:-1}}));
 assert.throws(()=>decode({...db,plans:[]}),/source plan/);
 assert.throws(()=>decode({...db,edit:{...db.edit,workoutId:db.history[1].id}}),/workout edit/);
 assert.throws(()=>decode({...db,history:[db.history[0],db.history[0]]}),/duplicate workout/);
});

test('reject generated workout UUID collisions during creation and migration',t=>{
 const w=workout([{exerciseId:'builtin-001',sets:[set('original')]}]);
 const db={...store.empty(),history:[w]};
 t.mock.method(crypto,'randomUUID',()=>w.id);
 assert.throws(()=>store.sessionId(db),/collision/);
 assert.throws(()=>decode({...db,version:2,history:[w,w]}),/duplicate workout/);
});
