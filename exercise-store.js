'use strict';

const ExerciseStore = (() => {
  const muscles=typeof module==='undefined'?MuscleGroups:require('./muscle-groups.js');
  // IDs are permanent. Muscle assignments are defaults for the usual variation.
  const builtins = [
    ['001','Bench Press',['chest'],['front-delts','triceps']],
    ['002','Overhead Press',['front-delts','side-delts'],['triceps','traps']],
    ['003','Incline Dumbbell Press',['chest','front-delts'],['triceps']],
    ['004','Lateral Raise',['side-delts'],['traps']],
    ['005','Triceps Pushdown',['triceps'],[]],
    ['006','Pull-up',['lats'],['biceps','forearms','rhomboids']],
    ['007','Barbell Row',['lats','rhomboids','traps'],['biceps','rear-delts','lower-back']],
    ['008','Lat Pulldown',['lats'],['biceps','rhomboids','forearms']],
    ['009','Face Pull',['rear-delts','rotator-cuff'],['traps','rhomboids']],
    ['010','Biceps Curl',['biceps'],['forearms']],
    ['011','Squat',['quads','glutes'],['hip-adductors','lower-back','abs']],
    ['012','Romanian Deadlift',['hamstrings','glutes'],['lower-back','forearms']],
    ['013','Leg Press',['quads','glutes'],['hip-adductors']],
    ['014','Leg Curl',['hamstrings'],['calves']],
    ['015','Calf Raise',['calves'],[]],
    ['016','Deadlift',['glutes','hamstrings','lower-back'],['quads','traps','forearms']],
    ['017','Push-up',['chest'],['triceps','front-delts','serratus','abs']],
    ['018','Dip',['chest','triceps'],['front-delts']],
    ['019','Lunge',['quads','glutes'],['hamstrings','hip-adductors','hip-abductors']],
    ['020','Hip Thrust',['glutes'],['hamstrings','hip-adductors']],
    ['021','Crunch',['abs'],['obliques']],
    ['022','Dumbbell Row',['lats','rhomboids'],['biceps','rear-delts','traps']],
    ['023','Hammer Curl',['biceps','forearms'],[]],
    ['024','Plank',['abs','obliques'],['glutes','serratus'],true],
    ['025','Side Plank',['obliques'],['abs','hip-abductors','serratus'],true],
    ['026','Wall Sit',['quads'],['glutes','calves'],true],
    ['027','Dead Hang',['forearms'],[],true],
    ['028','Running',['quads','hamstrings','glutes','calves'],['hip-flexors','tibialis-anterior','hip-abductors'],true],
    ['029','Cycling',['quads','glutes'],['hamstrings','calves','hip-flexors'],true]
  ].map(([number,name,primary,secondary,time=false]) => Object.freeze({
    id:'builtin-'+number,name,time,archived:false,
    primaryMuscles:Object.freeze(primary),secondaryMuscles:Object.freeze(secondary)
  }));
  const routines = {
    Push:['001','002','003','004','005'],
    Pull:['006','007','008','009','010'],
    Leg:['011','012','013','014','015']
  };
  const blank = () => ({weight:'',result:'',rir:'',negative:'0',positive:'0',hold:'0',rest:'',notes:''});
  const empty = () => ({version:3,unit:'lb',custom:[],history:[],plans:[],active:null});
  const clean = name => name.trim().replace(/\s+/g,' ');
  const normalize = name => clean(name).toLowerCase();
  const catalog = data => [...builtins,...data.custom];
  const find = (data,id) => builtins.find(e=>e.id===id) || data.custom.find(e=>e.id===id);
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const workouts = data => [...data.history,...data.plans,data.active,data.edit?.draft].filter(Boolean);

  function check(ok,message='Invalid workout data.'){
    if(!ok) throw new Error(message);
  }
  function usage(data,id){
    const matches = w => w?.items.some(item=>item.exerciseId===id);
    const items = workouts(data).flatMap(w=>w.items.filter(item=>item.exerciseId===id));
    return {
      used:items.length>0,
      locked:items.some(item=>item.sets.some(s=>s.result!=='')),
      history:data.history.filter(matches).length,
      plans:data.plans.filter(matches).length,
      drafts:[data.active,data.edit?.draft].filter(matches).length,
      sets:items.reduce((sum,item)=>sum+item.sets.length,0)
    };
  }
  function custom(data,id){
    const entry=data.custom.find(e=>e.id===id);
    check(entry,'Choose a custom exercise.');
    return entry;
  }
  function validateMuscles({primaryMuscles=[],secondaryMuscles=[]}){
    check(Array.isArray(primaryMuscles)&&Array.isArray(secondaryMuscles),'Invalid muscle groups.');
    const groups=[...primaryMuscles,...secondaryMuscles];
    check(groups.every(muscles.has),'Unknown muscle group.');
    check(new Set(groups).size===groups.length,'Choose each muscle group only once.');
  }
  function writeExercise(data,{id,name,time,primaryMuscles,secondaryMuscles}){
    name=clean(name);
    check(name && name.length<=80,'Enter a name of 1 to 80 characters.');
    check(typeof time==='boolean');
    const duplicate=catalog(data).find(e=>e.id!==id && normalize(e.name)===normalize(name));
    check(!duplicate,duplicate?.archived?'That name is archived. Restore it from the exercise library.':'That exercise name is already in use.');
    const existing=id===undefined?null:custom(data,id);
    const updates={name,time};
    validateMuscles({
      primaryMuscles:primaryMuscles===undefined?existing?.primaryMuscles:primaryMuscles,
      secondaryMuscles:secondaryMuscles===undefined?existing?.secondaryMuscles:secondaryMuscles
    });
    if(primaryMuscles!==undefined)updates.primaryMuscles=primaryMuscles.slice();
    if(secondaryMuscles!==undefined)updates.secondaryMuscles=secondaryMuscles.slice();
    if(existing){
      check(existing.time===time || !usage(data,id).locked,'Recorded results require the original tracking type.');
      return Object.assign(existing,updates);
    }
    const newId=crypto.randomUUID();
    check(uuid.test(newId) && !find(data,newId),'Exercise ID collision. Please try again.');
    const entry={id:newId,...updates,archived:false};
    data.custom.push(entry);
    return entry;
  }
  function remove(data,id){
    const entry=custom(data,id);
    check(!usage(data,id).used,'Archive this exercise or transfer its data before deleting it.');
    data.custom.splice(data.custom.indexOf(entry),1);
  }
  function transfer(data,from,to){
    const source=custom(data,from);
    const target=find(data,to);
    check(target && !target.archived && target.time===source.time && from!==to,'Choose another active exercise with the same tracking type.');
    check(usage(data,from).used,'There are no records to transfer.');
    for(const w of workouts(data)){
      if(!w.items.some(e=>e.exerciseId===from)) continue;
      // Coalesce only these two exercises, in the order their sets occurred.
      let first;
      w.items=w.items.filter(item=>{
        if(item.exerciseId!==from && item.exerciseId!==to) return true;
        if(!first){
          first=item;
          first.exerciseId=to;
          return true;
        }
        first.sets=first.sets.concat(item.sets);
        return false;
      });
    }
  }

  function sessionId(data){
    const id=crypto.randomUUID();
    check(uuid.test(id)&&!workouts(data).some(w=>w.id===id),'Workout ID collision. Please try again.');
    return id;
  }
  function upgradeSessions(data){
    if(data.version!==2)return validate(data);
    for(const w of [...data.history,...data.plans])w.id=crypto.randomUUID();
    if(data.active){
      const w=data.active;
      if(w.source!==undefined){
        check(Number.isInteger(w.source)&&!!data.plans[w.source]);
        w.planId=data.plans[w.source].id;
        delete w.source;
      }
      w.id=w.mode==='plan'&&w.planId?w.planId:crypto.randomUUID();
    }
    if(data.edit!=null){
      const edit=data.edit;
      check(Number.isInteger(edit.index)&&!!data.history[edit.index]);
      edit.workoutId=edit.draft.id=data.history[edit.index].id;
      delete edit.index;
    }
    data.version=3;
    return validate(data);
  }
  function validate(data){
    const units = u => ['lb','kg'].includes(u);
    check(data.version===3 && units(data.unit) && Array.isArray(data.custom) &&
      Array.isArray(data.history) && Array.isArray(data.plans));
    const ids=new Set(), names=new Set();
    for(const e of catalog(data)){
      validateMuscles(e);
      check(typeof e.name==='string' && clean(e.name) && e.name.length<=80 &&
        typeof e.time==='boolean' && typeof e.archived==='boolean');
      check(builtins.includes(e) || (typeof e.id==='string' && uuid.test(e.id)),'Invalid exercise UUID.');
      check(!ids.has(e.id),'Duplicate exercise ID.');
      check(!names.has(normalize(e.name)),'Duplicate exercise name.');
      ids.add(e.id);
      names.add(normalize(e.name));
    }
    const sessions=new Set();
    function registerSession(w){
      check(typeof w.id==='string'&&uuid.test(w.id)&&!sessions.has(w.id),'Invalid or duplicate workout UUID.');
      sessions.add(w.id);
    }
    data.history.forEach(registerSession);
    data.plans.forEach(registerSession);
    if(data.active){
      const w=data.active;
      check(w.source===undefined);
      if(w.planId!==undefined)check(data.plans.some(p=>p.id===w.planId),'Missing source plan.');
      if(w.mode==='plan'&&w.planId)check(w.id===w.planId);
      else registerSession(w);
    }
    if(data.edit!=null){
      const original=data.history.find(w=>w.id===data.edit.workoutId);
      check(original&&data.edit.index===undefined&&data.edit.draft.id===original.id,'Invalid workout edit.');
      check(data.edit.draft.mode==='past'&&data.edit.draft.unit===original.unit);
    }
    const fields=Object.keys(blank());
    function workout(w,kind){
      check(units(w.unit)&&typeof w.name==='string'&&Number.isFinite(w.start)&&Array.isArray(w.items));
      if(kind==='history')check(Number.isFinite(w.end)&&w.items.length);
      if(kind==='plan')check(typeof w.day==='string'&&/^\d{4}-\d\d-\d\d$/.test(w.day)&&Number.isFinite(Date.parse(w.day))&&w.items.length);
      for(const item of w.items){
        check(ids.has(item.exerciseId),'Unknown exercise reference.');
        check(Array.isArray(item.sets)&&item.sets.length);
        for(const s of item.sets){
          for(const k of fields)check(typeof s[k]==='string'&&(k==='notes'||s[k]===''||(/^\d*\.?\d+(e[+-]?\d+)?$/i.test(s[k])&&Number.isFinite(+s[k]))));
          if(kind==='history')check(+s.result>0);
        }
      }
    }
    data.history.forEach(w=>workout(w,'history'));
    data.plans.forEach(w=>workout(w,'plan'));
    if(data.active!==null)workout(data.active,'draft');
    if(data.edit)workout(data.edit.draft,'draft');
    return data;
  }

  // Operate on freshly parsed input. Never modify the stored v1 record.
  function decode(raw){
    const data=JSON.parse(raw);
    if(data.version!==1)return upgradeSessions(data);
    check(Array.isArray(data.custom));
    data.plans ??= [];
    const legacy=data.custom;
    data.custom=[];
    const key=e=>JSON.stringify([e.name,e.time]);
    const byName=new Map(builtins.map(e=>[key(e),e.id]));
    function register(e,archived){
      check(typeof e.name==='string' && clean(e.name) && e.name.length<=80 && typeof e.time==='boolean');
      check(!byName.has(key(e)),'Ambiguous legacy exercise.');
      const base=clean(e.name);
      let name=base, n=2;
      while(catalog(data).some(other=>normalize(other.name)===normalize(name))){
        const suffix=' ('+(n++)+')';
        name=base.slice(0,80-suffix.length).trimEnd()+suffix;
      }
      const created=writeExercise(data,{name,time:e.time});
      created.archived=archived;
      byName.set(key(e),created.id);
    }
    for(const e of legacy)register(e,false);
    for(const w of workouts(data)){
      for(const item of w.items){
        if(!byName.has(key(item)))register(item,true);
        item.exerciseId=byName.get(key(item));
        delete item.name;
        delete item.time;
      }
    }
    data.version=2;
    return upgradeSessions(data);
  }
  return {blank,empty,routines,normalize,catalog,find,usage,writeExercise,remove,transfer,validate,decode,sessionId};
})();
if(typeof module!=='undefined')module.exports=ExerciseStore;
