import {execFileSync, spawnSync} from 'node:child_process';

const args=process.argv.slice(2);
if(args.length>1 || (args.length===1 && args[0]!=='--dry-run')){
  console.error('Usage: npm run deploy [-- --dry-run]');
  process.exit(1);
}
const preview=args.includes('--dry-run') || process.env.npm_config_dry_run==='true';

const git=(...params)=>execFileSync('git',params,{encoding:'utf8'}).trim();
const changes=git('status','--porcelain','--ignore-submodules=none');
if(changes){
  console.error('Only committed changes can be deployed. Review git status and commit the intended files first.');
  if(!preview)process.exit(1);
}

const commit=git('rev-parse','HEAD');
console.log(preview?'Previewing':'Pushing',commit,'to origin/main');
const push=spawnSync('git',['push',...(preview?['--dry-run']:[]),'origin',commit+':refs/heads/main'],{stdio:'inherit'});
if(push.error)throw push.error;
if(push.status!==0)process.exit(push.status??1);
if(!preview)console.log('Check Publish Repbook in GitHub Actions. Once Pages is live, run npm run test:live.');
