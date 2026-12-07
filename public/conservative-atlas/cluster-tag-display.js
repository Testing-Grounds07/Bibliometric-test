const key=value=>String(value??'').normalize('NFKC').replace(/\s+/gu,' ').trim().toLowerCase();

export function clusterTagMatch(tag,{query='',selected=[]}={}){
 const value=key(tag),term=key(query);
 return {searched:!!term&&value.includes(term),selected:selected.some(item=>key(item)===value)};
}

// Tags remain text, including when they match a search; never interpolate HTML.
export function paintTagQuery(host,tag,query,doc=document){
 const matched=clusterTagMatch(tag,{query}).searched,item=doc.createElement(matched?'mark':'span');item.textContent=tag;host.replaceChildren(item);return matched;
}
