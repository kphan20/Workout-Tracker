import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {propose, releaseText, skipReason} from '../.github/scripts/framework-update.mjs';

const repo='owner/tracker', candidate='a'.repeat(40), branch='codex/framework-'+candidate;
const release=readFileSync('pwa-release.js','utf8').replaceAll('\r\n','\n');
const config=JSON.parse(readFileSync('pwa.json','utf8'));
const encoded=text=>Buffer.from(text).toString('base64');

test('only canonical release manifests can cross into the writer',()=>{
  assert.equal(releaseText(encoded(release),config),release);
  assert.throws(()=>releaseText(encoded(release+'alert(1)'),config));
  assert.throws(()=>releaseText(encoded(release.replace('app.js','other.js')),config));
});

test('an open update blocks a second proposal and declining skips that revision',()=>{
  const head={repo:{full_name:repo},ref:branch};
  assert.ok(skipReason([{head,state:'open'}],'b'.repeat(40),repo));
  assert.ok(skipReason([{head,state:'closed'}],candidate,repo));
  assert.equal(skipReason([{head,state:'closed'}],'b'.repeat(40),repo),undefined);
  assert.equal(skipReason([{head:{...head,repo:{full_name:'fork/other'}},state:'open'}],candidate,repo),undefined);
});

function mock({base='base',existing=false,tree='updated'}={}) {
  const writes=[];
  const api=(path,body)=>{
    if(body) writes.push([path,body]);
    const responses={
      'git/ref/heads/main':{object:{sha:base}},
      'git/trees':{sha:'updated'},
      ['git/matching-refs/heads/'+branch]:existing?[{ref:'refs/heads/'+branch,object:{sha:'prior'}}]:[],
      'git/commits/prior':{tree:{sha:tree},parents:[{sha:'base'}]},
      'git/commits':{sha:'new'},
      'git/refs':{},
      pulls:{html_url:'simulated PR'}
    };
    assert.ok(Object.hasOwn(responses,path),path);
    return responses[path];
  };
  const run=()=>propose({api,repo,base:'main',commit:'base',tree:'original',pinned:'prior-pin',candidate,release,run:'test'});
  return {writes,run};
}

test('proposes only a gitlink and release file, with manual review',async()=>{
  const {writes,run}=mock();
  await run();
  assert.deepEqual(writes.map(([path])=>path),['git/trees','git/commits','git/refs','pulls']);
  assert.deepEqual(writes[0][1],{base_tree:'original',tree:[
    {path:'framework',mode:'160000',type:'commit',sha:candidate},
    {path:'pwa-release.js',mode:'100644',type:'blob',content:release}
  ]});
  assert.equal(writes[2][1].ref,'refs/heads/'+branch);
  assert.equal(writes[3][1].draft,true);
  assert.ok(writes[3][1].body.includes('/compare/prior-pin...'+candidate));
  assert.equal(writes[3][1].base,'main');
});

test('refuses a stale base and preserves manual edits on retries',async()=>{
  const stale=mock({base:'moved'});
  await assert.rejects(stale.run,/advanced/);
  assert.equal(stale.writes.length,0);
  const changed=mock({existing:true,tree:'edited'});
  await assert.rejects(changed.run,/differs/);
  assert.deepEqual(changed.writes.map(([path])=>path),['git/trees']);
  const retry=mock({existing:true});
  await retry.run();
  assert.deepEqual(retry.writes.map(([path])=>path),['git/trees','pulls']);
});
