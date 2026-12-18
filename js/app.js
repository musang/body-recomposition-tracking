/* Tampilan dan penyimpanan. Semua data hanya di localStorage browser ini. */
(function () {
  'use strict';
  const L = window.Logic;
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const main = $('#main');

  // ---------- Penyimpanan ----------
  const KEY = 'catatan-kebugaran.v1';
  const STASH_KEY = KEY + '.stash';
  const CORRUPT_KEY = KEY + '.corrupt';
  let storageOk = true;
  let notice = null; // pesan sekali tampil di bagian atas

  function emptyState() {
    return { version: 1, settings: { ...L.DEFAULT_SETTINGS }, weighins: [], daily: [], plan: [], logs: [], sample: false, lastExport: null };
  }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { storageOk = false; return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { storageOk = false; return false; } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { storageOk = false; } }

  function shapeOk(s) {
    return s && typeof s === 'object' && Array.isArray(s.weighins) && Array.isArray(s.daily) && Array.isArray(s.plan) && Array.isArray(s.logs);
  }
  function load() {
    const raw = lsGet(KEY);
    if (!raw) return emptyState();
    try {
      const s = JSON.parse(raw);
      if (!shapeOk(s)) throw new Error('bentuk data salah');
      return { ...emptyState(), ...s, settings: { ...L.DEFAULT_SETTINGS, ...(s.settings || {}) } };
    } catch (e) {
      lsSet(CORRUPT_KEY, raw); // simpan salinan agar tidak hilang
      notice = 'Data di browser ini rusak dan tidak bisa dibaca, jadi aplikasi dimulai dari kosong. Salinan data rusak disimpan terpisah di browser.';
      return emptyState();
    }
  }
  let state = load();
  function persist() { if (!lsSet(KEY, JSON.stringify(state))) renderBanners(); }

  const isEmpty = () => !(state.weighins.length || state.daily.length || state.plan.length || state.logs.length);

  // ---------- Util tampilan ----------
  let toastTimer;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
  }

  function confirmDialog({ title, html, buttons }) {
    return new Promise((resolve) => {
      const dlg = $('#dlg');
      dlg.innerHTML = `<h2>${esc(title)}</h2><div>${html}</div><div class="actions">${buttons.map((b, i) =>
        `<button type="button" class="btn ${b.kind || ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div>`;
      const done = (v) => { dlg.close(); resolve(v); };
      dlg.onclick = (e) => { const b = e.target.closest('button[data-i]'); if (b) done(buttons[+b.dataset.i].value); };
      dlg.oncancel = (e) => { e.preventDefault(); done(buttons[buttons.length - 1].value); };
      dlg.showModal();
    });
  }
  const CANCEL = { label: 'Batal', value: false };

  function showErrors(form, errors) {
    let firstEl = null;
    form.querySelectorAll('[data-field]').forEach((wrap) => {
      const name = wrap.dataset.field;
      const input = wrap.querySelector('input,select');
      const errEl = wrap.querySelector('.err');
      const msg = errors[name] || '';
      errEl.textContent = msg;
      if (input) { if (msg) { input.setAttribute('aria-invalid', 'true'); if (!firstEl) firstEl = input; } else input.removeAttribute('aria-invalid'); }
    });
    const fe = form.querySelector('.form-err');
    if (fe) fe.textContent = errors._form || '';
    if (errors._form && !firstEl) firstEl = form.querySelector('input');
    if (firstEl) firstEl.focus();
  }

  function fieldHTML(o) {
    const id = o.id;
    const unit = o.unit ? ` <span class="unit">(${esc(o.unit)})</span>` : '';
    let input;
    if (o.type === 'date') input = `<input id="${id}" name="${o.name}" type="date" value="${esc(o.value || '')}" max="${esc(L.todayISO())}" aria-describedby="${id}-err">`;
    else if (o.type === 'select') input = `<select id="${id}" name="${o.name}" aria-describedby="${id}-err">${o.options.map((op) => `<option value="${esc(op[0])}"${String(op[0]) === String(o.value) ? ' selected' : ''}>${esc(op[1])}</option>`).join('')}</select>`;
    else input = `<input id="${id}" name="${o.name}" type="text" inputmode="${o.inputmode || 'decimal'}" autocomplete="off" value="${esc(o.value == null ? '' : o.value)}"${o.example ? ` placeholder="mis. ${esc(o.example)}"` : ''} aria-describedby="${id}-err">`;
    return `<div class="field" data-field="${o.name}"><label for="${id}">${esc(o.label)}${unit}</label>${input}<p class="err" id="${id}-err" role="alert"></p></div>`;
  }

  // Di HP hanya MOBILE_ROWS catatan terbaru yang tampil; sisanya lewat tombol "Lihat semua".
  const MOBILE_ROWS = 7;
  const showAllHTML = (n) => (n > MOBILE_ROWS ? `<button type="button" class="btn small showall">Lihat semua (${n})</button>` : '');
  function wireShowAll() {
    const btn = main.querySelector('.showall'); if (!btn) return;
    const wrap = main.querySelector('.table-wrap.collapsed, .table-wrap.expanded');
    const n = btn.textContent.match(/\d+/)[0];
    btn.onclick = () => {
      const open = wrap.classList.toggle('expanded'); wrap.classList.toggle('collapsed', !open);
      btn.textContent = open ? 'Tampilkan 7 terbaru saja' : `Lihat semua (${n})`;
    };
  }

  const num = (n, d) => L.fmtNum(n, d);
  const auto = (n, d) => L.fmtAuto(n, d == null ? 1 : d);

  // ---------- Banner ----------
  function renderBanners() {
    const el = $('#banners'); let h = '';
    if (!storageOk) h += `<div class="banner warn" role="alert"><span><strong>Penyimpanan browser tidak tersedia</strong> (mungkin mode privat). Data akan hilang saat halaman ditutup. Unduh cadangan di menu Data secara berkala.</span></div>`;
    if (notice) h += `<div class="banner warn" role="alert"><span>${esc(notice)}</span><button class="btn small" data-act="dismiss-notice">Tutup</button></div>`;
    if (state.sample) h += `<div class="banner sample"><span><strong>Ini data contoh.</strong> Perubahan yang Anda buat di sini ikut terhapus saat data contoh dihapus.${lsGet(STASH_KEY) ? ' Data asli Anda aman dan akan dikembalikan.' : ''}</span><button class="btn small" data-act="remove-sample">Hapus data contoh</button></div>`;
    el.innerHTML = h;
  }
  $('#banners').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'dismiss-notice') { notice = null; renderBanners(); }
    if (b.dataset.act === 'remove-sample') removeSample();
  });

  // ---------- Data contoh ----------
  async function loadSample() {
    if (!isEmpty() && !state.sample) {
      const choice = await confirmDialog({
        title: 'Ganti dengan data contoh?',
        html: '<p>Anda sudah punya catatan di browser ini. Data contoh akan <strong>menggantikan tampilan data Anda sementara</strong>. Data asli disimpan dan dikembalikan saat Anda menekan "Hapus data contoh".</p><p>Disarankan unduh cadangan dulu.</p>',
        buttons: [{ label: 'Unduh cadangan, lalu lanjut', value: 'backup', kind: 'primary' }, { label: 'Lanjut tanpa cadangan', value: 'go' }, CANCEL],
      });
      if (!choice) return;
      if (choice === 'backup') exportData();
      lsSet(STASH_KEY, JSON.stringify(state));
    }
    const s = L.generateSample(L.todayISO());
    state = { ...emptyState(), ...s, sample: true, lastExport: state.lastExport };
    persist(); weekStart = L.weekStart(L.todayISO());
    location.hash = '#/ringkasan'; render(); toast('Data contoh dimuat.');
  }
  function removeSample() {
    let restored = false;
    const stash = lsGet(STASH_KEY);
    if (stash) { try { const s = JSON.parse(stash); if (shapeOk(s)) { state = { ...emptyState(), ...s, sample: false }; restored = true; } } catch (e) { /* abaikan */ } }
    if (!restored) state = { ...emptyState(), lastExport: state.lastExport };
    lsDel(STASH_KEY); persist(); render();
    toast(restored ? 'Data contoh dihapus. Data asli Anda dikembalikan.' : 'Data contoh dihapus.');
  }

  // ---------- Ekspor / pulihkan ----------
  function exportData() {
    const now = new Date();
    const json = JSON.stringify(L.makeBackup(state, now.toISOString()), null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `catatan-kebugaran-${L.toISO(now)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    state.lastExport = now.toISOString(); persist(); renderBanners();
    toast('Cadangan diunduh.');
    if (currentRoute() === 'data') render();
  }
  const daysSinceExport = () => (state.lastExport ? Math.floor((Date.now() - new Date(state.lastExport).getTime()) / 86400000) : null);

  async function restoreFromFile(file) {
    if (state.sample) { toast('Hapus data contoh dulu sebelum memulihkan dari file.'); return; }
    let obj;
    try { obj = JSON.parse(await file.text()); }
    catch (e) { await confirmDialog({ title: 'File tidak bisa dibaca', html: '<p>File ini bukan file cadangan yang valid (bukan JSON). Data Anda tidak berubah.</p>', buttons: [{ label: 'Tutup', value: true, kind: 'primary' }] }); return; }
    const v = L.validateBackup(obj, L.todayISO());
    if (!v.ok) {
      await confirmDialog({ title: 'Pemulihan ditolak', html: `<p>File cadangan bermasalah. <strong>Data Anda tidak berubah.</strong></p><ul>${v.errors.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>`, buttons: [{ label: 'Tutup', value: true, kind: 'primary' }] });
      return;
    }
    const c = v.counts;
    const summary = `<p>Isi file: ${c.weighins} hasil timbang, ${c.daily} catatan harian, ${c.plan} rencana latihan, ${c.logs} log latihan.</p>`;
    const choice = isEmpty()
      ? await confirmDialog({ title: 'Pulihkan data?', html: summary, buttons: [{ label: 'Pulihkan', value: 'replace', kind: 'primary' }, CANCEL] })
      : await confirmDialog({
        title: 'Pulihkan data', html: summary + '<p><strong>Gabungkan:</strong> data di file ditambahkan; pada tanggal yang sama, versi dari file dipakai.<br><strong>Ganti semuanya:</strong> data sekarang dihapus dan diganti isi file.</p>',
        buttons: [{ label: 'Gabungkan', value: 'merge', kind: 'primary' }, { label: 'Ganti semuanya', value: 'replace', kind: 'danger' }, CANCEL],
      });
    if (!choice) return;
    const incoming = v.data;
    if (choice === 'merge') {
      const m = L.mergeData(state, incoming);
      state = { ...state, ...m };
    } else {
      state = { ...emptyState(), ...incoming, lastExport: state.lastExport };
    }
    persist(); render();
    toast(choice === 'merge' ? 'Data digabungkan.' : 'Data dipulihkan.');
  }

  // ---------- Rute ----------
  const ROUTES = ['ringkasan', 'timbang', 'harian', 'latihan', 'data'];
  const currentRoute = () => { const r = (location.hash || '').replace(/^#\//, ''); return ROUTES.includes(r) ? r : 'ringkasan'; };
  let weekStart = L.weekStart(L.todayISO());

  function render() {
    const r = currentRoute();
    document.querySelectorAll('#nav a').forEach((a) => { if (a.dataset.route === r) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    renderBanners();
    ({ ringkasan: renderRingkasan, timbang: renderTimbang, harian: renderHarian, latihan: renderLatihan, data: renderData })[r]();
  }
  window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

  // ================= RINGKASAN =================
  const TIPS = { weight: 'kg', bmi: '', bodyFat: '%', muscle: 'kg', visceral: '', bodyAge: '', bodyScore: '' };

  function lineChart(points, o) {
    if (!points.length) return '<p class="muted">Belum ada data.</p>';
    const W = 320, H = 132, pl = 36, pr = 16, pt = 18, pb = 24;
    const vals = points.map((p) => p.value);
    let min = Math.min(...vals), max = Math.max(...vals);
    if (min === max) { min -= 1; max += 1; } else { const pad = (max - min) * 0.2; min -= pad; max += pad; }
    const t = (iso) => L.parseISO(iso).getTime();
    const t0 = t(points[0].date), t1 = t(points[points.length - 1].date);
    const X = (p) => (points.length === 1 || t1 === t0 ? pl + (W - pl - pr) / 2 : pl + ((t(p.date) - t0) / (t1 - t0)) * (W - pl - pr));
    const Y = (v) => pt + (1 - (v - min) / (max - min)) * (H - pt - pb);
    const ticks = [min, (min + max) / 2, max];
    const grid = ticks.map((v) => `<line class="grid-line" x1="${pl}" x2="${W - pr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text x="${pl - 5}" y="${(Y(v) + 3).toFixed(1)}" text-anchor="end">${esc(auto(v, 1))}</text>`).join('');
    const path = points.map((p, i) => `${i ? 'L' : 'M'}${X(p).toFixed(1)} ${Y(p.value).toFixed(1)}`).join(' ');
    const dots = points.map((p) => `<circle class="dot${p.date === o.selDate ? ' sel' : ''}" cx="${X(p).toFixed(1)}" cy="${Y(p.value).toFixed(1)}" r="${p.date === o.selDate ? 5 : 3.5}"><title>${esc(L.fmtDate(p.date))}: ${esc(auto(p.value, 1))} ${esc(o.unit)}</title></circle>`).join('');
    const last = points[points.length - 1];
    const lx = Math.min(Math.max(X(last), pl + 10), W - pr - 6);
    const label = `<text class="vlabel" x="${lx.toFixed(1)}" y="${(Y(last.value) - 8).toFixed(1)}" text-anchor="middle">${esc(auto(last.value, 1))}</text>`;
    const xl = points.length > 1
      ? `<text x="${pl}" y="${H - 6}" text-anchor="start">${esc(L.fmtDateShort(points[0].date))}</text><text x="${W - pr}" y="${H - 6}" text-anchor="end">${esc(L.fmtDateShort(last.date))}</text>`
      : `<text x="${(pl + (W - pl - pr) / 2)}" y="${H - 6}" text-anchor="middle">${esc(L.fmtDateShort(last.date))}</text>`;
    const aria = `Grafik ${o.label}: ${points.length} hasil timbang, dari ${auto(points[0].value, 1)} pada ${L.fmtDate(points[0].date)} menjadi ${auto(last.value, 1)} pada ${L.fmtDate(last.date)}`;
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}">${grid}<path class="line" d="${path}"/>${dots}${label}${xl}</svg>`;
  }

  function renderRingkasan() {
    const today = L.todayISO();
    if (isEmpty()) {
      main.innerHTML = `<section class="card hero"><h2>Selamat datang 👋</h2>
        <p>Pantau progres komposisi tubuh, protein, kalori, dan latihan Anda dalam satu ringkasan mingguan. Data hanya tersimpan di browser ini, tanpa login.</p>
        <ol class="steps"><li><strong>Timbang</strong>: salin angka dari struk gym.</li><li><strong>Harian</strong>: catat protein dan kalori.</li><li><strong>Latihan</strong>: buat rencana mingguan lalu centang yang selesai.</li></ol>
        <p>Cuma ingin melihat cara kerjanya?</p>
        <div class="actions" style="justify-content:center"><button class="btn primary big" id="sample-btn">Coba dengan data contoh</button></div>
        <p class="muted" style="margin-top:1rem">Atau mulai dari <a href="#/timbang">catat hasil timbang pertama</a>, atau <a href="#/data">pulihkan dari file cadangan</a>.</p></section>`;
      $('#sample-btn').onclick = loadSample; return;
    }
    const S = L.weekSummary(state, weekStart, today);
    const set = state.settings;
    const cur = S.current;
    const isThisWeek = weekStart === L.weekStart(today);
    const ds = daysSinceExport();
    let reminder = '';
    if (!state.sample && ((ds === null && (state.weighins.length + state.daily.length) >= 5) || (ds !== null && ds > 14))) {
      reminder = `<div class="banner info" style="margin:0 0 1rem"><span>${ds === null ? 'Anda belum pernah mengunduh cadangan.' : `Sudah ${ds} hari sejak cadangan terakhir.`} Unduh cadangan agar riwayat tidak hilang jika data browser terhapus.</span><button class="btn small" id="rem-export">Ekspor sekarang</button></div>`;
    }

    // status timbang
    let weighStatus = '';
    if (cur) weighStatus = S.weighedThisWeek
      ? `<span class="pill ok">Ditimbang ${esc(L.fmtDate(cur.date))}</span>`
      : `<span class="pill">Belum timbang minggu ini — memakai hasil terakhir (${esc(L.fmtDate(cur.date))})</span>`;
    else weighStatus = '<span class="pill">Belum ada hasil timbang. <a href="#/timbang">Catat sekarang</a></span>';

    // kartu protein
    const P = S.protein;
    let proteinCard;
    if (P.avg == null) proteinCard = `<h3>Protein</h3><p class="big">–</p><p class="sub">Belum ada catatan protein minggu ini.</p>`;
    else {
      const pct = P.target ? Math.min(100, Math.round((P.avg / P.target) * 100)) : 0;
      proteinCard = `<h3>Protein</h3><p class="big">${num(P.avg, 0)} g <span class="sub">rata-rata per hari</span></p>
        ${P.target ? `<div class="bar" role="img" aria-label="${pct}% dari target"><span style="width:${pct}%"></span></div><p class="sub">Target ${num(P.target, 0)} g (${auto(set.proteinFactor, 2)} g/kg × ${auto(cur.weight, 1)} kg) · ${P.pct >= 0.9 ? '<span class="tag good">✓ sudah di jalur</span>' : '<span class="tag bad">▲ perlu naik</span>'}</p>` : '<p class="sub">Catat hasil timbang untuk menghitung target.</p>'}
        <p class="sub">${P.days} hari tercatat</p>`;
    }
    // kartu kalori
    const C = S.calories;
    let calCard;
    if (!C.days) calCard = `<h3>Selisih kalori</h3><p class="big">–</p><p class="sub">Butuh hari dengan kalori masuk dan keluar sama-sama terisi.</p>`;
    else {
      const stat = { sesuai: '<span class="tag good">✓ dalam target</span>', 'terlalu-besar': '<span class="tag bad">▼ defisit terlalu besar</span>', kurang: '<span class="tag bad">▲ defisit masih kurang</span>', surplus: '<span class="tag bad">▲ surplus</span>' }[C.status];
      calCard = `<h3>Selisih kalori</h3><p class="big">${L.fmtSigned(C.net, 0)} kkal</p>
        <p class="sub">total ${C.days} hari · rata-rata ${L.fmtSigned(C.avgNet, 0)} kkal/hari</p>
        <p class="sub">Target ${L.fmtSigned(C.rangeLow, 0)} sampai ${L.fmtSigned(C.rangeHigh, 0)} kkal (−${num(set.deficitMax, 0)} sampai −${num(set.deficitMin, 0)} per hari) · ${stat}</p>`;
    }
    // kartu latihan
    const Se = S.sessions;
    const sessCard = `<h3>Latihan</h3><p class="big">${Se.done} dari ${Se.planned} <span class="sub">sesi rencana</span></p>
      <p class="sub">${Se.isCurrent && Se.plannedSoFar < Se.planned ? `Sampai hari ini: ${Se.done} dari ${Se.plannedSoFar} · ` : ''}${Se.extra} sesi tambahan · total ${Se.minutes} menit</p>
      ${Se.planned ? '' : '<p class="sub">Belum ada rencana. <a href="#/latihan">Buat rencana mingguan</a>.</p>'}`;

    // grafik tubuh
    const sorted = state.weighins.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
    const metrics = L.WEIGHIN_FIELDS.map((f) => {
      const pts = sorted.map((w) => ({ date: w.date, value: w[f.key] }));
      const dlt = S.deltas[f.key];
      let deltaHTML = '<span class="delta">Timbang pertama</span>';
      if (cur && S.previous) {
        if (dlt === 0) deltaHTML = `<span class="delta">Tetap dibanding ${esc(L.fmtDateShort(S.previous.date))}</span>`;
        else {
          const dir = dlt > 0 ? 1 : -1;
          const cls = f.good === 0 ? '' : dir === f.good ? 'good' : 'bad';
          const word = f.good === 0 ? '' : dir === f.good ? ' (membaik)' : ' (memburuk)';
          deltaHTML = `<span class="delta ${cls}">${dir > 0 ? '▲' : '▼'} ${esc(L.fmtSigned(dlt, 1))}${word} dibanding ${esc(L.fmtDateShort(S.previous.date))}</span>`;
        }
      }
      return `<article class="card metric"><div class="head"><h3>${esc(f.label)}</h3><span class="val">${cur ? esc(auto(cur[f.key], 1)) : '–'}<span class="delta"> ${esc(f.unit)}</span></span></div>
        ${deltaHTML}${lineChart(pts, { label: f.label, unit: f.unit, selDate: cur ? cur.date : null })}</article>`;
    }).join('');

    main.innerHTML = `${reminder}
      <div class="weeknav"><button class="btn small" id="wprev" aria-label="Minggu sebelumnya">◀</button>
        <div class="title"><strong>${isThisWeek ? 'Minggu ini' : 'Ringkasan minggu'}</strong><span class="muted">${esc(L.fmtWeekRange(weekStart))}</span></div>
        <button class="btn small" id="wnext" aria-label="Minggu berikutnya" ${weekStart >= L.weekStart(today) ? 'disabled' : ''}>▶</button></div>
      ${!isThisWeek ? '<p style="text-align:center"><button class="btn small" id="wnow">Ke minggu ini</button></p>' : ''}
      <section class="advice" aria-label="Saran tindakan"><div class="label">Saran untuk minggu depan</div><p>${esc(S.advice)}</p></section>
      <p style="margin:1rem 0">${weighStatus}</p>
      <section class="grid" aria-label="Ringkasan angka minggu ini">
        <article class="card stat">${proteinCard}</article>
        <article class="card stat">${calCard}</article>
        <article class="card stat">${sessCard}</article>
      </section>
      <h2 style="margin:1.25rem 0 .5rem">Tren hasil timbang</h2>
      <p class="muted" style="margin-bottom:.75rem">Semua hasil timbang. Titik besar = hasil timbang yang dipakai untuk minggu ini.</p>
      <section class="grid">${metrics}</section>`;
    $('#wprev').onclick = () => { weekStart = L.addDays(weekStart, -7); render(); };
    $('#wnext').onclick = () => { weekStart = L.addDays(weekStart, 7); render(); };
    const wn = $('#wnow'); if (wn) wn.onclick = () => { weekStart = L.weekStart(today); render(); };
    const re = $('#rem-export'); if (re) re.onclick = exportData;
  }

  // ================= TIMBANG =================
  let editingDate = null;
  function renderTimbang() {
    const today = L.todayISO();
    const ed = editingDate && state.weighins.find((w) => w.date === editingDate);
    const val = (k) => (ed ? (k === 'date' ? ed.date : String(ed[k]).replace('.', ',')) : k === 'date' ? today : '');
    const fields = L.WEIGHIN_FIELDS.map((f) => fieldHTML({ id: 'w-' + f.key, name: f.key, label: f.label, unit: f.unit, example: f.example, value: val(f.key) })).join('');
    const rows = state.weighins.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).map((w, i) => `<tr${i >= MOBILE_ROWS ? ' class="extra"' : ''}><td>${esc(L.fmtDate(w.date))}</td>${L.WEIGHIN_FIELDS.map((f) => `<td data-label="${esc(f.label)}">${esc(auto(w[f.key], 1))}</td>`).join('')}
      <td class="cell-actions"><button class="btn small" data-edit="${w.date}">Ubah</button> <button class="btn small danger" data-del="${w.date}">Hapus</button></td></tr>`).join('');
    main.innerHTML = `<section class="card"><h2>${ed ? 'Ubah hasil timbang' : 'Catat hasil timbang'}</h2>
      <p class="muted">Salin angka dari struk. Urutan kolom sama dengan di struk. Desimal boleh pakai koma atau titik.</p>
      <form id="wform" novalidate>
        <div class="form-grid">${fieldHTML({ id: 'w-date', name: 'date', label: 'Tanggal', type: 'date', value: val('date') })}${fields}</div>
        <p class="form-err" role="alert"></p>
        <div class="actions"><button class="btn primary" type="submit">Simpan hasil timbang</button>${ed ? '<button class="btn" type="button" id="wcancel">Batal ubah</button>' : ''}</div>
      </form></section>
      <section class="card"><h2>Riwayat timbang</h2>${rows ? `<div class="table-wrap collapsed"><table><thead><tr><th>Tanggal</th>${L.WEIGHIN_FIELDS.map((f) => `<th>${esc(f.label)}</th>`).join('')}<th></th></tr></thead><tbody>${rows}</tbody></table></div>${showAllHTML(state.weighins.length)}` : '<p class="muted">Belum ada hasil timbang.</p>'}</section>`;
    wireShowAll();
    const form = $('#wform');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const r = L.validateWeighin(Object.fromEntries(new FormData(form)), L.todayISO());
      showErrors(form, r.errors); if (!r.ok) return;
      const v = r.value;
      const clash = state.weighins.find((w) => w.date === v.date);
      if (clash && editingDate !== v.date) {
        const ok = await confirmDialog({ title: 'Tanggal sudah ada', html: `<p>Sudah ada hasil timbang tanggal ${esc(L.fmtDate(v.date))} (weight ${esc(auto(clash.weight, 1))} kg). Timpa dengan angka baru?</p>`, buttons: [{ label: 'Timpa', value: true, kind: 'primary' }, CANCEL] });
        if (!ok) return;
      }
      state.weighins = state.weighins.filter((w) => w.date !== v.date && w.date !== editingDate);
      state.weighins.push(v); editingDate = null; persist(); render();
      toast('Hasil timbang tersimpan.');
    });
    const c = $('#wcancel'); if (c) c.onclick = () => { editingDate = null; render(); };
    main.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => { editingDate = b.dataset.edit; render(); window.scrollTo(0, 0); }));
    main.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
      const ok = await confirmDialog({ title: 'Hapus hasil timbang?', html: `<p>Hasil timbang tanggal ${esc(L.fmtDate(b.dataset.del))} akan dihapus.</p>`, buttons: [{ label: 'Hapus', value: true, kind: 'danger' }, CANCEL] });
      if (!ok) return;
      state.weighins = state.weighins.filter((w) => w.date !== b.dataset.del); persist(); render(); toast('Dihapus.');
    }));
  }

  // ================= HARIAN =================
  function renderHarian() {
    const today = L.todayISO();
    const rows = state.daily.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 21).map((d, i) => `<tr${i >= MOBILE_ROWS ? ' class="extra"' : ''}><td>${esc(L.fmtDate(d.date))}</td><td data-label="Protein (g)">${d.protein == null ? '–' : esc(auto(d.protein, 1))}</td><td data-label="Masuk (kkal)">${d.kcalIn == null ? '–' : num(d.kcalIn, 0)}</td><td data-label="Keluar (kkal)">${d.kcalOut == null ? '–' : num(d.kcalOut, 0)}</td>
      <td data-label="Selisih">${d.kcalIn != null && d.kcalOut != null ? esc(L.fmtSigned(d.kcalIn - d.kcalOut, 0)) : '–'}</td>
      <td class="cell-actions"><button class="btn small" data-edit="${d.date}">Ubah</button> <button class="btn small danger" data-del="${d.date}">Hapus</button></td></tr>`).join('');
    main.innerHTML = `<section class="card"><h2>Catat harian</h2>
      <p class="muted">Kalori keluar diketik dari jam tangan atau perkiraan sendiri. Boleh diisi sebagian dulu dan dilengkapi nanti: pilih tanggal yang sama lalu simpan lagi.</p>
      <form id="dform" novalidate>
        <div class="form-grid">${fieldHTML({ id: 'd-date', name: 'date', label: 'Tanggal', type: 'date', value: today })}
          ${L.DAILY_FIELDS.map((f) => fieldHTML({ id: 'd-' + f.key, name: f.key, label: f.label, unit: f.unit, example: f.example, inputmode: f.int ? 'numeric' : 'decimal' })).join('')}</div>
        <p class="muted" id="d-hint"></p><p class="form-err" role="alert"></p>
        <div class="actions"><button class="btn primary" type="submit">Simpan catatan harian</button></div>
      </form></section>
      <section class="card"><h2>Catatan terbaru</h2>${rows ? `<div class="table-wrap collapsed"><table><thead><tr><th>Tanggal</th><th>Protein (g)</th><th>Masuk (kkal)</th><th>Keluar (kkal)</th><th>Selisih</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>${showAllHTML(Math.min(state.daily.length, 21))}` : '<p class="muted">Belum ada catatan harian.</p>'}</section>`;
    wireShowAll();
    const form = $('#dform');
    const fill = (date) => {
      const e = state.daily.find((d) => d.date === date);
      for (const f of L.DAILY_FIELDS) form.elements[f.key].value = e && e[f.key] != null ? String(e[f.key]).replace('.', ',') : '';
      $('#d-hint').textContent = e ? 'Tanggal ini sudah punya catatan. Menyimpan akan memperbarui catatan tersebut.' : '';
    };
    fill(today);
    form.elements.date.addEventListener('change', (e) => fill(e.target.value));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const r = L.validateDaily(Object.fromEntries(new FormData(form)), L.todayISO());
      showErrors(form, r.errors); if (!r.ok) return;
      state.daily = state.daily.filter((d) => d.date !== r.value.date); state.daily.push(r.value);
      persist(); render(); toast('Catatan harian tersimpan.');
    });
    main.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => { form.elements.date.value = b.dataset.edit; fill(b.dataset.edit); window.scrollTo(0, 0); form.elements.protein.focus(); }));
    main.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
      const ok = await confirmDialog({ title: 'Hapus catatan harian?', html: `<p>Catatan tanggal ${esc(L.fmtDate(b.dataset.del))} akan dihapus.</p>`, buttons: [{ label: 'Hapus', value: true, kind: 'danger' }, CANCEL] });
      if (!ok) return;
      state.daily = state.daily.filter((d) => d.date !== b.dataset.del); persist(); render(); toast('Dihapus.');
    }));
  }

  // ================= LATIHAN =================
  const typeOptions = L.TYPES.map((t) => [t, L.TYPE_LABEL[t]]);
  const sessName = (x) => (x.type === 'lainnya' ? x.name : L.TYPE_LABEL[x.type]);

  function renderLatihan() {
    const today = L.todayISO();
    const wEnd = L.addDays(weekStart, 6);
    const isThisWeek = weekStart === L.weekStart(today);
    const planSorted = state.plan.slice().sort((a, b) => a.day - b.day);

    // rencana
    const planList = L.DAYS.map((dn, i) => {
      const items = planSorted.filter((p) => p.day === i + 1);
      return items.length ? `<li><strong>${dn}:</strong> ${items.map((p) => `${esc(sessName(p))} <button class="btn small danger" data-delplan="${esc(p.id)}" aria-label="Hapus ${esc(sessName(p))} hari ${dn} dari rencana">Hapus</button>`).join(' · ')}</li>` : '';
    }).join('');

    // log minggu
    const planIds = new Set(state.plan.map((p) => p.id));
    const dayBlocks = L.DAYS.map((dn, i) => {
      const date = L.addDays(weekStart, i);
      const future = date > today;
      const items = planSorted.filter((p) => p.day === i + 1);
      const extras = state.logs.filter((l) => l.date === date && !(l.planId && planIds.has(l.planId)));
      if (!items.length && !extras.length) return `<li class="day${date === today ? ' today' : ''}"><h3>${dn} <span class="date">${esc(L.fmtDateShort(date))}</span></h3><p class="muted">Tidak ada rencana.</p></li>`;
      const rows = items.map((p) => {
        const lg = state.logs.find((l) => l.id === L.logId(p.id, date));
        return `<div class="session" data-plan="${esc(p.id)}" data-date="${date}">
          <label class="check"><input type="checkbox" class="sess-done" ${lg ? 'checked' : ''} ${future ? 'disabled' : ''}> <span>${esc(sessName(p))}</span></label>
          <span class="dur"><input type="text" inputmode="numeric" class="sess-dur" value="${lg ? lg.duration : ''}" placeholder="durasi" aria-label="Durasi ${esc(sessName(p))} ${dn} (menit)" ${future ? 'disabled' : ''}> menit</span>
          <p class="err" role="alert"></p></div>`;
      }).join('');
      const ex = extras.map((l) => `<div class="extra"><span>${esc(sessName(l))} <span class="chip">tambahan</span> · ${l.duration} menit</span><button class="btn small danger" data-delextra="${esc(l.id)}" aria-label="Hapus sesi tambahan ${esc(sessName(l))}">Hapus</button></div>`).join('');
      return `<li class="day${date === today ? ' today' : ''}"><h3>${dn} <span class="date">${esc(L.fmtDateShort(date))}</span></h3>${rows}${ex}</li>`;
    }).join('');

    const dateOpts = L.DAYS.map((dn, i) => [L.addDays(weekStart, i), `${dn}, ${L.fmtDateShort(L.addDays(weekStart, i))}`]).filter((o) => o[0] <= today);

    main.innerHTML = `<div class="weeknav"><button class="btn small" id="wprev" aria-label="Minggu sebelumnya">◀</button>
        <div class="title"><strong>${isThisWeek ? 'Minggu ini' : 'Minggu'}</strong><span class="muted">${esc(L.fmtWeekRange(weekStart))}</span></div>
        <button class="btn small" id="wnext" aria-label="Minggu berikutnya" ${weekStart >= L.weekStart(today) ? 'disabled' : ''}>▶</button></div>
      <section class="card"><h2>Log latihan</h2><p class="muted" id="lprog"></p>
        ${state.plan.length ? '<p class="muted">Isi durasi (menit), lalu centang "selesai". Hari yang belum tiba tidak bisa dicentang.</p>' : '<p class="muted">Buat rencana mingguan di bawah dulu, atau catat sesi tambahan.</p>'}
        <ul class="days">${dayBlocks}</ul></section>
      <section class="card"><h2>Sesi tambahan</h2><p class="muted">Berlatih di luar rencana? Catat di sini. Dihitung terpisah dari rencana.</p>
        ${dateOpts.length ? `<form id="xform" novalidate><div class="form-grid">
          ${fieldHTML({ id: 'x-date', name: 'date', label: 'Hari', type: 'select', options: dateOpts, value: dateOpts.some((o) => o[0] === today) ? today : dateOpts[dateOpts.length - 1][0] })}
          ${fieldHTML({ id: 'x-type', name: 'type', label: 'Jenis', type: 'select', options: typeOptions, value: 'gym' })}
          <div class="field" data-field="name" id="x-name-wrap" hidden><label for="x-name">Nama latihan</label><input id="x-name" name="name" type="text" maxlength="30" autocomplete="off" aria-describedby="x-name-err"><p class="err" id="x-name-err" role="alert"></p></div>
          ${fieldHTML({ id: 'x-duration', name: 'duration', label: 'Durasi', unit: 'menit', example: '45', inputmode: 'numeric' })}</div>
          <div class="actions"><button class="btn primary" type="submit">Tambah sesi</button></div></form>` : '<p class="muted">Minggu ini belum dimulai.</p>'}</section>
      <section class="card"><h2>Rencana mingguan</h2><p class="muted">Satu rencana tetap yang berulang tiap minggu. Satu hari boleh punya lebih dari satu sesi.</p>
        <ul style="padding-left:1.1rem">${planList || '<li class="muted" style="list-style:none;margin-left:-1.1rem">Belum ada rencana.</li>'}</ul>
        <form id="pform" novalidate><div class="form-grid">
          ${fieldHTML({ id: 'p-day', name: 'day', label: 'Hari', type: 'select', options: L.DAYS.map((d, i) => [i + 1, d]), value: 1 })}
          ${fieldHTML({ id: 'p-type', name: 'type', label: 'Jenis', type: 'select', options: typeOptions, value: 'gym' })}
          <div class="field" data-field="name" id="p-name-wrap" hidden><label for="p-name">Nama latihan</label><input id="p-name" name="name" type="text" maxlength="30" autocomplete="off" aria-describedby="p-name-err"><p class="err" id="p-name-err" role="alert"></p></div></div>
          <div class="actions"><button class="btn primary" type="submit">Tambah ke rencana</button></div></form></section>`;

    // progres
    const updateProg = () => {
      const S = L.weekSummary(state, weekStart, L.todayISO()).sessions;
      const el = $('#lprog'); if (el) el.textContent = `Selesai ${S.done} dari ${S.planned} sesi rencana${S.isCurrent && S.plannedSoFar < S.planned ? ` (sampai hari ini: ${S.done} dari ${S.plannedSoFar})` : ''} · ${S.extra} sesi tambahan · ${S.minutes} menit`;
    };
    updateProg();
    $('#wprev').onclick = () => { weekStart = L.addDays(weekStart, -7); render(); };
    $('#wnext').onclick = () => { weekStart = L.addDays(weekStart, 7); render(); };

    // centang / durasi
    const saveSession = (row) => {
      const planId = row.dataset.plan, date = row.dataset.date;
      const p = state.plan.find((x) => x.id === planId); if (!p) return;
      const cb = row.querySelector('.sess-done'), dur = row.querySelector('.sess-dur'), err = row.querySelector('.err');
      const id = L.logId(planId, date);
      if (!cb.checked) { state.logs = state.logs.filter((l) => l.id !== id); err.textContent = ''; dur.removeAttribute('aria-invalid'); persist(); updateProg(); return; }
      const r = L.validateLog({ date, type: p.type, name: p.name, duration: dur.value, planId, id }, L.todayISO());
      if (!r.ok) {
        err.textContent = r.errors.duration || Object.values(r.errors)[0];
        dur.setAttribute('aria-invalid', 'true'); cb.checked = false; dur.focus();
        state.logs = state.logs.filter((l) => l.id !== id); persist(); updateProg(); return;
      }
      err.textContent = ''; dur.removeAttribute('aria-invalid');
      state.logs = state.logs.filter((l) => l.id !== id); state.logs.push({ ...r.value, id }); persist(); updateProg();
    };
    main.querySelectorAll('.session').forEach((row) => {
      row.querySelector('.sess-done').addEventListener('change', () => saveSession(row));
      row.querySelector('.sess-dur').addEventListener('change', () => { if (row.querySelector('.sess-done').checked) saveSession(row); });
    });
    main.querySelectorAll('[data-delextra]').forEach((b) => (b.onclick = () => { state.logs = state.logs.filter((l) => l.id !== b.dataset.delextra); persist(); render(); toast('Sesi dihapus.'); }));
    main.querySelectorAll('[data-delplan]').forEach((b) => (b.onclick = async () => {
      const ok = await confirmDialog({ title: 'Hapus dari rencana?', html: '<p>Sesi ini dihapus dari rencana mingguan. Log yang sudah tercatat tetap ada sebagai sesi tambahan.</p>', buttons: [{ label: 'Hapus', value: true, kind: 'danger' }, CANCEL] });
      if (!ok) return;
      state.plan = state.plan.filter((p) => p.id !== b.dataset.delplan); persist(); render(); toast('Dihapus dari rencana.');
    }));

    // form
    const toggleName = (typeSel, wrap) => { wrap.hidden = typeSel.value !== 'lainnya'; };
    const pf = $('#pform');
    toggleName(pf.elements.type, $('#p-name-wrap'));
    pf.elements.type.addEventListener('change', () => toggleName(pf.elements.type, $('#p-name-wrap')));
    pf.addEventListener('submit', (e) => {
      e.preventDefault();
      const r = L.validatePlanItem(Object.fromEntries(new FormData(pf)));
      showErrors(pf, r.errors); if (!r.ok) return;
      state.plan.push({ id: L.genId('p'), ...r.value }); persist(); render(); toast('Ditambahkan ke rencana.');
    });
    const xf = $('#xform');
    if (xf) {
      toggleName(xf.elements.type, $('#x-name-wrap'));
      xf.elements.type.addEventListener('change', () => toggleName(xf.elements.type, $('#x-name-wrap')));
      xf.addEventListener('submit', (e) => {
        e.preventDefault();
        const r = L.validateLog(Object.fromEntries(new FormData(xf)), L.todayISO());
        showErrors(xf, r.errors); if (!r.ok) return;
        state.logs.push({ ...r.value, id: L.genId('x'), planId: null }); persist(); render(); toast('Sesi tambahan tercatat.');
      });
    }
  }

  // ================= DATA =================
  function renderData() {
    const ds = daysSinceExport();
    const last = state.lastExport ? `${L.fmtDate(L.toISO(new Date(state.lastExport)))} (${ds === 0 ? 'hari ini' : ds + ' hari lalu'})` : 'belum pernah';
    const s = state.settings;
    main.innerHTML = `<section class="card"><h2>Cadangan data</h2>
        <p>Data Anda hanya ada di browser ini. Kalau data browser terhapus atau Anda ganti HP, riwayat hilang. Unduh cadangan secara berkala.</p>
        <p class="muted">Terakhir diekspor: <strong>${esc(last)}</strong></p>
        <div class="actions"><button class="btn primary" id="export-btn">Unduh semua catatan (.json)</button></div>
        <h3 style="margin-top:1.25rem">Pulihkan dari file</h3>
        <p class="muted">Pilih file cadangan yang pernah diunduh. File diperiksa dulu sebelum dipakai.</p>
        <div class="actions"><input type="file" id="restore-file" accept=".json,application/json" hidden><button class="btn" id="restore-btn">Pilih file cadangan…</button></div></section>
      <section class="card"><h2>Pengaturan target</h2>
        <form id="sform" novalidate><div class="form-grid">
          ${fieldHTML({ id: 's-pf', name: 'proteinFactor', label: 'Faktor protein', unit: 'g per kg', value: String(s.proteinFactor).replace('.', ',') })}
          ${fieldHTML({ id: 's-dmin', name: 'deficitMin', label: 'Defisit kalori minimum', unit: 'kkal/hari', inputmode: 'numeric', value: String(s.deficitMin) })}
          ${fieldHTML({ id: 's-dmax', name: 'deficitMax', label: 'Defisit kalori maksimum', unit: 'kkal/hari', inputmode: 'numeric', value: String(s.deficitMax) })}</div>
          <p class="muted">Target protein = berat terakhir × faktor. Bawaan 1,8 g/kg dan defisit 200–400 kkal/hari adalah titik awal umum, bukan saran medis. Sesuaikan dengan pelatih atau ahli gizi.</p>
          <div class="actions"><button class="btn primary" type="submit">Simpan pengaturan</button><button class="btn" type="button" id="s-reset">Kembalikan bawaan</button></div></form></section>
      <section class="card"><h2>Data contoh dan hapus data</h2>
        ${state.sample ? '<p>Data contoh sedang aktif.</p><div class="actions"><button class="btn" id="sample-off">Hapus data contoh</button></div>'
        : '<p class="muted">Isi aplikasi dengan sekitar 4 minggu data contoh untuk mencoba semua fitur.</p><div class="actions"><button class="btn" id="sample-on">Isi data contoh</button></div>'}
        ${!state.sample && !isEmpty() ? '<hr style="border:0;border-top:1px solid var(--line);margin:1rem 0"><p class="muted">Hapus semua catatan dari browser ini. Tidak bisa dibatalkan, jadi unduh cadangan dulu.</p><div class="actions"><button class="btn danger" id="wipe">Hapus semua data</button></div>' : ''}</section>`;
    $('#export-btn').onclick = exportData;
    const rf = $('#restore-file');
    $('#restore-btn').onclick = () => rf.click();
    rf.onchange = async () => { const f = rf.files[0]; rf.value = ''; if (f) await restoreFromFile(f); };
    const sf = $('#sform');
    sf.addEventListener('submit', (e) => {
      e.preventDefault();
      const r = L.validateSettings(Object.fromEntries(new FormData(sf)));
      showErrors(sf, r.errors); if (!r.ok) return;
      state.settings = r.value; persist(); render(); toast('Pengaturan tersimpan.');
    });
    $('#s-reset').onclick = () => { state.settings = { ...L.DEFAULT_SETTINGS }; persist(); render(); toast('Pengaturan dikembalikan ke bawaan.'); };
    const on = $('#sample-on'); if (on) on.onclick = loadSample;
    const off = $('#sample-off'); if (off) off.onclick = removeSample;
    const wipe = $('#wipe');
    if (wipe) wipe.onclick = async () => {
      const ok = await confirmDialog({ title: 'Hapus semua data?', html: '<p>Semua hasil timbang, catatan harian, rencana, dan log latihan akan dihapus dari browser ini. <strong>Tidak bisa dibatalkan.</strong></p>', buttons: [{ label: 'Hapus semua', value: true, kind: 'danger' }, CANCEL] });
      if (!ok) return;
      state = { ...emptyState(), lastExport: state.lastExport }; persist(); render(); toast('Semua data dihapus.');
    };
  }

  // ---------- Mulai ----------
  if (!location.hash) history.replaceState(null, '', '#/ringkasan');
  render();
})();
