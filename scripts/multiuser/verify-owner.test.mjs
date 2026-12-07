import test from 'node:test';
import assert from 'node:assert/strict';
import {ownerProof} from './verify-owner.mjs';
const options={issuer:'https://accounts.google.com',clientId:'selected-client',email:'owner@example.test',flowId:'one-use-flow',now:1792958400000};
const claims={iss:options.issuer,sub:'provider-subject',aud:options.clientId,email:options.email,email_verified:true,name:'Owner'};
test('owner proof binds the provider subject, verified account and selected client without granting a session',()=>{
 const proof=ownerProof(claims,options);assert.equal(proof.subject,'provider-subject');assert.equal(proof.email,options.email);assert.equal(proof.issuer,options.issuer);assert.equal(proof.clientId,options.clientId);assert.equal(proof.flowId,'one-use-flow');assert(!Object.hasOwn(proof,'token'));assert(!Object.hasOwn(proof,'session'));assert(!Object.hasOwn(proof,'role'));
});
for(const change of [{iss:'https://other.example'},{sub:''},{sub:null},{email_verified:false},{email:'other@example.test'},{aud:'another-client'},{aud:['selected-client','second-client']},{aud:['selected-client','second-client'],azp:'other-client'}])test('another or unverified identity cannot become the selected owner: '+JSON.stringify(change),()=>assert.throws(()=>ownerProof({...claims,...change},options)));
test('a correctly bound multi-audience ID token retains its original subject',()=>assert.equal(ownerProof({...claims,aud:[options.clientId,'secondary'],azp:options.clientId},options).subject,claims.sub));
