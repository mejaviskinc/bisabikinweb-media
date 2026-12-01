import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareMediaArticles } from '../scripts/bbweb-adapter.mjs';

const original = {
  id: 'original-story-2026',
  title: 'Berita Original Media Web yang Terverifikasi',
  category: 'Berita Bisnis',
  summary: 'Ringkasan original yang cukup jelas untuk menjelaskan inti informasi kepada pembaca.',
  body: JSON.stringify([
    'Paragraf pembuka yang menjelaskan peristiwa, angka, pihak terkait, dan konteks secara lengkap agar pembaca memahami inti berita.',
    '## Fakta utama',
    'Paragraf kedua memberikan rincian tambahan, waktu, lokasi, dan keterangan dari sumber primer yang dapat diperiksa kembali oleh editor.',
    'Paragraf ketiga membahas dampak bagi pelaku usaha dan hal yang masih perlu dipastikan sebelum pembaca mengambil keputusan.',
    'Sumber resmi: https://example.org/siaran-pers'
  ]),
  cover_image_url: 'https://cdn.example.org/original.webp',
  source_urls: ['https://example.org/siaran-pers'],
  image_source_url: 'https://cdn.example.org/original.webp',
  image_alt: 'Foto dokumentasi peristiwa untuk berita original.',
  image_caption: 'Foto dokumentasi peristiwa untuk berita original.',
  image_credit: 'Redaksi Media Web',
  image_license: 'Izin tertulis untuk penggunaan editorial.',
  editorial_checked_at: '2026-12-01T08:00:00+07:00',
  status: 'published',
  is_active: true,
  media_original: true,
  author_type: 'editorial',
  seller_id: null,
  published_at: '2026-12-01T09:00:00+07:00',
  created_at: '2026-12-01T08:00:00+07:00'
};

test('production adapter includes only published, active original MediaWeb articles', () => {
  const rows = [
    original,
    {...original, id:'mirror-copy-2026', media_original:false},
    {...original, id:'draft-original-2026', status:'draft', is_active:false},
    {...original, id:'inactive-original-2026', is_active:false},
    {...original, id:'seller-original-2026', seller_id:'00000000-0000-0000-0000-000000000001'},
    {...original, id:'future-original-2026', published_at:'2099-01-01T00:00:00Z'}
  ];
  assert.deepEqual(prepareMediaArticles(rows).map(article=>article.slug), ['original-story-2026']);
});

test('JSON-encoded body is parsed into Markdown blocks, not rendered as raw JSON', () => {
  const article = prepareMediaArticles([original])[0];
  assert.equal(article.body.length, 5);
  assert.equal(article.body[1], '## Fakta utama');
  assert.match(article.body[0], /^Paragraf pembuka/);
});

test('a source containing only mirrors and drafts is a valid empty editorial set', () => {
  const rows = [
    {...original, media_original:false},
    {...original, id:'draft-only-2026', status:'draft', is_active:false}
  ];
  assert.deepEqual(prepareMediaArticles(rows), []);
});

test('plain text bodies remain supported for older original records', () => {
  const article = prepareMediaArticles([{...original, body:'Paragraf pertama.\n\nParagraf kedua.'}])[0];
  assert.deepEqual(article.body, ['Paragraf pertama.','Paragraf kedua.']);
});
