import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// The engine refuses drill, publication windows and the coupling scan on maps clustered with the
// Python CPM solver (they refit with the JavaScript backend). The client must refuse first, clearly.
const refused=['drill','temporal-series','coupling-scan'];

test('multiuser stage refuses JavaScript refits of Python-solver maps before submitting',async()=>{
 const source=readFileSync('public/conservative-atlas/multiuser-client.js','utf8');
 const body=source.slice(source.indexOf(' function stage(graph,kind'));
 const start=body.indexOf('{')+1,lines=body.slice(start).split(/\r?\n/).slice(1,4).join('\n');
 assert.match(lines,/pairwiseBackend==='leidenalg'/);
 const run=(graph,kind)=>vm.runInNewContext(`(()=>{const selected=graph;${lines.split('\n').filter(line=>line.includes("'leidenalg'")).join('\n')};return 'submitted';})()`,{graph,kind,Error,Promise});
 for(const kind of refused){const result=run({clustering:{pairwiseBackend:'leidenalg'}},kind);await assert.rejects(result.promise,/Python CPM solver/);}
 assert.equal(run({clustering:{pairwiseBackend:'ngraph'}},'drill'),'submitted');
 assert.equal(run({clustering:{pairwiseBackend:'leidenalg'}},'reliability'),'submitted');
});

test('study canvas stage and the cluster dialog apply the same Python-solver rule',()=>{
 const tools=readFileSync('public/conservative-atlas/study-canvas-tools.js','utf8'),app=readFileSync('public/conservative-atlas/app.js','utf8');
 assert.match(tools,/fenced\(\);if\(\['drill','temporal-series','coupling-scan'\]\.includes\(kind\)&&graph\.clustering\?\.pairwiseBackend==='leidenalg'\)fail\(/);
 assert.match(app,/graph\.clustering\?\.pairwiseBackend!=='leidenalg'\)action\(dialog,'Explore subclusters'/);
});
