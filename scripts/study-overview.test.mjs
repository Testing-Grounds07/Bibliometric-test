import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../public/conservative-atlas/study-workspace.js',import.meta.url),'utf8');
function production(name){
 const lines=source.split(/\r?\n/),start=lines.findIndex(line=>new RegExp('^(?:async )?function '+name+'\\(').test(line.trimStart()));assert(start>=0,name);
 for(let end=start;end<lines.length;end++){const candidate=lines.slice(start,end+1).join('\n');try{new vm.Script(candidate);return candidate;}catch(error){if(!(error instanceof SyntaxError))throw error;}}
 assert.fail('Unclosed function '+name);
}
function fixture({remote=true,detail={evidence:[],results:[],findings:[]},project={id:'project-a'}}={}){
 const node=(tag,text='',className='')=>({tag,text,className,children:[],append(...children){this.children.push(...children);},replaceChildren(...children){this.children=children;}});
 const page=node('section'),opened=[],moves=[],context={state:{project,detail,selection:0,navigationGeneration:0},views:new Map([['overview',page]]),remote:remote?{}:null,node,
  button:(text,callback)=>Object.assign(node('button',text),{callback}),go:id=>moves.push(id),tool:id=>moves.push(id),message:(...args)=>assert.fail('Unexpected UI failure '+args.join(' ')),
  isUnified:item=>item.backend==='unified-bnr',openResult:async id=>opened.push(['unified',id]),window:{ATLAS_PROJECT_NAMES:{openResult:async id=>opened.push(['interpretation',id])}},
  projects:{openResult:async id=>{opened.push(['native',id]);return {backend:'native'};},openSnapshot:async id=>opened.push(['finding',id]),studyState:()=>({view:null})}};
 vm.createContext(context);for(const name of ['card','openSavedFinding','findingRow','openHistoryItem','historyRow','renderOverview'])vm.runInContext(production(name),context);
 context.renderOverview();return {page,context,opened,moves,list:()=>page.children.find(child=>child.className==='study-history-list')};
}
function text(node){return [node.text,...node.children.map(text)].filter(Boolean).join(' ');}
function action(row){return row.children.find(child=>child.tag==='button');}

test('Overview merges historical findings and new analyses by recorded time, limits four and opens exact original routes',async()=>{
 const detail={evidence:[{id:'evidence-a'}],results:[
  {id:'new-analysis',question:'New shared analysis',backend:'unified-bnr',computedAt:Date.parse('2026-10-24T12:00:00Z')},
  {id:'native-analysis',method:'coupling',createdAt:Date.parse('2026-10-22T12:00:00Z')}
 ],findings:[
  {id:'oldest-map',name:'Oldest map',created_at:'2020-01-01'},
  {id:'legacy-map',name:'Historical saved map',created_at:'2026-10-23T12:00:00Z'},
  {id:'bad-date',name:'Unknown date map',created_at:'invalid'},
  {id:'latest-map',name:'Latest saved finding',created_at:'2026-10-25T12:00:00Z'}
 ]},before=JSON.stringify(detail),h=fixture({detail}),rows=h.list().children;
 assert.equal(rows.length,4);assert.deepEqual(rows.map(row=>row.children[0].tag==='strong'?row.children[0].text:row.children[0].children[0].text),['Latest saved finding','New shared analysis','Historical saved map','coupling']);
 assert.equal(JSON.stringify(detail),before,'Rendering mutated saved history ordering.');
 for(const row of rows)await action(row).callback();
 assert.deepEqual(h.opened,[['finding','latest-map'],['unified','new-analysis'],['finding','legacy-map'],['native','native-analysis']]);
});

test('Overview still presents migrated legacy-only findings and personal saved maps',()=>{
 for(const remote of [true,false]){
  const h=fixture({remote,detail:{evidence:[],results:[...(remote?[]:[{id:'unavailable-result',question:'Should not appear',computedAt:9e15}])],findings:[{id:'map',name:'Saved before upgrade',created_at:'2020-01-01'}]}});
  assert.equal(h.list().children.length,1);assert.match(text(h.list()),/Saved before upgrade/);assert.doesNotMatch(text(h.list()),/Should not appear/);
  assert.equal(action(h.list().children[0]).text,remote?'Open saved finding':'Open saved map');
 }
});

test('Overview handles missing dates and no saved work without inventing a completed result',()=>{
 const h=fixture({detail:{evidence:[],results:[],findings:[]}});assert.equal(h.list().children.length,1);assert.match(text(h.list()),/will appear here/);assert.equal(h.list().children[0].tag,'p');
 const unknown=fixture({detail:{evidence:[],results:[],findings:[{id:'unknown',name:'Undated map'},{id:'dated',name:'Dated map',created_at:'2021-01-01'}]}});
 assert.match(text(unknown.list().children[0]),/Dated map/);assert.match(text(unknown.list().children[1]),/Undated map/);
 const noProject=fixture({project:null});assert.equal(noProject.list(),undefined);assert.match(text(noProject.page),/Open your project/);
});

test('saved naming results stay visible in Overview and History and open their exact interpretation route',async()=>{
 const item={id:'retained-description',operation:'research-interpretation',method:'Cluster text interpretation',computedAt:1000},h=fixture({detail:{evidence:[],findings:[],results:[item]}});
 const recent=h.list().children[0];assert.match(text(recent),/Cluster text interpretation/);assert.match(text(recent),/Saved interpretation/);await action(recent).callback();
 const history=h.context.historyRow(item);await action(history).callback();assert.deepEqual(h.opened,[['interpretation','retained-description'],['interpretation','retained-description']]);assert.deepEqual(h.moves,[]);
});
