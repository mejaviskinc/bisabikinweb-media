import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../src/studio.html', import.meta.url), 'utf8');
const js = await readFile(new URL('../src/studio.js', import.meta.url), 'utf8');
const edge = await readFile(new URL('../supabase/functions/media-instagram/index.ts', import.meta.url), 'utf8');

test('Media Web Studio exposes timed subtitles and Reels controls', () => {
  for (const id of ['subtitleText','subtitleStart','subtitleEnd','exportBtn','queueBtn','videoQueueRows']) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(js, /video\/mp4/);
  assert.match(js, /video-upload-url/);
  assert.match(js, /video-publish/);
});

test('Reels backend defaults to Instagram Login and protects admin actions', () => {
  assert.match(edge, /META_AUTH_MODE.*instagram_login/);
  assert.match(edge, /instagram_business_content_publish/);
  assert.match(edge, /new FormData\(\)/);
  assert.match(edge, /instagram_business_manage_insights/);
  assert.match(edge, /refresh_access_token/);
  assert.match(edge, /graphHost\(c.auth_mode\)/);
  assert.match(edge, /await requireAdmin\(req\)/);
  assert.match(edge, /media_instagram_video_distributions/);
  assert.match(edge, /media_type:"REELS"/);
});
