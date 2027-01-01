import { readFile, writeFile, mkdir, cp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { prepareMediaArticles } from './bbweb-adapter.mjs';
import { isCompliantNewsImage } from './editorial-image-policy.mjs';

const root = process.cwd();
const out = join(root, 'dist');
const ORIGIN = 'https://media.bisabikinweb.site';
const website = 'Media Web Indonesia';
const INDEXABLE = process.env.MEDIA_INDEXABLE === 'true';
const supabaseUrl = (process.env.PUBLIC_SUPABASE_URL || '').trim().replace(/\/$/, '');
const supabaseKey = (process.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY || '').trim();
const adsenseClientId = (process.env.ADSENSE_CLIENT_ID || 'ca-pub-9568884120945028').trim();
// Adsterra runs only on public production pages, never on demo/admin/contributor pages.
const adsterraEnabled = process.env.MEDIA_CONTENT_SOURCE === 'media';
const adsterraPaused = false; // Display approved banner units on public production pages only.
const adsterraZones = {
  native: 'https://bauval.org/21/4e69ca0ccd412f47a9857fffc182a8c4',
  mobile320x50: {key:'f0c076dadb3b112b8bbf605d4266d1f4',width:320,height:50},
  rectangle300x250: {key:'b20f1b564a1f8a0c19af5d828b0a5efe',width:300,height:250},
  banner468x60: {key:'cfefcc8ee485b0c3d0b63f2690471724',width:468,height:60},
  skyscraper160x300: {key:'9e0b27b3b9d9494eaa0cb6fd1bb4d99e',width:160,height:300},
  wideSkyscraper160x600: {key:'ee1c0d50f570c42310c7c1a1e533d315',width:160,height:600},
  desktop728x90: {key:'077e7e92c7558670795238959202fbe9',width:728,height:90},
  socialBar: 'https://bauval.org/14/7e8e5b578dae23c38c07330dae12a2f0'
};
const adsterraBanner = (zone, placement='') => {
  if (!adsterraEnabled || adsterraPaused) return '';
  const options = JSON.stringify({key:zone.key,format:'iframe',height:zone.height,width:zone.width,params:{}});
  return '<div class="adsterra-placement '+placement+'" aria-label="Iklan"><span class="adsterra-label">IKLAN</span><div class="adsterra-banner-frame" style="width:min(100%,'+zone.width+'px);min-height:'+zone.height+'px"><script>atOptions = '+options+';</script><script data-cfasync="false" src="https://bauval.org/22/'+zone.key+'"></script></div></div>';
};
const adsterraTop = () => adsterraEnabled && !adsterraPaused
  ? '<div class="adsterra-top-desktop">'+adsterraBanner(adsterraZones.desktop728x90,'')+'</div><div class="adsterra-top-mobile">'+adsterraBanner(adsterraZones.mobile320x50,'')+'</div>'
  : '<span>RUANG IKLAN</span><small>Banner responsif · Tidak menimpa logo atau navigasi</small>';
// Native placement is isolated in its own responsive slot to prevent injected content
// from changing the width of the article grid or surrounding page.
const adsterraNative = () => adsterraEnabled && !adsterraPaused
  ? '<div class="adsterra-native-slot" aria-label="Iklan"><span class="adsterra-label">IKLAN</span><script async fetchpriority="high" data-cfasync="false" src="'+adsterraZones.native+'"></script><div id="container-4e69ca0ccd412f47a9857fffc182a8c4"></div></div>'
  : '';
// Social Bar is loaded once at the end of the public document, outside the content layout.
const adsterraSocialBar = adsterraEnabled && !adsterraPaused
  ? '<script async data-cfasync="false" src="'+adsterraZones.socialBar+'"></script>'
  : '';
if (adsenseClientId && !/^ca-pub-\d{16}$/.test(adsenseClientId)) throw new Error('ADSENSE_CLIENT_ID harus berupa ID ca-pub- diikuti 16 digit.');
const categories = ['Nasional','Ekonomi','Bisnis','Politik','Pemerintahan','Teknologi','Internasional','Pendidikan','Lifestyle','Olahraga','Otomotif','Hiburan','Opini','Digital','Ekspor'];
const slugify = str => String(str).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const esc = v => String(v ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const excerpt = (str, len = 165) => String(str || '').length > len ? String(str).slice(0,len-1).trimEnd()+'…' : String(str||'');
const date = d => d && !Number.isNaN(Date.parse(d)) ? new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Jakarta'}).format(new Date(d)) : 'Konten contoh';
const jsonSafe = obj => JSON.stringify(obj).replace(/</g,'\\u003c');
const articleUrl = a => `/artikel/${encodeURIComponent(a.slug)}/`;
const categoryUrl = c => `/kategori/${slugify(c)}/`;
const isIndexableNews = a => INDEXABLE && !usingDemo && a.media_original === true && a.content_type === 'news' && a.published_at && Number.isFinite(Date.parse(a.published_at)) && Date.parse(a.published_at) <= Date.now() && isCompliantNewsImage(a) && Array.isArray(a.source_urls) && a.source_urls.some(url => /^https:\/\//i.test(String(url))) && !!a.editorial_checked_at;
const substantiveMetrics = article => {
  const blocks = Array.isArray(article?.body) ? article.body : [];
  const prose = blocks.flatMap(block => String(block ?? '').split(/\r?\n/))
    .filter(line => !/^\s*#{1,6}\s+/.test(line))
    .map(line => String(line).replace(/<[^>]*>/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_`]/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(line => line && !/^(sumber|referensi|keterangan gambar|image credit|foto)\b/i.test(line));
  const distinct = [...new Set(prose.map(line => line.toLocaleLowerCase('id-ID')))];
  const words = (distinct.join(' ').match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu) || []).length;
  const paragraphs = distinct.filter(line => line.length >= 80).length;
  return {words, paragraphs};
};
const isIndexableOriginal = article => {
  if (!INDEXABLE || usingDemo || article?.media_original !== true) return false;
  const published = Date.parse(article.published_at || '');
  const checked = Date.parse(article.editorial_checked_at || '');
  if (!Number.isFinite(published) || published > Date.now() || !Number.isFinite(checked)) return false;
  if (!Array.isArray(article.source_urls) || !article.source_urls.some(url => /^https:\/\//i.test(String(url)))) return false;
  const quality = substantiveMetrics(article);
  if (quality.words < 180 || quality.paragraphs < 3) return false;
  if (article.content_type === 'news') return isIndexableNews(article);
  return /^https:\/\/[^\s]+$/i.test(String(article.image || ''))
    && !!article.image_alt && !!article.image_caption && !!article.image_credit && !!article.image_license;
};

async function publicArticles(){
  if (!supabaseUrl || !supabaseKey) return null;
  const endpoint = `${supabaseUrl}/rest/v1/media_articles?select=title,slug,category,excerpt,body,image,image_alt,image_credit,author,published_at,updated_at,read_minutes,featured,status&status=eq.published&order=published_at.desc&limit=150`;
  const response = await fetch(endpoint,{headers:{apikey:supabaseKey,accept:'application/json'},signal:AbortSignal.timeout(12000)});
  if(!response.ok) throw new Error(`Supabase articles request: ${response.status}, ${await response.text()}`);
  return response.json();
}
async function mediaArticles(){
  // Read *publishable* config from the checked-out main site, never a server key.
  const configPath = join(root, process.env.MEDIA_MAIN_CONFIG_PATH || 'source-main/static-source/lib/supabase.ts');
  const config = await readFile(configPath, 'utf8');
  const url = config.match(/const SUPABASE_URL='([^']+)'/)?.[1];
  const key = config.match(/const SUPABASE_KEY='([^']+)'/)?.[1];
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url || '') || !key || /^(sb_secret_|service_role)/.test(key)) {
    throw new Error('Public Supabase config not available in main website source');
  }
  const endpoint = new URL(url + '/rest/v1/media_articles');
  endpoint.searchParams.set('select','id,title,category,read_time,summary,body,cover_image_url,sort_order,status,is_active,published_at,updated_at,created_at,seller_id,author_store_name,author_type,source_urls,image_source_url,image_credit,image_license,image_caption,image_alt,editorial_checked_at,media_original');
  endpoint.searchParams.set('status','eq.published');
  endpoint.searchParams.set('is_active','eq.true');
  endpoint.searchParams.set('order','published_at.desc');
  endpoint.searchParams.set('limit','500');
  const response = await fetch(endpoint, {headers:{apikey:key,Accept:'application/json'},signal:AbortSignal.timeout(20000)});
  if (!response.ok) throw new Error('Could not load Media Web editorial data. Supabase HTTP '+response.status);
  const rows = await response.json();
  if (!Array.isArray(rows) || rows.length === 500) throw new Error('Editorial data missing or truncated; blocking deployment');
  const mapped = prepareMediaArticles(rows);
  if (mapped.length === 0) console.warn('No published original MediaWeb articles are ready; building the portal without mirror articles.');
  return mapped;
}
let articles;
let usingDemo = false;
try { articles = process.env.MEDIA_CONTENT_SOURCE === 'media' ? await mediaArticles() : await publicArticles(); }
catch (error) { console.error(error.message); throw new Error('Build dibatalkan: data Supabase gagal dimuat. Tidak diam-diam memakai konten demo.'); }
if (articles === null){
  articles = JSON.parse(await readFile(join(root,'content/articles.json'),'utf8'));
  usingDemo = true;
}
if (!Array.isArray(articles)) throw new Error('Article payload must be array');
articles = articles.filter(a=>a && /^[a-z0-9][a-z0-9_-]{3,159}$/.test(a.slug) && a.title && categories.includes(a.category)).map(a=>({
  ...a, body: Array.isArray(a.body) ? a.body : String(a.body||'').split(/\n\s*\n/).filter(Boolean), demo:usingDemo,
}));
const seen = new Set();
articles = articles.filter(a=>!seen.has(a.slug) && seen.add(a.slug));

const icon = (name, size=20)=>`<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${({
  search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  arrow:'<path d="M5 12h14m-7-7 7 7-7 7"/>',
  angle:'<path d="m9 18 6-6-6-6"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
  menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',
  close:'<path d="M5 5l14 14M19 5 5 19"/>',
  moon:'<path d="M20.6 13.3A8.5 8.5 0 0 1 10.7 3.4a8.5 8.5 0 1 0 9.9 9.9Z"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2m10-10h-2M4 12H2m17.1-7.1-1.4 1.4M6.3 17.7l-1.4 1.4m14.2 0-1.4-1.4M6.3 6.3 4.9 4.9"/>',
  share:'<path d="M12 16V3m-4 4 4-4 4 4M4 13v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6"/>',
  mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
})[name]||''}</svg>`;
const image = (a, cls='', loading='lazy') => a.image ? `<img class="${cls}" src="${esc(a.image)}" alt="${esc(a.image_alt || a.title)}" width="1200" height="675" loading="${loading}" decoding="async"${loading==='eager'?' fetchpriority="high"':''}>` : `<div class="${cls} image-placeholder" aria-label="Gambar belum tersedia">BB<span>MEDIA</span></div>`;
const meta = a => `<span>${esc(a.category)}</span><span class="dot"></span><span>${a.demo?'Edisi demo':date(a.published_at)}</span>`;
const card = (a, cls='')=>`<article class="story-card ${cls}"><a class="image-link" href="${articleUrl(a)}">${image(a,'story-img')}</a><div class="card-content"><div class="story-meta">${meta(a)}</div><h3><a href="${articleUrl(a)}">${esc(a.title)}</a></h3><p>${esc(a.excerpt||excerpt(a.body?.[0]))}</p><a class="text-link" href="${articleUrl(a)}">Baca selengkapnya ${icon('arrow',15)}</a></div></article>`;
const tiny = a => `<article class="compact-story"><a href="${articleUrl(a)}">${image(a,'compact-img')}</a><div><div class="story-meta"><span>${esc(a.category)}</span></div><h3><a href="${articleUrl(a)}">${esc(a.title)}</a></h3><span class="compact-date">${a.demo?'Konten demo':date(a.published_at)}</span></div></article>`;
const navItems = ['Nasional','Ekonomi','Bisnis','Teknologi','Internasional','Ekspor'].map(c=>`<a href="${categoryUrl(c)}">${esc(c)}</a>`).join('');
const masthead = `${adsterraEnabled && !adsterraPaused ? `<section class="top-ad-reservation" aria-label="Ruang iklan bagian atas"><div class="container top-ad-inner"><span class="top-ad-label">IKLAN</span><div class="top-ad-slot" aria-label="Slot iklan banner">${adsterraTop()}</div></div></section>` : ''}<div class="top-strip"><div class="container strip-inner"><span>PORTAL INFORMASI & PERSPEKTIF</span><span id="liveDate"></span><span class="strip-right">BAGIAN DARI <a href="https://bisabikinweb.site/" target="_blank" rel="noopener">BISABIKINWEB</a></span></div></div>
<header class="site-header"><div class="container masthead"><button class="icon-button mobile-only" id="menuBtn" aria-label="Buka menu" aria-expanded="false">${icon('menu',24)}</button><a class="logo mediaweb-wordmark" href="/" aria-label="MediaWeb Portal Informasi"><img src="/assets/mediaweb-wordmark.svg" alt="MEDIAWEB PORTAL INFORMASI" width="260" height="116"></a><div class="masthead-right"><span class="masthead-caption">INFORMASI TERKINI<br> PERSPEKTIF LEBIH LUAS</span><button class="icon-button" id="themeBtn" aria-label="Ganti tema">${icon('moon')}</button><button class="search-button" id="searchBtn" aria-label="Cari berita">${icon('search')}<span>Cari berita</span><kbd>/</kbd></button></div></div><div class="nav-rail"><nav class="container main-nav" id="mainNav" aria-label="Navigasi utama"><a href="/" class="nav-beranda">Beranda</a>${navItems}<a href="${categoryUrl('Digital')}">Digital</a><a class="nav-more" href="/redaksi/">Redaksi</a></nav></div></header>
<div class="search-overlay" id="searchOverlay" hidden><div class="search-backdrop" data-close-search></div><div class="search-modal" role="dialog" aria-modal="true" aria-label="Cari artikel"><div class="search-title"><strong>Temukan cerita</strong><button class="icon-button" data-close-search aria-label="Tutup pencarian">${icon('close')}</button></div><form action="/cari/" method="get"><label for="searchInput">Cari topik atau kata kunci</label><div class="search-field">${icon('search')}<input id="searchInput" name="q" type="search" placeholder="Ekonomi, teknologi, bisnis..." autocomplete="off" required><button type="submit">Cari ${icon('arrow',16)}</button></div></form></div></div>`;
const footer = `<footer class="footer"><div class="container footer-top"><div class="footer-brand"><a href="/" class="logo logo-light"><img class="brand-logo brand-logo-footer" src="/assets/mediaweb-logo.svg" alt="MediaWeb, Portal Informasi" width="220" height="98"></a><p>Informasi terkini, perspektif lebih luas. Media digital yang mengutamakan konteks, transparansi, dan pengalaman membaca.</p></div><div><h4>Rubrik</h4><a href="${categoryUrl('Nasional')}">Nasional</a><a href="${categoryUrl('Ekonomi')}">Ekonomi</a><a href="${categoryUrl('Teknologi')}">Teknologi</a><a href="${categoryUrl('Bisnis')}">Bisnis</a></div><div><h4>Media</h4><a href="/redaksi/">Tentang & Redaksi</a><a href="/redaksi/#koreksi">Koreksi dan Hak Jawab</a><a href="/koreksi/">Koreksi & Hak Jawab</a><a href="/pedoman-media-siber/">Pedoman Media Siber</a><a href="/kode-etik/">Kode Etik</a><a href="/kontak/">Kontak Redaksi</a><a href="/pasang-iklan/">Pasang Iklan</a><a href="/privasi/">Privasi</a><a href="/arsip/">Arsip</a><a href="https://bisabikinweb.site/" target="_blank" rel="noopener">Website Utama</a></div><div><h4>Ikuti perkembangan</h4><p class="small">Newsletter belum diaktifkan. Nantinya pembaca dapat berlangganan melalui sistem dengan persetujuan yang jelas.</p><span class="footer-pill">Newsletter · Segera hadir</span></div></div><div class="container footer-bottom"><span>© ${new Date().getFullYear()} Media Web Indonesia. All rights reserved.</span><span>Dikembangkan dengan perhatian pada pembaca.</span></div></footer>`;
function shell({title,description,path='/',content,article=null,preloadImage=null,indexable=INDEXABLE&&!usingDemo}){
  const full = title==='Beranda' ? `${website} | Berita dan Informasi Terkini` : `${title} | ${website}`;
  const canonical=ORIGIN+path;
  // Reuse the exact wordmark already rendered in the site header for social previews.
  const socialImage = article?.image || `${ORIGIN}/assets/mediaweb-wordmark.svg`;
  const canonicalTag=indexable?`<link rel="canonical" href="${esc(canonical)}">`:'';
  const robots = indexable?'index,follow,max-image-preview:large':(usingDemo?'noindex,nofollow':'noindex,follow');
  const publisher = {
    '@type':'NewsMediaOrganization',
    '@id':ORIGIN+'/#publisher',
    name:website,
    alternateName:['MWI','Media BisaBikinWeb'],
    url:ORIGIN,
    logo:{'@type':'ImageObject',url:ORIGIN+'/assets/mediaweb-logo.svg'},
    parentOrganization:{'@type':'Organization',name:'PT GHAZALI DIGITAL INDONESIA',url:'https://bisabikinweb.site/'},
    address:{'@type':'PostalAddress',streetAddress:'Jl Jogja Purworejo km 5, Cengkawakrejo',addressLocality:'Banyuurip',addressRegion:'Jawa Tengah',postalCode:'54171',addressCountry:'ID'},
    location:{'@type':'Place',name:'Banyuurip, Purworejo, Jawa Tengah, Indonesia',address:{'@type':'PostalAddress',streetAddress:'Jl Jogja Purworejo km 5, Cengkawakrejo',addressLocality:'Banyuurip',addressRegion:'Jawa Tengah',postalCode:'54171',addressCountry:'ID'}},
    areaServed:{'@type':'Country',name:'Indonesia'},
    knowsAbout:categories
  };
  const websiteSchema = {'@type':'WebSite','@id':ORIGIN+'/#website',name:website,alternateName:['MWI','Media BisaBikinWeb'],url:ORIGIN+'/',inLanguage:'id-ID',spatialCoverage:{'@type':'Country',name:'Indonesia'},publisher:{'@id':ORIGIN+'/#publisher'}};
  const pageSchema = {'@type':'WebPage','@id':canonical+'#webpage',url:canonical,name:full,description,inLanguage:'id-ID',spatialCoverage:{'@type':'Country',name:'Indonesia'},isPartOf:{'@id':ORIGIN+'/#website'},publisher:{'@id':ORIGIN+'/#publisher'}};
  const schemas = article && indexable&&!article.demo ? [{
    '@context':'https://schema.org','@type':article.content_type==='news'?'NewsArticle':'BlogPosting',
    '@id':canonical+'#article',headline:article.title.slice(0,110),description:article.excerpt,
    articleSection:article.category,inLanguage:'id-ID',datePublished:article.published_at,dateModified:article.updated_at||article.published_at,
    image:article.image?[article.image]:undefined,
    author:{'@type':'Organization',name:article.author||'Redaksi Media Web',url:ORIGIN+'/redaksi/'},
    publisher:{'@id':ORIGIN+'/#publisher'},mainEntityOfPage:{'@id':canonical+'#webpage'},isAccessibleForFree:true
  }] : [
    {'@context':'https://schema.org',...publisher},
    {'@context':'https://schema.org',...websiteSchema},
    {'@context':'https://schema.org',...pageSchema}
  ];
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><!-- Google Tag Manager -->
  <script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','GTM-MHVM2JW6');</script>
  <!-- End Google Tag Manager --><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#fafaf8"><meta name="robots" content="${robots}">${adsenseClientId?`<meta name="google-adsense-account" content="${esc(adsenseClientId)}">`:``}<title>${esc(full)}</title><meta name="description" content="${esc(description)}">${canonicalTag}<link rel="alternate" type="application/rss+xml" title="Feed Media Web" href="/feed.xml"><meta property="og:type" content="${article?'article':'website'}"><meta property="og:locale" content="id_ID"><meta name="geo.region" content="ID-JT"><meta name="geo.placename" content="Banyuurip, Purworejo, Jawa Tengah, Indonesia"><meta property="og:site_name" content="${website}"><meta property="og:title" content="${esc(full)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(canonical)}"><meta property="og:image" content="${esc(socialImage)}"><meta property="og:image:alt" content="${esc(article?.image_alt || 'Media Web Indonesia')}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(full)}"><meta name="twitter:description" content="${esc(description)}"><meta name="twitter:image" content="${esc(socialImage)}"><meta name="twitter:image:alt" content="${esc(article?.image_alt || 'Media Web Indonesia')}"><link rel="icon" href="/favicon.svg" type="image/svg+xml">${preloadImage?`<link rel="preload" as="image" href="${esc(preloadImage)}" fetchpriority="high">`:''}<link rel="stylesheet" href="/styles.css">${adsenseClientId?`<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${esc(adsenseClientId)}" crossorigin="anonymous"></script>`:'' }<script type="application/ld+json">${jsonSafe(schemas.length===1?schemas[0]:schemas)}</script></head><body>
  <!-- Google Tag Manager (noscript) -->
  <noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-MHVM2JW6" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>
  <!-- End Google Tag Manager (noscript) --><div id="mediaBootLoader" class="media-boot-loader" role="status" aria-label="Memuat Media Web Indonesia"><div class="media-boot-loader__brand"><img src="/assets/mediaweb-wordmark.svg" alt="Media Web Indonesia" width="520" height="232" fetchpriority="high"></div><span class="media-boot-loader__label">MEMUAT INFORMASI</span><span class="media-boot-loader__track" aria-hidden="true"><span></span></span></div><a class="skip-link" href="#main">Lewati ke konten utama</a>${masthead}${usingDemo?'<div class="demo-banner"><div class="container">MODE PREVIEW <span>•</span> Artikel di bawah adalah konten demonstrasi, bukan berita aktual. Publikasi nyata aktif setelah CMS terhubung.</div></div>':''}<main id="main">${content}</main>${footer}<script src="/app.js" defer></script><script src="/live-config.js" defer></script><script src="/live.js" defer></script>${adsterraSocialBar}<script>(function(){var loader=document.getElementById('mediaBootLoader');if(!loader)return;var dismissed=false;function placeBelowTopAd(){var ad=document.querySelector('.top-ad-reservation');if(!ad||!loader)return;var rect=ad.getBoundingClientRect();var bottom=Math.max(0,Math.ceil(rect.bottom));loader.style.top=bottom+'px';loader.style.height='calc(100% - '+bottom+'px)';}function dismiss(){if(dismissed)return;dismissed=true;loader.classList.add('is-hidden');window.setTimeout(function(){if(loader.parentNode)loader.parentNode.removeChild(loader);},500);}placeBelowTopAd();if(document.readyState==='complete'){window.setTimeout(dismiss,250);}else{window.addEventListener('load',function(){placeBelowTopAd();window.setTimeout(dismiss,250);},{once:true});}window.addEventListener('resize',placeBelowTopAd,{passive:true});window.setTimeout(dismiss,2500);})();</script></body></html>`;
}
function lineHeader(label,title,more=''){return `<div class="section-heading"><div><span class="eyebrow">${esc(label)}</span><h2>${esc(title)}</h2></div>${more?`<a class="section-link" href="${more}">Lihat semua ${icon('arrow',18)}</a>`:''}</div>`}
function feedCards(list){
 const cards=list.map(a=>card(a));
 if(adsterraEnabled && !adsterraPaused) cards.splice(Math.min(3,cards.length),0,adsterraNative());
 return cards.join('');
}
const top = articles[0];
function home(){
 const picks=articles.slice(1,5);
 const leads=articles.slice(3,7);
 const main=top?`<section class="hero-grid"><article class="hero-feature"><a class="hero-img-link" href="${articleUrl(top)}">${image(top,'hero-img','eager')}<span class="hero-image-overlay"></span></a><div class="hero-content"><span class="category-chip">${esc(top.category)}</span><h1><a href="${articleUrl(top)}">${esc(top.title)}</a></h1><p>${esc(top.excerpt)}</p><div class="hero-byline">${esc(top.author||'Redaksi')} <span>•</span> ${top.demo?'Konten demo':date(top.published_at)} ${icon('arrow',18)}</div></div></article><div class="hero-aside"><div class="aside-heading"><span>EDITOR'S PICK</span><span class="tiny-line"></span><span>01 / 04</span></div>${picks.slice(0,3).map((a,i)=>`<article class="aside-story"><span class="aside-number">0${i+1}</span><div><div class="story-meta"><span>${esc(a.category)}</span></div><h3><a href="${articleUrl(a)}">${esc(a.title)}</a></h3><p>${a.demo?'Edisi demo':date(a.published_at)} · ${esc(a.read_minutes||4)} menit baca</p></div></article>`).join('')}<a class="aside-link" href="/cari/">Jelajahi semua topik ${icon('arrow',16)}</a></div></section>`:`<div class="empty-state">Belum ada berita terbit. Artikel yang disetujui redaksi akan tampil di sini.</div>`;
 const fresh = articles.slice(0,6);
 const byCat = ['Nasional','Bisnis','Teknologi','Internasional','Ekonomi','Pendidikan','Olahraga','Politik'].map(cat=>{
  const list=articles.filter(a=>a.category===cat);
  return list.length?`<section class="topic-strip"><div class="topic-header"><span class="eyebrow">RUBRIK PILIHAN</span><a href="${categoryUrl(cat)}"><h2>${cat}</h2> ${icon('arrow',20)}</a></div><div class="topic-cards">${list.slice(0,3).map(a=>card(a)).join('')}</div></section>`:'';
 }).join('');
 const latestNews = articles.filter(a=>a.content_type==='news' && a.published_at && Number.isFinite(Date.parse(a.published_at))).slice(0,4);
 const liveStrip = latestNews.length ? '<section class="bulletin-strip" aria-label="Kabar terbaru"><strong>KABAR TERBARU</strong><div class="bulletin-links">'+latestNews.map(a=>'<a href="'+articleUrl(a)+'">'+esc(a.title)+'</a>').join('')+'</div></section>' : '';
 return shell({title:'Beranda',description:'Media Web Indonesia menghadirkan bacaan nasional, ekonomi, bisnis, teknologi, dan perspektif digital.',content:`<div class="container"><div class="edition-bar"><div class="edition-text"><span class="edition-rule"></span> DIGITAL NEWSROOM <span class="edition-rule"></span> BERITA · ANALISIS · PERSPEKTIF</div><span class="edition-number">VOL. 001 / INDONESIA</span></div><section class="live-cms-section" id="liveCms" hidden aria-live="polite"></section>${main}${liveStrip}<div class="feature-ticker"><span>FOKUS KAMI</span><span>Berita terverifikasi</span><span class="ticker-dot">✳</span><span>Konteks yang jelas</span><span class="ticker-dot">✳</span><span>Perspektif lebih luas</span><span class="ticker-dot">✳</span><span>Teknologi & bisnis</span></div><div class="main-with-sidebar"><section class="latest-news"><div class="latest-news-banner"><span class="latest-news-kicker">UPDATE REDAKSI</span><h2>BERITA TERBARU</h2><span class="latest-news-caption">Informasi terkini dari Indonesia dan dunia</span></div>${lineHeader('UPDATE & PERSPEKTIF','Sorotan Terbaru','/cari/')}<div class="news-grid">${feedCards(fresh)||'<p>Belum ada artikel yang diterbitkan.</p>'}</div><a class="explore-button" href="/cari/">Jelajahi semua artikel ${icon('arrow',18)}</a></section><aside class="side-stack"><div class="dark-panel"><span class="eyebrow">PERSPEKTIF</span><div class="panel-mark">“</div><h3>Di balik setiap judul, ada cerita yang perlu dipahami.</h3><p>Lebih dari informasi cepat. Kami mengedepankan konteks, sumber, dan transparansi editorial.</p><a href="/redaksi/">Kenali redaksi ${icon('arrow',17)}</a></div><div class="side-section"><div class="side-heading"><h3>Pilihan Redaksi</h3><span>✳</span></div>${leads.map(tiny).join('')}</div>${adsterraBanner(adsterraZones.rectangle300x250, "adsterra-rectangle")}<div class="adsterra-desktop-only">${adsterraBanner(adsterraZones.skyscraper160x300, "adsterra-skyscraper")}</div><section class="ad-placeholder sponsor-banner-area" aria-label="Iklan sponsor"><span class="ad-kicker">IKLAN SPONSOR</span><a class="sponsor-banner-link" href="https://bisabikinweb.site/" target="_blank" rel="sponsored noopener noreferrer" aria-label="Kunjungi BisaBikinWeb Indonesia untuk jasa pembuatan website"><img src="/images/bisabikinweb-sponsor.webp" alt="BisaBikinWeb Indonesia, jasa pembuatan website profesional. Diskon Rp500.000 untuk semua paket. Pesan sekarang di bisabikinweb.site" loading="eager" fetchpriority="high" decoding="async" width="1200" height="500" onerror="this.onerror=null;this.src='/images/bisabikinweb-banner.svg'"></a><a class="ad-cta" href="https://bisabikinweb.site/" target="_blank" rel="sponsored noopener noreferrer">Kunjungi BisaBikinWeb →</a></section></aside></div><section class="explore-topics">${lineHeader('JELAJAHI','Topik yang Penting')}<div class="topic-tags">${categories.map((c,i)=>`<a href="${categoryUrl(c)}"><span>${String(i+1).padStart(2,'0')}</span>${esc(c)} ${icon('arrow',18)}</a>`).join('')}</div></section>${byCat}<section class="newsletter-panel"><div><span class="eyebrow">MEDIA WEB INDONESIA</span><h2>Lebih paham.<br><em>Lebih siap.</em></h2><p>Baca perspektif baru seputar bisnis, teknologi, dan perkembangan digital.</p></div><a href="/cari/">Mulai menjelajah ${icon('arrow',19)}</a></section></div>`,preloadImage:top?.image||null});
}
function categoryPage(category){
 const list=articles.filter(a=>a.category===category);
 return shell({title:category,description:`Kumpulan berita dan artikel ${category} dari Media Web.`,path:categoryUrl(category),indexable:INDEXABLE&&!usingDemo&&list.some(isIndexableOriginal),content:`<div class="container inner-page"><div class="breadcrumb"><a href="/">Beranda</a> ${icon('angle',16)} <span>${esc(category)}</span></div><div class="page-heading"><span class="eyebrow">RUBRIK / ${esc(category.toUpperCase())}</span><h1>${esc(category)}<span class="heading-accent">.</span></h1><p>Informasi, analisis, dan perspektif pilihan seputar ${esc(category.toLowerCase())}.</p></div>${list.length?`<div class="category-layout"><div class="news-grid">${feedCards(list)}</div><div class="mini-aside"><span class="eyebrow">PILIHAN LAIN</span><h2>Jelajahi<br>rubrik lainnya</h2>${categories.filter(c=>c!==category).map(c=>`<a href="${categoryUrl(c)}">${esc(c)} ${icon('arrow',16)}</a>`).join('')}</div></div>`:'<div class="empty-state">Belum ada artikel yang diterbitkan dalam rubrik ini.</div>'}</div>`});
}
function inlineMarkdown(value){
  let html=esc(value);
  html=html.replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g,'<a href="$2" rel="noopener noreferrer">$1</a>');
  html=html.replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>');
  html=html.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g,'<em>$1</em>');
  html=html.replace(/\x60([^\x60]+)\x60/g,'<code>$1</code>');
  return html;
}
function renderArticleBody(body){
  let html='';
  let paragraph=[];
  let listType='';
  let paragraphCount=0;
  const flushParagraph=()=>{
    if(!paragraph.length)return;
    const tag=html?'p':'p class="lead-paragraph"';
    html+='<'+tag+'>'+paragraph.map(inlineMarkdown).join(' ')+'</p>';
    paragraphCount++;

    paragraph=[];
  };
  const closeList=()=>{if(listType){html+='</'+listType+'>';listType='';}};
  for(const block of (Array.isArray(body)?body:[])){
    for(const raw of String(block??'').split(/\r?\n/)){
      const line=raw.trim();
      if(!line){flushParagraph();closeList();continue;}
      const heading=/^(#{2,3})\s+(.+)$/.exec(line);
      if(heading){flushParagraph();closeList();const tag=heading[1].length===2?'h2':'h3';html+='<'+tag+'>'+inlineMarkdown(heading[2])+'</'+tag+'>';continue;}
      const bullet=/^[-*]\s+(.+)$/.exec(line);
      if(bullet){flushParagraph();if(listType!=='ul'){closeList();html+='<ul>';listType='ul';}html+='<li>'+inlineMarkdown(bullet[1])+'</li>';continue;}
      const ordered=/^\d+[.)]\s+(.+)$/.exec(line);
      if(ordered){flushParagraph();if(listType!=='ol'){closeList();html+='<ol>';listType='ol';}html+='<li>'+inlineMarkdown(ordered[1])+'</li>';continue;}
      closeList();paragraph.push(line);
    }
    flushParagraph();closeList();
  }
  return html;
}
function articlePage(a){
 const related=articles.filter(b=>b.slug!==a.slug && b.category===a.category).concat(articles.filter(b=>b.slug!==a.slug&&b.category!==a.category)).slice(0,3);
 const content = `<div class="container article-wrap"><nav class="breadcrumb"><a href="/">Beranda</a> ${icon('angle',16)} <a href="${categoryUrl(a.category)}">${esc(a.category)}</a> ${icon('angle',16)} <span>Artikel</span></nav><article><header class="article-heading"><a class="category-chip category-chip-light" href="${categoryUrl(a.category)}">${esc(a.category)}</a><h1>${esc(a.title)}</h1><p class="article-deck">${esc(a.excerpt)}</p><div class="article-toolbar"><div class="author-avatar">BB</div><div class="author-info"><strong>${esc(a.author||'Tim Editorial')}</strong><span>${a.demo?'Konten demonstrasi':`<time datetime="${esc(a.published_at||'')}">${esc(a.published_at?new Intl.DateTimeFormat('id-ID',{dateStyle:'long',timeStyle:'short',timeZone:'Asia/Jakarta'}).format(new Date(a.published_at))+' WIB':date(a.published_at))}</time>`} ${a.updated_at&&a.updated_at!==a.published_at?' · Diperbarui '+date(a.updated_at):''} · ${esc(a.read_minutes||5)} menit baca</span></div><div class="share-buttons"><button id="shareBtn" type="button" aria-label="Bagikan artikel">${icon('share',18)} <span>Bagikan</span></button><button id="copyBtn" type="button">Salin tautan</button></div></div></header><figure class="article-cover">${image(a,'article-cover-img','eager')}<figcaption>${esc(a.image_caption||'Gambar artikel')}${a.image_credit?' · Kredit: '+esc(a.image_credit):''}${a.image_license?' · Lisensi: '+esc(a.image_license):''}${a.demo?' • Foto ilustrasi untuk tampilan demo':''}</figcaption></figure>${adsterraBanner(adsterraZones.rectangle300x250, "adsterra-article-rectangle adsterra-desktop-large")}<div class="reading-layout"><aside class="article-navigation"><span>DALAM ARTIKEL</span><a href="#isi-artikel">Baca artikel</a><a href="#baca-juga">Baca juga</a><div class="reading-line"></div><span>BISABIKINWEB MEDIA</span></aside><div class="article-body" id="isi-artikel">${a.demo?'<div class="article-notice"><strong>CATATAN REDAKSI</strong> Halaman ini adalah contoh desain. Teksnya bukan peliputan berita aktual dan tidak ditujukan sebagai laporan jurnalistik.</div>':''}${renderArticleBody(a.body)}${Array.isArray(a.source_urls)&&a.source_urls.length?`<section class="article-sources"><h2>Sumber dan Referensi</h2><ul>${a.source_urls.filter(url=>/^https:\/\//i.test(String(url))).map(url=>`<li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a></li>`).join('')}</ul></section>`:''}<div class="article-end"><span>✳</span> AKHIR ARTIKEL</div><div class="correction-inline">Menemukan informasi yang perlu dikoreksi? <a href="/koreksi/">Baca prosedur koreksi dan hak jawab.</a></div><div class="article-share"><strong>Bagikan cerita ini</strong><a target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(a.title+' '+ORIGIN+articleUrl(a))}">WhatsApp ${icon('arrow',16)}</a><button type="button" id="copyBottom">Salin tautan ${icon('share',16)}</button></div></div></div></article><section class="related" id="baca-juga">${lineHeader('BACA JUGA','Cerita lainnya','/cari/')}<div class="topic-cards">${related.map(b=>card(b)).join('')}</div></section></div>`;
 return shell({title:a.title,description:a.excerpt,path:articleUrl(a),article:a,indexable:isIndexableOriginal(a),content});
}
function searchPage(){return shell({title:'Cari Berita',description:'Cari artikel di Media Web.',path:'/cari/',indexable:false,content:`<div class="container inner-page"><div class="breadcrumb"><a href="/">Beranda</a> ${icon('angle',16)} <span>Pencarian</span></div><div class="page-heading"><span class="eyebrow">CARI & TEMUKAN</span><h1>Jelajahi cerita<span class="heading-accent">.</span></h1><p>Temukan bacaan berdasarkan topik, judul, atau kata kunci.</p></div><form id="filterForm" class="filter-form" role="search"><label class="sr-only" for="filterQuery">Cari artikel</label><input id="filterQuery" name="q" type="search" placeholder="Cari topik, judul, atau kata kunci..."><button type="submit">Cari ${icon('arrow',17)}</button></form><div class="filter-bar"><span id="searchCount">Semua artikel</span><select id="categorySelect" aria-label="Filter kategori"><option value="">Semua kategori</option>${categories.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select><select id="dateSelect" aria-label="Filter waktu"><option value="">Semua waktu</option><option value="7">7 hari terakhir</option><option value="30">30 hari terakhir</option><option value="90">90 hari terakhir</option></select><select id="sortSelect" aria-label="Urutan berita"><option value="newest">Terbaru</option><option value="oldest">Terlama</option></select></div><div id="searchResults" class="news-grid">${articles.map(a=>card(a)).join('')}</div><div id="searchEmpty" class="empty-state" hidden>Tidak ada artikel yang cocok. Coba kata kunci lain.</div><nav id="pagination" class="pagination" aria-label="Navigasi halaman artikel"></nav></div><script type="application/json" id="searchData">${jsonSafe(articles.map(a=>({title:a.title,slug:a.slug,category:a.category,excerpt:a.excerpt,href:articleUrl(a),image:a.image,image_alt:a.image_alt,demo:a.demo,published_at:a.published_at})))}</script>`});}
function redaksiPage(){return shell({title:'Redaksi & Tentang Kami',description:'Identitas, prinsip editorial, koreksi dan kontak redaksi Media Web.',path:'/redaksi/',content:`<div class="container inner-page"><div class="breadcrumb"><a href="/">Beranda</a> ${icon('angle',16)} <span>Redaksi</span></div><div class="page-heading"><span class="eyebrow">TENTANG KAMI</span><h1>Media untuk <em>memahami</em><span class="heading-accent">.</span></h1><p>Media Web dibangun untuk menghadirkan cerita yang jelas, relevan, dan dapat ditelusuri sumbernya.</p></div><div class="about-layout"><div class="about-main"><h2>Prinsip editorial</h2><p>Kami mengutamakan verifikasi fakta, keterbukaan sumber, pemisahan informasi dan opini, serta pembaruan yang transparan. Label Breaking News hanya digunakan jika peristiwa penting telah diverifikasi.</p><h2>Keaslian konten</h2><p>Artikel berita harus memiliki sumber dan hak penggunaan foto yang jelas. Konten sponsor diberi label. Foto ilustrasi tidak boleh disajikan seolah-olah dokumentasi kejadian nyata.</p><h2 id="koreksi">Koreksi & hak jawab</h2><p>Kesalahan faktual harus diperbaiki dan dicatat secara jelas pada halaman artikel. Permintaan koreksi dan hak jawab ditinjau dengan memeriksa dokumen, konteks, serta sumber terkait.</p><h2 id="kontak">Kontak redaksi</h2><p>Untuk pertanyaan redaksi, koreksi, hak jawab, dan kerja sama, hubungi <a href="mailto:bussines@bisabikinweb.site">bussines@bisabikinweb.site</a>. Penerbit: <strong>PT GHAZALI DIGITAL INDONESIA</strong>. Alamat: Jl Jogja Purworejo km 5, Cengkawakrejo, Banyuurip, Purworejo, Jawa Tengah 54171. Website perusahaan: <a href="https://bisabikinweb.site/" target="_blank" rel="noopener">bisabikinweb.site</a>.</p><p><strong>Catatan:</strong> nama dan profil anggota redaksi akan ditampilkan setelah terverifikasi. Kami tidak membuat identitas jurnalis fiktif.</p></div><aside class="about-aside"><span class="eyebrow">IDENTITAS</span><h3>Media Web<br>Indonesia.</h3><p>Bagian dari ekosistem BisaBikinWeb.</p><a href="https://bisabikinweb.site/" target="_blank" rel="noopener">Buka website utama ${icon('arrow',18)}</a></aside></div></div>`});}
async function write(file,content){const path=join(out,file);await mkdir(join(path,'..'),{recursive:true});await writeFile(path,content,'utf8');}
await rm(out,{recursive:true,force:true});
await mkdir(out,{recursive:true});
await cp(join(root,'src/styles.css'),join(out,'styles.css'));
await cp(join(root,'src/app.js'),join(out,'app.js'));
await cp(join(root,'src/live.js'),join(out,'live.js'));
await mkdir(join(out,'assets'),{recursive:true});
await cp(join(root,'assets/mediaweb-logo.svg'),join(out,'assets/mediaweb-logo.svg'));
await cp(join(root,'assets/mediaweb-wordmark.svg'),join(out,'assets/mediaweb-wordmark.svg'));
await cp(join(root,'public/images'),join(out,'images'),{recursive:true});
// Sponsor creative is maintained in the repository-level images folder.
await cp(join(root,'images/bisabikinweb-sponsor.webp'),join(out,'images/bisabikinweb-sponsor.webp'));
await write('index.html',home());
for(const c of categories)await write(`kategori/${slugify(c)}/index.html`,categoryPage(c));
for(const a of articles)await write(`artikel/${a.slug}/index.html`,articlePage(a));
await write('cari/index.html',searchPage());
await write('baca/index.html',shell({title:'Baca Artikel',description:'Baca berita dan artikel redaksi Media Web dari CMS yang sudah diterbitkan.',path:'/baca/',indexable:false,content:'<div class="container article-wrap" id="liveArticle" role="status" aria-live="polite"><div class="empty-state">Memuat artikel terbaru dari redaksi…</div></div>'}));
await write('redaksi/index.html',redaksiPage());
function archivePage(){
 const months=new Map();
 for(const a of articles){const when=a.published_at&&Date.parse(a.published_at);const key=when?new Intl.DateTimeFormat('id-ID',{year:'numeric',month:'long',timeZone:'Asia/Jakarta'}).format(new Date(when)):'Tanpa tanggal';if(!months.has(key))months.set(key,[]);months.get(key).push(a);}
 const content='<div class="container inner-page"><div class="breadcrumb"><a href="/">Beranda</a> / Arsip</div><div class="page-heading"><span class="eyebrow">ARSIP PUBLIKASI</span><h1>Arsip berita<span class="heading-accent">.</span></h1><p>Jelajahi artikel berdasarkan bulan publikasi.</p></div>'+Array.from(months,([month,items])=>'<section class="archive-month"><h2>'+esc(month)+' <span>('+items.length+')</span></h2><ul>'+items.map(a=>'<li><a href="'+articleUrl(a)+'">'+esc(a.title)+'</a><small>'+esc(a.category)+'</small></li>').join('')+'</ul></section>').join('')+'</div>';
 return shell({title:'Arsip Berita',description:'Arsip artikel dan berita Media Web berdasarkan bulan.',path:'/arsip/',indexable:INDEXABLE&&!usingDemo&&articles.some(isIndexableOriginal),content});
}
const policyPages=[
 {slug:'pedoman-media-siber',title:'Pedoman Media Siber',intro:'Prinsip pengelolaan berita digital dan tanggung jawab publikasi.',sections:[['Verifikasi','Informasi faktual harus diperiksa berdasarkan sumber yang bisa ditelusuri. Informasi yang belum terverifikasi tidak boleh dinyatakan sebagai fakta pasti.'],['Keterbukaan sumber','Identitas sumber dan asal gambar dicantumkan sepanjang aman serta sesuai hak penggunaannya.'],['Pembaruan','Informasi yang berkembang diperbarui dengan penjelasan waktu perubahan.'],['Konten pihak ketiga','Publikasi ulang dilakukan hanya jika terdapat izin atau dasar hukum penggunaan yang sesuai.']]},
 {slug:'kode-etik',title:'Kode Etik Redaksi',intro:'Standar integritas, akurasi, independensi, dan transparansi.',sections:[['Akurasi dan konteks','Judul harus mewakili isi. Kutipan, angka, lokasi, dan tanggal diperiksa sebelum publikasi.'],['Opini dan iklan','Pisahkan berita faktual, opini, dan materi berbayar. Advertorial wajib diberi label yang jelas.'],['Foto dan ilustrasi','Foto peristiwa tidak boleh diganti dengan gambar generatif tanpa pelabelan ilustrasi.'],['AI dalam redaksi','AI boleh membantu penyuntingan, tetapi penanggung jawab manusia wajib memverifikasi fakta.']]},
 {slug:'koreksi',title:'Koreksi dan Hak Jawab',intro:'Prosedur penyampaian kekeliruan fakta, keberatan, dan permintaan hak jawab.',sections:[['Menyampaikan koreksi','Cantumkan judul atau URL artikel, bagian yang perlu diperbaiki, dan bukti pendukung melalui kanal kontak resmi perusahaan.'],['Pemeriksaan','Redaksi meninjau konteks, sumber, dan bukti. Koreksi yang layak diterapkan secara jelas pada artikel.'],['Transparansi','Perubahan substansial perlu memuat keterangan pembaruan. Tidak ada jaminan permintaan selalu dikabulkan tanpa peninjauan.']]},
 {slug:'privasi',title:'Kebijakan Privasi Media',intro:'Informasi tentang data, cookie, layanan pihak ketiga, dan pilihan privasi pembaca.',sections:[['Data dan penggunaan layanan','Pembaca dapat menelusuri berita tanpa membuat akun. Data autentikasi digunakan untuk akses dashboard admin dan layanan kontributor yang memang diaktifkan. Penyedia hosting, keamanan, dan infrastruktur dapat memproses data teknis seperti alamat IP, informasi perangkat, log permintaan, dan data diagnostik untuk menjalankan serta melindungi layanan.'],['Cookie dan penyimpanan browser','Website dan penyedia layanan pihak ketiga dapat menggunakan cookie atau teknologi serupa untuk menjalankan fungsi situs, menjaga keamanan, mengukur kinerja, dan menyimpan preferensi. Pengunjung dapat mengelola atau menghapus cookie melalui pengaturan browser; menonaktifkan cookie tertentu dapat memengaruhi fungsi layanan.'],['Iklan Google dan vendor pihak ketiga','Jika Google AdSense diaktifkan, Google dan vendor iklan pihak ketiga dapat menggunakan cookie atau pengenal serupa untuk menayangkan, membatasi frekuensi, mengukur, dan mempersonalisasi iklan sesuai pengaturan serta pilihan persetujuan yang berlaku. Google dapat menggunakan informasi kunjungan ke website ini dan situs lain untuk menyediakan iklan. Pelajari cara Google menggunakan data di https://policies.google.com/technologies/ads dan kelola personalisasi iklan di https://adssettings.google.com/. Vendor iklan lain tunduk pada kebijakan privasi masing-masing.'],['Iklan Adsterra dan vendor pihak ketiga','Media Web dapat memuat format iklan Adsterra seperti banner, native banner, dan social bar pada halaman publik. Adsterra atau mitra teknologinya dapat memproses data teknis, cookie, pengenal perangkat, dan informasi interaksi untuk menayangkan, membatasi frekuensi, mencegah penipuan, serta mengukur iklan sesuai pengaturan dan hukum yang berlaku. Pengunjung dapat mengelola cookie melalui browser dan pilihan persetujuan yang tersedia. Pemrosesan oleh penyedia tunduk pada kebijakan privasi dan ketentuan penyedia tersebut.'],['Pilihan dan hak pembaca','Pengunjung dapat mengatur cookie melalui browser dan preferensi iklan melalui layanan penyedia terkait. Untuk pertanyaan, permintaan, atau keberatan terkait privasi, hubungi bussines@bisabikinweb.site. Permintaan akan ditinjau sesuai hukum yang berlaku dan kemampuan verifikasi yang wajar.'],['Perubahan kebijakan','Kebijakan ini diperbarui ketika fitur, mitra, atau kewajiban hukum berubah. Jika integrasi iklan atau analitik ditambahkan, informasi dan mekanisme persetujuan yang diwajibkan untuk wilayah pengunjung akan disesuaikan sebelum layanan tersebut digunakan.']]},
 {slug:'pasang-iklan',title:'Pasang Iklan di Media Web Indonesia',intro:'Jangkau pembaca Media Web Indonesia melalui penempatan banner, artikel sponsor, dan kemitraan brand yang transparan.',sections:[['Pilihan format iklan','Media Web membuka penjajakan banner display pada area beranda dan halaman artikel, artikel sponsor atau advertorial, serta kampanye konten dan media partnership. Ketersediaan penempatan, periode tayang, spesifikasi materi, dan harga dikonfirmasi melalui proposal berdasarkan kebutuhan kampanye.'],['Proses kerja sama','Kirim profil brand atau perusahaan, tujuan kampanye, tautan tujuan, format iklan yang diinginkan, periode tayang, dan kisaran anggaran. Tim akan meninjau kesesuaian materi, ketersediaan slot, serta ketentuan publikasi sebelum memberikan penawaran tertulis. Pengiriman permintaan bukan berarti penayangan otomatis disetujui.'],['Standar transparansi','Seluruh materi berbayar akan diberi penanda seperti Iklan, Sponsor, atau Advertorial. Materi sponsor dipisahkan dari keputusan redaksi dan tidak boleh menyamar sebagai liputan independen. Media Web berhak menolak materi yang menyesatkan, melanggar hukum, atau tidak sesuai kebijakan editorial.'],['Hubungi tim kemitraan','Kirim proposal awal ke bussines@bisabikinweb.site dengan subjek Kerja Sama Iklan Media Web. Sertakan nama brand, kontak penanggung jawab, format, tujuan, dan periode kampanye. Tim akan membalas setelah permintaan ditinjau.']]},
 {slug:'kerja-sama',title:'Kerja Sama Media',intro:'Kolaborasi konten, media partnership, dan proyek brand.',sections:[['Kemitraan','Media Web menerima penjajakan kolaborasi yang sejalan dengan kebijakan editorial.'],['Prosedur','Sampaikan profil organisasi, tujuan kerja sama, dan jenis materi melalui website resmi perusahaan.']]},
 {slug:'kontak',title:'Kontak Redaksi',intro:'Kanal resmi untuk menghubungi pengelola Media Web.',sections:[['Korespondensi','Untuk pertanyaan redaksi, koreksi, hak jawab, dan permintaan klarifikasi, kirim email ke bussines@bisabikinweb.site. Cantumkan URL artikel dan bukti pendukung.'],['Identitas penerbit','Media Web Indonesia diterbitkan oleh PT GHAZALI DIGITAL INDONESIA, Jl Jogja Purworejo km 5, Cengkawakrejo, Banyuurip, Purworejo, Jawa Tengah 54171. Detail nama staf redaksi ditampilkan setelah diverifikasi.']]}
];
function policyPage(p){
 const blocks=p.sections.map(s=>'<h2>'+esc(s[0])+'</h2><p>'+esc(s[1])+'</p>').join('');
 return shell({title:p.title,description:p.intro,path:'/'+p.slug+'/',content:'<div class="container inner-page"><div class="breadcrumb"><a href="/">Beranda</a> / '+esc(p.title)+'</div><div class="page-heading"><span class="eyebrow">TRANSPARANSI MEDIA</span><h1>'+esc(p.title)+'<span class="heading-accent">.</span></h1><p>'+esc(p.intro)+'</p></div><div class="about-layout"><div class="about-main">'+blocks+'<p>Informasi resmi dan korespondensi: <a href="https://bisabikinweb.site/" target="_blank" rel="noopener">BisaBikinWeb Indonesia</a>.</p></div><aside class="about-aside"><h3>Media yang bertanggung jawab.</h3><p>Keakuratan, keterlacakan sumber, dan keterbukaan terhadap koreksi adalah prioritas kami.</p></aside></div></div>'});
}
await write('arsip/index.html',archivePage());
for(const page of policyPages) await write(page.slug+'/index.html',policyPage(page));
const xmlSafe=v=>esc(v);
const feedItems=articles.filter(a=>a.published_at && Number.isFinite(Date.parse(a.published_at))).slice(0,60);
await write('feed.xml','<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Media Web</title><link>'+ORIGIN+'/</link><description>Berita dan artikel terbaru Media Web</description><language>id-ID</language>'+feedItems.map(a=>'<item><title>'+xmlSafe(a.title)+'</title><link>'+ORIGIN+articleUrl(a)+'</link><guid isPermaLink="true">'+ORIGIN+articleUrl(a)+'</guid><description>'+xmlSafe(a.excerpt)+'</description><pubDate>'+new Date(a.published_at).toUTCString()+'</pubDate></item>').join('')+'</channel></rss>');
await write('404.html',shell({title:'Halaman tidak ditemukan',description:'Halaman ini tidak ditemukan.',content:'<div class="container empty-page"><span class="eyebrow">404 / NOT FOUND</span><h1>Halaman tidak ditemukan.</h1><p>Alamat mungkin telah berubah atau halaman belum diterbitkan.</p><a class="explore-button" href="/">Kembali ke beranda →</a></div>'}));
await write('favicon.svg',`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="12" fill="#080F1D"/>
  <path fill="#B6FF00" d="M9 12h13l10 13 10-13h13v22H43V25L32 38 21 25v9H9z"/>
  <path fill="#B6FF00" d="M9 41h12l5 12 6-9 6 9 5-12h12l-5 12H39l-7-9-7 9H14z"/>
  <path fill="#080F1D" d="M29 29.5a2.8 2.8 0 0 1 4.2-2.4l9.3 5.4a2.8 2.8 0 0 1 0 4.9l-9.3 5.4a2.8 2.8 0 0 1-4.2-2.4z"/>
</svg>`);
await write('robots.txt',`User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /kontributor/\n${INDEXABLE&&!usingDemo?'Sitemap: '+ORIGIN+'/sitemap.xml\nSitemap: '+ORIGIN+'/news-sitemap.xml\n':''}`);
if (adsenseClientId) await write('ads.txt', `google.com, ${adsenseClientId.replace(/^ca-/,'')}, DIRECT, f08c47fec0942fa0\n`);
await write('CNAME','media.bisabikinweb.site\n');
await write('.nojekyll','');
if(INDEXABLE&&!usingDemo){
 const locs=['/','/redaksi/','/pedoman-media-siber/','/kode-etik/','/koreksi/','/privasi/','/pasang-iklan/','/kerja-sama/','/kontak/',...categories.filter(c=>articles.some(a=>a.category===c&&isIndexableOriginal(a))).map(categoryUrl),...articles.filter(isIndexableOriginal).map(articleUrl)];
 await write('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+locs.map(p=>`<url><loc>${ORIGIN+p}</loc></url>`).join('')+'</urlset>');
 const recentNews=articles.filter(a=>isIndexableNews(a)&&(Date.now()-Date.parse(a.published_at))<=48*3600*1000).slice(0,1000);
 await write('news-sitemap.xml','<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">'+recentNews.map(a=>'<url><loc>'+ORIGIN+articleUrl(a)+'</loc><news:news><news:publication><news:name>'+website+'</news:name><news:language>id</news:language></news:publication><news:publication_date>'+new Date(a.published_at).toISOString()+'</news:publication_date><news:title>'+xmlSafe(a.title)+'</news:title></news:news></url>').join('')+'</urlset>');
}
await write('editorial-status.json', JSON.stringify({
  generated_at: new Date().toISOString(),
  content_source: usingDemo ? 'demo' : (process.env.MEDIA_CONTENT_SOURCE === 'media' ? 'media' : 'public'),
  published_articles: articles.length,
  published_original_articles: articles.filter(article => article.media_original === true).length,
  indexable_original_articles: articles.filter(isIndexableOriginal).length,
  non_indexable_original_articles: articles.filter(article => article.media_original === true && !isIndexableOriginal(article)).length,
  mirror_articles_included: process.env.MEDIA_CONTENT_SOURCE === 'media' ? articles.filter(article => article.media_original !== true).length : 0,
  mirror_filter_applied: process.env.MEDIA_CONTENT_SOURCE === 'media',
  published_original_slugs: articles.filter(article => article.media_original === true).map(article => article.slug),
  indexable_original_slugs: articles.filter(isIndexableOriginal).map(article => article.slug),
  non_indexable_original_slugs: articles.filter(article => article.media_original === true && !isIndexableOriginal(article)).map(article => article.slug)
}, null, 2) + '\n');
// The Media admin edits the isolated media_articles table.
const editorConfig = process.env.MEDIA_CONTENT_SOURCE === 'media' ? (() => {
  return readFile(join(root, process.env.MEDIA_MAIN_CONFIG_PATH || 'source-main/static-source/lib/supabase.ts'), 'utf8')
    .then(source => {
      const url = source.match(/const SUPABASE_URL='([^']+)'/)?.[1] || '';
      const publishableKey = source.match(/const SUPABASE_KEY='([^']+)'/)?.[1] || '';
      if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) || !publishableKey || /^(sb_secret_|service_role)/i.test(publishableKey)) {
        throw new Error('Konfigurasi publishable admin tidak valid.');
      }
      return {url, publishableKey};
    });
})() : Promise.resolve({url:supabaseUrl,publishableKey:supabaseKey});
await write('admin/index.html', await readFile(join(root,'src/admin.html'),'utf8'));
await write('studio/index.html', await readFile(join(root,'src/studio.html'),'utf8'));
await write('studio/studio.js', await readFile(join(root,'src/studio.js'),'utf8'));
await write('carousel/index.html', await readFile(join(root,'src/carousel-template.html'),'utf8'));
await write('admin/admin.js', await readFile(join(root,'src/admin.js'),'utf8'));
await write('admin/adsterra-admin.js', await readFile(join(root,'src/adsterra-admin.js'),'utf8'));
await write('admin/instagram-admin.js', await readFile(join(root,'src/instagram-admin.js'),'utf8'));
await write('admin/contributors.js', await readFile(join(root,'src/contributors-admin.js'),'utf8'));
await write('kontributor/index.html', await readFile(join(root,'src/contributor.html'),'utf8'));
await write('kontributor/contributor.js', await readFile(join(root,'src/contributor.js'),'utf8'));
const publicCmsConfig=await editorConfig;
await write('admin/config.js', 'window.MEDIA_SUPABASE_CONFIG = '+jsonSafe(publicCmsConfig)+';');
await write('live-config.js', 'window.MEDIA_SUPABASE_CONFIG = '+jsonSafe(publicCmsConfig)+';');
console.log(`Built ${articles.length} ${usingDemo?'demonstration':'published'} articles. Pages in dist/. indexable=${INDEXABLE&&!usingDemo}; mirror rows excluded=${process.env.MEDIA_CONTENT_SOURCE === 'media'}.`);
