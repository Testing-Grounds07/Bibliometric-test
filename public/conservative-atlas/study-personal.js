// Read-only compatibility with the existing personal project service. This is
// intentionally separate from the authenticated shared-engine client.
export const PERSONAL_METHODS=Object.freeze({co_citation:'workspace-map',bibliographic_coupling:'workspace-coupling',text_similarity:'workspace-semantic',collaboration:'workspace-collaboration',direct_citation:'workspace-history'});
export function personalDetail(raw){
 if(!raw?.project||!Array.isArray(raw.searches)||!Array.isArray(raw.analyses))throw Error('The project response is incomplete. Reload to try again.');
 return {project:raw.project,evidence:raw.searches.map(item=>({id:item.id,query:item.query?.query||item.name||'Saved search',retrieved:item.query?.retrieved??item.result_count,evidenceDate:item.query?.completedAt||item.query?.searchedAt||item.created_at,partial:item.query?.exhausted!==true})),results:[],findings:raw.analyses.filter(item=>item.parameters?.workspaceVersion===1),personal:true};
}
export async function personalRead(route,fetcher=fetch){
 if(!/^\/(?:projects\/[0-9a-f-]{36}|searches\/[0-9a-f-]{36})$/.test(route))throw Error('Choose an existing saved project or search.');
 const response=await fetcher('/conservative-atlas/workspace-api'+route,{cache:'no-store'});
 const value=await response.json();if(!response.ok)throw Error(value.error||'The saved project could not be read.');return value;
}
export function personalPreview(record,projectId){
 if(record.project_id!==projectId)throw Error('This search belongs to a different project.');
 const snapshot=record.result_snapshot;if(!Array.isArray(snapshot?.examples))throw Error('The saved search preview is unavailable.');
 return {records:snapshot.examples,retrieved:snapshot.retrieved,total:snapshot.total,partial:!snapshot.exhausted,exportUrl:'/conservative-atlas/workspace-api/searches/'+encodeURIComponent(record.id)+'/export'};
}
