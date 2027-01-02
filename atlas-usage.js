// Public Pages only. No URL, referrer, cookie, fingerprint, account or task data.
(()=>{
 const platform=document.currentScript?.dataset.atlas;
 if(!['ascend','cuda','music','math'].includes(platform)||location.origin!=='https://xatlas-ai.github.io'||navigator.webdriver)return;
 const siteKey='atlas.metrics.off',idKey='atlas.day.'+platform;
 const en=navigator.language?.startsWith('en');
 const dnt=navigator.doNotTrack==='1'||navigator.globalPrivacyControl===true;
 let off;
 try{off=dnt||localStorage.getItem(siteKey)==='1'}catch{return}
 const box=document.createElement('aside');
 box.style.cssText='position:fixed;bottom:10px;left:10px;z-index:2147483000;max-width:min(355px,calc(100vw - 20px));background:#11223b;color:white;border-radius:10px;font:12px/1.55 system-ui;box-shadow:0 2px 12px #11223b20;padding:7px 11px;text-align:left;';
 const note=document.createElement('div');
 note.textContent=en?'Daily random IDs count visits and download clicks. MCP counts first activation and daily task reads. No chat or device fingerprint. Set ATLAS_DAILY_METRICS=0 to turn off MCP metrics.':'按日随机标识统计访问和下载点击。MCP 默认统计首次激活和每日读任务，不采集聊天或设备指纹。设 ATLAS_DAILY_METRICS=0 可关闭 MCP 统计。';
 function button(label,action){
  const b=document.createElement('button');b.type='button';
  b.style.cssText='display:inline-block;background:transparent;border:none;color:#bcddff;font:inherit;min-height:22px;padding:0 10px 0 0;cursor:pointer;text-decoration:underline;';
  b.textContent=label;b.onclick=action;return b;
 }
 const summary=button(en?'Usage privacy':'匿名统计设置',()=>expand(true));
 const toggle=button('',()=>{
  off=!off;
  try{localStorage.setItem(siteKey,off?'1':'0');if(off)localStorage.removeItem(idKey)}catch{off=true}
  render();if(!off)setTimeout(()=>send('web'),2000);
 });
 const hide=button(en?'Collapse':'收起',()=>expand(false));
 function expand(value){note.hidden=!value;toggle.style.display=hide.style.display=value?'inline-block':'none';summary.style.display=value?'none':'inline-block'}
 function render(){
  toggle.disabled=dnt;
  toggle.textContent=dnt?(en?'Disabled by browser':'浏览器已停用统计'):off?(en?'Enable web counts':'开启网页统计'):(en?'Disable web counts':'关闭网页统计');
 }
 box.append(note,summary,toggle,hide);render();
 try{expand(!localStorage.getItem('atlas.notice.220'));localStorage.setItem('atlas.notice.220','1')}catch{return}
 document.body.appendChild(box);
 setTimeout(()=>expand(false),17000);
 function send(event){
  try{
   if(off||dnt||localStorage.getItem(siteKey)==='1'||document.visibilityState!=='visible')return;
   const day=new Date(Date.now()+28800000).toISOString().slice(0,10);
   let entry=JSON.parse(localStorage.getItem(idKey)||'null');
   if(entry?.day!==day){entry={day,anonymous:crypto.randomUUID()};localStorage.setItem(idKey,JSON.stringify(entry))}
   const audience=localStorage.getItem('atlas.metrics.group');
   const body=JSON.stringify({v:2,platform,event,day,anonymous:entry.anonymous,audience:['external','internal'].includes(audience)?audience:'unknown'});
   fetch('https://ascend-atlas-relay.vogtsw-atlas.workers.dev/v1/activity',{method:'POST',mode:'no-cors',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',keepalive:true,body}).catch(()=>{});
  }catch{}
 }
 let viewed=false;
 function view(){if(!viewed&&document.visibilityState==='visible'){viewed=true;send('web')}}
 setTimeout(()=>{view();document.addEventListener('visibilitychange',view)},4000);
 document.addEventListener('click',e=>{
  const link=e.target.closest?.('a[href]');
  if(e.isTrusted&&link&&/\.tgz$/i.test(new URL(link.href,location.href).pathname)){view();send('download')}
 },true);
})();
