import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {table} from '../public/conservative-atlas/study-results.js';
class Element{
 constructor(tag){this.tag=tag;this.children=[];this.style={};this.attributes={};this.listeners={};this.value='';this.ownText='';}
 set textContent(value){this.ownText=String(value);this.children=[];}get textContent(){return this.ownText+this.children.map(c=>c.textContent).join('');}
 append(...children){for(const child of children){child.parent=this;this.children.push(child);}}prepend(...children){for(const child of children)child.parent=this;this.children.unshift(...children);}remove(){this.parent.children=this.parent.children.filter(c=>c!==this);}
 setAttribute(key,value){this.attributes[key]=value;}addEventListener(name,handler){this.listeners[name]=handler;}click(){this.listeners.click?.();}querySelector(tag){return descendants(this).find(c=>c!==this&&c.tag===tag)||null;}
}
const descendants=root=>[root,...root.children.flatMap(descendants)],find=(root,tag)=>descendants(root).filter(c=>c.tag===tag),control=(root,label)=>find(root,'button').find(c=>c.textContent===label);
globalThis.document={createElement:tag=>new Element(tag)};
test('wide metrics render in their own keyboard-scrollable region with readable column width and exact nested values',()=>{
 const row={id:'a'.repeat(64),degree:5,strength:1.5,betweenness:.2,core:4,community:2,participation:.3,zscore:.1,metrics:{nested:{exact:42},values:[1,2,3]},notes:'All data retained'},original=structuredClone(row),selected=[],view=table([row],value=>selected.push(value),'Ten metrics');
 const scroll=descendants(view).find(c=>c.className==='study-table-scroll');assert.equal(scroll.tabIndex,0);assert.equal(scroll.attributes.role,'region');assert.match(scroll.attributes['aria-label'],/Ten metrics/);assert.equal(find(view,'table')[0].style.minWidth,'1500px');assert.equal(find(view,'th').length,10);assert.equal(find(view,'details').length,1);assert.deepEqual(JSON.parse(find(view,'pre')[0].textContent),row.metrics);control(view,row.id).click();assert.equal(selected[0],row);assert.deepEqual(row,original);assert(control(view,'Download table'));
});
test('paging, filtering by nested metrics and CSV download retain every exact row',async()=>{
 const rows=Array.from({length:51},(_,i)=>({id:'W'+i,metrics:{exact:i,needle:i===50?'unique-match':'ordinary'}})),original=structuredClone(rows),selected=[],view=table(rows,row=>selected.push(row));assert.equal(find(view,'tbody')[0].children.length,50);control(view,'Next').click();assert.equal(find(view,'tbody')[0].children.length,1);control(view,'W50').click();assert.equal(selected[0],rows[50]);const filter=find(view,'input')[0];filter.value='unique-match';filter.oninput();assert.equal(find(view,'tbody')[0].children.length,1);assert(control(view,'Previous').disabled);
 let blob;const originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL,originalTimer=globalThis.setTimeout;URL.createObjectURL=value=>{blob=value;return 'blob:fixture';};URL.revokeObjectURL=()=>{};globalThis.setTimeout=()=>0;try{control(view,'Download table').click();const csv=await blob.text();assert.equal(csv.split('\r\n').length,52);assert(csv.includes('W0'));assert(csv.includes('W50'));assert(csv.includes('unique-match'));}finally{URL.createObjectURL=originalCreate;URL.revokeObjectURL=originalRevoke;globalThis.setTimeout=originalTimer;}assert.deepEqual(rows,original);
});
test('table and modal CSS bound content while preserving horizontal scroll and sensible identifier columns',()=>{
 const css=readFileSync(new URL('../public/conservative-atlas/study-workspace.css',import.meta.url),'utf8');assert.match(css,/\.study-table-scroll\{max-width:100%;overflow:auto\}/);assert.match(css,/td:first-child\{min-width:220px\}/);assert.match(css,/\.study-inspector\{width:min\(1180px,94vw\)/);assert.match(css,/max-height:88dvh;overflow:auto/);assert.match(css,/word-break:normal;overflow-wrap:break-word/);
});
