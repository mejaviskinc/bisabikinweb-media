(function(){
'use strict';
var $=function(id){return document.getElementById(id);};
var cfg=window.MEDIA_SUPABASE_CONFIG||{},STORE='bbweb-media-admin-session-v1',session=null,video=$('sourceVideo'),videoUrl='',imageUrl='',recording=false,lastExportBlob=null,lastExportMime='',lastExportName='',articles=[];var BASE=(cfg.url||'').replace(/\/$/,'');
function status(s){$('status').textContent=s;}
function parse(r){return r.text().then(function(t){var d;try{d=t?JSON.parse(t):null;}catch(e){d=t;}if(!r.ok)throw Error(d&&typeof d==='object'?(d.message||d.error||d.error_description):'HTTP '+r.status);return d;});}
async function request(path){var r=await fetch(BASE+path,{headers:{apikey:cfg.publishableKey,Authorization:'Bearer '+session.access_token,Accept:'application/json'},cache:'no-store'});return parse(r);}
async function edgeCall(action,method,body){var r=await fetch(BASE+'/functions/v1/media-instagram?action='+encodeURIComponent(action),{method:method||'GET',headers:{apikey:cfg.publishableKey,Authorization:'Bearer '+session.access_token,'Content-Type':'application/json',Accept:'application/json'},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});return parse(r);}
async function gate(){
 try{
  if(!cfg.url||!cfg.publishableKey)throw Error('Konfigurasi Supabase tidak tersedia.');
  var raw=sessionStorage.getItem(STORE);if(!raw)throw Error('Sesi admin tidak ditemukan.');
  session=JSON.parse(raw);if(!session.access_token)throw Error('Sesi admin tidak valid.');
  if(session.expires_at&&Date.now()/1000>session.expires_at-30)throw Error('Sesi admin kedaluwarsa. Login kembali.');
  var user=await request('/auth/v1/user');if(!user||!user.email||!user.email_confirmed_at)throw Error('Akun belum terverifikasi.');
  var rows=await request('/rest/v1/bbweb_admin_allowlist?select=email&email=eq.'+encodeURIComponent(user.email.toLowerCase())+'&limit=1');
  if(!Array.isArray(rows)||!rows.length)throw Error('Akun tidak memiliki akses administrator.');
  $('app').classList.remove('hidden');var mp4Available=preferredMime().indexOf('mp4')!==-1;$('exportBtn').textContent=mp4Available?'Ekspor MP4':'Ekspor WebM (unduh saja)';$('exportBtn').disabled=!supportsExport();if(!supportsExport())status('Browser ini belum mendukung ekspor video. Gunakan Chrome terbaru atau browser desktop.');await loadArticles();await refreshVideoQueue();
 }catch(e){$('authGate').classList.remove('hidden');status(e.message);}
}
function fmt(s){s=Math.max(0,Number(s)||0);return String(Math.floor(s/60)).padStart(2,'0')+':'+String(Math.floor(s%60)).padStart(2,'0');}
function preferredMime(){if(!window.MediaRecorder||!MediaRecorder.isTypeSupported)return '';return ['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4;codecs=avc1.42E01E','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(function(t){return MediaRecorder.isTypeSupported(t);})||'';}
function supportsExport(){return !!(window.MediaRecorder&&HTMLCanvasElement.prototype.captureStream&&preferredMime());}
function setSource(file){if(videoUrl)URL.revokeObjectURL(videoUrl);videoUrl=URL.createObjectURL(file);video.src=videoUrl;video.load();lastExportBlob=null;lastExportMime='';$('queueBtn').disabled=true;$('exportBtn').disabled=!supportsExport();$('emptyStage').classList.add('hidden');$('canvasWrap').classList.remove('hidden');$('exportBtn').disabled=false;status('Video dimuat di perangkat.');}
$('videoFile').addEventListener('change',function(e){var f=e.target.files&&e.target.files[0];if(f)setSource(f);});
$('imageFile').addEventListener('change',function(e){var f=e.target.files&&e.target.files[0];if(!f)return;if(imageUrl)URL.revokeObjectURL(imageUrl);imageUrl=URL.createObjectURL(f);video.poster=imageUrl;status('Gambar dipilih sebagai poster/rujukan visual.');});
video.addEventListener('loadedmetadata',function(){ $('duration').textContent=fmt(video.duration);$('trimEnd').value=video.duration.toFixed(1);$('seek').max=video.duration||100;});
video.addEventListener('timeupdate',function(){$('currentTime').textContent=fmt(video.currentTime);$('seek').value=video.currentTime;$('seek').max=video.duration||100;var a=Number($('subtitleStart').value)||0,b=Number($('subtitleEnd').value)||0,txt=$('subtitleText').value.trim();$('previewSubtitle').textContent=txt&&video.currentTime>=a&&video.currentTime<=b?txt:'';});
$('seek').addEventListener('input',function(){video.currentTime=Number(this.value);});
$('playBtn').addEventListener('click',function(){if(video.paused){video.play().catch(function(){status('Browser tidak dapat memutar video ini.');});this.textContent='Ⅱ Jeda';}else{video.pause();this.textContent='▶ Putar';}});
video.addEventListener('pause',function(){$('playBtn').textContent='▶ Putar';});video.addEventListener('play',function(){$('playBtn').textContent='Ⅱ Jeda';});
$('headline').addEventListener('input',function(){$('previewTitle').textContent=this.value||'Judul berita tampil di sini';});
$('category').addEventListener('input',function(){$('previewCategory').textContent=this.value||'MEDIA WEB INDONESIA';});
$('aspect').addEventListener('change',function(){var map={'9:16':'9 / 16','4:5':'4 / 5','1:1':'1 / 1','16:9':'16 / 9'};$('canvasWrap').style.aspectRatio=map[this.value];$('canvasWrap').style.width=this.value==='16:9'?'min(100%,560px)':'min(100%,330px)';});
async function loadArticles(){
 try{var rows=await request('/rest/v1/media_articles?select=id,title,summary,category,cover_image_url,status,is_active,author_type,seller_id,published_at&status=eq.published&is_active=eq.true&author_type=eq.editorial&seller_id=is.null&order=published_at.desc&limit=100');
  articles=rows;var select=$('articleSelect');rows.forEach(function(a){var o=document.createElement('option');o.value=a.id;o.textContent=a.title;select.append(o);});status(rows.length+' artikel redaksi terbit siap dipilih.');
 }catch(e){status('Artikel tidak dapat dimuat: '+e.message);}
}
$('articleSelect').addEventListener('change',async function(){var id=this.value;if(!id)return;try{var rows=await request('/rest/v1/media_articles?select=title,summary,category&id=eq.'+encodeURIComponent(id)+'&limit=1');if(rows[0]){$('headline').value=rows[0].title||'';$('previewTitle').textContent=rows[0].title||'';$('category').value=rows[0].category||'BERITA TERKINI';$('previewCategory').textContent=$('category').value;$('caption').value=(rows[0].title+'\\n\\n'+(rows[0].summary||'')+'\\n\\nBaca selengkapnya: https://media.bisabikinweb.site/artikel/'+encodeURIComponent(id)+'/').slice(0,2200);status('Materi editorial dimuat. Impor video untuk membuat Reels.');}}catch(e){status('Gagal mengambil artikel: '+e.message);}});
$('resetBtn').addEventListener('click',function(){video.pause();video.removeAttribute('src');video.load();if(videoUrl)URL.revokeObjectURL(videoUrl);videoUrl='';$('videoFile').value='';$('exportBtn').disabled=true;$('emptyStage').classList.remove('hidden');$('canvasWrap').classList.add('hidden');$('headline').value='';$('previewTitle').textContent='Judul berita tampil di sini';lastExportBlob=null;lastExportMime='';$('queueBtn').disabled=true;status('Proyek direset.');});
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
  var mime=preferredMime();
  if(!mime)throw Error('Browser tidak menyediakan encoder MP4 atau WebM yang didukung.');
  recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:Number($('quality').value)*1000000});
  recorder.ondataavailable=function(e){if(e.data&&e.data.size)chunks.push(e.data);};
  var done=new Promise(function(resolve,reject){recorder.onerror=function(){reject(Error('Perekaman browser gagal.'));};recorder.onstop=resolve;});
  function draw(){var vw=video.videoWidth||w,vh=video.videoHeight||h,scale=Math.max(w/vw,h/vh),sw=w/scale,sh=h/scale,sx=(vw-sw)/2,sy=(vh-sh)/2;ctx.fillStyle='#10150f';ctx.fillRect(0,0,w,h);ctx.drawImage(video,sx,sy,sw,sh,0,0,w,h);
   var grad=ctx.createLinearGradient(0,h*.48,0,h);grad.addColorStop(0,'rgba(0,0,0,0)');grad.addColorStop(1,'rgba(0,0,0,.88)');ctx.fillStyle=grad;ctx.fillRect(0,0,w,h);
   var title=($('headline').value||'MEDIA WEB INDONESIA').trim(),fontSize=Math.round(w*.065),maxWidth=w*.82,words=title.split(/\s+/),lines=[],line='';
   ctx.font='900 '+fontSize+'px system-ui,sans-serif';words.forEach(function(word){var test=line?line+' '+word:word;if(ctx.measureText(test).width>maxWidth&&line){lines.push(line);line=word;}else line=test;});if(line)lines.push(line);lines=lines.slice(0,5);
   var subText=$('subtitleText').value.trim(),subStart=Number($('subtitleStart').value)||0,subEnd=Number($('subtitleEnd').value)||0;if(subText&&video.currentTime>=subStart&&video.currentTime<=subEnd){var subFont=Math.round(w*.032),subMax=w*.82;ctx.font='800 '+subFont+'px system-ui,sans-serif';var subWords=subText.split(/\s+/),subLines=[],subLine='';subWords.forEach(function(word){var test=subLine?subLine+' '+word:word;if(ctx.measureText(test).width>subMax&&subLine){subLines.push(subLine);subLine=word;}else subLine=test;});if(subLine)subLines.push(subLine);var subY=h*.66,boxH=(subLines.length*subFont*1.25)+Math.round(w*.035);ctx.fillStyle='rgba(0,0,0,.72)';ctx.fillRect(w*.07,subY-boxH+subFont*.3,w*.86,boxH);ctx.fillStyle='#fff';ctx.font='800 '+subFont+'px system-ui,sans-serif';subLines.slice(0,3).forEach(function(t,i){ctx.fillText(t,w*.10,subY+i*subFont*1.25,w*.80);});}var y=h*.76;ctx.fillStyle='#b6ff00';ctx.font='900 '+Math.round(w*.026)+'px system-ui,sans-serif';ctx.fillText(($('category').value||'BERITA TERKINI').toUpperCase().slice(0,38),w*.09,y);
   ctx.fillStyle='#fff';ctx.font='900 '+fontSize+'px system-ui,sans-serif';lines.forEach(function(t){y+=fontSize*1.12;ctx.fillText(t,w*.09,y,maxWidth);});
   y+=fontSize*1.45;ctx.fillStyle='#b6ff00';ctx.fillRect(w*.09,y,w*.82,Math.max(4,w*.006));ctx.fillStyle='#fff';ctx.font='800 '+Math.round(w*.022)+'px system-ui,sans-serif';ctx.fillText('MEDIA WEB INDONESIA',w*.09,y+Math.round(w*.045));
   if(video.currentTime<end&&!video.paused)raf=requestAnimationFrame(draw);
  }
  video.pause();if(Math.abs(video.currentTime-start)>.05)await new Promise(function(resolve){video.addEventListener('seeked',resolve,{once:true});video.currentTime=start;});recorder.start(250);await video.play();draw();status('Mengekspor video… jangan tutup tab sampai selesai.');
  await new Promise(function(resolve){var timer=setInterval(function(){if(video.currentTime>=end){clearInterval(timer);video.pause();if(recorder.state!=='inactive')recorder.stop();}},80);recorder.addEventListener('stop',function(){clearInterval(timer);resolve();},{once:true});});
  await done;var blob=new Blob(chunks,{type:mime}),isMp4=mime.indexOf('mp4')!==-1,ext=isMp4?'mp4':'webm';lastExportBlob=blob;lastExportMime=isMp4?'video/mp4':'video/webm';lastExportName='media-web-'+Date.now()+'.'+ext;var url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=lastExportName;a.click();setTimeout(function(){URL.revokeObjectURL(url);},60000);$('queueBtn').disabled=!isMp4;$('exportBtn').textContent=isMp4?'Ekspor MP4':'Ekspor WebM (unduh saja)';status(isMp4?'Ekspor MP4 selesai. Video siap disimpan ke antrean Reels.':'Ekspor WebM selesai. Browser ini tidak mendukung MP4; file hanya dapat diunduh dan tidak bisa dipublikasikan sebagai Reels.');
 }catch(e){if(recorder&&recorder.state!=='inactive')recorder.stop();status('Ekspor gagal: '+e.message);}
 finally{if(raf)cancelAnimationFrame(raf);stream.getTracks().forEach(function(t){t.stop();});if(sourceStream)sourceStream.getTracks().forEach(function(t){t.stop();});recording=false;$('exportBtn').disabled=false;btn.textContent=old;}
}
async function queueReel(){
 if(!lastExportBlob||lastExportMime!=='video/mp4'){status('Ekspor MP4 terlebih dahulu. WebM tidak diterima Instagram Reels.');return;}
 var articleId=$('articleSelect').value;if(!articleId){status('Pilih artikel editorial terlebih dahulu.');return;}
 var start=Math.max(0,Number($('trimStart').value)||0),end=Math.min(video.duration,Number($('trimEnd').value)||video.duration),duration=end-start;
 if(duration<3||duration>900){status('Durasi Reels harus 3 detik sampai 15 menit.');return;}
 if($('aspect').value!=='9:16'){status('Pilih format 9:16 untuk Reels.');return;}
 if(lastExportBlob.size>45*1024*1024){status('File melebihi batas internal 45 MB. Turunkan bitrate atau pendekkan durasi.');return;}
 var btn=$('queueBtn');btn.disabled=true;var old=btn.textContent;btn.textContent='Mengunggah…';
 try{
  var signed=await edgeCall('video-upload-url','POST',{article_id:articleId,file_size:lastExportBlob.size,mime_type:lastExportMime});
  var upload=await fetch(signed.upload_url,{method:'PUT',headers:{'Content-Type':lastExportMime},body:lastExportBlob});
  if(!upload.ok)throw Error('Upload video ke Supabase gagal (HTTP '+upload.status+').');
  var queued=await edgeCall('video-queue','POST',{article_id:articleId,video_url:signed.public_url,storage_path:signed.path,caption:$('caption').value.trim(),hashtags:$('hashtags').value.trim(),share_to_feed:$('shareToFeed').checked});
  status('Video berhasil disimpan dan masuk antrean Reels. Tekan Siapkan di Instagram untuk membuat container.');
  await refreshVideoQueue();
 }catch(e){status('Gagal menyimpan Reels: '+e.message);}
 finally{btn.disabled=!lastExportBlob||lastExportMime!=='video/mp4';btn.textContent=old;}
}
function queueStatusName(v){return ({queued:'Antrean',processing:'Diproses Meta',ready:'Siap terbit',publishing:'Sedang diterbitkan',published:'Terbit',failed:'Gagal',needs_review:'Perlu ditinjau'})[v]||v;}
async function refreshVideoQueue(){
 try{
  var data=await edgeCall('video-list','GET'),root=$('videoQueueRows');root.replaceChildren();
  if(!data.items||!data.items.length){var empty=document.createElement('p');empty.className='note';empty.textContent='Belum ada video Reels di antrean.';root.append(empty);$('videoQueueStatus').textContent='';return;}
  data.items.forEach(function(item){
   var card=document.createElement('div');card.style.cssText='display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:12px;border:1px solid var(--line);border-radius:9px;background:#121810';
   var info=document.createElement('div');info.style.cssText='min-width:180px;flex:1';
   var title=document.createElement('strong');title.style.cssText='display:block;font-size:12px';title.textContent=item.article_title||item.article_id;
   var meta=document.createElement('span');meta.style.cssText='display:block;color:var(--muted);font-size:11px;margin-top:5px';meta.textContent=queueStatusName(item.status)+(item.error_message?' · '+item.error_message:'');
   info.append(title,meta);card.append(info);
   var actions=document.createElement('div');actions.style.cssText='display:flex;gap:7px;flex-wrap:wrap';
   function actionButton(label,fn,primary){var b=document.createElement('button');b.type='button';b.className='btn'+(primary?' primary':'');b.textContent=label;b.addEventListener('click',async function(){b.disabled=true;try{await fn();await refreshVideoQueue();}catch(e){$('videoQueueStatus').textContent=e.message;}finally{b.disabled=false;}});actions.append(b);}
   if(item.status==='queued'||item.status==='failed')actionButton('Siapkan di Instagram',async function(){await edgeCall('video-prepare','POST',{id:item.id});},true);
   if(item.status==='processing')actionButton('Periksa status',async function(){var result=await edgeCall('video-status','POST',{id:item.id});$('videoQueueStatus').textContent='Status container: '+(result.container_status||queueStatusName(result.item&&result.item.status));});
   if(item.status==='ready')actionButton('Terbitkan Reels',async function(){if(!confirm('Terbitkan video ini ke Instagram sekarang?'))return;await edgeCall('video-publish','POST',{id:item.id});},true);
   if(item.status==='published'&&item.instagram_permalink){var link=document.createElement('a');link.href=item.instagram_permalink;link.target='_blank';link.rel='noopener';link.textContent='Lihat Instagram ↗';link.style.color='var(--lime)';link.style.fontSize='12px';actions.append(link);}
   if(item.status==='publishing'){var wait=document.createElement('span');wait.className='note';wait.textContent='Menunggu hasil publikasi…';actions.append(wait);}
   card.append(actions);root.append(card);
  });
 }catch(e){$('videoQueueStatus').textContent='Antrean belum dapat dimuat: '+e.message;}
}
$('queueBtn').addEventListener('click',queueReel);
$('queueRefreshBtn').addEventListener('click',refreshVideoQueue);
$('subtitleText').addEventListener('input',function(){$('previewSubtitle').textContent=this.value;});
$('subtitleStart').addEventListener('change',function(){video.dispatchEvent(new Event('timeupdate'));});
$('subtitleEnd').addEventListener('change',function(){video.dispatchEvent(new Event('timeupdate'));});
$('exportBtn').addEventListener('click',exportVideo);
window.addEventListener('beforeunload',function(){if(videoUrl)URL.revokeObjectURL(videoUrl);if(imageUrl)URL.revokeObjectURL(imageUrl);});
gate();
})();