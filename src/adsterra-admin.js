(function () {
  'use strict';
  const cfg = window.MEDIA_SUPABASE_CONFIG || {};
  const STORE = 'bbweb-media-admin-session-v1';
  const $ = (id) => document.getElementById(id);
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  const money = (value) => '$' + Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  const number = (value) => Number(value || 0).toLocaleString('id-ID', { maximumFractionDigits: 2 });
  let rows = [];

  const nav = document.createElement('button');
  nav.type = 'button';
  nav.className = 'nav-item';
  nav.dataset.panel = 'adsterra';
  nav.innerHTML = '<span class="nav-icon">＄</span> Laporan Adsterra';
  document.querySelector('.nav-list')?.append(nav);

  const section = document.createElement('section');
  section.dataset.view = 'adsterra';
  section.hidden = true;
  section.innerHTML = `
    <div class="heading">
      <div><span class="eyebrow">MONETIZATION ANALYTICS</span><h1>Laporan Adsterra<span style="color:#75ac31">.</span></h1>
      <p class="hint">Data langsung dari Adsterra Publisher API. Pendapatan ditampilkan dalam USD sesuai respons penyedia.</p></div>
      <button class="button" type="button" id="adsterraReload">↻ Perbarui laporan</button>
    </div>
    <div class="panel">
      <div class="toolbar">
        <div class="filters" style="width:100%">
          <label class="field">Dari <input class="input" id="adsterraStart" type="date"></label>
          <label class="field">Sampai <input class="input" id="adsterraFinish" type="date"></label>
          <label class="field">Kelompokkan
            <select class="input" id="adsterraGroup"><option value="date">Tanggal</option><option value="domain">Domain</option><option value="placement">Placement iklan</option><option value="country">Negara / GEO</option><option value="placement_sub_id">Sub ID</option></select>
          </label>
          <label class="field">Domain ID (opsional)<input class="input" id="adsterraDomain" inputmode="numeric" placeholder="Semua domain"></label>
          <button class="button primary" type="button" id="adsterraRun">Tampilkan</button>
        </div>
      </div>
      <p class="help" id="adsterraStatus" role="status" aria-live="polite">Pilih periode lalu tampilkan laporan.</p>
    </div>
    <div class="cards">
      <div class="metric highlight"><span class="metric-label">Pendapatan</span><strong id="adsterraRevenue">$0.00</strong><small>Total revenue</small></div>
      <div class="metric"><span class="metric-label">Impresi</span><strong id="adsterraImpressions">0</strong><small>Ad impressions</small></div>
      <div class="metric"><span class="metric-label">Klik</span><strong id="adsterraClicks">0</strong><small>Ad clicks</small></div>
      <div class="metric"><span class="metric-label">CTR</span><strong id="adsterraCtr">0%</strong><small>Click-through rate</small></div>
    </div>
    <div class="panel">
      <div class="panel-title"><div><h2>Rincian performa</h2><p>Statistik sesuai periode dan pengelompokan yang dipilih.</p></div><span class="pill" id="adsterraRowsCount">0 baris</span></div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Dimensi</th><th>Impresi</th><th>Klik</th><th>CTR</th><th>CPM</th><th>Pendapatan</th></tr></thead><tbody id="adsterraRows"><tr><td colspan="6" class="empty">Belum ada laporan yang dimuat.</td></tr></tbody></table></div>
    </div>`;
  document.querySelector('.main')?.append(section);

  function showPanel() {
    document.querySelectorAll('[data-view]').forEach(el => { el.hidden = el.dataset.view !== 'adsterra'; });
    document.querySelectorAll('.nav-item').forEach(el => el.classList.toggle('active', el.dataset.panel === 'adsterra'));
    const crumb = $('breadcrumb');
    if (crumb) crumb.textContent = 'Laporan Adsterra';
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  nav.addEventListener('click', showPanel);

  async function getSession() {
    let session;
    try { session = JSON.parse(sessionStorage.getItem(STORE) || 'null'); } catch { session = null; }
    if (!session?.access_token) throw new Error('Sesi admin tidak ditemukan. Login kembali.');
    if (session.expires_at && Date.now() / 1000 > session.expires_at - 60) {
      if (!session.refresh_token) throw new Error('Sesi admin kedaluwarsa. Login kembali.');
      const response = await fetch(cfg.url + '/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        headers: { apikey: cfg.publishableKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: session.refresh_token })
      });
      const next = await response.json();
      if (!response.ok) throw new Error(next.msg || next.message || 'Gagal memperbarui sesi admin.');
      sessionStorage.setItem(STORE, JSON.stringify(next));
      session = next;
    }
    return session;
  }

  function extractRows(payload) {
    if (Array.isArray(payload)) return payload;
    if (!payload || typeof payload !== 'object') return [];
    for (const key of ['items', 'data', 'stats', 'results', 'rows']) {
      if (Array.isArray(payload[key])) return payload[key];
    }
    return [];
  }
  function metric(row, keys) {
    for (const key of keys) if (row && row[key] !== undefined && row[key] !== null) return Number(String(row[key]).replace(/,/g, '')) || 0;
    return 0;
  }
  function render() {
    const sum = (keys) => rows.reduce((total, row) => total + metric(row, keys), 0);
    const impressions = sum(['impressions', 'impression', 'views']);
    const clicks = sum(['clicks', 'click']);
    const revenue = sum(['revenue', 'earnings', 'income']);
    const ctr = impressions ? clicks / impressions * 100 : sum(['ctr']);
    $('adsterraRevenue').textContent = money(revenue);
    $('adsterraImpressions').textContent = number(impressions);
    $('adsterraClicks').textContent = number(clicks);
    $('adsterraCtr').textContent = number(ctr) + '%';
    $('adsterraRowsCount').textContent = rows.length + ' baris';
    const body = $('adsterraRows');
    body.replaceChildren();
    if (!rows.length) {
      const tr = document.createElement('tr'), td = document.createElement('td');
      td.colSpan = 6; td.className = 'empty'; td.textContent = 'Tidak ada data untuk periode ini.';
      tr.append(td); body.append(tr); return;
    }
    rows.forEach(row => {
      const tr = document.createElement('tr');
      const dimension = row.date || row.domain || row.domain_name || row.placement || row.placement_name || row.country || row.placement_sub_id || row.name || 'Total';
      const values = [
        String(dimension),
        number(metric(row, ['impressions', 'impression'])),
        number(metric(row, ['clicks', 'click'])),
        number(metric(row, ['ctr'])).toString() + '%',
        money(metric(row, ['cpm'])),
        money(metric(row, ['revenue', 'earnings', 'income']))
      ];
      values.forEach(value => { const td = document.createElement('td'); td.textContent = value; tr.append(td); });
      body.append(tr);
    });
  }

  async function load() {
    const start = $('adsterraStart').value, finish = $('adsterraFinish').value;
    if (!start || !finish || start > finish) {
      $('adsterraStatus').textContent = 'Periksa tanggal laporan terlebih dahulu.';
      return;
    }
    const button = $('adsterraRun');
    button.disabled = true;
    $('adsterraStatus').textContent = 'Mengambil laporan dari Adsterra…';
    try {
      const session = await getSession();
      const response = await fetch(cfg.url + '/functions/v1/adsterra-report', {
        method: 'POST',
        headers: { apikey: cfg.publishableKey, Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          start_date: start,
          finish_date: finish,
          group_by: $('adsterraGroup').value,
          domain: $('adsterraDomain').value.trim() || undefined
        })
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || result.message || 'Adsterra API gagal (HTTP ' + response.status + ').');
      rows = extractRows(result.data);
      render();
      $('adsterraStatus').textContent = 'Berhasil diperbarui · ' + start + ' sampai ' + finish + ' · ' + new Date(result.fetched_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });
    } catch (error) {
      rows = [];
      render();
      $('adsterraStatus').textContent = 'Gagal mengambil laporan: ' + error.message;
    } finally { button.disabled = false; }
  }

  $('adsterraStart').value = today();
  $('adsterraFinish').value = today();
  $('adsterraRun').addEventListener('click', load);
  $('adsterraReload').addEventListener('click', load);
})();