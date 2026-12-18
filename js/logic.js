/* Logika murni (tanpa tampilan): validasi, tanggal, ringkasan mingguan, saran,
 * data contoh, ekspor/pulihkan. Bisa dijalankan di browser maupun Node (untuk tes). */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Logic = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const TYPES = ['gym', 'plyometric', 'tenis', 'padel', 'lainnya'];
  const TYPE_LABEL = { gym: 'Gym', plyometric: 'Plyometric', tenis: 'Tenis', padel: 'Padel', lainnya: 'Lainnya' };
  const DEFAULT_SETTINGS = { proteinFactor: 1.8, deficitMin: 200, deficitMax: 400 };
  const DURATION = { min: 1, max: 600 };
  const APP_ID = 'catatan-kebugaran';

  // Urutan sama dengan struk timbangan gym.
  // good: arah perubahan yang baik untuk tujuan rekomposisi (-1 turun, 1 naik, 0 netral).
  const WEIGHIN_FIELDS = [
    { key: 'weight', label: 'Weight', unit: 'kg', min: 30, max: 250, example: '70', good: 0 },
    { key: 'bmi', label: 'BMI', unit: '', min: 10, max: 60, example: '22,1', good: 0 },
    { key: 'bodyFat', label: 'Body Fat', unit: '%', min: 3, max: 70, example: '22', good: -1 },
    { key: 'muscle', label: 'Muscle Mass', unit: 'kg', min: 15, max: 150, example: '54', good: 1 },
    { key: 'visceral', label: 'Visceral Fat', unit: '', min: 1, max: 30, example: '4', good: -1 },
    { key: 'bodyAge', label: 'Body Age', unit: '', min: 10, max: 99, example: '39', good: -1 },
    { key: 'bodyScore', label: 'Body Score', unit: '', min: 0, max: 100, example: '78', good: 1 },
  ];
  const DAILY_FIELDS = [
    { key: 'protein', label: 'Protein', unit: 'g', min: 0, max: 500, example: '120' },
    { key: 'kcalIn', label: 'Kalori masuk', unit: 'kkal', min: 0, max: 10000, int: true, thousands: true, example: '2200' },
    { key: 'kcalOut', label: 'Kalori keluar', unit: 'kkal', min: 0, max: 10000, int: true, thousands: true, example: '2500' },
  ];

  // ---------- Tanggal (semua tanggal disimpan sebagai teks YYYY-MM-DD, waktu lokal) ----------
  const pad = (n) => String(n).padStart(2, '0');
  function toISO(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseISO(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    if (d.getFullYear() !== +m[1] || d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3]) return null;
    return d;
  }
  function addDays(iso, n) { const d = parseISO(iso); d.setDate(d.getDate() + n); return toISO(d); }
  function weekdayNum(iso) { return ((parseISO(iso).getDay() + 6) % 7) + 1; } // Senin=1 ... Minggu=7
  function weekStart(iso) { return addDays(iso, -(weekdayNum(iso) - 1)); }
  function todayISO() { return toISO(new Date()); }

  function fmtDate(iso) { const d = parseISO(iso); return d ? `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` : String(iso); }
  function fmtDateShort(iso) { const d = parseISO(iso); return d ? `${d.getDate()} ${MONTHS[d.getMonth()]}` : String(iso); }
  function fmtWeekRange(wStart) {
    const a = parseISO(wStart), b = parseISO(addDays(wStart, 6));
    if (a.getFullYear() !== b.getFullYear()) return `${fmtDate(wStart)} – ${fmtDate(addDays(wStart, 6))}`;
    if (a.getMonth() !== b.getMonth()) return `${a.getDate()} ${MONTHS[a.getMonth()]} – ${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}`;
    return `${a.getDate()}–${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}`;
  }

  // ---------- Angka ----------
  function fmtNum(n, d) {
    if (n == null || Number.isNaN(n)) return '–';
    return new Intl.NumberFormat('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
  }
  function fmtAuto(n, maxd) {
    if (n == null || Number.isNaN(n)) return '–';
    return new Intl.NumberFormat('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: maxd == null ? 1 : maxd }).format(n);
  }
  function fmtSigned(n, maxd) {
    if (n == null) return '–';
    const s = fmtAuto(Math.abs(n), maxd);
    return (n > 0 ? '+' : n < 0 ? '−' : '') + s;
  }
  const round1 = (x) => Math.round(x * 10) / 10 || 0;

  // Menerima "22,1" atau "22.1". Untuk kalori, "2.200" dibaca 2200 (pemisah ribuan).
  function parseNumber(v, thousands) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
    let s = String(v == null ? '' : v).trim().replace(/\s/g, '');
    if (s === '') return NaN;
    if (thousands && /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    else if (thousands && /^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
    s = s.replace(',', '.');
    if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
    return Number(s);
  }

  // ---------- Validasi ----------
  function checkField(raw, f, errors, required, hint) {
    const txt = raw == null ? '' : String(raw).trim();
    if (txt === '') {
      if (required) errors[f.key] = `${f.label} wajib diisi.`;
      return null;
    }
    const n = parseNumber(raw, f.thousands);
    if (Number.isNaN(n)) { errors[f.key] = `${f.label} harus berupa angka.`; return null; }
    if (f.int && !Number.isInteger(n)) { errors[f.key] = `${f.label} harus bilangan bulat.`; return null; }
    if (n < 0 && f.min >= 0) { errors[f.key] = `${f.label} tidak boleh negatif.`; return null; }
    if (n < f.min || n > f.max) {
      const u = f.unit ? ' ' + f.unit : '';
      errors[f.key] = `${f.label} ${fmtAuto(n, 2)}${u} di luar batas ${fmtAuto(f.min, 2)}–${fmtAuto(f.max, 2)}${u}. ${hint}`;
      return null;
    }
    return n;
  }
  function checkDate(raw, today, errors, key, label) {
    const d = parseISO(raw);
    if (!raw) { errors[key] = `${label} wajib diisi.`; return null; }
    if (!d) { errors[key] = `${label} tidak valid.`; return null; }
    if (raw > today) { errors[key] = `${label} tidak boleh di masa depan.`; return null; }
    return raw;
  }

  function validateWeighin(raw, today) {
    const errors = {}; const value = {};
    value.date = checkDate(raw.date, today, errors, 'date', 'Tanggal');
    for (const f of WEIGHIN_FIELDS) value[f.key] = checkField(raw[f.key], f, errors, true, 'Cek lagi dengan angka di struk.');
    if (!errors.muscle && !errors.weight && value.muscle != null && value.weight != null && value.muscle > value.weight) {
      errors.muscle = 'Muscle Mass tidak boleh lebih besar dari Weight. Cek lagi dengan angka di struk.';
    }
    return { ok: Object.keys(errors).length === 0, errors, value };
  }

  function validateDaily(raw, today) {
    const errors = {}; const value = {};
    value.date = checkDate(raw.date, today, errors, 'date', 'Tanggal');
    for (const f of DAILY_FIELDS) value[f.key] = checkField(raw[f.key], f, errors, false, 'Periksa kembali angkanya.');
    if (Object.keys(errors).length === 0 && DAILY_FIELDS.every((f) => value[f.key] == null)) {
      errors._form = 'Isi minimal satu: protein, kalori masuk, atau kalori keluar.';
    }
    return { ok: Object.keys(errors).length === 0, errors, value };
  }

  function validatePlanItem(raw) {
    const errors = {}; const value = {};
    const day = Number(raw.day);
    if (!Number.isInteger(day) || day < 1 || day > 7) errors.day = 'Pilih hari.'; else value.day = day;
    if (!TYPES.includes(raw.type)) errors.type = 'Pilih jenis latihan.'; else value.type = raw.type;
    const name = String(raw.name == null ? '' : raw.name).trim();
    if (raw.type === 'lainnya') {
      if (!name) errors.name = 'Tulis nama latihan.';
      else if (name.length > 30) errors.name = 'Nama latihan maksimal 30 huruf.';
      else value.name = name;
    } else value.name = '';
    return { ok: Object.keys(errors).length === 0, errors, value };
  }

  function validateDuration(raw, errors) {
    return checkField(raw, { key: 'duration', label: 'Durasi', unit: 'menit', min: DURATION.min, max: DURATION.max, int: true, thousands: false }, errors, true, 'Periksa kembali durasinya.');
  }
  function validateLog(raw, today) {
    const errors = {}; const value = {};
    value.date = checkDate(raw.date, today, errors, 'date', 'Tanggal');
    value.duration = validateDuration(raw.duration, errors);
    if (!TYPES.includes(raw.type)) errors.type = 'Pilih jenis latihan.'; else value.type = raw.type;
    const name = String(raw.name == null ? '' : raw.name).trim();
    if (raw.type === 'lainnya') {
      if (!name) errors.name = 'Tulis nama latihan.';
      else if (name.length > 30) errors.name = 'Nama latihan maksimal 30 huruf.';
      else value.name = name;
    } else value.name = '';
    value.planId = raw.planId || null;
    value.id = raw.id || null;
    return { ok: Object.keys(errors).length === 0, errors, value };
  }

  function validateSettings(raw) {
    const errors = {}; const value = {};
    const pf = parseNumber(raw.proteinFactor);
    if (Number.isNaN(pf)) errors.proteinFactor = 'Faktor protein harus berupa angka.';
    else if (pf < 0.8 || pf > 3) errors.proteinFactor = 'Faktor protein harus antara 0,8 dan 3 g per kg.';
    else value.proteinFactor = pf;
    const dmin = parseNumber(raw.deficitMin, true), dmax = parseNumber(raw.deficitMax, true);
    if (Number.isNaN(dmin) || dmin < 0 || dmin > 2000) errors.deficitMin = 'Defisit minimum harus 0–2000 kkal.'; else value.deficitMin = dmin;
    if (Number.isNaN(dmax) || dmax < 0 || dmax > 2000) errors.deficitMax = 'Defisit maksimum harus 0–2000 kkal.'; else value.deficitMax = dmax;
    if (!errors.deficitMin && !errors.deficitMax && dmin > dmax) errors.deficitMax = 'Defisit maksimum tidak boleh lebih kecil dari minimum.';
    return { ok: Object.keys(errors).length === 0, errors, value };
  }

  // ---------- Id ----------
  function genId(prefix) { return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function logId(planId, date) { return `L-${planId}-${date}`; }

  // ---------- Ringkasan mingguan ----------
  const sum = (arr) => arr.reduce((a, b) => a + b, 0);

  function weekSummary(data, wStart, today) {
    const s = data.settings || DEFAULT_SETTINGS;
    const wEnd = addDays(wStart, 6);
    const inWeek = (d) => d >= wStart && d <= wEnd;
    const hasAny = !!(data.weighins.length || data.daily.length || data.plan.length || data.logs.length);

    // Hasil timbang: yang terakhir pada atau sebelum akhir minggu ini.
    const ws = data.weighins.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
    const upto = ws.filter((w) => w.date <= wEnd);
    const current = upto.length ? upto[upto.length - 1] : null;
    const previous = upto.length > 1 ? upto[upto.length - 2] : null;
    const weighedThisWeek = !!current && inWeek(current.date);
    const deltas = {};
    if (current && previous) for (const f of WEIGHIN_FIELDS) deltas[f.key] = round1(current[f.key] - previous[f.key]);

    // Protein
    const days = data.daily.filter((d) => inWeek(d.date));
    const pDays = days.filter((d) => d.protein != null);
    const avg = pDays.length ? sum(pDays.map((d) => d.protein)) / pDays.length : null;
    const target = current ? current.weight * s.proteinFactor : null;
    const protein = { avg, days: pDays.length, target, pct: avg != null && target ? avg / target : null };

    // Kalori (hanya hari yang punya kalori masuk DAN keluar)
    const cDays = days.filter((d) => d.kcalIn != null && d.kcalOut != null);
    const net = sum(cDays.map((d) => d.kcalIn - d.kcalOut));
    const avgNet = cDays.length ? net / cDays.length : null;
    let status = 'none';
    if (cDays.length) {
      if (avgNet < -s.deficitMax) status = 'terlalu-besar';
      else if (avgNet > 0) status = 'surplus';
      else if (avgNet > -s.deficitMin) status = 'kurang';
      else status = 'sesuai';
    }
    const calories = {
      days: cDays.length, net, avgNet, status,
      rangeLow: -s.deficitMax * cDays.length, rangeHigh: -s.deficitMin * cDays.length,
    };

    // Sesi latihan
    const planIds = new Set(data.plan.map((p) => p.id));
    const wlogs = data.logs.filter((l) => inWeek(l.date));
    const planLogs = wlogs.filter((l) => l.planId && planIds.has(l.planId));
    const extraLogs = wlogs.filter((l) => !(l.planId && planIds.has(l.planId)));
    const isCurrent = today >= wStart && today <= wEnd;
    const isFuture = wStart > today;
    const plannedSoFar = isFuture ? 0 : isCurrent ? data.plan.filter((p) => p.day <= weekdayNum(today)).length : data.plan.length;
    const sessions = {
      planned: data.plan.length, plannedSoFar, done: planLogs.length, extra: extraLogs.length,
      minutes: sum(wlogs.map((l) => l.duration)), isCurrent,
    };

    const out = { wStart, wEnd, hasAny, current, previous, weighedThisWeek, deltas, protein, calories, sessions, settings: s, hasDaily: days.length > 0 };
    out.advice = advice(out);
    return out;
  }

  function advice(x) {
    const s = x.settings;
    if (!x.hasAny) return 'Mulai dengan mencatat hasil timbang dari struk dan catatan harian pertama Anda.';
    if (!x.current) return 'Catat hasil timbang pertama dari struk gym supaya target protein dan tren tubuh bisa dihitung.';
    if (!x.weighedThisWeek) return 'Timbang di gym minggu ini supaya perubahan body fat dan muscle mass tetap terpantau.';
    const p = x.protein;
    if (p.avg != null && p.target && p.pct < 0.9) {
      const gap = Math.round(p.target - p.avg);
      return `Rata-rata protein ${fmtNum(p.avg, 0)} g baru ${fmtNum(p.pct * 100, 0)}% dari target ${fmtNum(p.target, 0)} g; tambahkan sekitar ${fmtNum(gap, 0)} g per hari dengan satu sumber protein ekstra di salah satu waktu makan.`;
    }
    const c = x.calories;
    if (c.days >= 3) {
      if (c.status === 'terlalu-besar') {
        const over = Math.round(-c.avgNet - s.deficitMax);
        return `Defisit kalori rata-rata ${fmtNum(-c.avgNet, 0)} kkal per hari melebihi batas ${fmtNum(s.deficitMax, 0)}; tambahkan sekitar ${fmtNum(over, 0)} kkal per hari agar otot tetap terjaga.`;
      }
      if (c.status === 'kurang') {
        const need = Math.round(s.deficitMin + c.avgNet);
        return `Defisit kalori rata-rata baru ${fmtNum(-c.avgNet, 0)} kkal per hari (target ${fmtNum(s.deficitMin, 0)}–${fmtNum(s.deficitMax, 0)}); kurangi sekitar ${fmtNum(need, 0)} kkal per hari agar penurunan lemak berjalan.`;
      }
      if (c.status === 'surplus') {
        const need = Math.round(s.deficitMin + c.avgNet);
        return `Kalori Anda surplus rata-rata ${fmtNum(c.avgNet, 0)} kkal per hari; kurangi sekitar ${fmtNum(need, 0)} kkal per hari agar masuk target defisit ${fmtNum(s.deficitMin, 0)}–${fmtNum(s.deficitMax, 0)}.`;
      }
    }
    const se = x.sessions;
    if (se.plannedSoFar > 0 && se.done < se.plannedSoFar) {
      const left = se.plannedSoFar - se.done;
      return `Baru ${se.done} dari ${se.plannedSoFar} sesi rencana yang selesai; usahakan ${left} sesi yang tertinggal terkejar, atau ubah rencana mingguan agar lebih realistis.`;
    }
    if (!x.hasDaily) return 'Catat protein dan kalori harian supaya ringkasan minggu ini lengkap.';
    return 'Pola minggu ini sudah baik; pertahankan, lalu lihat apakah body fat turun dan muscle mass naik di timbang berikutnya.';
  }

  // ---------- Data contoh (deterministik) ----------
  function generateSample(today) {
    let seed = 20261218;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    const ws = weekStart(today);
    const start = addDays(ws, -21);
    const series = [
      [71.2, 22.5, 24.0, 53.2, 5, 41, 74],
      [70.8, 22.4, 23.2, 53.5, 5, 40, 75],
      [70.3, 22.2, 22.6, 53.8, 4, 40, 77],
      [70.0, 22.1, 22.0, 54.0, 4, 39, 78],
    ];
    const weighins = series.map((v, i) => ({
      date: addDays(start, i * 7), weight: v[0], bmi: v[1], bodyFat: v[2], muscle: v[3], visceral: v[4], bodyAge: v[5], bodyScore: v[6],
    }));
    const daily = [];
    for (let d = start; d <= today; d = addDays(d, 1)) {
      if (d !== today && rnd() < 0.08) continue; // beberapa hari lupa mencatat
      daily.push({
        date: d,
        protein: Math.round(112 + rnd() * 26),
        kcalIn: Math.round((2300 + (rnd() - 0.5) * 300) / 10) * 10,
        kcalOut: d === today ? null : Math.round((2620 + (rnd() - 0.5) * 300) / 10) * 10,
      });
    }
    const plan = [
      { id: 'sample-p1', day: 1, type: 'gym', name: '' },
      { id: 'sample-p2', day: 2, type: 'plyometric', name: '' },
      { id: 'sample-p3', day: 4, type: 'gym', name: '' },
      { id: 'sample-p4', day: 5, type: 'tenis', name: '' },
      { id: 'sample-p5', day: 6, type: 'padel', name: '' },
    ];
    const dur = { gym: 60, plyometric: 40, tenis: 75, padel: 70 };
    const logs = [];
    for (let w = 0; w < 4; w++) {
      for (const p of plan) {
        const date = addDays(start, w * 7 + p.day - 1);
        if (date > today) continue;
        if (rnd() < 0.15) continue; // sesi yang terlewat
        logs.push({ id: logId(p.id, date), date, type: p.type, name: '', duration: dur[p.type] + Math.round((rnd() - 0.5) * 2) * 5, planId: p.id });
      }
    }
    const extraDate = addDays(start, 7 + 2);
    if (extraDate <= today) logs.push({ id: 'sample-x1', date: extraDate, type: 'lainnya', name: 'Lari ringan', duration: 30, planId: null });
    return { settings: { ...DEFAULT_SETTINGS }, weighins, daily, plan, logs };
  }

  // ---------- Ekspor / pulihkan ----------
  function makeBackup(state, nowISO) {
    return {
      app: APP_ID, version: 1, exportedAt: nowISO,
      data: { settings: state.settings, weighins: state.weighins, daily: state.daily, plan: state.plan, logs: state.logs },
    };
  }

  function validateBackup(obj, today) {
    const errors = [];
    const fail = (m) => { if (errors.length < 8) errors.push(m); };
    if (!obj || typeof obj !== 'object' || obj.app !== APP_ID) return { ok: false, errors: ['Ini bukan file cadangan dari aplikasi ini.'] };
    if (obj.version !== 1) return { ok: false, errors: ['Versi file cadangan tidak dikenali.'] };
    const d = obj.data;
    if (!d || typeof d !== 'object') return { ok: false, errors: ['Isi file cadangan tidak lengkap.'] };
    for (const k of ['weighins', 'daily', 'plan', 'logs']) if (!Array.isArray(d[k])) return { ok: false, errors: [`Bagian "${k}" di file cadangan tidak ada atau rusak.`] };

    const first = (e) => Object.values(e)[0];
    const out = { settings: { ...DEFAULT_SETTINGS }, weighins: [], daily: [], plan: [], logs: [] };

    if (d.settings && typeof d.settings === 'object') {
      const r = validateSettings(d.settings);
      if (r.ok) out.settings = r.value; else fail('Pengaturan: ' + first(r.errors));
    }
    const seenW = new Set(), seenD = new Set(), seenP = new Set(), seenL = new Set();
    d.weighins.forEach((w, i) => {
      const r = validateWeighin(w || {}, today);
      if (!r.ok) return fail(`Hasil timbang ke-${i + 1}${w && w.date ? ' (' + w.date + ')' : ''}: ${first(r.errors)}`);
      if (seenW.has(r.value.date)) return fail(`Hasil timbang tanggal ${r.value.date} muncul dua kali.`);
      seenW.add(r.value.date); out.weighins.push(r.value);
    });
    d.daily.forEach((x, i) => {
      const r = validateDaily(x || {}, today);
      if (!r.ok) return fail(`Catatan harian ke-${i + 1}${x && x.date ? ' (' + x.date + ')' : ''}: ${first(r.errors)}`);
      if (seenD.has(r.value.date)) return fail(`Catatan harian tanggal ${r.value.date} muncul dua kali.`);
      seenD.add(r.value.date); out.daily.push(r.value);
    });
    d.plan.forEach((p, i) => {
      const r = validatePlanItem(p || {});
      if (!r.ok) return fail(`Rencana latihan ke-${i + 1}: ${first(r.errors)}`);
      if (!p.id || typeof p.id !== 'string' || seenP.has(p.id)) return fail(`Rencana latihan ke-${i + 1}: id tidak valid.`);
      seenP.add(p.id); out.plan.push({ id: p.id, ...r.value });
    });
    d.logs.forEach((l, i) => {
      const r = validateLog(l || {}, today);
      if (!r.ok) return fail(`Log latihan ke-${i + 1}${l && l.date ? ' (' + l.date + ')' : ''}: ${first(r.errors)}`);
      if (!l.id || typeof l.id !== 'string' || seenL.has(l.id)) return fail(`Log latihan ke-${i + 1}: id tidak valid.`);
      seenL.add(l.id); out.logs.push({ ...r.value, id: l.id });
    });
    if (errors.length) return { ok: false, errors };
    return { ok: true, errors: [], data: out, counts: { weighins: out.weighins.length, daily: out.daily.length, plan: out.plan.length, logs: out.logs.length } };
  }

  // Gabungkan: data pada tanggal yang sama memakai versi dari file.
  function mergeData(existing, incoming) {
    const wMap = new Map(existing.weighins.map((w) => [w.date, w]));
    incoming.weighins.forEach((w) => wMap.set(w.date, w));
    const dMap = new Map(existing.daily.map((w) => [w.date, w]));
    incoming.daily.forEach((w) => dMap.set(w.date, w));

    const plan = existing.plan.slice();
    const idMap = {};
    for (const p of incoming.plan) {
      const same = plan.find((q) => q.day === p.day && q.type === p.type && q.name === p.name);
      if (same) idMap[p.id] = same.id;
      else {
        let id = p.id;
        if (plan.some((q) => q.id === id)) id = genId('p');
        plan.push({ ...p, id }); idMap[p.id] = id;
      }
    }
    const lMap = new Map(existing.logs.map((l) => [l.id, l]));
    for (const l of incoming.logs) {
      if (l.planId) {
        const pid = idMap[l.planId] || l.planId;
        const nl = { ...l, planId: pid, id: logId(pid, l.date) };
        lMap.set(nl.id, nl);
      } else lMap.set(l.id, l);
    }
    const byDate = (a, b) => (a.date < b.date ? -1 : 1);
    return {
      settings: existing.settings,
      weighins: [...wMap.values()].sort(byDate),
      daily: [...dMap.values()].sort(byDate),
      plan,
      logs: [...lMap.values()].sort(byDate),
    };
  }

  return {
    DAYS, MONTHS, TYPES, TYPE_LABEL, DEFAULT_SETTINGS, WEIGHIN_FIELDS, DAILY_FIELDS, DURATION, APP_ID,
    toISO, parseISO, addDays, weekdayNum, weekStart, todayISO,
    fmtDate, fmtDateShort, fmtWeekRange, fmtNum, fmtAuto, fmtSigned,
    parseNumber, validateWeighin, validateDaily, validatePlanItem, validateLog, validateDuration, validateSettings,
    genId, logId, weekSummary, advice, generateSample, makeBackup, validateBackup, mergeData,
  };
});
