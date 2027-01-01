import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const APP_ID = Deno.env.get("META_APP_ID") || "";
const APP_SECRET = Deno.env.get("META_APP_SECRET") || "";
const INSTAGRAM_APP_ID = Deno.env.get("META_INSTAGRAM_APP_ID") || APP_ID;
const INSTAGRAM_APP_SECRET = Deno.env.get("META_INSTAGRAM_APP_SECRET") || APP_SECRET;
const REDIRECT_URI = Deno.env.get("META_REDIRECT_URI") || "";
const ADMIN_URL = Deno.env.get("MEDIA_ADMIN_URL") || "https://media.bisabikinweb.site/admin/";
const GRAPH_VERSION = Deno.env.get("META_GRAPH_VERSION") || "v27.0";
const AUTH_MODE = "facebook_login";

const VIDEO_BUCKET = Deno.env.get("MEDIA_REELS_BUCKET") || "media-reels";
const MAX_VIDEO_BYTES = 45 * 1024 * 1024;
const ORIGIN = "https://media.bisabikinweb.site";
const SB = SUPABASE_URL.replace(/\/$/, "");
const graphHost = (mode?: string) => mode === "instagram_login" ? "graph.instagram.com" : "graph.facebook.com";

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
async function graph(path: string, params: Record<string,string>, method = "GET", host = "graph.facebook.com") {
  const url = new URL(`https://${host}/${GRAPH_VERSION}/${path.replace(/^\//,"")}`);
  const body = new URLSearchParams(params);
  if (method === "GET") url.search = body.toString();
  const response = await fetch(url.toString(), {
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
  const connection = rows?.[0] || null;
  if (!connection) return null;
  if (connection.auth_mode === "instagram_login" && connection.user_token_expires_at) {
    const expires = Date.parse(connection.user_token_expires_at);
    const connected = Date.parse(connection.connected_at || "");
    if (Number.isFinite(expires) && expires - Date.now() < 7*24*60*60*1000 && Number.isFinite(connected) && Date.now()-connected > 24*60*60*1000) {
      const refreshUrl = new URL("https://graph.instagram.com/refresh_access_token");
      refreshUrl.searchParams.set("grant_type","ig_refresh_token");
      refreshUrl.searchParams.set("access_token",connection.page_access_token);
      const refreshed = await fetch(refreshUrl);
      const payload:any = await refreshed.json();
      if (refreshed.ok && payload.access_token && Number(payload.expires_in)>0) {
        connection.page_access_token = String(payload.access_token);
        connection.user_token_expires_at = new Date(Date.now()+Number(payload.expires_in)*1000).toISOString();
        connection.updated_at = new Date().toISOString();
        await db("media_instagram_connections?id=eq.1",{method:"PATCH",headers:{"prefer":"return=minimal"},
          body:JSON.stringify({page_access_token:connection.page_access_token,user_token_expires_at:connection.user_token_expires_at,updated_at:connection.updated_at})});
      }
    }
  }
  return connection;
}
async function handleCallback(url: URL) {
  const error = url.searchParams.get("error_description") || url.searchParams.get("error");
  const state = url.searchParams.get("state") || "";
  const code = (url.searchParams.get("code") || "").replace(/#_$/, "");
  const finish = (kind: string, message: string) => redirect(`${ADMIN_URL}?instagram_${kind}=${encodeURIComponent(message)}`);
  if (error) return finish("error", error);
  if (!state || !code) return finish("error","Callback Facebook tidak lengkap. Periksa Valid OAuth Redirect URI pada Meta Developer.");
  if (!REDIRECT_URI || (AUTH_MODE === "instagram_login" ? (!INSTAGRAM_APP_ID || !INSTAGRAM_APP_SECRET) : (!APP_ID || !APP_SECRET))) return finish("error","App ID, App Secret, atau META_REDIRECT_URI belum dikonfigurasi untuk metode login yang dipilih.");
  const states = await db(`media_instagram_oauth_states?select=*&state=eq.${encodeURIComponent(state)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`);
  if (!states?.length) return finish("error","OAuth state tidak valid atau sudah kedaluwarsa. Ulangi koneksi.");
  await db(`media_instagram_oauth_states?state=eq.${encodeURIComponent(state)}`,{method:"DELETE"});

  let accessToken = "";
  let igId = "";
  let username = "";
  let expiresAt: string | null = null;
  let savedMode = AUTH_MODE;
  let pageId = "";
  let pageName = "";

  if (AUTH_MODE === "instagram_login") {
    const form = new FormData();
    form.set("client_id",INSTAGRAM_APP_ID);
    form.set("client_secret",INSTAGRAM_APP_SECRET);
    form.set("grant_type","authorization_code");
    form.set("redirect_uri",REDIRECT_URI);
    form.set("code",code);
    const tokenResponse = await fetch("https://api.instagram.com/oauth/access_token",{method:"POST",body:form});
    const tokenPayload:any = await tokenResponse.json();
    const shortToken = Array.isArray(tokenPayload.data) ? tokenPayload.data[0] : tokenPayload;
    if (!tokenResponse.ok || tokenPayload.error || !shortToken?.access_token) throw new Error(tokenPayload.error_message || tokenPayload.error?.message || "Instagram gagal memberikan access token. Pastikan App ID/Secret Instagram, produk Instagram Login, dan redirect URI sudah benar.");
    accessToken = String(shortToken.access_token);
    const longUrl = new URL("https://graph.instagram.com/access_token");
    longUrl.searchParams.set("grant_type","ig_exchange_token");
    longUrl.searchParams.set("client_secret",INSTAGRAM_APP_SECRET);
    longUrl.searchParams.set("access_token",accessToken);
    const longResponse = await fetch(longUrl);
    const longPayload:any = await longResponse.json();
    if (!longResponse.ok || longPayload.error || !longPayload.access_token) throw new Error(longPayload.error?.message || "Token Instagram jangka panjang gagal diperoleh.");
    accessToken = String(longPayload.access_token);
    if (Number(longPayload.expires_in) > 0) expiresAt = new Date(Date.now()+Number(longPayload.expires_in)*1000).toISOString();
    const profile = await graph("me",{fields:"id,username",access_token:accessToken},"GET","graph.instagram.com");
    igId = String(profile.id || shortToken.user_id || "");
    username = String(profile.username || "");
    if (!igId) throw new Error("Instagram tidak mengembalikan ID akun. Pastikan akun Business/Creator dan izin instagram_business_basic aktif.");
  } else {
    const tokenUrl = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token`);
    tokenUrl.searchParams.set("client_id",APP_ID);
    tokenUrl.searchParams.set("client_secret",APP_SECRET);
    tokenUrl.searchParams.set("redirect_uri",REDIRECT_URI);
    tokenUrl.searchParams.set("code",code);
    const tokenResponse = await fetch(tokenUrl);
    const tokenPayload:any = await tokenResponse.json();
    if (!tokenResponse.ok || tokenPayload.error || !tokenPayload.access_token) throw new Error(tokenPayload.error?.message || "Facebook gagal memberikan access token. Periksa App ID, App Secret, dan Valid OAuth Redirect URI.");
    const shortUserToken = String(tokenPayload.access_token);

    const longUrl = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token`);
    longUrl.searchParams.set("grant_type","fb_exchange_token");
    longUrl.searchParams.set("client_id",APP_ID);
    longUrl.searchParams.set("client_secret",APP_SECRET);
    longUrl.searchParams.set("fb_exchange_token",shortUserToken);
    const longResponse = await fetch(longUrl);
    const longPayload:any = await longResponse.json();
    if (!longResponse.ok || longPayload.error || !longPayload.access_token) throw new Error(longPayload.error?.message || "Facebook gagal menukar token menjadi token jangka panjang.");
    const longUserToken = String(longPayload.access_token);
    if (Number(longPayload.expires_in) > 0) expiresAt = new Date(Date.now()+Number(longPayload.expires_in)*1000).toISOString();

    const pages = await graph("me/accounts",{fields:"id,name,access_token,instagram_business_account{id,username}",access_token:longUserToken},"GET","graph.facebook.com");
    const candidates = (Array.isArray(pages.data) ? pages.data : []).filter((page:any)=>page?.id && page?.access_token && page?.instagram_business_account?.id);
    if (!candidates.length) throw new Error("Facebook Login berhasil, tetapi tidak menemukan Instagram Professional yang terhubung ke Facebook Page. Pastikan akun Instagram sudah ditautkan ke Page dan akun Facebook memiliki akses ke Page tersebut.");
    if (candidates.length > 1) throw new Error("Ditemukan lebih dari satu Facebook Page dengan Instagram Professional. Sisakan akses satu Page yang akan dipakai, lalu hubungkan ulang.");
    const page = candidates[0];
    pageId = String(page.id);
    pageName = String(page.name || "Facebook Page");
    igId = String(page.instagram_business_account.id);
    username = String(page.instagram_business_account.username || "");
    accessToken = String(page.access_token);

    const verified = await graph(igId,{fields:"id,username",access_token:accessToken},"GET","graph.facebook.com");
    if (String(verified.id || "") !== igId) throw new Error("Token Facebook tidak dapat memverifikasi akun Instagram yang terhubung.");
    username = String(verified.username || username);
    savedMode = "facebook_login";
  }

  const now = new Date().toISOString();
  await db("media_instagram_connections?on_conflict=id",{
    method:"POST",headers:{"prefer":"resolution=merge-duplicates,return=minimal"},
    body:JSON.stringify({id:1,page_id:pageId || igId,page_name:pageName || (savedMode === "instagram_login" ? "Instagram Login" : "Facebook Page"),
      instagram_user_id:igId,instagram_username:username,page_access_token:accessToken,user_token_expires_at:expiresAt,
      auth_mode:savedMode,connected_by:states[0].admin_user_id,connected_at:now,updated_at:now})
  });
  return finish("connected",username || "Instagram");
}

async function ensureVideoBucket() {
  const headers = {apikey:SERVICE_KEY,authorization:`Bearer ${SERVICE_KEY}`,"content-type":"application/json"};
  const check = await fetch(`${SB}/storage/v1/bucket/${VIDEO_BUCKET}`,{headers});
  if (check.ok) {
    const bucket:any = await check.json();
    if (!bucket.public) throw new Error("Bucket media-reels sudah ada tetapi belum public. Atur bucket agar Meta dapat membaca video.");
    if (Number(bucket.file_size_limit || 0) > 0 && Number(bucket.file_size_limit) < MAX_VIDEO_BYTES) throw new Error("Batas bucket media-reels lebih kecil dari 45 MB.");
    return;
  }
  if (check.status !== 404) throw new Error("Tidak dapat memeriksa bucket video Supabase: HTTP "+check.status);
  const created = await fetch(`${SB}/storage/v1/bucket`,{method:"POST",headers,
    body:JSON.stringify({id:VIDEO_BUCKET,name:VIDEO_BUCKET,public:true,file_size_limit:MAX_VIDEO_BYTES,allowed_mime_types:["video/mp4"]})});
  if (!created.ok && created.status !== 409) throw new Error("Gagal membuat bucket video Supabase: "+(await created.text()).slice(0,220));
}

async function storageSignedUpload(path: string) {
  const encodedPath=path.split("/").map(encodeURIComponent).join("/");
  const response = await fetch(`${SB}/storage/v1/object/upload/sign/${VIDEO_BUCKET}/${encodedPath}`,{
    method:"POST",headers:{apikey:SERVICE_KEY,authorization:`Bearer ${SERVICE_KEY}`,"content-type":"application/json"},body:JSON.stringify({})
  });
  const data:any = await response.json();
  if (!response.ok || !data.token) throw new Error(data.message || data.error || "Gagal membuat signed upload URL untuk video.");
  return {token:String(data.token),upload_url:`${SB}/storage/v1/object/upload/sign/${VIDEO_BUCKET}/${encodedPath}?token=${encodeURIComponent(String(data.token))}`,
    public_url:`${SB}/storage/v1/object/public/${VIDEO_BUCKET}/${encodedPath}`};
}

async function main(req: Request) {
  const url = new URL(req.url);
  const action = url.searchParams.get("action") || "";
  if (req.method === "OPTIONS") return new Response(null,{headers:{"access-control-allow-origin":ORIGIN,"access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"authorization,apikey,content-type"}});
  if (action === "callback" && req.method === "GET") return await handleCallback(url);
  if (action === "start" && req.method === "GET") {
    const user = await requireAdmin(req);
    if (!REDIRECT_URI || (AUTH_MODE === "instagram_login" ? (!INSTAGRAM_APP_ID || !INSTAGRAM_APP_SECRET) : (!APP_ID || !APP_SECRET))) return json({error:"META_APP_ID, META_APP_SECRET, dan META_REDIRECT_URI harus disetel untuk Facebook Login."},503);
    const state = crypto.randomUUID()+crypto.randomUUID().replaceAll("-","");
    await db("media_instagram_oauth_states",{method:"POST",body:JSON.stringify({state,admin_user_id:user.id,expires_at:new Date(Date.now()+10*60*1000).toISOString()})});
    let oauth: URL;
    if (AUTH_MODE === "instagram_login") {
      oauth = new URL("https://www.instagram.com/oauth/authorize");
      oauth.searchParams.set("client_id",INSTAGRAM_APP_ID);oauth.searchParams.set("redirect_uri",REDIRECT_URI);
      oauth.searchParams.set("response_type","code");
      oauth.searchParams.set("scope","instagram_business_basic,instagram_business_content_publish,instagram_business_manage_insights");
      oauth.searchParams.set("state",state);oauth.searchParams.set("force_reauth","true");oauth.searchParams.set("enable_fb_login","false");
    } else {
      oauth = new URL(`https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`);
      oauth.searchParams.set("client_id",APP_ID);
      oauth.searchParams.set("redirect_uri",REDIRECT_URI);
      oauth.searchParams.set("state",state);
      oauth.searchParams.set("response_type","code");
      oauth.searchParams.set("scope","pages_show_list,pages_read_engagement,instagram_basic,instagram_content_publish,business_management");
      oauth.searchParams.set("auth_type","rerequest");
    }
    return json({url:oauth.toString(),auth_mode:AUTH_MODE});
  }
  const user = await requireAdmin(req);
  if (action === "status" && req.method === "GET") {
    const c = await getConnection();
    return json({connected:!!c,username:c?.instagram_username || null,page_name:c?.page_name || null,connected_at:c?.connected_at || null,auth_mode:c?.auth_mode || null,token_expires_at:c?.user_token_expires_at || null});
  }
  if (action === "video-upload-url" && req.method === "POST") {
    const input = await req.json(), articleId = String(input.article_id || ""), size = Number(input.file_size || 0), mime = String(input.mime_type || "");
    if (!articleId) return json({error:"Pilih artikel sebelum mengunggah video."},400);
    if (mime !== "video/mp4") return json({error:"Instagram Reels memerlukan MP4. Browser ini belum menghasilkan MP4 yang kompatibel."},415);
    if (!Number.isFinite(size) || size <= 0 || size > MAX_VIDEO_BYTES) return json({error:"Ukuran video harus lebih dari 0 dan maksimal 45 MB."},413);
    const articles = await db(`media_articles?select=id,title,status,is_active,author_type,seller_id&id=eq.${encodeURIComponent(articleId)}&limit=1`);
    const article = articles?.[0];
    if (!article || article.status !== "published" || !article.is_active || article.author_type !== "editorial" || article.seller_id) return json({error:"Hanya artikel redaksi yang sedang terbit yang dapat dipakai untuk Reels."},400);
    await ensureVideoBucket();
    const path = `${articleId}/${crypto.randomUUID()}.mp4`, signed = await storageSignedUpload(path);
    return json({bucket:VIDEO_BUCKET,path,upload_url:signed.upload_url,public_url:signed.public_url,max_bytes:MAX_VIDEO_BYTES});
  }
  if (action === "video-queue" && req.method === "POST") {
    const input = await req.json(), articleId = String(input.article_id || ""), videoUrl = String(input.video_url || ""), storagePath = String(input.storage_path || "");
    const publicPrefix = `${SB}/storage/v1/object/public/${VIDEO_BUCKET}/`;
    const expectedVideoUrl = publicPrefix + storagePath.split("/").map(encodeURIComponent).join("/");
    if (!articleId || videoUrl !== expectedVideoUrl || !storagePath || storagePath.includes("..")) return json({error:"URL atau lokasi video tidak valid."},400);
    const fileCheck = await fetch(videoUrl,{method:"HEAD"});
    if (!fileCheck.ok || !String(fileCheck.headers.get("content-type") || "").startsWith("video/mp4")) return json({error:"Video MP4 belum berhasil tersimpan di Supabase Storage."},400);
    const storedSize = Number(fileCheck.headers.get("content-length") || 0);
    if (storedSize <= 0 || storedSize > MAX_VIDEO_BYTES) return json({error:"Ukuran video di Storage tidak valid atau melebihi 45 MB."},413);
    const articles = await db(`media_articles?select=id,title,status,is_active,author_type,seller_id&id=eq.${encodeURIComponent(articleId)}&limit=1`);
    const article = articles?.[0];
    if (!article || article.status !== "published" || !article.is_active || article.author_type !== "editorial" || article.seller_id) return json({error:"Hanya artikel redaksi yang sedang terbit yang dapat masuk antrean."},400);
    const existing = await db(`media_instagram_video_distributions?select=id,status&article_id=eq.${encodeURIComponent(articleId)}&limit=1`);
    if (existing?.[0] && ["publishing","published"].includes(existing[0].status)) return json({error:"Video untuk artikel ini sudah dipublikasikan atau sedang diproses."},409);
    const payload = {article_id:articleId,article_title:article.title,article_url:`${ORIGIN}/artikel/${articleId}/`,video_url:videoUrl,storage_path:storagePath,
      caption:String(input.caption || "").slice(0,2200),hashtags:String(input.hashtags || "").slice(0,1000),share_to_feed:input.share_to_feed !== false,
      status:"queued",instagram_creation_id:null,instagram_media_id:null,instagram_permalink:null,error_message:null,created_by:user.id,updated_at:new Date().toISOString()};
    const rows = await db("media_instagram_video_distributions?on_conflict=article_id",{method:"POST",headers:{"prefer":"resolution=merge-duplicates,return=representation"},body:JSON.stringify(payload)});
    return json({item:rows?.[0] || null});
  }
  if (action === "video-list" && req.method === "GET") {
    const rows = await db("media_instagram_video_distributions?select=*&order=updated_at.desc&limit=50");
    return json({items:rows || []});
  }
  if (action === "video-prepare" && req.method === "POST") {
    const input = await req.json(), rows = await db(`media_instagram_video_distributions?select=*&id=eq.${encodeURIComponent(String(input.id || ""))}&limit=1`);
    const item = rows?.[0];
    if (!item) return json({error:"Video Reels tidak ditemukan."},404);
    if (!["queued","failed"].includes(item.status)) return json({error:"Video harus berada dalam status antre atau gagal sebelum disiapkan."},409);
    const c = await getConnection();
    if (!c) return json({error:"Akun Instagram belum terhubung. Hubungkan melalui Facebook Login terlebih dahulu."},409);
    try {
      const created = await graph(`${c.instagram_user_id}/media`,{media_type:"REELS",video_url:item.video_url,
        caption:[item.caption,item.hashtags].filter(Boolean).join("\\n\\n"),share_to_feed:String(item.share_to_feed),access_token:c.page_access_token},"POST",graphHost(c.auth_mode));
      if (!created?.id) throw new Error("Instagram tidak mengembalikan ID container Reels.");
      const updated = await db(`media_instagram_video_distributions?id=eq.${encodeURIComponent(item.id)}`,{method:"PATCH",headers:{"prefer":"return=representation"},
        body:JSON.stringify({status:"processing",instagram_creation_id:String(created.id),error_message:null,updated_at:new Date().toISOString()})});
      return json({item:updated?.[0] || null});
    } catch (error) {
      await db(`media_instagram_video_distributions?id=eq.${encodeURIComponent(item.id)}`,{method:"PATCH",headers:{"prefer":"return=minimal"},
        body:JSON.stringify({status:"failed",error_message:String(error?.message || error).slice(0,500),updated_at:new Date().toISOString()})});
      return json({error:String(error?.message || error)},502);
    }
  }
  if (action === "video-status" && req.method === "POST") {
    const input = await req.json(), rows = await db(`media_instagram_video_distributions?select=*&id=eq.${encodeURIComponent(String(input.id || ""))}&limit=1`);
    const item = rows?.[0];
    if (!item) return json({error:"Video Reels tidak ditemukan."},404);
    if (item.status !== "processing" || !item.instagram_creation_id) return json({item});
    const c = await getConnection();if (!c) return json({error:"Akun Instagram belum terhubung."},409);
    try {
      const state = await graph(item.instagram_creation_id,{fields:"status_code,status",access_token:c.page_access_token},"GET",graphHost(c.auth_mode));
      let status = item.status, errorMessage = null;
      if (state.status_code === "FINISHED") status = "ready";
      else if (state.status_code === "ERROR" || state.status_code === "EXPIRED") {status="failed";errorMessage=state.status || state.status_code;}
      const updated = await db(`media_instagram_video_distributions?id=eq.${encodeURIComponent(item.id)}`,{method:"PATCH",headers:{"prefer":"return=representation"},
        body:JSON.stringify({status,error_message:errorMessage,updated_at:new Date().toISOString()})});
      return json({item:updated?.[0] || item,container_status:state.status_code,detail:state.status || null});
    } catch (error) {return json({error:String(error?.message || error)},502);}
  }
  if (action === "video-publish" && req.method === "POST") {
    const input = await req.json(), rows = await db(`media_instagram_video_distributions?select=*&id=eq.${encodeURIComponent(String(input.id || ""))}&limit=1`);
    const item = rows?.[0];
    if (!item) return json({error:"Video Reels tidak ditemukan."},404);
    if (item.status !== "ready" || !item.instagram_creation_id) return json({error:"Video belum selesai diproses Meta. Periksa status sampai READY."},409);
    const c = await getConnection();if (!c) return json({error:"Akun Instagram belum terhubung."},409);
    const locked = await db(`media_instagram_video_distributions?id=eq.${encodeURIComponent(item.id)}&status=eq.ready`,{method:"PATCH",headers:{"prefer":"return=representation"},
      body:JSON.stringify({status:"publishing",updated_at:new Date().toISOString()})});
    if (!Array.isArray(locked) || !locked.length) return json({error:"Video sedang diproses oleh permintaan lain."},409);
    let publishedMediaId: string | null = null;
    try {
      const published = await graph(`${c.instagram_user_id}/media_publish`,{creation_id:item.instagram_creation_id,access_token:c.page_access_token},"POST",graphHost(c.auth_mode));
      const mediaId = String(published.id || "");if (!mediaId) throw new Error("Meta tidak mengembalikan ID media.");
      publishedMediaId = mediaId;
      await db(`media_instagram_video_distributions?id=eq.${encodeURIComponent(item.id)}`,{method:"PATCH",headers:{"prefer":"return=minimal"},
        body:JSON.stringify({status:"published",instagram_media_id:mediaId,published_at:new Date().toISOString(),error_message:null,updated_at:new Date().toISOString()})});
      let permalink = null;
      try {const detail = await graph(mediaId,{fields:"permalink",access_token:c.page_access_token},"GET",graphHost(c.auth_mode));permalink=detail.permalink || null;} catch {}
      if (permalink) await db(`media_instagram_video_distributions?id=eq.${encodeURIComponent(item.id)}`,{method:"PATCH",headers:{"prefer":"return=minimal"},body:JSON.stringify({instagram_permalink:permalink,updated_at:new Date().toISOString()})});
      return json({success:true,media_id:mediaId,permalink});
    } catch (error) {
      if (publishedMediaId) return json({success:true,media_id:publishedMediaId,warning:"Reels sudah terbit, tetapi penyimpanan status/permalink belum lengkap. Jangan terbitkan ulang."});
      await db(`media_instagram_video_distributions?id=eq.${encodeURIComponent(item.id)}`,{method:"PATCH",headers:{"prefer":"return=minimal"},
        body:JSON.stringify({status:"failed",error_message:String(error?.message || error).slice(0,500),updated_at:new Date().toISOString()})});
      return json({error:String(error?.message || error)},502);
    }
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
        const child = await graph(`${c.instagram_user_id}/media`,{image_url:imageUrl,is_carousel_item:"true",access_token:c.page_access_token},"POST",graphHost(c.auth_mode));
        children.push(child.id);
      }
      const parent = await graph(`${c.instagram_user_id}/media`,{media_type:"CAROUSEL",children:children.join(","),caption:[item.caption,item.hashtags].filter(Boolean).join("\n\n"),access_token:c.page_access_token},"POST",graphHost(c.auth_mode));
      await db(`media_instagram_distributions?id=eq.${encodeURIComponent(item.id)}`,{method:"PATCH",headers:{"prefer":"return=minimal"},body:JSON.stringify({instagram_creation_id:parent.id,updated_at:new Date().toISOString()})});
      let ready = false;
      for (let i=0;i<18;i++) {
        const status = await graph(parent.id,{fields:"status_code,status",access_token:c.page_access_token},"GET",graphHost(c.auth_mode));
        if (status.status_code === "FINISHED") { ready=true; break; }
        if (status.status_code === "ERROR") throw new Error(status.status || "Meta gagal memproses carousel.");
        await new Promise(r=>setTimeout(r,2000));
      }
      if (!ready) throw new Error("Meta belum menyelesaikan pemrosesan carousel. Coba ulang setelah beberapa saat.");
      const published = await graph(`${c.instagram_user_id}/media_publish`,{creation_id:parent.id,access_token:c.page_access_token},"POST",graphHost(c.auth_mode));
      publishedMediaId = String(published.id);
      await db(`media_instagram_distributions?id=eq.${encodeURIComponent(item.id)}`,{method:"PATCH",headers:{"prefer":"return=minimal"},body:JSON.stringify({status:"published",instagram_media_id:publishedMediaId,published_at:new Date().toISOString(),updated_at:new Date().toISOString(),error_message:null})});
      const detail = await graph(publishedMediaId,{fields:"permalink,timestamp",access_token:c.page_access_token},"GET",graphHost(c.auth_mode));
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
