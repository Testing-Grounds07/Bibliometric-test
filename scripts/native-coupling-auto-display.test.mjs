import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync('public/conservative-atlas/app.js','utf8');
function production(name){const lines=source.split(/\r?\n/),start=lines.findIndex(line=>line.startsWith('function '+name+'('));assert(start>=0);for(let end=start;end<lines.length;end++){const value=lines.slice(start,end+1).join('\n');try{new vm.Script(value);return value;}catch{}}assert.fail(name);}
function fixture(status='supported_sampled_range'){
 const elements=new Map();
 class Element{
  constructor(tag,text=''){this.tag=tag;this.text=text;this.childNodes=[];this.style={};this.attributes={};this.hidden=false;this.open=false;this.classList={toggle(){}};this.value='';this.options=[];}
  set id(value){this._id=value;elements.set(value,this);}get id(){return this._id;}
  append(...items){for(const item of items){item.parentElement=this;this.childNodes.push(item);}}
  replaceChildren(...items){this.childNodes=[];this.text='';this.append(...items);}
  after(item){assert(this.parentElement);const siblings=this.parentElement.childNodes;siblings.splice(siblings.indexOf(this)+1,0,item);item.parentElement=this.parentElement;}
  querySelector(selector){if(selector==='summary')return this.childNodes.find(child=>child.tag==='summary');return new Element('option');}
  setAttribute(key,value){this.attributes[key]=value;}toggleAttribute(){}
  set textContent(value){this.text=value;this.childNodes=[];}get textContent(){return [this.text,...this.childNodes.map(child=>child.textContent)].join(' ');}
 }
 const make=(tag,value)=>new Element(tag,value),outer=make('section'),switches=make('section'),anchor=make('details');anchor.id='autoCPMInfo';switches.append(anchor);outer.append(switches);
 for(const id of ['minEdge','cpmSlider','clusteringMethod','couplingLabelControl','projectNetworkControls','projectReferenceControls','drillBreadcrumb','metricExplanation','workList','query','threshold','modelResolution']){const element=make('div');element.id=id;element.parentElement??=make('div');}
 const candidates=Array.from({length:24},(_,index)=>({resolution:(index+1)/100,clusters:index+2,seedAgreementMean:.96,seedAgreementMinimum:.87,allStartsCompleted:true,fragmentation:{introducedTinyNodeFraction:.1,introducedTinyClusterFraction:.2},score:.92}));
 const graph={method:'coupling',canvasKind:'coupling',networkModel:'pairwise',order:2,resolution:.02,externalCorpus:true,stats:{clusters:3},clustering:{algorithm:'leiden',pairwiseBackend:'leidenalg'},autoCPM:{protocol:'coupling-fixed-graph-seed-resolution-auto-v1',candidates,fullRestarts:10,recommendation:{status,range:status==='supported_sampled_range'?[.01,.04]:null}}};
 const env={graph,externalPacket:{},$:id=>elements.get(id)||null,Number,Array,document:{createElement:tag=>make(tag),body:{classList:{toggle(){}}},querySelector:selector=>selector==='.analysis-switches'?switches:make('div')},text:make,para:(parent,value)=>parent.append(make('p',value)),data:{articles:{},summary:{}},window:{ATLAS_EVIDENCE:{currentStudySummary:()=>({})}},isEntityMap:()=>false,threeButton:{},representation:{options:[]},syncCommunityReport(){},syncNetworkModel(){},refreshAnalysisControls(){},drillStack:[],method:()=>({node:'article'}),renderRetainedNativeAutoCPM(){assert.fail('Coupling must not enter co-citation renderer');},renderUnassessedNativeCPM(){assert.fail('Coupling must not enter co-citation fallback');},setting(){assert.fail('No bundled-grid inference or computation');}};
 vm.createContext(env);for(const name of ['renderRetainedCouplingAutoCPM','annotateOrderOptions','canvasMode'])vm.runInContext(production(name),env);
 return {env,graph,elements,outer,switches,report:()=>elements.get('couplingAutoCPMReport'),host:()=>elements.get('couplingAutoCPMInfo')};
}

test('actual imported-coupling canvas hook exposes the saved audit outside hidden controls',()=>{
 const h=fixture(),before=JSON.stringify(h.graph);h.env.canvasMode(true);
 assert.equal(h.switches.hidden,true);assert.equal(h.host().parentElement,h.outer);assert.equal(h.host().hidden,false);assert.equal(h.host().open,false);
 assert.match(h.host().textContent,/Sampled Range Supported/);assert.match(h.report().textContent,/0.01–0.04/);assert.match(h.report().textContent,/mean 0.96 · minimum 0.87/);
 assert.equal(h.report().childNodes.find(node=>node.tag==='table').childNodes.length,25);assert.match(h.report().textContent,/All Starts Met Patience Rule/);
 assert.equal(JSON.stringify(h.graph),before);assert.doesNotMatch(h.report().textContent,/Bootstrap agreement|source bootstraps|confidence interval/i);
});
test('actual order annotation routes coupling before the bundled co-citation Auto path',()=>{const h=fixture();h.env.annotateOrderOptions();assert.equal(h.host().hidden,false);assert.match(h.report().textContent,/reference-resampling robustness was not assessed/);});
test('no recommendation is distinct from component-only and edgeless outcomes',()=>{
 for(const [status,expected]of [['no_clear_recommendation',/No stable CPM range is supported/],['no_subdivision',/does not subdivide the linked connected components/],['no_edges',/no eligible connections/]]){const h=fixture(status);h.env.renderRetainedCouplingAutoCPM();assert.match(h.report().textContent,expected);assert.doesNotMatch(h.report().textContent,/Supported sampled CPM range:/);}
});
test('unknown and incomplete recommendation metadata never turn into negative findings',()=>{
 for(const status of [undefined,'unrecognized']){const h=fixture(status);delete h.graph.autoCPM.recommendation.status;h.env.renderRetainedCouplingAutoCPM();assert.match(h.report().textContent,/recommendation status is unavailable/);assert.doesNotMatch(h.report().textContent,/No stable CPM range is supported/);}
 const h=fixture();h.graph.autoCPM.recommendation.range=null;h.env.renderRetainedCouplingAutoCPM();assert.match(h.report().textContent,/range details are unavailable/);assert.doesNotMatch(h.report().textContent,/No stable CPM range is supported/);
});
test('missing numeric metrics remain unavailable, and an iteration cap is not the patience rule',()=>{
 const h=fixture();Object.assign(h.graph.autoCPM.candidates[1],{seedAgreementMean:undefined,seedAgreementMinimum:NaN,allStartsCompleted:false});h.env.renderRetainedCouplingAutoCPM();assert.match(h.report().textContent,/mean Not recorded · minimum Not recorded/);const row=h.report().childNodes.find(node=>node.tag==='table').childNodes[2];assert.equal(row.childNodes[4].textContent.trim(),'No');
 h.graph.resolution=.777;h.env.renderRetainedCouplingAutoCPM();assert.match(h.report().textContent,/Selected-setting agreement is not recorded/);
});
test('other methods, backends and historical heuristic records do not inherit this audit',()=>{
 for(const change of [graph=>graph.method=graph.canvasKind='cocitation',graph=>graph.clustering.pairwiseBackend='ngraph',graph=>graph.clustering.algorithm='infomap',graph=>graph.autoCPM.protocol='coupling-density-over-four-v1']){const h=fixture();h.env.renderRetainedCouplingAutoCPM();change(h.graph);assert.equal(h.env.renderRetainedCouplingAutoCPM(),false);assert.equal(h.host().hidden,true);}
});
test('retained prose is rendered as text and cannot create markup',()=>{const h=fixture();h.graph.autoCPM.recommendation.reason='<img src=x onerror=alert(1)>';h.env.renderRetainedCouplingAutoCPM();assert(h.report().childNodes.some(node=>node.tag==='p'&&node.textContent.includes('<img')));assert(!h.report().childNodes.some(node=>node.tag==='img'));});
