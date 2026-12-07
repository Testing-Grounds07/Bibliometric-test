import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,writeFile,readFile,access,rm} from 'node:fs/promises';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {verifyOwner} from './verify-owner.mjs';

function request(route,{cookie,host='127.0.0.1:8088'}={}){return new Promise((resolve,reject)=>{
 const call=http.request({hostname:'127.0.0.1',port:8088,path:route,headers:{host,...(cookie?{cookie}:{})},agent:false},response=>{const chunks=[];response.on('data',chunk=>chunks.push(chunk));response.on('error',reject);response.on('end',()=>resolve({status:response.statusCode,headers:response.headers,body:Buffer.concat(chunks).toString()}));});call.on('error',reject);call.end();
});}
async function missing(filename){await assert.rejects(access(filename),error=>error.code==='ENOENT');}

test('real one-shot listener verifies signed mocked Google flow, retries cleanly, and never contacts a provider',{timeout:30000},async()=>{
 const temporary=await mkdtemp(path.join(os.tmpdir(),'bibliomap-owner-proof-test-')),credentials=path.join(temporary,'fake-client.json'),issuer='https://accounts.google.com',clientId='owner-verifier-fixture',email='owner@example.test';
 await writeFile(credentials,JSON.stringify({web:{client_id:clientId,client_secret:'fake-client-secret',redirect_uris:['http://127.0.0.1:8088/auth/callback','https://mx5.io/auth/callback']}}));
 const keys=generateKeyPairSync('rsa',{modulusLength:2048}),jwk={...keys.publicKey.export({format:'jwk'}),kid:'owner-verifier-fixture',use:'sig',alg:'RS256'};
 const originalFetch=globalThis.fetch,originalLog=console.log,originalNow=Date.now;let clock=originalNow(),startUrl,authorization,mode,tokenCalls=0,fetchCalls=0,server;
 Date.now=()=>clock;console.log=(...values)=>{if(String(values[0]).startsWith('Owner verification: '))startUrl=new URL(String(values[0]).slice('Owner verification: '.length));};
 globalThis.fetch=async(target,options={})=>{
  const url=new URL(String(target));assert.equal(url.origin,issuer,'No real network call is allowed');fetchCalls++;
  if(url.pathname==='/.well-known/openid-configuration')return Response.json({issuer,authorization_endpoint:issuer+'/authorize',token_endpoint:issuer+'/token',jwks_uri:issuer+'/jwks',id_token_signing_alg_values_supported:['RS256'],response_types_supported:['code'],subject_types_supported:['public']});
  if(url.pathname==='/jwks')return Response.json({keys:[jwk]});
  assert.equal(url.pathname,'/token');tokenCalls++;const parameters=new URLSearchParams(String(options.body));assert.equal(createHash('sha256').update(parameters.get('code_verifier')).digest('base64url'),authorization.searchParams.get('code_challenge'));
  const header=Buffer.from(JSON.stringify({alg:'RS256',kid:jwk.kid})).toString('base64url'),payload=Buffer.from(JSON.stringify({iss:issuer,sub:'real-provider-opaque-subject',aud:clientId,iat:Math.floor(clock/1000),exp:Math.floor(clock/1000)+7200,nonce:mode==='nonce'?'incorrect-nonce':authorization.searchParams.get('nonce'),email:mode==='email'?'another@example.test':email,email_verified:true})).toString('base64url');
  let signature=sign('RSA-SHA256',Buffer.from(header+'.'+payload),keys.privateKey).toString('base64url');if(mode==='signature')signature=(signature[0]==='A'?'B':'A')+signature.slice(1);if(mode==='exchange-expiry')clock+=600001;
  return Response.json({access_token:'fake-access-token',token_type:'Bearer',id_token:header+'.'+payload+'.'+signature});
 };
 try{
  for(const scenario of ['success','nonce','state','email','signature','exchange-expiry','entry-expiry','write-collision']){
   mode=scenario;clock=originalNow();startUrl=null;authorization=null;const output=path.join(temporary,scenario+'.json');server=await verifyOwner({credentials,output,email});assert(server.listening);assert(startUrl);
   if(scenario==='success'){
    assert.equal((await request('http://[')).status,400);assert(server.listening);assert.equal((await request('/verified')).status,404);assert.equal((await request(startUrl.pathname,{host:'wrong.example'})).status,400);
   }
   const started=await request(startUrl.pathname);assert.equal(started.status,302);authorization=new URL(started.headers.location);assert.equal(authorization.origin,issuer);assert.equal(authorization.searchParams.get('code_challenge_method'),'S256');assert.equal(authorization.searchParams.get('login_hint'),email);
   const cookie=started.headers['set-cookie'][0].split(';')[0];assert.match(started.headers['set-cookie'][0],/HttpOnly; SameSite=Lax/);assert.equal((await request(startUrl.pathname)).status,403);
   const state=scenario==='state'?'wrong-state':authorization.searchParams.get('state'),callback='/auth/callback?code=fake-provider-code&state='+encodeURIComponent(state),before=tokenCalls;
   assert.equal((await request(callback)).status,403);assert.equal(tokenCalls,before,'An unauthorized callback must not consume the legitimate flow');
   if(scenario==='entry-expiry')clock+=600001;if(scenario==='write-collision')await writeFile(output,'original-proof-must-remain');
   const result=await request(callback,{cookie});
   if(scenario==='success'){
    assert.equal(result.status,302);assert.equal(result.headers.location,'/verified');const proof=JSON.parse(await readFile(output,'utf8'));assert.equal(proof.subject,'real-provider-opaque-subject');assert.equal(proof.clientId,clientId);assert.equal(proof.email,email);assert.equal(proof.issuer,issuer);for(const field of ['token','access_token','id_token','session','role'])assert.equal(Object.hasOwn(proof,field),false);
    assert.equal((await request('/verified')).status,200);assert.equal((await request(callback,{cookie})).status,403);assert.equal(tokenCalls,before+1);
   }else{
    assert.equal(result.status,scenario==='entry-expiry'?410:403);assert.equal(server.listening,false,'Terminal consumed/expired flow releases8088 for a new attempt');
    if(scenario==='write-collision')assert.equal(await readFile(output,'utf8'),'original-proof-must-remain');else await missing(output);
    if(['state','entry-expiry'].includes(scenario))assert.equal(tokenCalls,before);
   }
   await new Promise(resolve=>server.close(()=>resolve()));server=null;
  }
  assert(fetchCalls>0);
 }finally{
  if(server){server.closeAllConnections();await new Promise(resolve=>server.close(()=>resolve()));}
  globalThis.fetch=originalFetch;console.log=originalLog;Date.now=originalNow;
  assert(path.resolve(temporary).startsWith(path.resolve(os.tmpdir())+path.sep));await rm(temporary,{recursive:true,force:true});
 }
});
