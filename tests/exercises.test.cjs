const test = require('node:test');
const assert = require('node:assert/strict');
const store = require('../exercise-store.js');

const add=(db,name,time=false)=>store.writeExercise(db,{name,time});
const set=notes=>({...store.blank(),notes,result:'8',rir:'1',weight:'22.5',rest:'90',negative:'3'});
const workout=items=>({name:'Upper',unit:'kg',start:100,end:200,items});
const oldItem=(name,time=false)=>({name,time,sets:[set(name)]});
const decode=data=>store.decode(JSON.stringify(data));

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

test('reject malformed v2 imports and duplicate identities',()=>{
 const db=store.empty();
 const a=add(db,'One'),b=add(db,'Two');
 assert.throws(()=>decode({...db,custom:[a,{...b,id:a.id}]}),/Duplicate exercise ID/);
 assert.throws(()=>decode({...db,custom:[a,{...b,name:' ONE ',archived:true}]}),/Duplicate exercise name/);
 assert.throws(()=>decode({...db,custom:[{...a,name:'Bench  Press'}]}),/Duplicate exercise name/);
 assert.throws(()=>decode({...db,custom:[{...a,id:'builtin-001'}]}),/Invalid exercise UUID/);
 assert.throws(()=>decode({...db,active:workout([{exerciseId:'unknown',sets:[set('')]}])}),/reference/);
 assert.throws(()=>decode({...db,version:99}));
});
