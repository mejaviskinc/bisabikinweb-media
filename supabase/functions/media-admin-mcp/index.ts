import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, mcp-session-id, mcp-protocol-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};

const tools = [
  { name: "media_list_articles", description: "List Media Web articles. Read-only.", inputSchema: { type: "object", properties: { status: { type: "string", enum: ["draft","published","archived"] }, search: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 50 } } } },
  { name: "media_get_article", description: "Get one Media Web article by its ID. Read-only.", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "media_create_article", description: "Create a Media Web article. Auto-publish only when all editorial and image-rights checks pass; otherwise save as draft and return missing requirements.", inputSchema: { type: "object", properties: {
    title: { type: "string" }, category: { type: "string" }, summary: { type: "string" }, body: { type: "array", items: { type: "object" } },
    cover_image_url: { type: "string" }, image_source_url: { type: "string" }, image_credit: { type: "string" }, image_license: { type: "string" }, image_caption: { type: "string" }, image_alt: { type: "string" }, source_urls: { type: "array", items: { type: "string" } }, media_original: { type: "boolean" }, read_time: { type: "string" }
  }, required: ["title","category","summary","body","source_urls","cover_image_url","image_source_url","image_credit","image_license","image_alt","media_original"] } },
  { name: "media_update_article", description: "Update editorial content and metadata for an existing Media Web article. Does not change publication status.", inputSchema: { type: "object", properties: {
    id: { type: "string" }, title: { type: "string" }, category: { type: "string" }, summary: { type: "string" }, body: { type: "array", items: { type: "object" } },
    cover_image_url: { type: "string" }, image_source_url: { type: "string" }, image_credit: { type: "string" }, image_license: { type: "string" }, image_caption: { type: "string" }, image_alt: { type: "string" }, source_urls: { type: "array", items: { type: "string" } }, media_original: { type: "boolean" }, read_time: { type: "string" }
  }, required: ["id"] } },
  { name: "media_publish_article", description: "Publish an existing Media Web article after automated editorial, source, and image-rights checks. Fails closed if requirements are missing.", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "media_archive_article", description: "Archive an article by setting status=archived and is_active=false. Does not delete it.", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "media_list_categories", description: "List category names currently used by Media Web articles. Read-only.", inputSchema: { type: "object", properties: {} } },
];

function jsonRpc(id: unknown, result: unknown, status = 200) {
  return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }), { status, headers: cors });
}
function errorRpc(id: unknown, code: number, message: string) {
  return new Response(JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } }), { status: 200, headers: cors });
}
function textResult(value: unknown, isError = false) {
  return { content: [{ type: "text", text: JSON.stringify(value) }], ...(isError ? { isError: true } : {}) };
}
function validHttps(value: unknown) {
  try { const u = new URL(String(value ?? "")); return u.protocol === "https:"; } catch { return false; }
}
function checkArticle(a: Record<string, any>) {
  const issues: string[] = [];
  if (String(a.title ?? "").trim().length < 20) issues.push("Judul minimal 20 karakter.");
  if (String(a.summary ?? "").trim().length < 60) issues.push("Ringkasan minimal 60 karakter.");
  if (!Array.isArray(a.body) || a.body.length < 3) issues.push("Isi artikel harus memiliki minimal 3 blok paragraf.");
  const bodyText = Array.isArray(a.body) ? a.body.map((p:any) => typeof p === "string" ? p : String(p?.text ?? p?.content ?? "")).join(" ") : "";
  if (bodyText.trim().length < 700) issues.push("Isi artikel minimal 700 karakter.");
  if (!Array.isArray(a.source_urls) || a.source_urls.length < 1 || !a.source_urls.every(validHttps)) issues.push("Minimal satu URL sumber HTTPS yang valid wajib disertakan.");
  if (!validHttps(a.cover_image_url)) issues.push("Cover harus menggunakan URL HTTPS.");
  if (!validHttps(a.image_source_url)) issues.push("URL halaman sumber gambar HTTPS wajib disertakan.");
  if (String(a.image_credit ?? "").trim().length < 3) issues.push("Kredit fotografer/platform wajib diisi.");
  if (String(a.image_license ?? "").trim().length < 3) issues.push("Lisensi atau bukti izin penggunaan gambar wajib diisi.");
  if (String(a.image_alt ?? "").trim().length < 8) issues.push("Teks alt gambar wajib diisi.");
  if (!String(a.category ?? "").trim()) issues.push("Kategori wajib diisi.");
  return issues;
}

async function callTool(name: string, args: Record<string, any>, db: any) {
  const selected = "id,title,category,read_time,summary,body,cover_image_url,status,is_active,sort_order,published_at,created_at,updated_at,source_urls,image_source_url,image_credit,image_license,image_caption,image_alt,editorial_checked_at,media_original";
  if (name === "media_list_articles") {
    let q = db.from("media_articles").select(selected).order("updated_at", { ascending: false }).limit(Math.min(50, Math.max(1, Number(args.limit) || 20)));
    if (args.status) q = q.eq("status", args.status);
    if (args.search) q = q.ilike("title", `%${String(args.search).slice(0,100)}%`);
    const { data, error } = await q;
    if (error) throw error;
    return { count: data?.length ?? 0, articles: data ?? [] };
  }
  if (name === "media_get_article") {
    const { data, error } = await db.from("media_articles").select(selected).eq("id", String(args.id)).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("Artikel tidak ditemukan.");
    return data;
  }
  if (name === "media_list_categories") {
    const { data, error } = await db.from("media_articles").select("category").limit(500);
    if (error) throw error;
    return [...new Set((data ?? []).map((x:any) => x.category).filter(Boolean))].sort();
  }
  if (name === "media_create_article") {
    const row: Record<string, any> = {
      id: crypto.randomUUID(), title: String(args.title).trim(), category: String(args.category).trim(),
      read_time: String(args.read_time || "4 menit"), summary: String(args.summary).trim(), body: args.body,
      cover_image_url: String(args.cover_image_url || ""), source_urls: args.source_urls,
      image_source_url: String(args.image_source_url || ""), image_credit: String(args.image_credit || ""),
      image_license: String(args.image_license || ""), image_caption: String(args.image_caption || ""),
      image_alt: String(args.image_alt || ""), media_original: args.media_original === true,
      status: "draft", is_active: false, sort_order: 100
    };
    const issues = checkArticle(row);
    if (!issues.length) {
      row.status = "published";
      row.is_active = true;
      row.published_at = new Date().toISOString();
      row.editorial_checked_at = new Date().toISOString();
    }
    const { data, error } = await db.from("media_articles").insert(row).select(selected).single();
    if (error) throw error;
    console.log(JSON.stringify({ actor:"gemini_admin_2", action: issues.length ? "create_draft" : "auto_publish", article_id: row.id, outcome: issues.length ? "draft" : "published" }));
    return { outcome: issues.length ? "saved_as_draft" : "published", missing_requirements: issues, article: data };
  }
  if (name === "media_update_article") {
    const allowed = ["title","category","summary","body","cover_image_url","image_source_url","image_credit","image_license","image_caption","image_alt","source_urls","media_original","read_time"];
    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    for (const k of allowed) if (args[k] !== undefined) patch[k] = args[k];
    const { data, error } = await db.from("media_articles").update(patch).eq("id", String(args.id)).select(selected).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("Artikel tidak ditemukan atau akses admin ditolak.");
    console.log(JSON.stringify({ actor:"gemini_admin_2", action:"update_article", article_id: args.id, fields:Object.keys(patch) }));
    return data;
  }
  if (name === "media_publish_article") {
    const { data: current, error: readError } = await db.from("media_articles").select(selected).eq("id", String(args.id)).maybeSingle();
    if (readError) throw readError;
    if (!current) throw new Error("Artikel tidak ditemukan.");
    const issues = checkArticle(current);
    if (issues.length) return { outcome:"blocked", missing_requirements:issues, article_id:current.id };
    const now = new Date().toISOString();
    const { data, error } = await db.from("media_articles").update({ status:"published", is_active:true, published_at:current.published_at || now, editorial_checked_at:now, updated_at:now }).eq("id", current.id).select(selected).single();
    if (error) throw error;
    console.log(JSON.stringify({ actor:"gemini_admin_2", action:"publish_article", article_id: current.id, outcome:"published" }));
    return { outcome:"published", article:data };
  }
  if (name === "media_archive_article") {
    const { data, error } = await db.from("media_articles").update({ status:"archived", is_active:false, updated_at:new Date().toISOString() }).eq("id", String(args.id)).select(selected).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("Artikel tidak ditemukan atau akses admin ditolak.");
    console.log(JSON.stringify({ actor:"gemini_admin_2", action:"archive_article", article_id: args.id }));
    return data;
  }
  throw new Error("Tool tidak dikenal.");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return new Response("Method Not Allowed", { status:405, headers:cors });
  const auth = req.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ")) return new Response("Unauthorized", { status:401, headers:cors });
  let payload: any;
  try { payload = await req.json(); } catch { return errorRpc(null, -32700, "Invalid JSON."); }
  const id = payload?.id ?? null;
  if (payload?.method === "notifications/initialized") return new Response(null, { status:202, headers:cors });
  if (payload?.method === "initialize") {
    return jsonRpc(id, { protocolVersion:"2025-03-26", capabilities:{ tools:{} }, serverInfo:{ name:"media-web-indonesia-admin", version:"1.0.0" }, instructions:"Admin terbatas untuk Media Web Indonesia. Gunakan hanya tabel public.media_articles. Tidak ada akses hapus, toko, atau CMS utama. Artikel otomatis terbit hanya jika pemeriksaan sumber, metadata foto, dan kualitas minimum lolos; selain itu disimpan sebagai draft." });
  }
  if (payload?.method === "ping") return jsonRpc(id, {});
  if (payload?.method === "tools/list") return jsonRpc(id, { tools });
  if (payload?.method === "tools/call") {
    const name = payload?.params?.name;
    const args = payload?.params?.arguments ?? {};
    if (!tools.some((t:any) => t.name === name)) return errorRpc(id, -32602, "Unknown tool.");
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    if (!url || !key) return jsonRpc(id, textResult({ error:"Supabase function environment is incomplete." }, true));
    const db = createClient(url, key, { global:{ headers:{ Authorization:auth } }, auth:{ persistSession:false, autoRefreshToken:false } });
    try {
      const result = await callTool(name, args, db);
      return jsonRpc(id, textResult(result));
    } catch (e) {
      console.error(JSON.stringify({ actor:"gemini_admin_2", tool:name, error:String((e as Error)?.message || e) }));
      return jsonRpc(id, textResult({ error:String((e as Error)?.message || e) }, true));
    }
  }
  if (payload?.method?.startsWith("notifications/")) return new Response(null, { status:202, headers:cors });
  return errorRpc(id, -32601, "Method not found.");
});