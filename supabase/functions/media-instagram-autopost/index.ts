import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5.9.6";
import { Resvg } from "npm:@resvg/resvg-js@2.6.2";
import decodePng from "npm:@jsquash/png/decode";
import encodeJpeg from "npm:@jsquash/jpeg/encode";

const SB = Deno.env.get("SUPABASE_URL")!;
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const META_VERSION = Deno.env.get("META_GRAPH_VERSION") || "v27.0";
const REPO = "mejaviskinc/bisabikinweb-media";
const AUD = "bisabikinweb-instagram-autopost";
const BUCKET = "instagram-carousel";
const ORIGIN = "https://media.bisabikinweb.site";
const jwks = createRemoteJWKSet(new URL("https://token.actions.githubusercontent.com/.well-known/jwks"));

const headers = { apikey: KEY, authorization: `Bearer ${KEY}`, "content-type": "application/json" };
async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { ...headers, ...(init.headers || {}) } });
  const t = await r.text(); let d: any = null; try { d = t ? JSON.parse(t) : null; } catch { d = t; }
  if (!r.ok) throw new Error(d?.message || d?.details || `Supabase REST ${r.status}`);
  return d;
}
function toBase64(bytes: Uint8Array) { let binary = ""; for (let i=0; i<bytes.length; i+=0x8000) binary += String.fromCharCode(...bytes.subarray(i, i+0x8000)); return btoa(binary); }
function esc(s: string) { return s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&apos;"); }
function lines(text: string, max = 29) {
  const out: string[] = []; let line = "";
  for (const word of text.split(/\s+/)) { const next = line ? line + " " + word : word; if (next.length > max && line) { out.push(line); line = word; } else line = next; }
  if (line) out.push(line); return out;
}
function slideSvg(a: any, title: string, copy: string, photo: string, idx: number) {
  const titleLines = lines(title.toUpperCase(), 25).slice(0,4);
  const copyLines = lines(copy, 55).slice(0,4);
  const titleSvg = titleLines.map((s,i)=>`<text x="92" y="${920+i*66}" font-family="Arial,sans-serif" font-size="58" font-weight="800" fill="#fff">${esc(s)}</text>`).join("");
  const copySvg = copyLines.map((s,i)=>`<text x="66" y="${1150+i*39}" font-family="Arial,sans-serif" font-size="28" fill="#ddd">${esc(s)}</text>`).join("");
  const date = new Date(a.published_at || Date.now()).toLocaleDateString("id-ID",{day:"2-digit",month:"long",year:"numeric",timeZone:"Asia/Jakarta"}).toUpperCase();
  const pan = [0,-90,100,-130,140][idx];
  const zoom = [1,1.12,1.22,1.14,1.2][idx];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
  <defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".98"/></linearGradient><clipPath id="photo"><rect width="1080" height="805"/></clipPath></defs>
  <rect width="1080" height="1350" fill="#050505"/>
  <g clip-path="url(#photo)"><image href="${photo}" x="${pan}" y="-20" width="${1080*zoom}" height="${805*zoom}" preserveAspectRatio="xMidYMid slice"/></g>
  <rect x="0" y="560" width="1080" height="260" fill="url(#fade)"/>
  <rect x="66" y="790" width="420" height="54" rx="14" fill="#b6ff00"/>
  <text x="84" y="826" font-family="Arial,sans-serif" font-size="26" font-weight="800" fill="#050505">${esc(String(a.category||"BERITA").toUpperCase().slice(0,30))}</text>
  <rect x="66" y="874" width="7" height="220" fill="#b6ff00"/>${titleSvg}${copySvg}
  <text x="66" y="1302" font-family="Arial,sans-serif" font-size="23" font-weight="700" fill="#fff">bisabikinweb.site</text>
  <rect x="270" y="1276" width="2" height="34" fill="#999"/><text x="292" y="1302" font-family="Arial,sans-serif" font-size="22" fill="#ccc">${date}</text>
  <circle cx="1002" cy="1284" r="34" fill="#242424"/><path d="M987 1284h28m-12-12 12 12-12 12" fill="none" stroke="#fff" stroke-width="4"/>
  </svg>`;
}
async function authorize(req: Request) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i,"");
  if (!token) throw new Error("GitHub OIDC token missing");
  const { payload } = await jwtVerify(token, jwks, { issuer:"https://token.actions.githubusercontent.com", audience:AUD });
  if (payload.repository !== REPO || payload.ref !== "refs/heads/main" || !["schedule","workflow_dispatch"].includes(String(payload.event_name))) throw new Error("GitHub workflow identity is not authorized");
}
async function upload(path: string, bytes: Uint8Array) {
  const r = await fetch(`${SB}/storage/v1/object/${BUCKET}/${path}`,{method:"POST",headers:{apikey:KEY,authorization:`Bearer ${KEY}`,"content-type":"image/jpeg","x-upsert":"true"},body:bytes});
  if (!r.ok) throw new Error(`Storage upload failed ${r.status}: ${(await r.text()).slice(0,180)}`);
  return `${SB}/storage/v1/object/public/${BUCKET}/${path}`;
}
async function graph(host: string, path: string, params: Record<string,string>, method="GET") {
  const u = new URL(`https://${host}/${META_VERSION}/${path}`); const body = new URLSearchParams(params);
  if(method==="GET")u.search=body.toString();
  const r=await fetch(u,{method,headers:method==="GET"?{}:{"content-type":"application/x-www-form-urlencoded"},body:method==="GET"?undefined:body});
  const d:any=await r.json(); if(!r.ok||d.error)throw new Error(d.error?.message||"Instagram Graph API error"); return d;
}
async function main() {
  const conns=await rest("media_instagram_connections?select=*&id=eq.1&limit=1"); const c=conns?.[0];
  if(!c)throw new Error("Instagram account is not connected");
  const host=["instagram_login","instagram_unified"].includes(c.auth_mode)?"graph.instagram.com":"graph.facebook.com";
  const now=Date.now();
  if(c.user_token_expires_at && Date.parse(c.user_token_expires_at)<now+86400000)throw new Error("Instagram token expires within 24 hours; refresh/reconnect before autopost");
  const articles=await rest("media_articles?select=id,title,summary,body,category,cover_image_url,image_source_url,image_credit,image_license,image_caption,image_alt,source_urls,editorial_checked_at,published_at,status,is_active,author_type,seller_id&status=eq.published&is_active=eq.true&author_type=eq.editorial&seller_id=is.null&media_original=eq.true&editorial_checked_at=not.is.null&order=published_at.desc&limit=30");
  const prior=await rest("media_instagram_distributions?select=article_id,status&limit=500");
  const done=new Set((prior||[]).map((x:any)=>x.article_id));
  const eligible=(articles||[]).filter((a:any)=>{
    const published=Date.parse(a.published_at||""); const checked=Date.parse(a.editorial_checked_at||"");
    const body=Array.isArray(a.body)?a.body.filter((b:any)=>b?.type!=="heading"&&String(b?.text||"").length>70).map((b:any)=>String(b.text)):String(a.body||"").split(/\n\s*\n/).filter((p:string)=>p.length>70);
    const words=body.join(" ").split(/\s+/).length;
    const sources=Array.isArray(a.source_urls)?a.source_urls.some((s:any)=>/^https:\/\//.test(typeof s==="string"?s:s?.url||"")):false;
    return !done.has(a.id)&&published>now-48*3600000&&published<=now&&checked>=published-5*60000&&sources&&words>=180&&/^https:\/\//.test(a.cover_image_url||"")&&a.image_credit&&a.image_license&&a.image_source_url;
  });
  if(!eligible.length)return {status:"idle",reason:"No recent article passed editorial, source, photo-rights and duplicate checks."};
  const a=eligible[0];
  const paragraphs=Array.isArray(a.body)?a.body.filter((b:any)=>b?.type!=="heading"&&String(b?.text||"").length>70).map((b:any)=>String(b.text)):String(a.body||"").split(/\n\s*\n/).filter((p:string)=>p.length>70);
  if(paragraphs.length<4)throw new Error("Article needs at least four substantive paragraphs for a five-slide carousel");
  const imageResponse=await fetch(a.cover_image_url,{signal:AbortSignal.timeout(15000)});
  if(!imageResponse.ok)throw new Error("Cover image cannot be fetched by server");
  const imageBytes=new Uint8Array(await imageResponse.arrayBuffer());
  if(imageBytes.length>12*1024*1024)throw new Error("Cover image exceeds 12 MB");
  const mime=imageResponse.headers.get("content-type")||"image/jpeg";
  if(!mime.startsWith("image/"))throw new Error("Cover URL did not return an image");
  const photo=`data:${mime};base64,${btoa(String.fromCharCode(...imageBytes))}`;
  const content=[
    {title:a.title,copy:a.summary||paragraphs[0]},
    {title:"FAKTA UTAMA",copy:paragraphs[0]},
    {title:"KONTEKS BERITA",copy:paragraphs[1]},
    {title:"DAMPAK DAN PERKEMBANGAN",copy:paragraphs[2]},
    {title:"HAL YANG PERLU DIPANTAU",copy:paragraphs[3]}
  ];
  const urls:string[]=[];
  for(let i=0;i<5;i++){
    const svg=slideSvg(a,content[i].title,content[i].copy,photo,i);
    const png=new Resvg(svg,{fitTo:{mode:"width",value:1080}}).render().asPng();
    const raw=await decodePng(png.buffer.slice(png.byteOffset,png.byteOffset+png.byteLength));
    const {encode}=await import("npm:@jsquash/jpeg/encode");
    const jpg=await encode(raw,{quality:88});
    const path=`autopost/${a.id}/${Date.now()}-${i+1}.jpg`;
    urls.push(await upload(path,new Uint8Array(jpg)));
  }
  const caption=`${a.title}\n\n${a.summary}\n\nBaca laporan lengkap: ${ORIGIN}/artikel/${encodeURIComponent(a.id)}/\n\nFoto: ${a.image_credit} | ${a.image_license}`;
  const rows=await rest("media_instagram_distributions?on_conflict=article_id",{
    method:"POST",headers:{"prefer":"resolution=ignore-duplicates,return=representation"},
    body:JSON.stringify({article_id:a.id,article_title:a.title,article_url:`${ORIGIN}/artikel/${a.id}/`,caption,hashtags:"#MediaWebIndonesia #BeritaIndonesia #InfoTerkini",slide_urls:urls,status:"publishing",error_message:null,updated_at:new Date().toISOString()})
  });
  if(!rows?.length) return {status:"skipped",reason:"Distribution already exists; no duplicate created.",article_id:a.id};
  const item=rows[0];
  let mediaId="";
  try{
    const children:string[]=[];
    for(const image_url of urls){const child=await graph(host,`${c.instagram_user_id}/media`,{image_url,is_carousel_item:"true",access_token:c.page_access_token},"POST");children.push(String(child.id));}
    const parent=await graph(host,`${c.instagram_user_id}/media`,{media_type:"CAROUSEL",children:children.join(","),caption,access_token:c.page_access_token},"POST");
    await rest(`media_instagram_distributions?id=eq.${item.id}`,{method:"PATCH",body:JSON.stringify({instagram_creation_id:parent.id,updated_at:new Date().toISOString()})});
    let ready=false;
    for(let i=0;i<24;i++){const state=await graph(host,String(parent.id),{fields:"status_code,status",access_token:c.page_access_token});if(state.status_code==="FINISHED"){ready=true;break;}if(["ERROR","EXPIRED"].includes(state.status_code))throw new Error(state.status||state.status_code);await new Promise(r=>setTimeout(r,2500));}
    if(!ready)throw new Error("Instagram carousel processing timed out");
    const published=await graph(host,`${c.instagram_user_id}/media_publish`,{creation_id:String(parent.id),access_token:c.page_access_token},"POST");
    mediaId=String(published.id||"");if(!mediaId)throw new Error("Instagram did not return published media ID");
    await rest(`media_instagram_distributions?id=eq.${item.id}`,{method:"PATCH",body:JSON.stringify({status:"published",instagram_media_id:mediaId,published_at:new Date().toISOString(),updated_at:new Date().toISOString()})});
    const detail=await graph(host,mediaId,{fields:"permalink",access_token:c.page_access_token});
    await rest(`media_instagram_distributions?id=eq.${item.id}`,{method:"PATCH",body:JSON.stringify({instagram_permalink:detail.permalink||null,updated_at:new Date().toISOString()})});
    return {status:"published",article_id:a.id,permalink:detail.permalink||null};
  }catch(e){
    await rest(`media_instagram_distributions?id=eq.${item.id}`,{method:"PATCH",body:JSON.stringify({status:mediaId?"published":"failed",instagram_media_id:mediaId||null,error_message:String(e).slice(0,500),updated_at:new Date().toISOString()})});
    throw e;
  }
}
Deno.serve(async(req)=>{
  if(req.method!=="POST")return new Response("Method not allowed",{status:405});
  try{await authorize(req);const result=await main();return Response.json(result);}
  catch(e){return Response.json({error:String((e as Error)?.message||e)},{status:401});}
});