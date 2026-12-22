import {execFileSync} from 'node:child_process';
import {appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const prefix = 'codex/framework-';
const sha = /^[0-9a-f]{40}$/;
const git = (...args) => execFileSync('git', args, {encoding:'utf8'}).trim();

export async function propose({api,repo,base,commit,tree,pinned,candidate,run}) {
  if (!sha.test(candidate)) throw Error('Invalid framework commit');
  const branch = prefix + candidate;
  const owner = repo.split('/')[0];
  const baseRef = await api('git/ref/heads/' + encodeURIComponent(base));
  if (baseRef.object.sha !== commit) throw Error('Base branch advanced. Rerun the check.');
  const title = 'Update PWA framework to ' + candidate.slice(0,10);
  const change = await api('git/trees',{
    base_tree:tree,
    tree:[
      {path:'framework',mode:'160000',type:'commit',sha:candidate}
    ]
  });
  // A retry after a failed PR creation may find the branch already pushed.
  // Never overwrite a branch that someone has edited.
  const refs = await api('git/matching-refs/heads/' + branch);
  const existing = refs.find(ref=>ref.ref==='refs/heads/'+branch);
  if (existing) {
    const previous = await api('git/commits/'+existing.object.sha);
    if (previous.tree.sha!==change.sha || previous.parents.length!==1 || previous.parents[0].sha!==commit)
      throw Error('Existing update branch differs from tested changes. Review it manually.');
  } else {
    const next = await api('git/commits',{message:title,tree:change.sha,parents:[commit]});
    await api('git/refs',{ref:'refs/heads/'+branch,sha:next.sha});
  }
  const pr = await api('pulls',{
    head:branch,base,title,draft:true,
    body:'Updates the framework pin. Pages generates the offline release from the merged source.\n\n'+
      'Review [framework changes](https://github.com/'+owner+'/pwa-framework/compare/'+pinned+'...'+candidate+
      ') and the [successful browser checks]('+run+'). Mark ready and merge to adopt this update.'
  });
  console.log(pr.html_url);
}

export function skipReason(pulls, candidate, repo) {
  for (const pull of pulls) {
    if (pull.head.repo?.full_name!==repo) continue;
    if (pull.head.ref===prefix+candidate) return 'Already proposed this revision.';
    if (pull.state==='open' && pull.head.ref.startsWith(prefix)) return 'Waiting for the open update PR.';
  }
}

async function main() {
  const [mode,candidate] = process.argv.slice(2);
  if (!sha.test(candidate)) throw Error('Invalid candidate');
  const {GITHUB_REPOSITORY:repo,GITHUB_REF_NAME:base,GITHUB_SHA:commit,GITHUB_RUN_ID:id} = process.env;
  const api = (endpoint,body) => {
    const args=['api','repos/'+repo+'/'+endpoint];
    if (body) args.push('--method','POST','--input','-');
    return JSON.parse(execFileSync('gh',args,{encoding:'utf8',input:JSON.stringify(body)}));
  };
  // Look up closed proposals separately so declining an update sticks.
  const head = encodeURIComponent(repo.split('/')[0]+':'+prefix+candidate);
  const prior = api('pulls?state=all&head='+head);
  let reason=skipReason(prior,candidate,repo);
  for(let page=1;!reason;page++){
    const open=api('pulls?state=open&per_page=100&page='+page);
    reason=skipReason(open,candidate,repo);
    if(open.length<100) break;
  }
  if(reason) return console.log(reason);
  if(mode==='plan') return appendFileSync(process.env.GITHUB_OUTPUT,'candidate='+candidate+'\n');
  if(mode!=='propose') throw Error('Expected plan or propose');
  await propose({
    api,repo,base,commit,candidate,pinned:git('rev-parse','HEAD:framework'),tree:git('rev-parse','HEAD^{tree}'),
    run:'https://github.com/'+repo+'/actions/runs/'+id
  });
}

if (import.meta.url===pathToFileURL(process.argv[1]).href) await main();
