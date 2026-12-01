import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMediaArticle, prepareMediaArticles } from '../scripts/bbweb-adapter.mjs';
const input = [
  {id:'panduan-ekspor',title:'Panduan Ekspor',category:'Ekspor',summary:'Panduan',body:['Satu','Dua'],status:'published',is_active:true,author_type:'editorial',media_original:true,published_at:'2026-11-08T00:00:00Z'},
  {id:'berita-bisnis',title:'Berita Bisnis',category:'Berita Bisnis',summary:'Berita',body:['Ringkasan'],status:'published',is_active:true,author_type:'editorial',media_original:true,published_at:'2026-11-07T00:00:00Z'},
  {id:'draft-editorial',title:'Draft',category:'Ekspor',body:['Belum terbit'],status:'draft',is_active:true},
  {id:'seller-content',title:'Seller',category:'Berita Bisnis',body:['Seller'],status:'published',is_active:true,author_type:'seller'}
];
test('normalizes existing business-news and export content without changing original slugs', () => {
 const items=prepareMediaArticles(input);
 assert.equal(items.length,2);
 assert.equal(items[0].slug,'berita-bisnis');
 assert.equal(items[0].content_type,'news');
 assert.equal(items[0].category,'Bisnis');
 assert.equal(items[1].category,'Ekspor');
 assert.equal(items[1].slug,'panduan-ekspor');
});
test('rejects invalid names, prevents cross-site Javascript image URLs', () => {
 assert.equal(normalizeMediaArticle({id:'../danger',title:'Unsafe'}),null);
 const item=normalizeMediaArticle({id:'ok-article',title:'Valid',category:'Bisnis',cover_image_url:'javascript:alert(1)',body:[]});
 assert.equal(item.image,'');
});


test('technology explainer remains a guide rather than being misclassified as news', () => {
 const article=normalizeMediaArticle({
  id:'whatsapp-business-meta-business-agent-balasan-chat-otomatis-2026',
  title:'Balasan Otomatis WhatsApp Business: Pesan Salam, Away, Quick Replies, dan AI',
  category:'Teknologi',
  body:['WhatsApp Business memiliki beberapa cara untuk membalas pelanggan.'],
  media_original:true,
  cover_image_url:'https://media.example.org/images/whatsapp-business-guide.webp',
  image_alt:'Ilustrasi AI tentang percakapan bisnis.',
  image_caption:'Ilustrasi AI; bukan tangkapan layar aplikasi.',
  image_credit:'OpenAI Image Generation',
  image_license:'Ilustrasi AI orisinal dibuat untuk Media Web Indonesia.',
  source_urls:['https://about.fb.com/']
 });
 assert.equal(article.category,'Teknologi');
 assert.equal(article.content_type,'guide');
 assert.equal(article.media_original,true);
 assert.equal(article.image,'https://media.example.org/images/whatsapp-business-guide.webp');
});
