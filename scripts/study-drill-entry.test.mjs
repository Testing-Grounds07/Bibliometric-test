import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/conservative-atlas/multiuser-workspace.js',import.meta.url),'utf8');
const start=source.indexOf(' async function drill('),end=source.indexOf('\n }',start)+3,body=source.slice(start,end);
function fixture({core=false,legacy=false,viewer=false}={}){
 const calls=[],graph={_projectId:'project',nodes:[{id:'W1',cluster:2},{id:'W2',cluster:2},{id:'W3',cluster:3}],minimumSupport:4,order:'all',maximumOrder:7,...(!legacy?{_studyView:{resultId:'exact-parent',step:'groups',run:0,layer:0}}:{}),...(core?{studyDisplay:{title:'Core whole groups'}}:{})},context={project:{id:'project'},remote:{canCompute:!viewer},readOnly:legacy,message(){},rebuild:async settings=>calls.push(['legacy',settings]),window:{atlasSharedCanvas:{graph:()=>graph},ATLAS_STUDY:{canvasStage:(target,kind,settings)=>{calls.push({target,kind,settings});return {promise:Promise.resolve('retained-child')};}}}};
 vm.createContext(context);vm.runInContext(body,context);return {context,graph,calls};
}
test('native shared cluster drill enters the exact continuation with all selected anchors rather than rebuilding the legacy packet',async()=>{
 const h=fixture();assert.equal(await h.context.drill(2),'retained-child');assert.equal(h.calls.length,1);assert.equal(h.calls[0].target,h.graph);assert.equal(h.calls[0].kind,'drill');assert.deepEqual(JSON.parse(JSON.stringify(h.calls[0].settings)),{mode:'strict',anchors:['W1','W2'],minimumSupport:4,order:'all',cap:7});
});
test('core full-cluster drill is explicitly unavailable and cannot silently become a one-paper ego result',async()=>{const h=fixture({core:true});await assert.rejects(h.context.drill(2),/unavailable for this core method.*result table/);assert.deepEqual(h.calls,[]);});
test('viewer, wrong project, unassigned cluster and historical maps never launch a drill',async()=>{
 const viewer=fixture({viewer:true});await assert.rejects(viewer.context.drill(2),/editor or owner/);assert.deepEqual(viewer.calls,[]);
 const wrong=fixture();wrong.graph._projectId='elsewhere';await assert.rejects(wrong.context.drill(2),/original project/);assert.deepEqual(wrong.calls,[]);
 const unassigned=fixture();await assert.rejects(unassigned.context.drill(0),/assigned group/);assert.deepEqual(unassigned.calls,[]);
 const legacy=fixture({legacy:true});await assert.rejects(legacy.context.drill(2),/historical map is preserved/);assert.deepEqual(legacy.calls,[]);
});
