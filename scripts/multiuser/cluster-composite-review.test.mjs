import test from 'node:test';
import assert from 'node:assert/strict';
import {decorateClusterLabels} from '../../public/conservative-atlas/cluster-tags.js';

const mapId='a'.repeat(64);
const decorate=rows=>decorateClusterLabels(rows,{mapId});

test('composite presentation selects a distinguishing retained pair without changing ordered tags or evidence',()=>{
 const input=[{clusterId:'1',tags:['Shared','Common','Specific'],membershipChecksum:'b'.repeat(64),provenance:{method:'user_tags',evidence:[{tag:'Shared',memberIds:['W1']}]}},{clusterId:'2',tags:['Common','Shared','Other']}];
 const before=JSON.stringify(input),result=decorate(input);
 assert.equal(JSON.stringify(input),before);
 assert.deepEqual(result.clusters[0].tags,input[0].tags);
 assert.deepEqual(result.clusters[0].provenance,input[0].provenance);
 assert.deepEqual(result.clusters[0].labelTags,['Shared','Specific']);
 assert.equal(result.clusters[0].officialName,'C1 · Shared / Specific');
 assert.equal(result.clusters[0].labelReview.distinguishing,true);
 assert.equal(result.clusters[0].clusterKey,mapId+':C1');
});

test('duplicate full tagsets ignore order, case and compatibility Unicode, retaining the original tag order',()=>{
 const result=decorate([{clusterId:'1',tags:['ＡI','Safety']},{clusterId:'2',tags:['safety','ai']},{clusterId:'3',tags:['Other']}]);
 for(const row of result.clusters.slice(0,2)){
  assert.equal(row.labelReview.identicalTagSet,true);
  assert.equal(row.labelReview.identicalTagSetPeerCount,1);
  assert.equal(row.labelReview.needsReview,true);
 }
 assert.deepEqual(result.clusters[1].tags,['safety','ai']);
 assert.deepEqual(result.labelReviewGroups.find(g=>g.kind==='identical_tag_set').clusterIds,['1','2']);
 assert.equal(result.clusters[2].labelReview.identicalTagSet,false);
});

test('an edit recomputes duplicate flags for every former peer, leaving source tags untouched',()=>{
 const source=[{clusterId:'1',tags:['Same','Tags']},{clusterId:'2',tags:['Tags','Same']}],first=decorate(source);
 assert(first.clusters.every(c=>c.labelReview.identicalTagSet));
 const changed=decorate(source.map(c=>c.clusterId==='2'?{...c,tags:['Different']}:c));
 assert(changed.clusters.every(c=>!c.labelReview.identicalTagSet));
 assert.equal(changed.labelReviewGroups.length,0);
 assert.deepEqual(source[1].tags,['Tags','Same']);
});

test('empty no-text tagsets are not duplicate themes or display collisions',()=>{
 const result=decorate([{clusterId:'1',tags:[],provenance:{status:'no_text'}},{clusterId:'2',tags:[],provenance:{status:'no_text'}}]);
 assert.equal(result.labelReviewGroups.length,0);
 for(const row of result.clusters){assert.equal(row.labelReview.identicalTagSet,false);assert.equal(row.labelReview.displayPairCollision,false);assert.equal(row.labelReview.status,'no_tags');assert.equal(row.officialName,'C'+row.clusterId);}
});

test('overlapping full sets with different final label pairs do not enter the duplicate-review filter',()=>{
 const result=decorate([{clusterId:'1',tags:['A','B']},{clusterId:'2',tags:['A','B','C']}]);
 assert.deepEqual(result.clusters.map(c=>c.labelTags),[['A','B'],['A','C']]);
 assert.equal(result.clusters[0].labelReview.distinguishing,false,'The pair still occurs inside the larger retained tag set.');
 assert(result.clusters.every(c=>!c.labelReview.identicalTagSet&&!c.labelReview.displayPairCollision&&!c.labelReview.needsReview));
 assert.equal(result.labelReviewGroups.length,0);
});

test('qualified identity is stable through tag changes and differs between exact maps',()=>{
 const row={clusterId:'7',tags:['Initial']},first=decorate([row]).clusters[0],edited=decorate([{...row,tags:['Edited']}]).clusters[0],other=decorateClusterLabels([row],{mapId:'b'.repeat(64)}).clusters[0];
 assert.equal(first.clusterKey,edited.clusterKey);
 assert.notEqual(first.clusterKey,other.clusterKey);
});

test('20000 identical tagsets store complete group membership once with bounded per-row previews',()=>{
 const rows=Array.from({length:20000},(_,i)=>({clusterId:String(i+1),tags:['Identical','Shared']})),result=decorate(rows);
 assert.equal(result.clusters.length,20000);
 assert.equal(result.labelReviewGroups.length,2);
 assert.equal(result.labelReviewGroups.reduce((n,g)=>n+g.clusterIds.length,0),40000);
 assert(result.clusters.every(c=>c.labelReview.identicalTagSetPeerCount===19999&&c.labelReview.identicalTagSetPeers.length<=5&&c.labelReview.displayPairPeers.length<=5));
 assert(Buffer.byteLength(JSON.stringify(result))<32*1024**2);
 assert.throws(()=>decorate([...rows,{clusterId:'20001',tags:[]}]));
});
