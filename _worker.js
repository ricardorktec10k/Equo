// Cloudflare Pages (modo _worker.js) — API do Mural de Doações. Usa KV "DB".
const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st,headers:{"content-type":"application/json;charset=utf-8","cache-control":"no-store"}});
const clean=(s,n)=>String(s||"").replace(/[\u0000-\u001f<>]/g," ").replace(/\s+/g," ").trim().slice(0,n);

async function get(env){
  if(!env.DB)return J({error:"KV não configurado"},500);
  const items=[];let cursor;
  do{
    const r=await env.DB.list({prefix:"d:",cursor});
    for(const k of r.keys){if(k.metadata)items.push({id:k.name,...k.metadata})}
    cursor=r.list_complete?null:r.cursor;
  }while(cursor&&items.length<5000);
  return J({items});
}
async function post(request,env){
  if(!env.DB)return J({error:"KV não configurado"},500);
  let b;try{b=await request.json()}catch{return J({error:"Dados inválidos"},400)}
  if(b.h)return J({ok:true});
  const v=Math.round(Number(b.v)*100)/100;
  if(!(v>=1&&v<=100000))return J({error:"Valor inválido"},400);
  const a=!!b.a;
  const n=a?"Anônimo":clean(b.n,30);
  if(!n)return J({error:"Informe o nome"},400);
  const rl="rl:"+(request.headers.get("CF-Connecting-IP")||"x");
  if(await env.DB.get(rl))return J({error:"Aguarde 1 minuto para registrar outra doação."},429);
  const meta={n,v,c:clean(b.c,140),a:a?1:0,t:Date.now()};
  while(new TextEncoder().encode(JSON.stringify(meta)).length>950&&meta.c.length>0)meta.c=meta.c.slice(0,-10);
  const key="d:"+String(9999999999999-meta.t).padStart(13,"0")+":"+crypto.randomUUID().slice(0,6);
  await env.DB.put(key,"1",{metadata:meta});
  await env.DB.put(rl,"1",{expirationTtl:60});
  return J({ok:true});
}
async function del(request,env){
  if(!env.ADMIN_KEY||request.headers.get("x-admin-key")!==env.ADMIN_KEY)return J({error:"Não autorizado"},401);
  let b;try{b=await request.json()}catch{return J({error:"Dados inválidos"},400)}
  if(!/^d:\d{13}:[0-9a-f]{6}$/.test(b.id||""))return J({error:"ID inválido"},400);
  await env.DB.delete(b.id);
  return J({ok:true});
}

export default {
  async fetch(request,env){
    const u=new URL(request.url);
    if(u.pathname==="/api/donations"){
      if(request.method==="GET")return get(env);
      if(request.method==="POST")return post(request,env);
      if(request.method==="DELETE")return del(request,env);
      return J({error:"Método não permitido"},405);
    }
    return env.ASSETS.fetch(request);
  }
};
