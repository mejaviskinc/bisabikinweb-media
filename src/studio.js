(function(){
'use strict';
var $=function(id){return document.getElementById(id);};
var cfg=window.MEDIA_SUPABASE_CONFIG||{},STORE='bbweb-media-admin-session-v1',session=null,video=$('sourceVideo'),videoUrl='',imageUrl='',recording=false;
function status(s){$('status').textContent=s;}
function parse(r){return r.text().then(function(t){var d;try{d=t?JSON.parse(t):null;}catch(e){d=t;}if(!r.ok)throw Error(d&&typeof d==='object'?(d.message||d.error||d.error_description):'HTTP '+r.status);return d;});}
async function request(path){var r=await fetch(cfg.url+path,{headers:{apikey:cfg.publishableKey,Authorization:'Bearer '+session.access_token,Accept:'application/json'},cache:'no-store'});return parse(r);}
async function gate(){
 try{
  if(!cfg.url||!cfg.publishableKey)throw Error('Konfigurasi Supabase tidak tersedia.');
  var raw=sessionStorage.getItem(STORE);if(!raw)throw Error('Sesi admin tidak ditemukan.');
  session=JSON.parse(raw);if(!session.access_token)throw Error('Sesi admin tidak valid.');
  if(session.expires_at&&Date.now()/1000>session.expires_at-30)throw Error('Sesi admin kedaluwarsa. Login kembali.');
  var user=await request('/auth/v1/user');if(!user||!user.email||!user.email_confirmed_at)throw Error('Akun belum terverifikasi.');
  var rows=await request('/rest/v1/bbweb_admin_allowlist?select=email&email=eq.'+encodeURIComponent(user.email.toLowerCase())+'&limit=1');
  if(!Array.isArray(rows)||!rows.length)throw Error('Akun tidak memiliki akses administrator.');
  $('app').classList.remove('hidden');await loadArticles();
 }catch(e){$('authGate').classList.remove('hidden');status(e.message);}
}
function fmt(s){s=Math.max(0,Number(s)||0);return String(Math.floor(s/60)).padStart(2,'0')+':'+String(Math.floor(s%60)).padStart(2,'0');}
function setSource(file){if(videoUrl)URL.revokeObjectURL(videoUrl);videoUrl=URL.createObjectURL(file);video.src=videoUrl;video.load();$('emptyStage').classList.add('hidden');$('canvasWrap').classList.remove('hidden');$('exportBtn').disabled=false;status('Video dimuat di perangkat.');}
$('videoFile').addEventListener('change',function(e){var f=e.target.files&&e.target.files[0];if(f)setSource(f);});
$('imageFile').addEventListener('change',function(e){var f=e.target.files&&e.target.files[0];if(!f)return;if(imageUrl)URL.revokeObjectURL(imageUrl);imageUrl=URL.createObjectURL(f);video.poster=imageUrl;status('Gambar dipilih sebagai poster/rujukan visual.');});
video.addEventListener('loadedmetadata',function(){ $('duration').textContent=fmt(video.duration);$('trimEnd').value=video.duration.toFixed(1);$('seek').max=video.duration||100;});
video.addEventListener('timeupdate',function(){$('currentTime').textContent=fmt(video.currentTime);$('seek').value=video.currentTime;$('seek').max=video.duration||100;});
$('seek').addEventListener('input',function(){video.currentTime=Number(this.value);});
$('playBtn').addEventListener('click',function(){if(video.paused){video.play().catch(function(){status('Browser tidak dapat memutar video ini.');});this.textContent='Ⅱ Jeda';}else{video.pause();this.textContent='▶ Putar';}});
video.addEventListener('pause',function(){$('playBtn').textContent='▶ Putar';});video.addEventListener('play',function(){$('playBtn').textContent='Ⅱ Jeda';});
$('headline').addEventListener('input',function(){$('previewTitle').textContent=this.value||'Judul berita tampil di sini';});
$('category').addEventListener('input',function(){$('previewCategory').textContent=this.value||'MEDIA WEB INDONESIA';});
$('aspect').addEventListener('change',function(){var map={'9:16':'9 / 16','4:5':'4 / 5','1:1':'1 / 1','16:9':'16 / 9'};$('canvasWrap').style.aspectRatio=map[this.value];$('canvasWrap').style.width=this.value==='16:9'?'min(100%,560px)':'min(100%,330px)';});
async function loadArticles(){
 try{var rows=await request('/rest/v1/media_articles?select=id,title,summary,category,cover_image_url,status,is_active,published_at&status=eq.published&is_active=eq.true&order=published_at.desc&limit=100');
  var select=$('articleSelect');rows.forEach(function(a){var o=document.createElement('option');o.value=a.id;o.textContent=a.title;select.append(o);});status(rows.length+' artikel terbit siap dipilih.');
 }catch(e){status('Artikel tidak dapat dimuat: '+e.message);}
}
$('articleSelect').addEventListener('change',async function(){var id=this.value;if(!id)return;try{var rows=await request('/rest/v1/media_articles?select=title,summary,category&id=eq.'+encodeURIComponent(id)+'&limit=1');if(rows[0]){$('headline').value=rows[0].title||'';$('previewTitle').textContent=rows[0].title||'';$('category').value=rows[0].category||'BERITA TERKINI';$('previewCategory').textContent=$('category').value;status('Materi editorial dimuat. Impor video atau gambar pendamping untuk melanjutkan.');}}catch(e){status('Gagal mengambil artikel: '+e.message);}});
$('resetBtn').addEventListener('click',function(){video.pause();video.removeAttribute('src');video.load();if(videoUrl)URL.revokeObjectURL(videoUrl);videoUrl='';$('videoFile').value='';$('exportBtn').disabled=true;$('emptyStage').classList.remove('hidden');$('canvasWrap').classList.add('hidden');$('headline').value='';$('previewTitle').textContent='Judul berita tampil di sini';status('Proyek direset.');});
function canvasBlob(canvas,type,quality){return new Promise(function(resolve,reject){canvas.toBlob(function(b){b?resolve(b):reject(Error('Gagal membuat frame video.'));},type,quality);});}
async function exportVideo(){
 if(recording||!video.src||!video.duration){status('Impor video yang valid terlebih dahulu.');return;}
 if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream){status('Browser ini belum mendukung ekspor video. Gunakan Chrome versi terbaru.');return;}
 var start=Math.max(0,Number($('trimStart').value)||0),end=Math.min(video.duration,Number($('trimEnd').value)||video.duration);
 if(end<=start){status('Durasi akhir harus lebih besar dari waktu mulai.');return;}
 recording=true;$('exportBtn').disabled=true;var btn=$('exportBtn'),old=btn.textContent;btn.textContent='Menyiapkan…';
 var canvas=document.createElement('canvas'),ratio=$('aspect').value.split(':').map(Number),w=1080,h=Math.round(1080*ratio[1]/ratio[0]);if(h>1920){h=1920;w=Math.round(h*ratio[0]/ratio[1]);}canvas.width=w;canvas.height=h;
 var ctx=canvas.getContext('2d'),stream=canvas.captureStream(30),sourceStream=null,raf=0,chunks=[],recorder;
 try{
  if(video.captureStream){sourceStream=video.captureStream();sourceStream.getAudioTracks().forEach(function(t){stream.addTrack(t);});}
  var mime=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(function(t){return MediaRecorder.isTypeSupported(t);});
  if(!mime)throw Error('Codec WebM tidak tersedia di browser ini.');
  recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:Number($('quality').value)*1000000});
  recorder.ondataavailable=function(e){if(e.data&&e.data.size)chunks.push(e.data);};
  var done=new Promise(function(resolve,reject){recorder.onerror=function(){reject(Error('Perekaman browser gagal.'));};recorder.onstop=resolve;});
  function draw(){var vw=video.videoWidth||w,vh=video.videoHeight||h,scale=Math.max(w/vw,h/vh),sw=w/scale,sh=h/scale,sx=(vw-sw)/2,sy=(vh-sh)/2;ctx.fillStyle='#10150f';ctx.fillRect(0,0,w,h);ctx.drawImage(video,sx,sy,sw,sh,0,0,w,h);
   var grad=ctx.createLinearGradient(0,h*.48,0,h);grad.addColorStop(0,'rgba(0,0,0,0)');grad.addColorStop(1,'rgba(0,0,0,.88)');ctx.fillStyle=grad;ctx.fillRect(0,0,w,h);
   var title=($('headline').value||'MEDIA WEB INDONESIA').trim(),fontSize=Math.round(w*.065),maxWidth=w*.82,words=title.split(/\s+/),lines=[],line='';
   ctx.font='900 '+fontSize+'px system-ui,sans-serif';words.forEach(function(word){var test=line?line+' '+word:word;if(ctx.measureText(test).width>maxWidth&&line){lines.push(line);line=word;}else line=test;});if(line)lines.push(line);lines=lines.slice(0,5);
   var y=h*.76;ctx.fillStyle='#b6ff00';ctx.font='900 '+Math.round(w*.026)+'px system-ui,sans-serif';ctx.fillText(($('category').value||'BERITA TERKINI').toUpperCase().slice(0,38),w*.09,y);
   ctx.fillStyle='#fff';ctx.font='900 '+fontSize+'px system-ui,sans-serif';lines.forEach(function(t){y+=fontSize*1.12;ctx.fillText(t,w*.09,y,maxWidth);});
   y+=fontSize*1.45;ctx.fillStyle='#b6ff00';ctx.fillRect(w*.09,y,w*.82,Math.max(4,w*.006));ctx.fillStyle='#fff';ctx.font='800 '+Math.round(w*.022)+'px system-ui,sans-serif';ctx.fillText('MEDIA WEB INDONESIA',w*.09,y+Math.round(w*.045));
   if(video.currentTime<end&&!video.paused)raf=requestAnimationFrame(draw);
  }
  video.pause();if(Math.abs(video.currentTime-start)>.05)await new Promise(function(resolve){video.addEventListener('seeked',resolve,{once:true});video.currentTime=start;});recorder.start(250);await video.play();draw();status('Mengekspor video… jangan tutup tab sampai selesai.');
  await new Promise(function(resolve){var timer=setInterval(function(){if(video.currentTime>=end){clearInterval(timer);video.pause();if(recorder.state!=='inactive')recorder.stop();}},80);recorder.addEventListener('stop',function(){clearInterval(timer);resolve();},{once:true});});
  await done;var blob=new Blob(chunks,{type:mime}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='media-web-'+Date.now()+'.webm';a.click();setTimeout(function(){URL.revokeObjectURL(url);},60000);status('Ekspor selesai. File WebM tersimpan di perangkat. Periksa hasil sebelum publikasi.');
 }catch(e){if(recorder&&recorder.state!=='inactive')recorder.stop();status('Ekspor gagal: '+e.message);}
 finally{if(raf)cancelAnimationFrame(raf);stream.getTracks().forEach(function(t){t.stop();});if(sourceStream)sourceStream.getTracks().forEach(function(t){t.stop();});recording=false;$('exportBtn').disabled=false;btn.textContent=old;}
}
$('exportBtn').addEventListener('click',exportVideo);
window.addEventListener('beforeunload',function(){if(videoUrl)URL.revokeObjectURL(videoUrl);if(imageUrl)URL.revokeObjectURL(imageUrl);});
gate();
})();