/** Convert published Media Web CMS records into the static publication shape.
 * The Media Web CMS is isolated from the BisaBikinWeb main-site article table.
 */
function parseBody(value) {
  if (Array.isArray(value)) return value.map(p => String(p || '').trim()).filter(Boolean);
  const raw = String(value || '').trim();
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.map(p => String(p || '').trim()).filter(Boolean);
    if (typeof parsed === 'string') {
      const nested = JSON.parse(parsed);
      if (Array.isArray(nested)) return nested.map(p => String(p || '').trim()).filter(Boolean);
    }
  } catch {}
  return raw.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
}

export function normalizeMediaArticle(row) {
  if (!row || typeof row !== 'object') return null;
  const slug = String(row.id || '').toLowerCase().trim();
  const title = String(row.title || '').trim();
  if (!/^[a-z0-9][a-z0-9_-]{0,159}$/.test(slug) || !title) return null;
  const rawCategory = String(row.category || '').toLowerCase().trim();
  let category = 'Bisnis';
  if (rawCategory.includes('ekspor')) category = 'Ekspor';
  else if (rawCategory.includes('olahraga')||rawCategory.includes('sport')) category = 'Olahraga';
  else if (rawCategory.includes('otomotif')) category = 'Otomotif';
  else if (rawCategory.includes('hiburan')||rawCategory.includes('entertainment')) category = 'Hiburan';
  else if (rawCategory.includes('opini')) category = 'Opini';
  else if (rawCategory.includes('politik')) category = 'Politik';
  else if (rawCategory.includes('pemerintah')) category = 'Pemerintahan';
  else if (rawCategory.includes('teknolog') || rawCategory.includes('ai')) category = 'Teknologi';
  else if (rawCategory.includes('internasional') || rawCategory.includes('dunia')) category = 'Internasional';
  else if (rawCategory.includes('pendidikan')) category = 'Pendidikan';
  else if (rawCategory.includes('nasional')) category = 'Nasional';
  else if (rawCategory.includes('ekonomi')) category = 'Ekonomi';
  else if (rawCategory.includes('lifestyle')) category = 'Lifestyle';
  else if (rawCategory.includes('digital') || rawCategory.includes('website')) category = 'Digital';
  const body = parseBody(row.body);
  const image = String(row.cover_image_url || '').trim();
  const read = String(row.read_time || '5 menit');
  const minutes = Number.parseInt(read, 10);
  return {
    title, slug, category, excerpt: String(row.summary || '').trim() || body[0]?.slice(0, 200) || title,
    body,
    image: /^https:\/\/[^\s]+$/i.test(image) ? image : '',
    image_alt: String(row.image_alt || `Gambar untuk artikel ${title}`).trim(),
    image_credit: String(row.image_credit || '').trim(),
    image_license: String(row.image_license || '').trim(),
    image_caption: String(row.image_caption || '').trim(),
    image_source_url: String(row.image_source_url || '').trim(),
    source_urls: Array.isArray(row.source_urls) ? row.source_urls.filter(v => typeof v === 'string') : [],
    media_original: row.media_original === true,
    editorial_checked_at: row.editorial_checked_at || null,
    author: String(row.author_store_name || 'Redaksi Media Web').trim(),
    published_at: row.published_at || row.created_at || null,
    updated_at: row.updated_at || row.published_at || null,
    read_minutes: Number.isFinite(minutes) && minutes > 0 ? minutes : 5,
    featured: rawCategory.includes('berita'),
    content_type: rawCategory.includes('berita') ? 'news' : 'guide'
  };
}
export function prepareMediaArticles(rows) {
  if (!Array.isArray(rows)) throw new Error('Supabase must return an article array.');
  const seen = new Set();
  return rows.filter(r => {
    const published = Date.parse(r?.published_at || r?.created_at || '');
    return r?.media_original === true
      && r?.status === 'published'
      && r.is_active === true
      && !r.seller_id
      && r.author_type !== 'seller'
      && Number.isFinite(published)
      && published <= Date.now();
  })
    .map(normalizeMediaArticle)
    .filter(a => a && !seen.has(a.slug) && seen.add(a.slug))
    .sort((a, b) => Number(b.content_type === 'news') - Number(a.content_type === 'news') || (Date.parse(b.published_at || 0) || 0) - (Date.parse(a.published_at || 0) || 0));
}
