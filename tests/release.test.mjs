import {test} from 'node:test';
import assert from 'node:assert/strict';
import {appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';

test('a fresh build packages a deterministic release for either app or framework changes', t=>{
  const dir=mkdtempSync(join(tmpdir(),'repbook-release-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const {assets,worker='sw.js'}=JSON.parse(readFileSync('pwa.json','utf8'));
  for(const file of ['pwa.json',worker,...assets]){
    mkdirSync(dirname(join(dir,file)),{recursive:true});
    copyFileSync(file,join(dir,file));
  }
  const run=(script,...args)=>execFileSync(process.execPath,[resolve(script),...args],{cwd:dir,stdio:'pipe'});
  const kit=command=>run('framework/kit.mjs',command);
  const build=()=>{
    kit('sync');
    kit('check');
    run('.github/scripts/package-site.mjs');
    const manifest=readFileSync(join(dir,'pwa-release.js'),'utf8');
    assert.equal(readFileSync(join(dir,'_site','pwa-release.js'),'utf8'),manifest);
    return JSON.parse(manifest.split('self.PWA_RELEASE = ')[1].trim().slice(0,-1)).version;
  };
  const original=build();
  assert.match(original,/^[a-f0-9]{20}$/);
  assert.equal(build(),original);
  const versions=new Set([original]);
  for(const file of ['app.js','framework/pwa.css']){
    appendFileSync(join(dir,file),'\n/* changed */\n');
    assert.throws(()=>kit('check'),/Stale release/);
    const changed=build();
    assert(!versions.has(changed));
    copyFileSync(file,join(dir,file));
    assert.equal(build(),original);
    versions.add(changed);
  }
});
