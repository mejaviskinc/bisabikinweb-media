import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const APP_ID = Deno.env.get("META_APP_ID") || "";
const APP_SECRET = Deno.env.get("META_APP_SECRET") || "";
const REDIRECT_URI = Deno.env.get("META_REDIRECT_URI") || "";
const ADMIN_URL = Deno.env.get("MEDIA_ADMIN_URL") || "https://media.bisabikinweb.site/admin/";
const GRAPH_VERSION = Deno.env.get("META_GRAPH_VERSION") || "v27.0";
const GRAPH = `https://graph.instagram.com/${GRAPH_VERSION}`;
const ORIGIN = "https://media.bisabikinweb.site";
const PERMISSIONS = ["instagram_business_basic","instagram_business_content_publish"];

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type":"application/json", "access-control-allow-origin":ORIGIN, "vary":"Origin" } });
}
function redirect(url: string) { return Response.redirect(url, 302); }
async function db(path: string, init: RequestInit = {}) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE_KEY,
      authorization: `Bearer ${SERVICE_KEY}`,
      "content-type":"application/json",
      ...(init.headers || {})
    }
  });
  const text = await response.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!response.ok) throw new Error(data?.message || data?.hint || data?.error || `Database error ${response.status}`);
  return data;
}
async function requireAdmin(req: Request) {
  const auth = req.headers.get("authorization") || "";
  const token = auth.replace(/^Bearer\s+/i,"");
  if (!token) throw new Error("Admin session diperlukan.");
  const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey:SERVICE_KEY, authorization:`Bearer ${token}` } });
  if (!userRes.ok) throw new Error("Sesi admin tidak valid. Silakan login ulang.");
  const user = await userRes.json();
  if (!user?.id || !user?.email || !user.email_confirmed_at) throw new Error("Akun admin belum terverifikasi.");
  const allowed = await db(`bbweb_admin_allowlist?select=email&email=eq.${encodeURIComponent(user.email.toLowerCase())}&limit=1`);
  if (!Array.isArray(allowed) || !allowed.length) throw new Error("Akun tidak memiliki akses administrator.");
  return user;
}
async function graph(path: string, params: Record<string,string>, method = "GET") {
  const url = new URL(`${GRAPH}/${path.replace(/^\//,"")}`);
  const body = new URLSearchParams(params);
  const response = await fetch(method === "GET" ? `${url}? ${body}`.replace("? ","?") : url.toString(), {
    method,
    headers: method === "GET" ? {} : {"content-type":"application/x-www-form-urlencoded"},
    body: method === "GET" ? undefined : body
  });
  const data = await response.json();
  if (!response.ok || data.error) throw new Error(data.error?.message || "Meta Graph API request failed.");
  return data;
}
async function getConnection() {
  const rows = await db("media_instagram_connections?select=*&id=eq.1&limit=1");
  return rows?.[0] || null;
}
async function handleCallback(url: URL) {
  const error = url.searchParams.get("error_description") || url.searchParams.get("error");
  const state = url.searchParams.get("state") || "";
  const code = (url.searchParams.get("code") || "").replace(/#_$/, "");
  const finish = (kind: string, message: string) => redirect(`${ADMIN_URL}?instagram_${kind}=${encodeURIComponent(message)}`);
  if (error) return finish("error", error);
  if (!state || !code) return finish("error","Callback Instagram tidak lengkap. Pastikan redirect URI dan Business Login Instagram cocok.");
  if (!APP_ID || !APP_SECRET || !REDIRECT_URI) return finish("error","Konfigurasi META_APP_ID, META_APP_SECRET, atau META_REDIRECT_URI belum tersedia.");
  const states = await db(`media_instagram_oauth_states?select=*&state=eq.${encodeURIComponent(state)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`);
  if (!states?.length) return finish("error","OAuth state tidak valid atau sudah kedaluwarsa. Ulangi koneksi.");
  await db(`media_instagram_oauth_states?state=eq.${encodeURIComponent(state)}`,{method:"DELETE"});
  const form = new URLSearchParams({
    client_id: APP_ID,
    client_secret: APP_SECRET,
    grant_type: "authorization_code",
    redirect_uri: REDIRECT_URI,
    code
  });
  const tokenResponse = await fetch("https://api.instagram.com/oauth/access_token", {
    method:"POST",
    headers:{"content-type":"application/x-www-form-urlencoded"},
    body:form
  });
  const tokenPayload:any = await tokenResponse.json();
  const tokenData:any = Array.isArray(tokenPayload.data) ? tokenPayload.data[0] : tokenPayload;
  if (!tokenResponse.ok || tokenPayload.error_type || !tokenData?.access_token) {
    throw new Error(tokenPayload.error_message || tokenPayload.error?.message || "Instagram gagal memberikan access token.");
  }
  const exchangeUrl = new URL("https://graph.instagram.com/access_token");
  exchangeUrl.searchParams.set("grant_type","ig_exchange_token");
  exchangeUrl.searchParams.set("client_secret",APP_SECRET);
  exchangeUrl.searchParams.set("access_token",tokenData.access_token);
  const longResponse = await fetch(exchangeUrl);
  const longData:any = await longResponse.json();
  if (!longResponse.ok || !longData.access_token) throw new Error(longData.error?.message || "Gagal menukar token Instagram menjadi long-lived token.");
  const profile = await graph("me",{fields:"user_id,username",access_token:longData.access_token});
  const igId = String(profile.user_id || tokenData.user_id || "");
  if (!igId) throw new Error("Instagram tidak mengembalikan user ID akun.");
  const now = new Date().toISOString();
  await db("media_instagram_connections?on_conflict=id",{
    method:"POST",
    headers:{"prefer":"resolution=merge-duplicates,return=minimal"},
    body:JSON.stringify({
      id:1,page_id:igId,page_name:"Instagram Login",
      instagram_user_id:igId,
      instagram_username:profile.username || tokenData.username || "",
      page_access_token:longData.access_token,
      user_token_expires_at:longData.expires_in ? new Date(Date.now()+longData.expires_in*1000).toISOString() : null,
      connected_by:states[0].admin_user_id,connected_at:now,updated_at:now
    })
  });
  return finish("connected",profile.username || tokenData.username || "Instagram");
}
async function main(req: Request) {
  const url = new URL(req.url);
  const action = url.searchParams.get("action") || "";
  if (req.method === "OPTIONS") return new Response(null,{headers:{"access-control-allow-origin":ORIGIN,"access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"authorization,apikey,content-type"}});
  if (action === "callback" && req.method === "GET") return await handleCallback(url);
  if (action === "start" && req.method === "GET") {
    const user = await requireAdmin(req);
    if (!APP_ID || !REDIRECT_URI) return json({error:"Konfigurasi META_APP_ID dan META_REDIRECT_URI belum disetel."},503);
    const state = crypto.randomUUID()+crypto.randomUUID().replaceAll("-","");
    await db("media_instagram_oauth_states",{method:"POST",body:JSON.stringify({state,admin_user_id:user.id,expires_at:new Date(Date.now()+10*60*1000).toISOString()})});
    const oauth = new URL("https://www.instagram.com/oauth/authorize");
    oauth.searchParams.set("client_id",APP_ID);
    oauth.searchParams.set("redirect_uri",REDIRECT_URI);
    oauth.searchParams.set("state",state);
    oauth.searchParams.set("response_type","code");
    oauth.searchParams.set("scope",PERMISSIONS.join(","));
    oauth.searchParams.set("enable_fb_login","0");
    oauth.searchParams.set("force_reauth","true");
    return json({url:oauth.toString()});
  }
  const user = await requireAdmin(req);
  if (action === "status" && req.method === "GET") {
    const c = await getConnection();
    return json({connected:!!c,username:c?.instagram_username || null,page_name:c?.page_name || null,connected_at:c?.connected_at || null});
  }
  if (action === "disconnect" && req.method === "POST") {
    await db("media_instagram_connections?id=eq.1",{method:"DELETE"});
    return json({success:true});
  }
  if (action === "queue" && req.method === "POST") {
    const input = await req.json();
    const id = String(input.article_id || "");
    const articles = await db(`media_articles?select=id,title,summary,status,is_active,author_type,seller_id&id=eq.${encodeURIComponent(id)}&limit=1`);
    const article = articles?.[0];
    if (!article || article.status !== "published" || !article.is_active || article.author_type !== "editorial" || article.seller_id) return json({error:"Hanya artikel redaksi yang sedang terbit yang dapat masuk distribusi."},400);
    const slides = Array.isArray(input.slide_urls) ? input.slide_urls : [];
    if (slides.length < 2 || slides.length > 10 || slides.some((v:any)=>typeof v!=="string" || !v.startsWith("https://"))) return json({error:"Carousel harus berisi 2–10 URL gambar HTTPS."},400);
    const payload = {
      article_id:id,article_title:article.title,article_url:`${ORIGIN}/artikel/${id}/`,
      caption:String(input.caption || "").slice(0,2200),hashtags:String(input.hashtags || "").slice(0,1000),
      slide_urls:slides,status:"queued",error_message:null,created_by:user.id,updated_at:new Date().toISOString()
    };
    const rows = await db("media_instagram_distributions?on_conflict=article_id",{
      method:"POST",headers:{"prefer":"resolution=merge-duplicates,return=representation"},
      body:JSON.stringify(payload)
    });
    return json({distribution:rows?.[0] || null});
  }
  if (action === "list" && req.method === "GET") {
    const rows = await db("media_instagram_distributions?select=*&order=updated_at.desc&limit=100");
    return json({items:rows || []});
  }
  if (action === "publish" && req.method === "POST") {
    const input = await req.json();
    const rows = await db(`media_instagram_distributions?select=*&id=eq.${encodeURIComponent(String(input.id||""))}&limit=1`);
    const item = rows?.[0];
    if (!item) return json({error:"Item distribusi tidak ditemukan."},404);
    if (item.status === "published" || item.status === "publishing") return json({error:"Konten sudah diproses atau sudah terbit. Tidak dilakukan publikasi ulang."},409);
    if (item.status !== "queued" && item.status !== "failed") return json({error:"Konten harus berstatus antre atau gagal sebelum diterbitkan."},409);
    const c = await getConnection();
    if (!c) return json({error:"Akun Instagram belum terhubung."},409);
    const locked = await db(`media_instagram_distributions?id=eq.${encodeURIComponent(item.id)}&status=eq.${encodeURIComponent(item.status)}`,{method:"PATCH",headers:{"prefer":"return=representation"},body:JSON.stringify({status:"publishing",error_message:null,updated_at:new Date().toISOString()})});
    if (!Array.isArray(locked) || !locked.length) return json({error:"Konten sedang diproses oleh permintaan lain. Tidak ada publikasi ganda."},409);
    let publishedMediaId: string | null = null;
    try {
      const children:string[] = [];
      for (const imageUrl of item.slide_urls as string[]) {
        const child = await graph(`${c.instagram_user_id}/media`,{image_url:imageUrl,is_carousel_item:"true",access_token:c.page_access_token},"POST");
        children.push(child.id);
      }
      const parent = await graph(`${c.instagram_user_id}/media`,{media_type:"CAROUSEL",children:children.join(","),caption:[item.caption,item.hashtags].filter(Boolean).join("\n\n"),access_token:c.page_access_token},"POST");
      await db(`media_instagram_distributions?id=eq.${encodeURIComponent(item.id)}`,{method:"PATCH",headers:{"prefer":"return=minimal"},body:JSON.stringify({instagram_creation_id:parent.id,updated_at:new Date().toISOString()})});
      let ready = false;
      for (let i=0;i<18;i++) {
        const status = await graph(parent.id,{fields:"status_code,status",access_token:c.page_access_token});
        if (status.status_code === "FINISHED") { ready=true; break; }
        if (status.status_code === "ERROR") throw new Error(status.status || "Meta gagal memproses carousel.");
        await new Promise(r=>setTimeout(r,2000));
      }
      if (!ready) throw new Error("Meta belum menyelesaikan pemrosesan carousel. Coba ulang setelah beberapa saat.");
      const published = await graph(`${c.instagram_user_id}/media_publish`,{creation_id:parent.id,access_token:c.page_access_token},"POST");
      publishedMediaId = String(published.id);
      await db(`media_instagram_distributions?id=eq.${encodeURIComponent(item.id)}`,{method:"PATCH",headers:{"prefer":"return=minimal"},body:JSON.stringify({status:"published",instagram_media_id:publishedMediaId,published_at:new Date().toISOString(),updated_at:new Date().toISOString(),error_message:null})});
      const detail = await graph(publishedMediaId,{fields:"permalink,timestamp",access_token:c.page_access_token});
      await db(`media_instagram_distributions?id=eq.${encodeURIComponent(item.id)}`,{method:"PATCH",headers:{"prefer":"return=minimal"},body:JSON.stringify({instagram_permalink:detail.permalink || null,updated_at:new Date().toISOString()})});
      return json({success:true,permalink:detail.permalink || null,media_id:publishedMediaId});
    } catch (error) {
      if (publishedMediaId) return json({success:true,media_id:publishedMediaId,warning:"Posting sudah berhasil, tetapi tautan permanen belum berhasil dibaca."});
      await db(`media_instagram_distributions?id=eq.${encodeURIComponent(item.id)}`,{method:"PATCH",headers:{"prefer":"return=minimal"},body:JSON.stringify({status:"failed",error_message:String(error?.message || error).slice(0,500),updated_at:new Date().toISOString()})});
      return json({error:String(error?.message || error)},502);
    }
  }
  return json({error:"Action tidak dikenal."},404);
}
Deno.serve(async (req) => {
  try {
    const origin = req.headers.get("origin");
    if (origin && origin !== ORIGIN) return json({error:"Origin tidak diizinkan."},403);
    return await main(req);
  } catch (error) {
    return json({error:String(error?.message || error)},400);
  }
});
