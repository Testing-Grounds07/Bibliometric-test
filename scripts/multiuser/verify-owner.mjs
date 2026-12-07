// One-use, operator-started identity verification. This tool never creates an
// app user, membership or session. Migration remains an explicit later step.
import http from 'node:http';
import path from 'node:path';
import {writeFile,readFile,access} from 'node:fs/promises';
import {randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import * as oidc from 'openid-client';

const equal=(left,right)=>{const a=Buffer.from(left||''),b=Buffer.from(right||'');return a.length===b.length&&timingSafeEqual(a,b);};
export function ownerProof(claims,{issuer,clientId,email,flowId,now=Date.now()}){
 if(claims.iss!==issuer||typeof claims.sub!=='string'||!claims.sub||claims.sub.length>255||claims.email_verified!==true||typeof claims.email!=='string'||claims.email.toLowerCase()!==email.toLowerCase())throw Error('The verified Google identity does not match the selected owner.');
 const audience=Array.isArray(claims.aud)?claims.aud:[claims.aud];
 if(!audience.includes(clientId)||audience.length>1&&claims.azp!==clientId)throw Error('The identity was issued for another application.');
 return {schema_version:'bibliomap.owner-proof.v1',issuer:claims.iss,subject:claims.sub,email:claims.email.toLowerCase(),name:String(claims.name||claims.email).slice(0,200),verifiedAt:new Date(now).toISOString(),clientId,flowId,callbackOrigin:'http://127.0.0.1:8088'};
}

export async function verifyOwner({credentials,output,email}){
 if(!path.isAbsolute(output)||!email||!/^\S+@\S+\.\S+$/.test(email))throw Error('Choose a private absolute proof path and the expected owner email.');
 try{await access(output);throw Error('Owner proof already exists. Select a new proof filename.');}catch(problem){if(problem.code!=='ENOENT')throw problem;}
 const downloaded=JSON.parse(await readFile(credentials,'utf8')),settings=downloaded.web;
 if(!settings?.client_id||!settings.client_secret)throw Error('Select the downloaded Google Web application client file.');
 const issuer='https://accounts.google.com',callback='http://127.0.0.1:8088/auth/callback';
 if(!settings.redirect_uris?.includes(callback)||!settings.redirect_uris.includes('https://mx5.io/auth/callback'))throw Error('Register both the local owner-verification and public app callback URLs.');
 const client=await oidc.discovery(new URL(issuer),settings.client_id,settings.client_secret);oidc.enableNonRepudiationChecks(client);
 const state=randomBytes(32).toString('base64url'),nonce=randomBytes(32).toString('base64url'),cookie=randomBytes(32).toString('base64url'),start=randomBytes(32).toString('base64url'),verifier=oidc.randomPKCECodeVerifier(),flowId=randomUUID(),startedAt=Date.now();
 const authorization=oidc.buildAuthorizationUrl(client,{redirect_uri:callback,response_type:'code',scope:'openid email profile',state,nonce,login_hint:email,code_challenge:await oidc.calculatePKCECodeChallenge(verifier),code_challenge_method:'S256'});
 let begun=false,consumed=false,verified=false;
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'");res.setHeader('Referrer-Policy','no-referrer');
  const respond=(status,text)=>{res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8'});res.end(text);};
  if(req.headers.host!=='127.0.0.1:8088'||req.method!=='GET'){respond(400,'Invalid local verification request.');return;}
  let url;try{url=new URL(req.url,'http://127.0.0.1:8088');}catch{respond(400,'Invalid local verification address.');return;}
  if(url.origin!=='http://127.0.0.1:8088'){respond(400,'Invalid local verification address.');return;}
  if(url.pathname==='/verified'){respond(verified?200:404,verified?'Google identity verified. Project activation is being prepared. You may close this tab.':'Not found.');return;}
  if(Date.now()-startedAt>600000){respond(410,'Verification expired. Restart the operator tool.');server.close();return;}
  if(url.pathname==='/start/'+start&&!begun&&!consumed){begun=true;res.writeHead(302,{Location:authorization.href,'Set-Cookie':`bm_owner_verify=${cookie}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600`});res.end();return;}
  const received=/(?:^|;\s*)bm_owner_verify=([^;]*)/.exec(req.headers.cookie||'')?.[1];
  if(url.pathname!=='/auth/callback'||!begun||consumed||!equal(received,cookie)){respond(403,'This verification is not authorized or has already been used.');return;}
  consumed=true;
  try{
   const tokens=await oidc.authorizationCodeGrant(client,url,{pkceCodeVerifier:verifier,expectedState:state,expectedNonce:nonce,idTokenExpected:true});
   if(Date.now()-startedAt>600000)throw Error('Verification expired.');
   const proof=ownerProof(tokens.claims(),{issuer,clientId:settings.client_id,email,flowId});
   await writeFile(output,JSON.stringify(proof,null,2),{flag:'wx',mode:0o600});verified=true;
   res.writeHead(302,{Location:'/verified','Set-Cookie':'bm_owner_verify=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'});res.end();
   console.log('Verified owner proof saved privately; no BiblioMap access has been granted.');
   setTimeout(()=>server.close(),60000).unref();
  }catch{respond(403,'Google identity verification failed. Restart the operator tool; no project access was granted.');server.close();}
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(8088,'127.0.0.1',resolve);});
 const timeout=setTimeout(()=>server.close(),660000);timeout.unref();server.on('close',()=>clearTimeout(timeout));
 console.log('Owner verification: http://127.0.0.1:8088/start/'+start);
 return server;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const [credentials,output,email]=process.argv.slice(2);
 if(!credentials||!output||!email)throw Error('Usage: node scripts/multiuser/verify-owner.mjs GOOGLE_CLIENT_JSON PRIVATE_PROOF_JSON OWNER_EMAIL');
 await verifyOwner({credentials,output,email});
}
