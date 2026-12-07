(() => {
 'use strict';
 const screen = document.getElementById('workspaceStartup'), retry = document.getElementById('workspaceStartupRetry');
 const linkedMap=/\/projects\/[0-9a-f-]+\/maps\/[0-9a-f-]+(?:\/|$)/i.test(window.location?.pathname||'');
 const needsStudy=document.body.dataset.workspaceInterface==='study';
 let linkedReady=!linkedMap,legacyReady=false,studyReady=!needsStudy,startupFailed=false,finished=false;
 const recoveryUrl=window.location.href,recoveryKey='bibliomap.startup-resource-retries.v1:'+recoveryUrl;
 let recoveryTimer=null,recoveryBlocked=false;
 function stopRecovery(){
  recoveryBlocked=true;
  if(recoveryTimer!==null){clearTimeout(recoveryTimer);recoveryTimer=null;document.getElementById('workspaceStartupMessage').textContent='The map could not finish loading. Reload to try again.';retry.hidden=false;}
 }
 function recoverResource(event,source){
  if(recoveryBlocked||finished||event instanceof ErrorEvent||!source||event.target?.integrity||event.target?.getAttribute?.('integrity'))return false;
  let url;try{url=new URL(source,recoveryUrl);}catch{return false;}
  if(url.origin!==window.location.origin||!/^\/(?:conservative-atlas|bibliomap)\/[^?#]+\.(?:m?js)$/.test(url.pathname))return false;
  if(recoveryTimer!==null)return true;
  try{
   const raw=window.sessionStorage.getItem(recoveryKey);if(raw!==null&&!/^[012]$/.test(raw))return false;
   const count=Number(raw||0);if(count>=2)return false;
   window.sessionStorage.setItem(recoveryKey,String(count+1));
   recoveryTimer=setTimeout(()=>{recoveryTimer=null;if(!recoveryBlocked&&!finished&&document.body.dataset.workspaceState!=='ready'&&window.location.href===recoveryUrl)window.location.reload();},count===0?750:1750);
   document.getElementById('workspaceStartupMessage').textContent='An app script could not download. Retrying startup ('+(count+1)+' of 2)…';
   return true;
  }catch{return false;} // No storage means no safe automatic reload budget.
 }
 window.addEventListener('securitypolicyviolation',stopRecovery);
 window.addEventListener('bibliomap:session-expired',stopRecovery);
 function finish(){
  if(finished||startupFailed||!legacyReady||!studyReady||!linkedReady)return;
  // Require parsed rules from each nonempty core file, not only a sheet object.
  // An empty or inaccessible stylesheet is not ready to reveal the interface.
  if([...document.querySelectorAll('link[data-workspace-required]')].some(link=>{try{return !link.sheet?.cssRules?.length;}catch{return true;}})){
   stopRecovery();
   startupFailed=true;
   document.body.dataset.workspaceState='error';
   document.getElementById('workspaceStartupMessage').textContent='The interface styles could not finish loading. Reload to try again.';
   retry.hidden=false;
   return;
  }
  finished=true;
  try{window.sessionStorage.removeItem(recoveryKey);}catch{/* Readiness does not depend on optional browser storage. */}
  document.body.dataset.workspaceState='ready';
  screen.remove();
  window.removeEventListener('error',failed,true);
 }
 window.addEventListener('atlas:navigation-state',event=>{
  if(!linkedMap||linkedReady)return;
  if(event.detail?.phase==='completed'){
   linkedReady=true;finish();
  }else if(event.detail?.phase==='failed'){
   stopRecovery();
   startupFailed=true;
   document.body.dataset.workspaceState='error';
   document.getElementById('workspaceStartupMessage').textContent='The saved citation map could not be opened. Reload to try again; the previous study has not been substituted.';
   retry.hidden=false;
  }
 });
 retry.onclick = () => {stopRecovery();window.location.reload();};
 function failed(event) {
  if (document.body.dataset.workspaceState === 'ready') return;
  if (event.target?.tagName !== 'SCRIPT' && !(event instanceof ErrorEvent)) return;
  const source=event.target?.tagName==='SCRIPT'?event.target.src:event.filename;
  if(source){try{if(new URL(source,window.location.href).origin!==window.location.origin)return;}catch{/* A malformed application script URL remains a startup failure. */}}
  // Browsers redact cross-origin runtime failures to this locationless event.
  // It cannot identify an application failure; owned script/resource errors still fail.
  if(event.target?.tagName!=='SCRIPT'&&!source&&!event.error&&!event.lineno&&!event.colno&&/^Script error\.?$/i.test(String(event.message||'').trim()))return;
  console.error('BiblioMap workspace startup failed:', event.message || event.target?.getAttribute?.('src') || 'Script could not load');
  startupFailed=true;
  document.body.dataset.workspaceState = 'error';
  if(recoveryTimer===null)document.getElementById('workspaceStartupMessage').textContent = 'The map could not finish loading. Reload to try again.';
  retry.hidden = false;
  if(event.target?.tagName==='SCRIPT'&&!(event instanceof ErrorEvent)){if(!recoverResource(event,source))stopRecovery();}
  else stopRecovery();
 }
 window.addEventListener('error', failed, true);
 window.atlasWorkspaceStartup = {
  complete() {
   if(startupFailed)return;
   legacyReady=true;
   if(!linkedReady)document.getElementById('workspaceStartupMessage').textContent='Opening your saved research map…';
   finish();
  },
  interfaceReady() {
   studyReady=true;
   finish();
  }
 };
})();
