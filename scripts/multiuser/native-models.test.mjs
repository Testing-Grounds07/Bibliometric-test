import test from 'node:test';
import assert from 'node:assert/strict';
import {executeModel} from './native-models.mjs';
import {researchResource} from './research-store.mjs';

test('queued old model assets cannot run under a new profile after restart',async()=>{
 const computations={modelProfile:async()=> 'b'.repeat(64),researchIntegration:{runner:{nativeModels:{keywords:{preset_id:'p'}}}}};
 await assert.rejects(executeModel(computations,{id:'queued',stage:'keywords'},{works:[]},{modelOperatorIdentity:'a'.repeat(64)}),/Queued model assets changed/);
});
test('model-bearing plans and sessions use the model queue',()=>{
 const plan=steps=>({operation:'research-unified',request:{input_json:JSON.stringify({plan:{steps}})}});
 assert.equal(researchResource(plan([{stage:'text_model',parameters:{operation:'encode'}}])),'model');
 assert.equal(researchResource(plan([{stage:'native',parameters:{operation:'description'}}])),'model');
 assert.equal(researchResource(plan([{stage:'native',parameters:{operation:'network'}}])),'cpu');
 assert.equal(researchResource({operation:'research-session'}),'model');
});
