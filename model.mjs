export const REPO="mdavis00111-afk/DnD-rehash";
const task=/^build\/phase-(\d+)(?:\/section-(\d+)(?:\/part-(\d+))?)?\/(README\.md|step-(\d+)\.md)$/;
const batch=/^build\/phase-\d+\/section-\d+\/part-\d+\/batches\/(\d+\.\d+\.\d+\.\d+\.[\w-]+\.\d+)\.md$/;
export const isBatch=k=>k.split(".").length===6;
export function key(p){const b=p.match(batch),m=p.match(task);return b?b[1]:m?[m[1],m[2],m[3],m[5]].filter(Boolean).join("."):null}
export const parent=k=>isBatch(k)?k.split(".").slice(0,4).join("."):k.split(".").slice(0,-1).join(".");
export function status(doc){const a=doc.match(/^Status:.*$/gm)||[];return a.length===1&&/^Status: (PLANNED|READY|IN_PROGRESS|HANDBACK|VALIDATED|INTEGRATED|BLOCKED)\s*$/.test(a[0])?a[0].trim().slice(8):"UNVERIFIED"}
export function totals(tasks,p="",b=false){const a=Object.entries(tasks).filter(([k,t])=>!t.deferred&&(!p||k===p||k.startsWith(p+"."))&&(b?isBatch(k):k.split(".").length===4));return {n:a.length,i:a.filter(([,t])=>t.status==="INTEGRATED").length,v:a.filter(([,t])=>["INTEGRATED","VALIDATED",...(b?["HANDBACK"]:[])].includes(t.status)).length}}
export class Git{
 constructor(token){this.token=token;this.cache=new Map()}
 async get(path){const c=new AbortController(),timer=setTimeout(()=>c.abort(),45000);try{const r=await fetch("https://api.github.com/repos/"+REPO+path,{headers:{Authorization:"Bearer "+this.token,Accept:"application/vnd.github+json"},cache:"no-store",redirect:"error",signal:c.signal});if(!r.ok)throw Error(r.status===401?"Authentication failed":r.status===404?"GitHub 404: "+path+" (check repository access or resource)":r.status===403||r.status===429?"Permission or API rate limit": "GitHub HTTP "+r.status);return await r.json()}finally{clearTimeout(timer)}}
 async pages(p){let a=[];for(let n=1;n<1000;n++){const x=await this.get(p+(p.includes("?")?"&":"?")+"per_page=100&page="+n);a.push(...x);if(x.length<100)return a}throw Error("Pagination limit")}
 async tree(h){const x=await this.get("/git/trees/"+h+"?recursive=1");if(x.truncated)throw Error("Incomplete tree");return Object.fromEntries(x.tree.filter(t=>t.type==="blob").map(t=>[t.path,t.sha]))}
 async read(tree,p){const h=tree[p];if(!this.cache.has(h)){const x=await this.get("/git/blobs/"+h);this.cache.set(h,new TextDecoder().decode(Uint8Array.from(atob(x.content),c=>c.charCodeAt(0))))}return this.cache.get(h)}
}
async function pool(items,fn){for(let i=0;i<items.length;i+=8)await Promise.all(items.slice(i,i+8).map(fn))}
export async function scan(g){const heads=Object.fromEntries((await g.pages("/branches")).map(b=>[b.name,b.commit.sha]));const sha=heads.main;if(!sha)throw Error("Missing main");const mt=await g.tree(sha),tasks={};await pool(Object.keys(mt).filter(key),async p=>{const k=key(p),doc=await g.read(mt,p);if(tasks[k])throw Error("Duplicate task "+k);tasks[k]={path:p,doc,status:status(doc),deferred:/^Scope: DEFERRED\b/m.test(doc),sha,branch:"main"}});for(const k of Object.keys(tasks).sort((a,b)=>a.split(".").length-b.split(".").length)){for(let a=parent(k);a;a=parent(a)){if(tasks[a]?.deferred){tasks[k].deferred=true;break}}}
for(const [b,h] of Object.entries(heads)){if(!b.startsWith("work/"))continue;const owner=b.slice(5);if(!tasks[owner]||tasks[owner].deferred)continue;const wt=await g.tree(h);await pool(Object.keys(tasks).filter(k=>{const t=tasks[k];return !t.deferred&&t.status!=="INTEGRATED"&&(k===owner||k.startsWith(owner+"."))&&(!isBatch(k)||k===owner)&&wt[t.path]&&wt[t.path]!==mt[t.path]}),async k=>{const t=tasks[k],doc=await g.read(wt,t.path),s=status(doc);if(["IN_PROGRESS","VALIDATED","HANDBACK","BLOCKED","UNVERIFIED"].includes(s))Object.assign(t,{doc,status:s,sha:h,branch:b})})}
for(const [k,t] of Object.entries(tasks)){if(t.deferred)t.status="DEFERRED";else if(t.status==="READY"&&heads["claim/"+k])t.status="CLAIMED"}
const [commits,prs]=await Promise.all([g.get("/commits?sha="+sha+"&per_page=20"),g.pages("/pulls?state=open")]);return {sha,tasks,heads,commits,prs}}
