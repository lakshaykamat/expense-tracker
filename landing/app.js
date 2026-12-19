const endpoint='https://api.github.com/repos/lakshaykamat/expense-tracker/releases/latest';
const releases='https://github.com/lakshaykamat/expense-tracker/releases/latest';
const allowed=url=>{try{const u=new URL(url);return u.protocol==='https:'&&u.hostname==='github.com'&&u.pathname.startsWith('/lakshaykamat/expense-tracker/releases/')}catch{return false}};
function display(release,source){
 const apk=release.assets?.find(asset=>asset.name?.toLowerCase().endsWith('.apk')&&allowed(asset.browser_download_url));
 if(!apk||!release.tag_name||!Number.isFinite(apk.size)||!Number.isFinite(Date.parse(release.published_at)))throw Error('Incomplete release');
 document.querySelectorAll('[data-apk]').forEach(a=>a.href=apk.browser_download_url);
 document.querySelector('#release-version').textContent=release.tag_name;
 document.querySelector('#release-date').textContent=new Intl.DateTimeFormat('en',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(release.published_at));
 document.querySelector('#release-size').textContent=`${(apk.size/1024/1024).toFixed(1)} MB · Android 10+`;
 document.querySelector('#release-status').textContent=source==='live'?'Latest published release · Direct from GitHub':'Last available release details · Check GitHub for updates';
 document.querySelector('.release-link').href=allowed(release.html_url)?release.html_url:releases;
}
async function load(){
 let fallback;
 try{fallback=JSON.parse(localStorage.getItem('spendra-release'));}catch{}
 try{if(fallback)display(fallback,'cached')}catch{}
 try{const res=await fetch('release.json');if(res.ok){fallback=await res.json();display(fallback,'bundled')}}catch{}
 try{const res=await fetch(endpoint,{headers:{Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(8000)});if(!res.ok)throw Error(res.status);const release=await res.json();display(release,'live');try{localStorage.setItem('spendra-release',JSON.stringify(release))}catch{}}catch{if(!fallback)document.querySelector('#release-status').textContent='Release details are unavailable. Open GitHub to choose the latest APK.'}
}
document.querySelector('#year').textContent=new Date().getFullYear();
load();
