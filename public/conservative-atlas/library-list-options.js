// Presentation only: returned rows are the original objects, never analytical copies.
const text=value=>typeof value==='string'?value.normalize('NFKC').replace(/\s+/gu,' ').trim():'';
const key=value=>text(value).toLowerCase();
const compare=(a,b)=>a.localeCompare(b,'en',{numeric:true,sensitivity:'base'});
const METHODS={co_citation:'Shared citations',bibliographic_coupling:'Shared references',direct_citation:'Direct citations',text_similarity:'Similar text',collaboration:'Collaboration',co_word:'Shared terms',descriptive:'Literature overview',rpys:'Reference years',thematic_map:'Theme map',thematic_evolution:'Themes over time',main_path:'Main citation paths',tracing:'Citation tracing',unspecified:'Method not recorded'};
const aliases={co_citation:'co_citation',cocitation:'co_citation',co_citation_hypergraph:'co_citation',coupling:'bibliographic_coupling',bibliographic_coupling:'bibliographic_coupling',direct_citation:'direct_citation',historiography:'direct_citation',citation_history:'direct_citation',text_similarity:'text_similarity',semantic:'text_similarity',collaboration:'collaboration',coauthorship:'collaboration',co_authorship:'collaboration',co_word:'co_word',coword:'co_word',literal_terms:'co_word',descriptive:'descriptive',descriptive_analysis:'descriptive',rpys:'rpys',reference_publication_year_spectroscopy:'rpys',thematic_map:'thematic_map',thematic_mapping:'thematic_map',thematic_evolution:'thematic_evolution',main_path:'main_path',main_path_analysis:'main_path',tracing:'tracing',citation_tracing:'tracing',citation_discovery:'tracing'};
export function normalizeMethod(item){
 const sources=[item,item?.item].filter(value=>value&&typeof value==='object');
 for(const source of sources)for(const value of [source.method,source.parameters?.method,source.network?.method,source.canvasKind]){const normalized=key(value).replace(/[ -]+/g,'_');if(Object.hasOwn(aliases,normalized))return aliases[normalized];}
 return 'unspecified';
}
export const methodLabel=value=>Object.hasOwn(METHODS,value)?METHODS[value]:METHODS.unspecified;
const option=(value,label)=>({value,label});
const sorts={projects:[option('updated','Recently active'),option('created','Newest projects'),option('name','Name: A to Z'),option('name_desc','Name: Z to A')],maps:[option('newest','Newest first'),option('oldest','Oldest first'),option('name','Name: A to Z'),option('name_desc','Name: Z to A')],clusters:[option('largest','Largest first'),option('smallest','Smallest first'),option('name','Name: A to Z'),option('id','Cluster number')]};
const groups={projects:[option('none','No groups'),option('role','Your access'),option('activity','Recent activity')],maps:[option('none','No groups'),option('type','Saved item type'),option('method','Analysis method'),option('month','Month saved')],clusters:[option('none','No groups'),option('important','Important status'),option('validation','Check status'),option('tag','First saved tag')]};
const filter=(name,label,options)=>({key:name,label,options:[option('all','All'),...options]});
function kindCheck(kind){if(!Object.hasOwn(sorts,kind))throw Error('Choose Projects, Maps or Clusters.');}
export function listOptions(kind,rows=[]){
 kindCheck(kind);let filters;
 if(kind==='projects')filters=[filter('role','Your access',[option('owner','Owner'),option('editor','Editor'),option('viewer','Viewer'),option('personal','Personal')])];
 else if(kind==='maps'){const methods=[...new Set(rows.map(normalizeMethod))].sort((a,b)=>a==='unspecified'?1:b==='unspecified'?-1:compare(methodLabel(a),methodLabel(b)));filters=[filter('type','Saved item type',[option('finding','Saved maps'),option('result','Analysis versions')]),filter('method','Analysis method',methods.map(value=>option(value,methodLabel(value))))];}
 else {const tags=new Map();for(const row of rows)for(const tag of Array.isArray(row.tags)?row.tags:[]){const label=text(tag);if(label&&!tags.has(key(label)))tags.set(key(label),label);}filters=[filter('important','Important status',[option('important','Important'),option('unmarked','Not marked')]),filter('description','Description',[option('available','Saved description'),option('missing','No saved description')]),filter('validation','Check status',[option('checked','Completed check'),option('not_checked','No completed check')]),filter('tag','Tags',[...tags].sort((a,b)=>compare(a[0],b[0])).map(([value,label])=>option(`tag:${value}`,label)))];}
 return {group:groups[kind].map(row=>({...row})),sort:sorts[kind].map(row=>({...row})),filters};
}
export function defaultListSettings(kind){const options=listOptions(kind);return {group:'none',sort:options.sort[0].value,filters:Object.fromEntries(options.filters.map(item=>[item.key,'all']))};}
function date(value){
 if(typeof value==='number')return Number.isFinite(value)&&Number.isFinite(new Date(value).getTime())?value:null;
 if(typeof value!=='string')return null;
 const match=/^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d)(?::(\d\d)(?:\.\d{1,9})?)?(Z|[+-]\d\d:\d\d))?$/.exec(value);if(!match)return null;
 const [,y,m,d,h,minute,second,zone]=match,year=Number(y),month=Number(m),day=Number(d),leap=year%4===0&&(year%100!==0||year%400===0),days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
 if(year<1||month<1||month>12||day<1||day>days[month-1]||h!==undefined&&(Number(h)>23||Number(minute)>59||Number(second||0)>59)||zone&&zone!=='Z'&&(Number(zone.slice(1,3))>23||Number(zone.slice(4))>59))return null;
 const result=Date.parse(value);return Number.isFinite(result)?result:null;
}
function firstDate(row,fields){for(const name of fields){const value=date(row?.[name]);if(value!==null)return value;}return null;}
const created=row=>firstDate(row,['createdAt','created_at']);
const updated=row=>firstDate(row,['updatedAt','updated_at'])??created(row);
const mapDate=row=>firstDate(row.item||row,['computedAt','computed_at','createdAt','created_at','updatedAt','updated_at']);
// The same calendar validation drives grouping, sorting and visible row dates.
export function libraryRowDate(kind,row){kindCheck(kind);return kind==='maps'?mapDate(row):kind==='projects'?updated(row):null;}
const role=row=>['owner','editor','viewer','personal'].includes(key(row.role))?key(row.role):'unknown';
const size=row=>Number.isSafeInteger(row.size)&&row.size>=0?row.size:null;
const validation=row=>{
 const value=key(typeof row.validation==='object'?row.validation?.status:row.validation);
 if(['holding','holds_together','sensitive','changing','checked'].includes(value))return value==='holds_together'?'holding':value;
 return ['checking','pending','running'].includes(value)?'checking':'unknown';
};
const checked=row=>['holding','sensitive','changing','checked'].includes(validation(row));
function delta(a,b,ascending){if(a===null)return b===null?0:1;if(b===null)return -1;return ascending?a-b:b-a;}
function settingsFor(kind,settings){const defaults=defaultListSettings(kind),options=listOptions(kind),input=settings&&typeof settings==='object'?settings:{};return {group:options.group.some(item=>item.value===input.group)?input.group:defaults.group,sort:options.sort.some(item=>item.value===input.sort)?input.sort:defaults.sort,filters:Object.fromEntries(options.filters.map(item=>{const value=input.filters?.[item.key],valid=item.key==='method'?value==='all'||Object.hasOwn(METHODS,value):item.key==='tag'?value==='all'||typeof value==='string'&&value.startsWith('tag:')&&value.slice(4)===key(value.slice(4))&&value.length>4:item.options.some(choice=>choice.value===value);return [item.key,valid?value:'all'];}))};}
export function presentLibraryRows(kind,rows,settings,{now=Date.now()}={}){
 kindCheck(kind);if(!Array.isArray(rows))throw Error('The saved list must be an array.');
 const chosen=settingsFor(kind,settings),f=chosen.filters,name=row=>{const value=text(row.name),id=String(row.id??'');return kind==='clusters'&&/^[1-9]\d*$/.test(id)?value.replace(new RegExp('^C'+id+'\\s*[·:–—-]\\s*','i'),''):value;},id=row=>String(row.id??'');
 const accepted=row=>kind==='projects'?(f.role==='all'||role(row)===f.role):kind==='maps'?(f.type==='all'||row.kind===f.type)&&(f.method==='all'||normalizeMethod(row)===f.method):(f.important==='all'||(f.important==='important'?row.important===true:row.important===false))&&(f.description==='all'||(f.description==='available'?row.described===true:row.described===false))&&(f.validation==='all'||(f.validation==='checked'?checked(row):!checked(row)))&&(f.tag==='all'||Array.isArray(row.tags)&&row.tags.some(tag=>`tag:${key(tag)}`===f.tag));
 const sorted=rows.map((row,index)=>({row,index})).filter(({row})=>accepted(row));
 sorted.sort((a,b)=>{
  let order=0;if(chosen.sort==='name'||chosen.sort==='name_desc'){const an=name(a.row),bn=name(b.row);order=!an?(bn?1:0):!bn?-1:compare(an,bn)*(chosen.sort==='name_desc'?-1:1);}
  else if(kind==='projects')order=delta(chosen.sort==='created'?created(a.row):updated(a.row),chosen.sort==='created'?created(b.row):updated(b.row),false);
  else if(kind==='maps')order=delta(mapDate(a.row),mapDate(b.row),chosen.sort==='oldest');
  else order=chosen.sort==='id'?compare(id(a.row),id(b.row)):delta(size(a.row),size(b.row),chosen.sort==='smallest');
  return order||compare(name(a.row),name(b.row))||compare(id(a.row),id(b.row))||a.index-b.index;
 });
 const result=new Map();
 const describe=row=>{
  if(chosen.group==='none')return {key:'none',label:'',rank:0};
  if(kind==='projects'){
   if(chosen.group==='role'){const value=role(row),labels={owner:'Owner',editor:'Editor',viewer:'Viewer',personal:'Personal',unknown:'Role not recorded'};return {key:value,label:labels[value],rank:['owner','editor','viewer','personal','unknown'].indexOf(value)};}
   const value=updated(row),elapsed=typeof now==='number'&&Number.isFinite(now)&&value!==null?now-value:null;
   return elapsed===null?{key:'unknown',label:'Date not recorded',rank:4}:elapsed<0?{key:'future',label:'Future date',rank:3}:elapsed<7*86400000?{key:'week',label:'Last 7 days',rank:0}:elapsed<30*86400000?{key:'month',label:'Last 30 days',rank:1}:{key:'older',label:'Earlier',rank:2};
  }
  if(kind==='maps'){
   if(chosen.group==='type')return row.kind==='finding'?{key:'finding',label:'Saved maps',rank:0}:row.kind==='result'?{key:'result',label:'Analysis versions',rank:1}:{key:'unknown',label:'Item type not recorded',rank:2};
   if(chosen.group==='method'){const value=normalizeMethod(row);return {key:value,label:methodLabel(value),rank:value==='unspecified'?1:0};}
   const value=mapDate(row);if(value===null)return {key:'unknown',label:'Date not recorded',rank:1};const instant=new Date(value),month=instant.toISOString().slice(0,7);return {key:month,label:instant.toLocaleDateString('en',{month:'long',year:'numeric',timeZone:'UTC'}),rank:0};
  }
  if(chosen.group==='important')return row.important===true?{key:'important',label:'Important',rank:0}:row.important===false?{key:'unmarked',label:'Not marked',rank:1}:{key:'unknown',label:'Important status not recorded',rank:2};
  if(chosen.group==='validation'){const value=validation(row),labels={holding:'Holds together',sensitive:'Sensitive',changing:'Changes',checked:'Completed check',checking:'Check in progress',unknown:'No completed check'};return {key:value,label:labels[value],rank:['holding','sensitive','changing','checked','checking','unknown'].indexOf(value)};}
  const tag=Array.isArray(row.tags)?text(row.tags[0]):'';return tag?{key:`tag:${key(tag)}`,label:tag,rank:0}:Array.isArray(row.tags)?{key:'empty',label:'No saved tag',rank:1}:{key:'unknown',label:'Tag not recorded',rank:2};
 };
 for(const {row}of sorted){const group=describe(row);if(!result.has(group.key))result.set(group.key,{...group,rows:[]});result.get(group.key).rows.push(row);}
 return [...result.values()].sort((a,b)=>a.rank-b.rank||(chosen.group==='month'?(chosen.sort==='oldest'?a.key.localeCompare(b.key):b.key.localeCompare(a.key)):compare(a.label,b.label))).map(({key,label,rows})=>({key,label,rows}));
}
