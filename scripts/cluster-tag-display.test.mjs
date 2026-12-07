import test from 'node:test';
import assert from 'node:assert/strict';
import {clusterTagMatch,paintTagQuery} from '../public/conservative-atlas/cluster-tag-display.js';

test('tag highlighting uses normalized substring search and exact selected-tag matches',()=>{
 assert.deepEqual(clusterTagMatch('Transactional Leadership',{query:'  TRANSACTIONAL  ',selected:[' transactional   leadership ']}),{searched:true,selected:true});
 assert.deepEqual(clusterTagMatch('Leadership Development',{query:'ｌｅａｄｅｒｓｈｉｐ',selected:['Leadership']}),{searched:true,selected:false});
 assert.deepEqual(clusterTagMatch('Leadership',{query:'  ',selected:[]}),{searched:false,selected:false});
});

test('Find a tag highlighting is text-safe and clears without retaining a stale mark',()=>{
 const host={children:[],replaceChildren(...items){this.children=items;}},doc={createElement:tag=>({tag,textContent:''})};
 const tag='<script>not executable</script>';assert.equal(paintTagQuery(host,tag,'script',doc),true);assert.deepEqual(host.children,[{tag:'mark',textContent:tag}]);assert.equal(paintTagQuery(host,tag,'',doc),false);assert.deepEqual(host.children,[{tag:'span',textContent:tag}]);
});
