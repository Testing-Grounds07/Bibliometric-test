// Display geometry only. Receipts are returned separately; graph science is untouched.
((root)=>{
 'use strict';
 const gaps={compact:40,comfortable:80,spacious:140},angle=2.399963229728653,halo=4;
 const fail=message=>{throw Error('Cluster display layout: '+message);};
 const finite=value=>typeof value==='number'&&Number.isFinite(value);
 const compare=(a,b)=>String(a)<String(b)?-1:String(a)>String(b)?1:0;
 const endpoint=value=>value&&typeof value==='object'?value.id:value;

 function layout(graph,{coupling=false,spacing='comfortable',nodeScale=10}={}){
  if(!graph||!Array.isArray(graph.nodes)||!Array.isArray(graph.links))fail('a saved node and connection array is required.');
  if(!Object.hasOwn(gaps,spacing)||!finite(nodeScale)||nodeScale<=0)fail('choose a known spacing and positive finite node scale.');
  if(!graph.nodes.length)return null;
  const gap=gaps[spacing],byId=new Map(),groupsById=new Map(),unassigned=[];
  for(const node of graph.nodes){
   if(!node||!finite(node.x)||!finite(node.y))fail('every original position must be finite.');
   if(!['string','number'].includes(typeof node.id)||node.id===''||typeof node.id==='number'&&!Number.isFinite(node.id)||byId.has(node.id))fail('node identities must be distinct.');
   for(const coordinate of ['x','y'])if(!Object.getOwnPropertyDescriptor(node,coordinate)?.writable)fail('positions must be ordinary writable values.');
   const cluster=node.cluster==null?0:Number(node.cluster),count=node.citations??0;
   if(!Number.isSafeInteger(cluster)||cluster<0||typeof node.cluster==='string'&&node.cluster!==String(cluster)||!finite(count)||count<0)fail('groups and available node counts must be valid nonnegative numbers.');
   const radius=(graph.studyDisplay?.uniformSize?5+nodeScale/3:4+Math.sqrt(count)*nodeScale/(coupling?12:6))+halo;
   if(!finite(radius))fail('node footprints exceed finite display geometry.');
   const entry={node,id:node.id,cluster,count,radius};byId.set(node.id,entry);
   if(cluster){if(!groupsById.has(cluster))groupsById.set(cluster,{id:cluster,members:[]});groupsById.get(cluster).members.push(entry);}else unassigned.push(entry);
  }
  const groups=[...groupsById.values()];
  for(const group of groups){
   let points;
   if(coupling){
    const ordered=[...group.members].sort((a,b)=>b.count-a.count||compare(a.id,b.id));
    const local=new Map(ordered.map((entry,index)=>[entry,{x:Math.cos(index*angle)*14*Math.sqrt(index),y:Math.sin(index*angle)*14*Math.sqrt(index)}]));
    points=group.members.map(entry=>local.get(entry));
   }else points=group.members.map(entry=>({x:entry.node.x,y:entry.node.y}));
   // Incremental weighted means avoid overflowing a sum of many valid coordinates.
   let cx=0,cy=0;points.forEach((point,index)=>{const n=index+1;cx=cx*(index/n)+point.x/n;cy=cy*(index/n)+point.y/n;});
   let extent=0;for(const point of points)extent=Math.max(extent,Math.hypot(point.x-cx,point.y-cy));
   if(!finite(extent))fail('original relative positions exceed finite display geometry.');
   const localScale=extent>0?(24+14*Math.sqrt(points.length))/extent:1;group.radius=0;
   group.members.forEach((entry,index)=>{entry.x=(points[index].x-cx)*localScale;entry.y=(points[index].y-cy)*localScale;group.radius=Math.max(group.radius,Math.hypot(entry.x,entry.y)+entry.radius);});
   if(!finite(group.radius))fail('a group boundary exceeds finite display geometry.');
  }
  // Large disks go first; ID ordering is deterministic without reordering source arrays.
  groups.sort((a,b)=>b.radius-a.radius||a.id-b.id);
  const order=new Map(groups.map((group,index)=>[group.id,index])),connections=new Map();
  for(const edge of graph.links){
   if(!edge||typeof edge!=='object')fail('each display connection must be a record.');
   const left=byId.get(endpoint(edge.source)),right=byId.get(endpoint(edge.target)),weight=edge.strength??edge.weight??edge.count??1;
   if(!left||!right||!finite(weight)||weight<0)fail('connections require existing endpoints and finite nonnegative display weights.');
   if(!weight||!left.cluster||!right.cluster||left.cluster===right.cluster)continue;
   const a=Math.min(order.get(left.cluster),order.get(right.cluster)),b=Math.max(order.get(left.cluster),order.get(right.cluster)),key=a+':'+b;
   let pair=connections.get(key);if(!pair){pair={a,b,weight:0};connections.set(key,pair);}pair.weight+=weight;if(!finite(pair.weight))fail('combined connection weights exceed finite display geometry.');
  }
  const maximum=[...connections.values()].reduce((value,pair)=>Math.max(value,pair.weight),1e-300),pairs=[...connections.values()].sort((a,b)=>a.a-b.a||a.b-b.b);
  for(const pair of pairs)pair.weight=Math.sqrt(pair.weight/maximum);
  const largest=groups.reduce((value,group)=>Math.max(value,group.radius),0),margin=Math.max(1e-6,largest*1e-10);
  const free=(group,x,y,placed)=>finite(x)&&finite(y)&&placed.every(other=>Math.hypot(x-other.x,y-other.y)>=group.radius+other.radius+gap+margin);
  let fallbackPlacements=0;
  function place(group,target,placed){
   if(free(group,target.x,target.y,placed)){group.x=target.x;group.y=target.y;return;}
   const stride=Math.max(16,group.radius*.65+gap*.5);
   for(let step=1;step<=10000;step++){
    const distance=stride*Math.sqrt(step),x=target.x+Math.cos(step*angle)*distance,y=target.y+Math.sin(step*angle)*distance;
    if(free(group,x,y,placed)){group.x=x;group.y=y;return;}
   }
   // Guaranteed nonintersecting fallback, independent of zero-distance directions.
   const right=placed.reduce((value,other)=>Math.max(value,other.x+other.radius),0),x=right+group.radius+gap+margin;
   if(!free(group,x,0,placed))fail('a safe finite group placement could not be found.');
   group.x=x;group.y=0;fallbackPlacements++;
  }
  const placed=[];
  groups.forEach((group,index)=>{
   let x=0,y=0,total=0;
   for(const pair of pairs){const neighbour=pair.a===index?pair.b:pair.b===index?pair.a:-1;if(neighbour<0||neighbour>=index||!pair.weight)continue;const next=total+pair.weight;x=x*(total/next)+groups[neighbour].x*(pair.weight/next);y=y*(total/next)+groups[neighbour].y*(pair.weight/next);total=next;}
   place(group,{x:x*.45,y:y*.45},placed);placed.push(group);
  });
  // Weak weighted attraction affects display neighborhoods, never memberships.
  for(let iteration=0;iteration<60;iteration++){
   const forces=groups.map(group=>({x:-group.x*.0005,y:-group.y*.0005}));
   for(const pair of pairs){const left=groups[pair.a],right=groups[pair.b],dx=right.x-left.x,dy=right.y-left.y,distance=Math.hypot(dx,dy);if(!distance)continue;const desired=left.radius+right.radius+gap,force=Math.max(0,distance-desired)*.012*pair.weight,x=dx/distance*force,y=dy/distance*force;forces[pair.a].x+=x;forces[pair.a].y+=y;forces[pair.b].x-=x;forces[pair.b].y-=y;}
   groups.forEach((group,index)=>{group.x+=Math.max(-8,Math.min(8,forces[index].x));group.y+=Math.max(-8,Math.min(8,forces[index].y));});
  }
  // Final sequential disk packing is authoritative: later disks never move earlier disks.
  placed.length=0;for(const group of groups){place(group,{x:group.x,y:group.y},placed);placed.push(group);}
  let minGroupClearance=null;
  for(let a=0;a<groups.length;a++)for(let b=a+1;b<groups.length;b++){const left=groups[a],right=groups[b],clearance=Math.hypot(left.x-right.x,left.y-right.y)-left.radius-right.radius;if(!finite(clearance)||clearance<gap)fail('final group clearance could not be verified.');minGroupClearance=minGroupClearance===null?clearance:Math.min(minGroupClearance,clearance);}
  for(const group of groups)for(const entry of group.members){entry.x+=group.x;entry.y+=group.y;}
  const unassignedRadius=unassigned.reduce((value,entry)=>Math.max(value,entry.radius),0),columns=Math.max(1,Math.ceil(Math.sqrt(unassigned.length))),cell=2*unassignedRadius+gap+margin,bottom=groups.reduce((value,group)=>Math.max(value,group.y+group.radius),0);
  [...unassigned].sort((a,b)=>b.count-a.count||compare(a.id,b.id)).forEach((entry,index)=>{entry.x=(index%columns-(columns-1)/2)*cell;entry.y=bottom+gap+unassignedRadius+margin+Math.floor(index/columns)*cell;});
  const bounds={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
  for(const entry of byId.values()){
   if(!finite(entry.x)||!finite(entry.y))fail('final positions must be finite.');
   bounds.minX=Math.min(bounds.minX,entry.x-entry.radius);bounds.minY=Math.min(bounds.minY,entry.y-entry.radius);bounds.maxX=Math.max(bounds.maxX,entry.x+entry.radius);bounds.maxY=Math.max(bounds.maxY,entry.y+entry.radius);
  }
  if(!Object.values(bounds).every(finite))fail('final bounds must be finite.');
  // Commit only after all geometry and clearances have passed validation.
  for(const entry of byId.values()){entry.node.x=entry.x;entry.node.y=entry.y;}
  return {version:1,policy:'cluster-disks-v1',spacing,nodeScale,gap,groupCount:groups.length,unassignedCount:unassigned.length,groups:groups.map(group=>({id:group.id,size:group.members.length,x:group.x,y:group.y,radius:group.radius})),minGroupClearance,bounds,fallbackPlacements,footprintBasis:'World-space zoom-scaled renderer radius at the selected node scale, plus a 4-unit glyph halo; labels and the minimum screen-pixel floor are excluded.'};
 }
 root.ATLAS_CLUSTER_LAYOUT={layout};
})(globalThis);
