'use strict';

// The record schema belongs to Repbook. Keep the framework's string adapters
// usable for recovery snapshots and installations with a custom backend.
function repbookDatabase(legacy){
 const name=PWA.storageKey('repbook');
 const session={keyPath:'id',indexes:{day:{},exerciseIds:{multiEntry:true}}};
 const schema={
  exercises:{keyPath:'id',indexes:{normalizedName:{unique:true}}},
  workouts:session,plans:session,drafts:{keyPath:'id'},meta:{keyPath:'id'}
 };
 const stores=Object.keys(schema);
 const db=PWA.storage.indexedDB(name,{version:1,stores:schema});
 let revision,committed;
 const channel=typeof BroadcastChannel==='function'?new BroadcastChannel(name):null;

 function transaction(scope,run){
  return db.transaction(scope,'readwrite',(table,guard)=>{
   table('meta').get('revision').onsuccess=guard(row=>run(table,guard,row?.value));
  });
 }

 function drafts({active,edit}){
  return new Map([['active',{id:'active',value:active}],['edit',{id:'edit',value:edit}]]);
 }
 function records({custom,history,plans,active,edit,...settings}){
  const sessions=list=>new Map(list.map(value=>[value.id,{
   id:value.id,day:value.day||PWA.localDay(new Date(value.start)),
   exerciseIds:[...new Set(value.items.map(item=>item.exerciseId))],value
  }]));
  const exercises=new Map(custom.map(value=>[value.id,{
   id:value.id,normalizedName:ExerciseStore.normalize(value.name),value
  }]));
  const ids=list=>list.map(w=>w.id);
  const state={id:'state',settings,custom:ids(custom),history:ids(history),plans:ids(plans)};
  return {exercises,workouts:sessions(history),plans:sessions(plans),drafts:drafts({active,edit}),meta:new Map([['state',state]])};
 }
 function read(table,guard,done){
  const rows={};
  let remaining=stores.length;
  for(const key of stores)table(key).getAll().onsuccess=guard(list=>{
   rows[key]=new Map(list.map(row=>[row.id,row]));
   if(--remaining===0)done(rows);
  });
 }
 function assemble(rows){
  const state=rows.meta.get('state');
  function ordered(key,ids){
   const entries=rows[key];
   if(entries.size!==ids.length)throw Error('Inconsistent record count.');
   return ids.map(id=>{
    const value=entries.get(id).value;
    if(value.id!==id)throw Error('Inconsistent record ID.');
    return value;
   });
  }
  const data={...state.settings,custom:ordered('exercises',state.custom),
   history:ordered('workouts',state.history),plans:ordered('plans',state.plans),
   active:rows.drafts.get('active').value,edit:rows.drafts.get('edit').value};
  if(data.edit===undefined)delete data.edit;
  return ExerciseStore.validate(data);
 }
 function write(table,changes,nextRevision){
  for(const [key,rows] of Object.entries(changes)){
   const target=table(key);
   const before=committed?.[key]||new Map();
   // Release unique names before a restore swaps names between UUIDs.
   for(const [id,row] of before){
    if(!rows.has(id)||row.normalizedName!==rows.get(id).normalizedName)target.delete(id);
   }
   for(const [id,row] of rows){
    if(JSON.stringify(before.get(id))!==JSON.stringify(row))target.put(row);
   }
  }
  table('meta').put({id:'revision',value:nextRevision});
 }
 async function load(readLegacy){
  // Check again under the write lock in case two tabs upgrade together.
  const initialized=await db.get('meta','revision');
  const raw=initialized?null:await readLegacy();
  let data;
  await transaction(stores,(table,guard,current)=>{
   read(table,guard,rows=>{
    if(current!==undefined){
     if(!Number.isSafeInteger(current)||current<1)throw Error('Invalid database revision.');
     data=assemble(rows);
     revision=current;
     return;
    }
    if(initialized||stores.some(key=>rows[key].size))throw Error('Incomplete database.');
    const initial=raw===null?ExerciseStore.empty():ExerciseStore.decode(raw);
    const expected=records(initial);
    write(table,expected,1);
    read(table,guard,saved=>{
     data=assemble(saved);
     for(const key of stores){
      for(const [id,row] of expected[key]){
       if(JSON.stringify(saved[key].get(id))!==JSON.stringify(row))throw Error('Migration verification failed.');
      }
     }
     if(saved.meta.get('revision')?.value!==1)throw Error('Missing migration marker.');
     revision=1;
    });
   });
  });
  committed=records(structuredClone(data));
  return data;
 }
 async function save(snapshot,onlyDrafts){
  const changes=onlyDrafts?{drafts:drafts(snapshot)}:records(ExerciseStore.validate(snapshot));
  await transaction(onlyDrafts?['drafts','meta']:stores,(table,guard,current)=>{
   if(current!==revision)throw Error('Another window changed your workouts. Reload before saving.');
   write(table,changes,current+1);
  });
  Object.assign(committed,changes);
  revision++;
  channel?.postMessage(revision);
 }
 return {load,save,get:key=>legacy.get(key),subscribe(changed){
  if(channel)channel.onmessage=event=>{if(event.data>revision)changed();};
 }};
}
