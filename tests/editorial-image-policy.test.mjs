import test from 'node:test';
import assert from 'node:assert/strict';
import { isCompliantNewsImage } from '../scripts/editorial-image-policy.mjs';

const licensedDocumentaryPhoto = {
  id: 'licensed-documentary-photo',
  image: 'https://cdn.example.org/news/event-photo.webp',
  image_alt: 'Foto dokumentasi peristiwa penyerahan hasil ekspor di pelabuhan.',
  image_caption: 'Foto dokumentasi peristiwa penyerahan hasil ekspor di pelabuhan.',
  image_credit: 'Foto: Redaksi / Humas penyelenggara',
  image_license: 'Izin tertulis untuk penggunaan editorial dan komersial; bukti izin tersimpan di arsip redaksi.',
  image_source_url: 'https://example.org/press-release/event-photo'
};

test('licensed documentary WebP with permission metadata can be indexed', () => {
  assert.equal(isCompliantNewsImage(licensedDocumentaryPhoto), true);
});

test('generic stock illustration is not documentary news evidence', () => {
  assert.equal(isCompliantNewsImage({
    ...licensedDocumentaryPhoto,
    image_alt: 'Foto ilustrasi kegiatan usaha kecil.',
    image_caption: 'Foto ilustrasi konteks umum, bukan dokumentasi peristiwa spesifik.',
    image_license: 'Pexels License: penggunaan komersial sesuai ketentuan Pexels.'
  }), false);
});

test('SVG editorial graphics are not eligible for indexable news', () => {
  assert.equal(isCompliantNewsImage({
    ...licensedDocumentaryPhoto,
    image: 'https://raw.githubusercontent.com/example/repo/main/news.svg',
    image_alt: 'Ilustrasi grafis ekspor.',
    image_caption: 'Ilustrasi editorial orisinal.',
    image_credit: 'Media Web Indonesia',
    image_license: 'Karya grafis orisinal dibuat internal.'
  }), false);
});

test('AI exception is blocked unless the article ID is explicitly owner-approved in code', () => {
  const ai = {
    id: 'not-owner-approved-news',
    image: 'https://media.example.org/news/illustration.webp',
    image_alt: 'Ilustrasi AI — bukan dokumentasi peristiwa: visualisasi pelabuhan.',
    image_caption: 'Ilustrasi AI — bukan dokumentasi peristiwa. Visualisasi umum untuk konteks berita.',
    image_credit: 'Ilustrasi AI: Media Web Indonesia',
    image_license: 'Ilustrasi AI orisinal; dibuat internal; bukan foto pihak ketiga.',
    image_source_url: 'https://media.example.org/news/illustration.webp'
  };
  assert.equal(isCompliantNewsImage(ai), false);
  assert.equal(isCompliantNewsImage({...ai,image_caption:'Ilustrasi editorial orisinal.'}), false);
  assert.equal(isCompliantNewsImage({...ai,image_alt:'Visualisasi pelabuhan.'}), false);
});
