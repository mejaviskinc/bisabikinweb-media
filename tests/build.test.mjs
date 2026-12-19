import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
const root=process.cwd();
execFileSync(process.execPath,['scripts/build.mjs'],{cwd:root,env:{...process.env,PUBLIC_SUPABASE_URL:'',PUBLIC_SUPABASE_PUBLISHABLE_KEY:'',MEDIA_INDEXABLE:'false'}});
const read=p=>readFile(join(root,'dist',p),'utf8');
test('homepage menampilkan loader bermerek dan menghapusnya setelah halaman siap',async()=>{const html=await read('index.html');const css=await read('styles.css');assert.match(html,/id="mediaBootLoader"/);assert.match(html,/mediaweb-wordmark\.svg/);assert.match(html,/classList\.add\('is-hidden'\)/);assert.match(html,/placeBelowTopAd/);assert.match(html,/\.top-ad-reservation/);assert.match(css,/\.media-boot-loader/);assert.match(css,/prefers-reduced-motion/)});
test('homepage berisi portal media asli, bukan redirect',async()=>{const html=await read('index.html');assert.match(html,/BisaBikinWeb/);assert.match(html,/Sorotan Terbaru/);assert.match(html,/Peta Transformasi Digital UMKM/);assert.doesNotMatch(html,/http-equiv="refresh"/)});
test('jalur kategori dan artikel dibuat terpisah',async()=>{await access(join(root,'dist/kategori/teknologi/index.html'));await access(join(root,'dist/artikel/arah-ai-dalam-bisnis/index.html'));assert.match(await read('artikel/arah-ai-dalam-bisnis/index.html'),/Baca juga/)});
test('konten demonstrasi tidak terindeks dan tidak mengaku berita aktual',async()=>{const h=await read('index.html');assert.match(h,/noindex,nofollow/);assert.match(h,/konten demonstrasi/i);await assert.rejects(access(join(root,'dist/sitemap.xml')))});
test('custom domain terisolasi',async()=>{assert.equal((await read('CNAME')).trim(),'media.bisabikinweb.site');assert.match(await read('robots.txt'),/Allow: \/\n/)});
test('panel redaksi tanpa kunci rahasia',async()=>{const config=await read('admin/config.js');assert.doesNotMatch(config,/sb_secret_|service_role/);assert.match(await read('admin/index.html'),/Ruang Redaksi/);assert.match(await read('admin/admin.js'),/auth\/v1\/token/)});
test('search page memiliki data pencarian dan filter',async()=>{const html=await read('cari/index.html');assert.match(html,/searchData/);assert.match(html,/categorySelect/);assert.match(html,/dateSelect/);assert.match(html,/pagination/)});

test('admin Media memiliki dashboard penuh untuk CMS Media Web yang terpisah',async()=>{
 const h=await read('admin/index.html');
 const js=await read('admin/admin.js');
 assert.match(h,/Dashboard Redaksi/);
 assert.match(h,/Galeri Media/);
 assert.match(h,/Kelola Artikel/);
 assert.match(js,/media_articles/);
 assert.match(js,/bbweb_admin_allowlist/);
 assert.match(js,/storage\/v1\/object\/bbweb-article-images/);
 assert.match(js,/media_articles/); assert.doesNotMatch(js,/bbweb_articles/);
 assert.doesNotMatch(h,/http-equiv="refresh"/);
});


test('portal media memiliki arsip, RSS, dan halaman transparansi redaksi',async()=>{
  for(const path of ['arsip/index.html','pedoman-media-siber/index.html','kode-etik/index.html','koreksi/index.html','privasi/index.html','pasang-iklan/index.html','kerja-sama/index.html','kontak/index.html']){
    assert.match(await read(path),/Media Web/);
  }
  assert.match(await read('feed.xml'),/<rss version="2.0">/);
  assert.match(await read('arsip/index.html'),/Arsip berita/);
  const home=await read('index.html');
  assert.match(home,/Media Web Indonesia/);
  assert.ok(home.includes('href="/pasang-iklan/"'));
  assert.doesNotMatch(home,/monetag|3nbf4\.com|quge5\.com|nap5k\.com|n6wxm\.com|5gvci\.com/i);
  await assert.rejects(access(join(root,'sw.js')));
  assert.ok(home.includes('href="/feed.xml"'));
  await assert.rejects(access(join(root,'dist/news-sitemap.xml')));
});

test('dashboard menyediakan audit editorial, ekspor CSV, dan checklist publikasi',async()=>{
  const html=await read('admin/index.html');
  const js=await read('admin/admin.js');
  assert.match(html,/Audit Editorial/);
  assert.match(html,/exportCsvBtn/);
  assert.match(html,/verifySources/);
  assert.match(html,/verifyRights/);
  assert.match(js,/function renderAudit/);
  assert.match(js,/function exportCsv/);
  assert.match(js,/verifyRights/);
});

test('live CMS browser pages use a safe publishable key with no server credentials',async()=>{
  const html=await read('index.html');
  const dynamic=await read('baca/index.html');
  const config=await read('live-config.js');
  const client=await read('live.js');
  assert.match(html,/id="liveCms"/);
  assert.match(html,/src="\/live\.js"/);
  assert.match(dynamic,/id="liveArticle"/);
  assert.match(dynamic,/noindex,nofollow/);
  assert.match(config,/MEDIA_SUPABASE_CONFIG/);
  assert.doesNotMatch(config,/sb_secret_|service_role/);
  assert.match(client,/media_articles/);
  assert.match(client,/eq\.published/);
  assert.match(client,/is\.null/);
});
test('admin links published records to the instant CMS reader',async()=>{
  assert.match(await read('admin/admin.js'),/\/baca\/\?slug=/);
});

test('demo pages stay noindex while production indexing is gated on real CMS data',async()=>{ const home=await read('index.html'); const category=await read('kategori/teknologi/index.html'); const article=await read('artikel/arah-ai-dalam-bisnis/index.html'); const search=await read('cari/index.html'); const robots=await read('robots.txt'); for(const html of [home,category,article,search]) assert.match(html,/noindex,nofollow/); assert.doesNotMatch(robots,/Sitemap:/); await assert.rejects(access(join(root,'dist/sitemap.xml'))); const source=await readFile(join(root,'scripts/build.mjs'),'utf8'); assert.match(source,/indexable=INDEXABLE&&!usingDemo/); assert.match(source,/indexable:INDEXABLE&&!usingDemo&&list\.some\(isIndexableOriginal\)/); assert.match(source,/if\(INDEXABLE&&!usingDemo\)/); assert.match(source,/indexable:false/); assert.match(source,/media_original === true/); assert.match(source,/isCompliantNewsImage\(a\)/); assert.match(source,/news-sitemap\.xml/); });

test('production manifest is present and demo build never claims original or mirror publication',async()=>{
 const status=JSON.parse(await read('editorial-status.json'));
 assert.equal(status.content_source,'demo');
 assert.equal(status.published_original_articles,0);
 assert.equal(status.indexable_original_articles,0);
 assert.equal(status.mirror_articles_included,0);
 assert.equal(status.mirror_filter_applied,false);
});

test('production renderer includes published mirror articles but keeps their pages noindex',async()=>{
 const build=await readFile(join(root,'scripts/build.mjs'),'utf8');
 const adapter=await readFile(join(root,'scripts/bbweb-adapter.mjs'),'utf8');
 const live=await read('live.js');
 assert.doesNotMatch(build,/media_original','eq\\.true'/);
 assert.match(build,/isIndexableOriginal/);
 assert.match(build,/BlogPosting/);
 assert.match(adapter,/r\?\.status === 'published'/);
 assert.match(live,/a\.media_original===true/);
 assert.match(live,/media_original:'eq\.true'/);
 assert.match(live,/parseBody\(a\.body\)/);
});


test('original editorial WebP assets are copied into the static site output', async () => {
  await access(join(root,'dist/images/editorial/whatsapp-business-auto-reply-meta-business-agent-2026.webp'));
});

test('AdSense readiness includes publisher ID validation, ads.txt, and privacy disclosures',async()=>{
  const source=await readFile(join(root,'scripts/build.mjs'),'utf8');
  const privacy=await read('privasi/index.html');
  assert.ok(source.includes(String.raw`!/^ca-pub-\d{16}$/`),'publisher ID must validate exactly 16 digits');
  assert.ok(source.includes(String.raw`DIRECT, f08c47fec0942fa0\n`),'ads.txt must include a line ending');
  assert.match(privacy,/Google AdSense/);
  assert.match(privacy,/policies\.google\.com\/technologies\/ads/);
  assert.match(privacy,/adssettings\.google\.com/);
  assert.match(privacy,/cookie/i);
});

test('AdSense publisher account meta tag and ads.txt are emitted in build output',async()=>{
  const html=await read('index.html');
  const ads=await read('ads.txt');
  assert.match(html,/<meta name="google-adsense-account" content="ca-pub-9568884120945028">/);
  assert.match(html,/adsbygoogle\.js\?client=ca-pub-9568884120945028/);
  assert.equal(ads.trim(),'google.com, pub-9568884120945028, DIRECT, f08c47fec0942fa0');
});


test('Adsterra runs only on public production pages with contained native and single social-bar placements', async()=>{
  const source=await readFile(join(root,'scripts/build.mjs'),'utf8');
  const workflow=await readFile(join(root,'.github/workflows/deploy-pages.yml'),'utf8');
  const styles=await readFile(join(root,'src/styles.css'),'utf8');
  assert.ok(source.includes("process.env.MEDIA_CONTENT_SOURCE === 'media'"));
  assert.ok(source.includes('const adsterraPaused = false'));
  assert.ok(source.includes('https://bauval.org/21/4e69ca0ccd412f47a9857fffc182a8c4'));
  assert.ok(source.includes('container-4e69ca0ccd412f47a9857fffc182a8c4'));
  assert.ok(source.includes('const adsterraSocialBar = adsterraEnabled && !adsterraPaused'));
  assert.ok(source.includes('https://bauval.org/14/7e8e5b578dae23c38c07330dae12a2f0'));
  assert.ok(source.includes('window.setTimeout(dismiss,2500)'));
  assert.ok(source.includes('077e7e92c7558670795238959202fbe9'));
  assert.ok(source.includes('b20f1b564a1f8a0c19af5d828b0a5efe'));
  assert.match(styles,/\.adsterra-native-slot\{[^}]*max-width:100%[^}]*overflow:hidden/);
  assert.ok(!workflow.includes('https://bauval.org/14/7e8e5b578dae23c38c07330dae12a2f0'));
  assert.ok(workflow.includes('dist/admin/index.html dist/kontributor/index.html'));
});


test('paused advertising leaves a clean masthead with no reserved blank ad block',async()=>{
 const html=await read('index.html');
 const source=await readFile(join(root,'src/styles.css'),'utf8');
 const strip=html.indexOf('top-strip');
 const logo=html.indexOf('<header class="site-header"');
 assert.ok(strip>=0 && strip<logo,'news strip must precede the brand header');
 assert.doesNotMatch(html,/<section class="top-ad-reservation"|Slot iklan banner/);
 assert.match(source,/\.site-header\{[^}]*z-index:15[^}]*\}/);
});


test('SEO and performance: homepage preloads its LCP image, image dimensions are reserved, and content has a skip link',async()=>{
 const home=await read('index.html');
 const source=await readFile(join(root,'scripts/build.mjs'),'utf8');
 const styles=await readFile(join(root,'src/styles.css'),'utf8');
 assert.match(home,/<link rel="preload" as="image"[^>]*fetchpriority="high">/);
 assert.match(home,/<a class="skip-link" href="#main">/);
 assert.match(home,/width="1200" height="675" loading="eager" decoding="async" fetchpriority="high"/);
 assert.match(source,/width="1200" height="675"/);
 assert.doesNotMatch(home,/fonts\.googleapis\.com|fonts\.gstatic\.com/);
 assert.match(styles,/\.skip-link:focus/);
});

test('GEO metadata and geographic structured data identify the publisher location and national coverage',async()=>{
 const html=await read('index.html');
 assert.match(html,/<meta name="geo.region" content="ID-JT">/);
 assert.match(html,/<meta name="geo.placename" content="Banyuurip, Purworejo, Jawa Tengah, Indonesia">/);
 assert.match(html,/"@type":"Place"/);
 assert.match(html,/"addressLocality":"Banyuurip"/);
 assert.match(html,/"addressRegion":"Jawa Tengah"/);
 assert.match(html,/"postalCode":"54171"/);
 assert.match(html,/"spatialCoverage":\{"@type":"Country","name":"Indonesia"\}/);
 assert.match(html,/"areaServed":\{"@type":"Country","name":"Indonesia"\}/);
});
