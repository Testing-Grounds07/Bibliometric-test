import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {runtimeIdentity,runEngine} from './research-runner.mjs';

const execute=promisify(execFile),image='tiagopeixoto/graph-tool@sha256:6998e03f0f47004a580d03ddc3029628631be980b6300c17c1fe937b0286d9fc';
const python=process.env.BNR_TEST_PYTHON||path.resolve('../bibliometric-network-researcher/.venv/Scripts/python.exe');
const docker=process.env.BNR_TEST_DOCKER||'C:/Users/Austin/AppData/Local/Programs/DockerDesktop/resources/bin/docker.exe';
let installed=true;try{await execute(docker,['image','inspect',image],{timeout:15000,windowsHide:true,maxBuffer:100000});}catch{installed=false;}

for(const phase of ['running','launching'])test('forced engine termination removes its registered solver during '+phase,{skip:!installed,timeout:60000},async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'bnr-owned-kill-')),engineRoot=path.join(root,'engine'),workspace=path.join(root,'workspace');
 await mkdir(path.join(engineRoot,'src','bnr','native'),{recursive:true});await mkdir(workspace);
 await writeFile(path.join(engineRoot,'src','bnr','__init__.py'),'');
 for(const name of ['pyproject.toml','requirements-lock.txt','requirements-native-models.txt'])await writeFile(path.join(engineRoot,name),'synthetic forced-kill fixture');
 const script=`import hashlib,json,pathlib,subprocess,sys,time
request=json.load(sys.stdin)
workspace=pathlib.Path(sys.argv[sys.argv.index('--workspace')+1])
name='unified-'+request['execution_id'];job='owned-fixture'
folder=workspace/name/'jobs'/job;folder.mkdir(parents=True)
owned='bnr-native-'+hashlib.sha256((name+':'+job).encode()).hexdigest()[:32]
docker=${JSON.stringify(docker)}
(folder/'native-owned-container.json').write_text(json.dumps({'container_name':owned,'docker':docker}))
process=subprocess.Popen([docker,'run','--rm','--name',owned,'--pull=never','--network=none','--memory=128m','--cpus=1',${JSON.stringify(image)},'python3','-c','import time;time.sleep(300)'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
if ${JSON.stringify(phase)}=='launching':
    print(json.dumps({'checkpoint':{'owned_container':owned}}),flush=True)
    time.sleep(300)
for _ in range(150):
    status=subprocess.run([docker,'inspect','--format','{{.State.Running}}',owned],capture_output=True,text=True)
    if status.stdout.strip()=='true':break
    time.sleep(.1)
else:raise RuntimeError('fixture container did not start')
print(json.dumps({'checkpoint':{'owned_container':owned}}),flush=True)
time.sleep(300)
`;
 await writeFile(path.join(engineRoot,'src','bnr','bibliomap_worker.py'),script);
 const config={python,engineRoot,workspace,maxOutputBytes:100000,nativeRuntime:{docker},profileEnvironment:{}};config.identity=await runtimeIdentity(config);
 const request={operation:'unified',execution_id:randomUUID(),input_json:JSON.stringify({protocol:{budget:{max_seconds:30}}})};
 const controller=new AbortController();let owned;
 try{
  await assert.rejects(runEngine(config,request,controller.signal,async checkpoint=>{owned=checkpoint.owned_container;controller.abort();}),/cancelled/);
  assert(owned);await assert.rejects(execute(docker,['inspect',owned],{timeout:15000,windowsHide:true}));
  await new Promise(resolve=>setTimeout(resolve,300));await assert.rejects(execute(docker,['inspect',owned],{timeout:15000,windowsHide:true}));
 }finally{
  if(owned)await execute(docker,['rm','--force',owned],{timeout:15000,windowsHide:true}).catch(()=>{});
  await rm(root,{recursive:true,force:true});
 }
});
