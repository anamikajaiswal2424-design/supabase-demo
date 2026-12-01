export function supabaseConfigured(env=process.env){
  try {const u=new URL(env.SUPABASE_URL||'');return u.protocol==='https:'&&Boolean(env.SUPABASE_SECRET_KEY?.trim())&&!env.SUPABASE_SECRET_KEY.trim().startsWith('sb_publishable_');}catch{return false;}
}
export const eq=value=>'eq.'+String(value);
export function createSupabaseDb(env=process.env,fetchImpl=fetch){
  if(!supabaseConfigured(env)) throw Object.assign(new Error('Supabase database is not configured'),{code:'SUPABASE_NOT_CONFIGURED'});
  const key=env.SUPABASE_SECRET_KEY.trim(),base=new URL(env.SUPABASE_URL);
  async function request(path,{query={},method='GET',body,prefer}={}){
    const url=new URL('/rest/v1/'+path,base); for(const [k,v] of Object.entries(query)) url.searchParams.set(k,String(v));
    const headers={apikey:key,'Content-Type':'application/json'};
    if(!key.startsWith('sb_secret_'))headers.Authorization=`Bearer ${key}`;
    if(prefer)headers.Prefer=prefer;
    const res=await fetchImpl(url,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
    if(!res.ok){const detail=await res.json().catch(()=>({}));throw Object.assign(new Error(`Supabase HTTP ${res.status}`),{code:detail.code||'SUPABASE_HTTP_'+res.status});}
    const text=await res.text();return {data:text?JSON.parse(text):null,headers:res.headers};
  }
  return {
    request,
    async rpc(name,body){return (await request('rpc/'+name,{method:'POST',body})).data;},
    async select(table,query={}){return (await request(table,{query})).data||[];},
    async one(table,query={}){return (await request(table,{query:{...query,limit:1}})).data?.[0]||null;},
    async insert(table,body){return (await request(table,{method:'POST',body,prefer:'return=representation'})).data?.[0]||null;},
    async patch(table,query,body){return (await request(table,{method:'PATCH',query,body,prefer:'return=representation'})).data||[];},
    async upsert(table,body,conflict){return (await request(table,{method:'POST',query:{on_conflict:conflict},body,prefer:'resolution=merge-duplicates,return=minimal'})).data;},
    async count(table,query){const r=await request(table,{query:{...query,limit:1},prefer:'count=exact'});const n=Number(r.headers.get('content-range')?.split('/')[1]);if(!Number.isSafeInteger(n)||n<0)throw new Error('Supabase count unavailable');return n;}
  };
}
export async function supabaseDb(){return createSupabaseDb();}
