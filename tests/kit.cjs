const fs = require('node:fs');
const {join, resolve} = require('node:path');
const {spawnSync} = require('node:child_process');
const assert = require('node:assert/strict');
const base = resolve('tests');
const tmp = fs.mkdtempSync(join(base,'kit-test-'));
const kit = join(tmp,'kit.mjs');
const read = file => fs.readFileSync(file,'utf8');
function run(status,...args) {
  const result = spawnSync(process.execPath,[kit,...args],{encoding:'utf8'});
  assert.equal(result.status,status,result.stderr+result.stdout);
}
try {
  for(const name of ['kit.mjs','starter','icon-192.png','icon-512.png','pwa.css','pwa.js','pwa-worker.js'])
    fs.cpSync(name,join(tmp,name),{recursive:true});
  const a=join(tmp,'one'), b=join(tmp,'two');
  run(0,'create',a);
  run(0,'create',b);
  run(1,'create',a);
  run(0,'check',a,b);
  const worker=read(join(a,'sw.js'));
  fs.appendFileSync(join(a,'style.css'),'/* local brand */');
  run(1,'check',a,b);
  run(0,'sync',a,b);
  assert.notEqual(read(join(a,'sw.js')),worker);
  const custom=read(join(a,'style.css'));
  const previous=read(join(a,'sw.js'));
  fs.appendFileSync(join(tmp,'pwa.css'),'/* kit upgrade */');
  const original=read(join(b,'pwa.js'));
  fs.appendFileSync(join(b,'pwa.js'),'/* conflicting change */');
  run(1,'sync',a,b);
  assert.equal(read(join(a,'sw.js')),previous);
  assert.match(read(join(b,'pwa.js')),/conflicting change/);
  fs.writeFileSync(join(b,'pwa.js'),original);
  run(0,'sync',a,b);
  for(const dir of [a,b])assert.match(read(join(dir,'pwa.css')),/kit upgrade/);
  assert.equal(read(join(a,'style.css')),custom);
  assert.notEqual(read(join(a,'sw.js')),previous);
  run(0,'check',a,b);
  console.log('Creation, conflict protection, app releases and multi-app updates passed');
} finally {
  if(resolve(tmp).startsWith(join(base,'kit-test-')))fs.rmSync(tmp,{recursive:true});
}
