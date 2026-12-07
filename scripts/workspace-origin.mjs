// The personal workspace retains its existing origins and can explicitly add
// one current public origin when a temporary tunnel address changes.
const legacyPublicOrigin='https://limited-display-lauren-bee.trycloudflare.com';
function originUrl(value){
 if(typeof value!=='string'||!/^https?:\/\/[^/?#\s\\*]+\/?$/.test(value))return null;
 try{const url=new URL(value);if(url.username||url.password||url.pathname!=='/'||url.search||url.hash)return null;return url;}catch{return null;}
}
const local=url=>['localhost','127.0.0.1'].includes(url.hostname);
export function createWorkspaceOriginPolicy(configured){
 const allowed=new Set([legacyPublicOrigin]);
 if(configured!==undefined){const url=originUrl(configured);if(!url||url.protocol!=='https:'&&!local(url))throw Error('WORKSPACE_PUBLIC_ORIGIN must be one exact HTTPS origin, or a local HTTP origin, without credentials, paths, query or fragment.');allowed.add(url.origin);}
 return value=>{const url=originUrl(value);return !!url&&(local(url)||allowed.has(url.origin));};
}
