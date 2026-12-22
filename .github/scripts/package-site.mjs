import {copyFileSync, mkdirSync, readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';

const {assets,worker='sw.js'}=JSON.parse(readFileSync('pwa.json','utf8'));
for(const file of [...assets,worker,'pwa-release.js']){
  const target=join('_site',file);
  mkdirSync(dirname(target),{recursive:true});
  copyFileSync(file,target);
}
