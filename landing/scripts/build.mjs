import {mkdir,cp,readFile,writeFile,rm} from 'node:fs/promises';
const api='https://api.github.com/repos/lakshaykamat/expense-tracker/releases/latest';
let release=JSON.parse((await readFile(new URL('../release.json',import.meta.url),'utf8')).replace(/^\uFEFF/,''));
try { const response=await fetch(api,{headers:{Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(10000)}); if(!response.ok) throw Error(response.status); const latest=await response.json(); if(!latest.assets?.some(a=>a.name.endsWith('.apk'))) throw Error('No APK'); release=latest; } catch(error){ console.warn('Using checked-in release fallback:',error.message); }
await rm('dist',{recursive:true,force:true});
await mkdir('dist',{recursive:true});
for(const file of ['index.html','styles.css','app.js','robots.txt','sitemap.xml','assets']) await cp(file,`dist/${file}`,{recursive:true});
await writeFile('dist/release.json',JSON.stringify(release));
await writeFile('dist/.nojekyll','');
console.log('Static production site built in landing/dist');
