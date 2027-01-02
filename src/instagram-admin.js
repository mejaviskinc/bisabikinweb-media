(function(){
'use strict';
var cfg=window.MEDIA_SUPABASE_CONFIG||{};
var base=(cfg.url||'').replace(/\/$/,'');
var endpoint=base+'/functions/v1/media-instagram';
var sessionKey='bbweb-media-admin-session-v1';
var articles=[];
var selected=null;
var latestSlides=[];
var $=function(id){return document.getElementById(id);};
function session(){try{return JSON.parse(sessionStorage.getItem(sessionKey)||'null');}catch(e){return null;}}
function say(message,error){var el=$('igGenerateStatus');if(el){el.textContent=message||'';el.style.color=error?'#b64036':'#557c2b';}}
function authHeaders(){var s=session();if(!s||!s.access_token)throw Error('Sesi admin tidak ditemukan. Silakan login ulang.');return {apikey:cfg.publishableKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'};}
async function call(action,method,body){var response=await fetch(endpoint+'?action='+encodeURIComponent(action),{method:method||'GET',headers:authHeaders(),body:body===undefined?undefined:JSON.stringify(body)});var raw=await response.text(),data;try{data=raw?JSON.parse(raw):{};}catch(e){data={error:raw};}if(!response.ok)throw Error(data.error||data.message||'Permintaan Instagram gagal (HTTP '+response.status+').');return data;}
function escUrl(value){try{var u=new URL(String(value||''));return u.protocol==='https:'?u.href:'';}catch(e){return '';}}
function paragraphs(value){if(Array.isArray(value))return value.map(function(v){return typeof v==='string'?v:(v&&v.text)||'';}).filter(Boolean);if(typeof value==='string')return value.split(/\n\s*\n/).filter(Boolean);return [];}
function articleUrl(a){return 'https://media.bisabikinweb.site/artikel/'+encodeURIComponent(a.id)+'/';}
function fillCaption(a){var url=articleUrl(a);$('igCaption').value=(a.title+'\n\n'+(a.summary||'').trim()+'\n\nBaca selengkapnya: '+url).slice(0,2200);}
async function loadArticles(){var response=await fetch(base+'/rest/v1/media_articles?select=id,title,category,summary,body,cover_image_url,image_source_url,image_credit,image_license,image_caption,image_alt,published_at,status,is_active,author_type,seller_id&status=eq.published&is_active=eq.true&author_type=eq.editorial&seller_id=is.null&order=published_at.desc&limit=200',{headers:{apikey:cfg.publishableKey,Authorization:'Bearer '+(session()||{}).access_token,Accept:'application/json'}});if(!response.ok)throw Error('Gagal memuat artikel terbit (HTTP '+response.status+').');articles=await response.json();var select=$('igArticleSelect'),old=select.value;select.replaceChildren();var first=document.createElement('option');first.value='';first.textContent='Pilih artikel terbit...';select.append(first);articles.forEach(function(a){var o=document.createElement('option');o.value=a.id;o.textContent=a.title;select.append(o);});if(articles.some(function(a){return a.id===old;}))select.value=old;selected=articles.find(function(a){return a.id===select.value;})||null;if(selected)fillCaption(selected);}
function wrap(ctx,text,max){var words=String(text||'').split(/\s+/),lines=[],line='';words.forEach(function(word){var test=line?line+' '+word:word;if(ctx.measureText(test).width>max&&line){lines.push(line);line=word;}else line=test;});if(line)lines.push(line);return lines;}
function loadDocumentaryPhoto(url){return new Promise(function(resolve,reject){var image=new Image();image.crossOrigin='anonymous';image.onload=function(){resolve(image);};image.onerror=function(){reject(Error('Foto dokumentasi tidak dapat dimuat atau server foto tidak mengizinkan akses CORS. Gunakan foto berlisensi yang diunggah ke galeri Media Web.'));};image.src=url;});}
async function drawSlide(index,item,a,total,photo){
 var c=document.createElement('canvas');c.width=1080;c.height=1350;var x=c.getContext('2d');
 if(!photo)throw Error('Foto editorial asli wajib tersedia untuk carousel.');
 x.fillStyle='#050505';x.fillRect(0,0,1080,1350);
 var imageH=805,scale=Math.max(1080/photo.width,imageH/photo.height),w=photo.width*scale,h=photo.height*scale;
 var shift=[0,.08,-.07,.13,-.11][index]||0;
 x.save();x.beginPath();x.rect(0,0,1080,imageH);x.clip();x.drawImage(photo,(1080-w)/2+shift*1080,(imageH-h)/2,w,h);x.restore();
 var fade=x.createLinearGradient(0,600,0,820);fade.addColorStop(0,'rgba(0,0,0,0)');fade.addColorStop(1,'rgba(0,0,0,.94)');x.fillStyle=fade;x.fillRect(0,560,1080,260);
 x.fillStyle='#b6ff00';x.beginPath();x.roundRect(66,790,340,54,16);x.fill();
 x.fillStyle='#050505';x.font='800 27px Arial';x.fillText(String(a.category||'BERITA').toUpperCase().slice(0,30),84,826);
 x.fillStyle='#b6ff00';x.fillRect(66,874,7,Math.min(220,Math.max(130,wrap(x,item.title,850).length*54)));
 x.fillStyle='#fff';var titleSize=58;x.font='800 '+titleSize+'px Arial';var titleLines=wrap(x,String(item.title||a.title).toUpperCase(),900).slice(0,4),y=922;
 titleLines.forEach(function(line){x.fillText(line,94,y);y+=titleSize*1.12;});
 y=Math.max(y+8,1110);x.fillStyle='#d9d9d9';x.font='400 29px Arial';
 wrap(x,item.copy,900).slice(0,3).forEach(function(line){if(y<1230){x.fillText(line,66,y);y+=38;}});
 x.fillStyle='#fff';x.font='700 23px Arial';x.fillText('bisabikinweb.site',66,1302);
 x.fillStyle='#9a9a9a';x.fillRect(270,1276,2,34);
 var date=a.published_at?new Date(a.published_at):new Date();var dateText=date.toLocaleDateString('id-ID',{day:'2-digit',month:'long',year:'numeric'}).toUpperCase();
 x.fillStyle='#cfcfcf';x.font='400 22px Arial';x.fillText(dateText,292,1302);
 x.beginPath();x.arc(1002,1284,34,0,Math.PI*2);x.fillStyle='#242424';x.fill();
 x.strokeStyle='#fff';x.lineWidth=4;x.beginPath();x.moveTo(987,1284);x.lineTo(1015,1284);x.moveTo(1003,1272);x.lineTo(1015,1284);x.lineTo(1003,1296);x.stroke();
 return c;
}
async function makeCarousel(a){
 var photoUrl=escUrl(a.cover_image_url);if(!photoUrl)throw Error('Artikel ini belum memiliki foto cover HTTPS. Lengkapi foto editorial sebelum membuat carousel.');
 if(!a.image_credit||!a.image_license||!a.image_source_url)throw Error('Metadata hak foto belum lengkap (kredit, lisensi, dan sumber). Lengkapi di artikel Media Web sebelum posting.');
 var photo=await loadDocumentaryPhoto(photoUrl),items=slideContent(a);if(items.length!==5)throw Error('Carousel harus terdiri dari tepat 5 slide.');
 var s=session();if(!s||!s.access_token)throw Error('Sesi admin kedaluwarsa. Login ulang sebelum mengunggah slide.');
 var preview=$('igSlidePreview');if(preview)preview.replaceChildren();
 var urls=[];
 for(var i=0;i<items.length;i++){
  var canvas=await drawSlide(i,items[i],a,items.length,photo);
  if(preview){var thumb=document.createElement('img');thumb.src=canvas.toDataURL('image/jpeg',.82);thumb.alt='Pratinjau slide '+(i+1);thumb.style.cssText='width:min(100%,210px);height:auto;border-radius:10px;border:1px solid #333';preview.append(thumb);}
  var blob=await new Promise(function(resolve,reject){canvas.toBlob(function(b){b?resolve(b):reject(Error('Gagal merender slide '+(i+1)+'.'));},'image/jpeg',.9);});
  var path='carousel/'+String(a.id).replace(/[^a-zA-Z0-9_-]/g,'_')+'/'+Date.now()+'-'+String(i+1).padStart(2,'0')+'.jpg';
  var upload=await fetch(base+'/storage/v1/object/instagram-carousel/'+path,{method:'POST',headers:{apikey:cfg.publishableKey,Authorization:'Bearer '+s.access_token,'Content-Type':'image/jpeg','x-upsert':'true'},body:blob});
  if(!upload.ok){var err=await upload.text();throw Error('Upload slide '+(i+1)+' gagal (HTTP '+upload.status+'): '+err.slice(0,180));}
  urls.push(base+'/storage/v1/object/public/instagram-carousel/'+path);
 }
 return urls;
}
function slideContent(a){var p=paragraphs(a.body),summary=(a.summary||'').trim();if(String(a.id).indexOf('danantara-dsi-tetapkan-biaya-pemantauan-ekspor')===0){return [
{title:'TARIF EKSPOR DSI MULAI BERLAKU',copy:'Mulai 1 Januari 2027, eksportir batu bara, kelapa sawit, dan ferroalloy memasuki skema layanan NADI.'},
{title:'BIAYA KONTRAK Rp2,5 JUTA',copy:'Biaya kontrak dikenakan satu kali untuk setiap kontrak penjualan yang diunggah dan lolos validasi DSI.'},
{title:'BIAYA VARIABEL 0,5%',copy:'Biaya variabel dihitung dari nilai ekspor FOB dalam PEB. Ada batas minimum Rp10.000 untuk setiap PEB.'},
{title:'BAGAIMANA ALURNYA?',copy:'Dokumen kontrak dan PEB disampaikan melalui NADI. DSI memeriksa kesesuaian data sebelum dokumen diteruskan ke CEISA Bea Cukai.'},
{title:'INDUSTRI MINTA EVALUASI',copy:'Asosiasi menyoroti potensi beban tambahan bagi eksportir dan petani. Dampak riilnya perlu dipantau setelah kebijakan berjalan.'}
];}return [
{title:a.title,copy:summary||'Informasi terbaru dari Media Web Indonesia.'},
{title:'Ringkasan Berita',copy:summary||p[0]||a.title},
{title:'Informasi Utama',copy:p[0]||summary||a.title},
{title:'Konteks Berita',copy:p[1]||p[0]||summary||a.title},
{title:'Baca Selengkapnya',copy:'Ikuti perkembangan dan baca laporan lengkapnya di Media Web Indonesia. Sumber dan detail tersedia pada artikel asli.'}
];}
function statusLabel(s){var labels={draft:'Draft',queued:'Dalam antrean',publishing:'Sedang diproses',published:'Terbit',failed:'Gagal',needs_review:'Perlu ditinjau'};return labels[s]||s;}
async function refreshStatus(){try{var s=await call('status','GET');$('igConnectionText').textContent=s.connected?'Terhubung melalui Instagram Login ke @'+s.username:'Belum ada akun Instagram yang terhubung melalui Instagram Login.';$('igConnectionBadge').textContent=s.connected?'Terhubung':'Belum terhubung';$('igDisconnectBtn').hidden=!s.connected;$('igConnectBtn').textContent=s.connected?'Hubungkan ulang via Instagram':'Hubungkan Instagram';}catch(e){$('igConnectionText').textContent=e.message;$('igConnectionBadge').textContent='Perlu pemeriksaan';}}
async function refreshQueue(){try{var data=await call('list','GET'),body=$('igQueueRows');body.replaceChildren();if(!data.items||!data.items.length){var empty=document.createElement('tr'),cell=document.createElement('td');cell.colSpan=4;cell.className='empty';cell.textContent='Belum ada konten distribusi.';empty.append(cell);body.append(empty);return;}data.items.forEach(function(item){var tr=document.createElement('tr'),a=document.createElement('td'),st=document.createElement('td'),time=document.createElement('td'),act=document.createElement('td');a.textContent=item.article_title||item.article_id;st.textContent=statusLabel(item.status);time.textContent=item.published_at?new Date(item.published_at).toLocaleString('id-ID'):(item.updated_at?new Date(item.updated_at).toLocaleString('id-ID'):'—');if(item.instagram_permalink){var link=document.createElement('a');link.href=item.instagram_permalink;link.target='_blank';link.rel='noopener';link.textContent='Lihat Instagram ↗';link.className='button small';act.append(link);}else if(item.status==='queued'||item.status==='failed'){var btn=document.createElement('button');btn.type='button';btn.className='button primary small';btn.textContent=item.status==='failed'?'Coba lagi':'Terbitkan';btn.addEventListener('click',async function(){if(!confirm('Terbitkan carousel untuk artikel ini ke Instagram?'))return;btn.disabled=true;try{var result=await call('publish','POST',{id:item.id});say('Berhasil diterbitkan: '+(result.permalink||'Instagram media ID '+result.media_id));await refreshQueue();}catch(e){say(e.message,true);await refreshQueue();}finally{btn.disabled=false;}});act.append(btn);}else if(item.status==='needs_review'){act.textContent=item.error_message||'Artikel berubah. Buat ulang carousel setelah ditinjau.';}else act.textContent=item.error_message||'—';tr.append(a,st,time,act);body.append(tr);});}catch(e){say(e.message,true);}}
async function connect(){var btn=$('igConnectBtn');if(btn&&btn.disabled)return;var authWindow=null;try{authWindow=window.open('about:blank','_blank');}catch(e){}if(btn){btn.disabled=true;btn.setAttribute('aria-busy','true');}say('Meminta tautan Instagram Login ke server...');try{var result=await call('start','GET');var target=escUrl(result&&result.url);var host='';try{host=new URL(target).hostname.toLowerCase();}catch(e){}var mode=String(result&&result.auth_mode||'');var allowedInstagram=host==='instagram.com'||host.endsWith('.instagram.com');var allowedUnified=mode==='instagram_unified'&&(host==='facebook.com'||host.endsWith('.facebook.com'));if(!target||!(allowedInstagram||allowedUnified))throw Error((result&&result.error)||'Server tidak mengembalikan URL OAuth Meta yang valid.');say('Tautan OAuth siap. Membuka halaman otorisasi Meta...');if(authWindow&&!authWindow.closed){authWindow.location.replace(target);}else{window.location.assign(target);}}catch(e){if(authWindow&&!authWindow.closed)authWindow.close();say('Gagal membuka Instagram Login: '+(e&&e.message?e.message:'Kesalahan tidak diketahui')+'. Periksa pesan ini; jangan ubah App Secret jika nilainya sudah benar.',true);if(btn){btn.disabled=false;btn.removeAttribute('aria-busy');}}}
window.__mediaInstagramConnect=connect;
async function generate(){if(!selected){say('Pilih artikel terlebih dahulu.',true);return;}var btn=$('igGenerateBtn');btn.disabled=true;try{say('Menyiapkan carousel...');var urls=await makeCarousel(selected);var result=await call('queue','POST',{article_id:selected.id,caption:$('igCaption').value.trim(),hashtags:$('igHashtags').value.trim(),slide_urls:urls,reviewed:true});say('Carousel berhasil dibuat dan masuk antrean. Tinjau lalu tekan Terbitkan.');await refreshQueue();}catch(e){say(e.message,true);}finally{btn.disabled=false;}}
function init(){if(!$('igConnectBtn'))return;var params=new URLSearchParams(location.search);if(params.has('instagram_connected')){say('Instagram berhasil terhubung: '+params.get('instagram_connected'));history.replaceState({},'',location.pathname);}if(params.has('instagram_error')){say('Koneksi Instagram gagal: '+params.get('instagram_error'),true);history.replaceState({},'',location.pathname);} $('igConnectBtn').addEventListener('click',function(e){e.preventDefault();e.stopPropagation();connect();});$('igRefreshBtn').addEventListener('click',function(){refreshStatus();refreshQueue();});$('igQueueRefreshBtn').addEventListener('click',refreshQueue);$('igDisconnectBtn').addEventListener('click',async function(){if(!confirm('Putuskan koneksi Instagram dari Media Web?'))return;try{await call('disconnect','POST',{});await refreshStatus();say('Koneksi Instagram diputuskan.');}catch(e){say(e.message,true);}});$('igArticleSelect').addEventListener('change',function(){selected=articles.find(function(a){return a.id===$('igArticleSelect').value;})||null;if(selected){fillCaption(selected);$('igSlidePreview').replaceChildren();var note=document.createElement('p');note.className='empty';note.textContent='Tekan Buat 5 Slide untuk menyiapkan pratinjau.';$('igSlidePreview').append(note);}});$('igGenerateBtn').addEventListener('click',generate);document.addEventListener('click',function(e){var target=e.target.closest('[data-panel="instagram"]');if(target){refreshStatus();refreshQueue();if(!articles.length)loadArticles().catch(function(err){say(err.message,true);});}});refreshStatus();refreshQueue();loadArticles().catch(function(e){say(e.message,true);});}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();