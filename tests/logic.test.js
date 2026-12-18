// Jalankan: node tests/logic.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const L = require('../js/logic.js');

const TODAY = '2026-12-18'; // Jumat
const okW = { date: '2026-12-14', weight: '70', bmi: '22,1', bodyFat: '22', muscle: '54', visceral: '4', bodyAge: '39', bodyScore: '78' };

test('tanggal: Senin-Minggu', () => {
  assert.equal(L.weekStart('2026-12-18'), '2026-12-14');
  assert.equal(L.weekStart('2026-12-14'), '2026-12-14');
  assert.equal(L.weekStart('2026-12-20'), '2026-12-14'); // Minggu
  assert.equal(L.weekdayNum('2026-12-20'), 7);
  assert.equal(L.addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(L.fmtWeekRange('2026-12-14'), '14–20 Des 2026');
  assert.equal(L.fmtWeekRange('2026-12-28'), '28 Des 2026 – 3 Jan 2027');
});

test('parseNumber: koma, titik, ribuan', () => {
  assert.equal(L.parseNumber('22,1'), 22.1);
  assert.equal(L.parseNumber('22.1'), 22.1);
  assert.equal(L.parseNumber('2.200', true), 2200);
  assert.equal(L.parseNumber('abc'), NaN);
  assert.equal(L.parseNumber(''), NaN);
  assert.equal(L.parseNumber('-5'), -5);
});

test('timbang: data valid diterima', () => {
  const r = L.validateWeighin(okW, TODAY);
  assert.ok(r.ok, JSON.stringify(r.errors));
  assert.equal(r.value.bmi, 22.1);
});

test('timbang: body fat 75% ditolak, 70% diterima', () => {
  assert.ok(L.validateWeighin({ ...okW, bodyFat: '75' }, TODAY).errors.bodyFat);
  assert.ok(L.validateWeighin({ ...okW, bodyFat: '70' }, TODAY).ok);
  assert.ok(L.validateWeighin({ ...okW, bodyFat: '70,1' }, TODAY).errors.bodyFat);
});

test('timbang: kolom kosong, bukan angka, tanggal depan, muscle > weight', () => {
  assert.ok(L.validateWeighin({ ...okW, visceral: '' }, TODAY).errors.visceral);
  assert.ok(L.validateWeighin({ ...okW, weight: 'tujuh puluh' }, TODAY).errors.weight);
  assert.ok(L.validateWeighin({ ...okW, date: '2026-12-19' }, TODAY).errors.date);
  assert.ok(L.validateWeighin({ ...okW, date: '' }, TODAY).errors.date);
  assert.ok(L.validateWeighin({ ...okW, muscle: '80', weight: '70' }, TODAY).errors.muscle);
});

test('harian: protein negatif ditolak, kalori 2.200 dibaca 2200, minimal satu isi', () => {
  assert.match(L.validateDaily({ date: TODAY, protein: '-10' }, TODAY).errors.protein, /negatif/);
  const r = L.validateDaily({ date: TODAY, protein: '120', kcalIn: '2.200', kcalOut: '' }, TODAY);
  assert.ok(r.ok); assert.equal(r.value.kcalIn, 2200); assert.equal(r.value.kcalOut, null);
  assert.ok(L.validateDaily({ date: TODAY, protein: '', kcalIn: '', kcalOut: '' }, TODAY).errors._form);
  assert.ok(L.validateDaily({ date: TODAY, kcalIn: '10001' }, TODAY).errors.kcalIn);
  assert.ok(L.validateDaily({ date: TODAY, protein: '501' }, TODAY).errors.protein);
});

test('latihan: durasi 1-600 dan nama "lainnya" wajib', () => {
  const base = { date: TODAY, type: 'gym', duration: '60' };
  assert.ok(L.validateLog(base, TODAY).ok);
  assert.ok(L.validateLog({ ...base, duration: '0' }, TODAY).errors.duration);
  assert.ok(L.validateLog({ ...base, duration: '601' }, TODAY).errors.duration);
  assert.ok(L.validateLog({ ...base, type: 'lainnya', name: '' }, TODAY).errors.name);
  assert.ok(L.validatePlanItem({ day: '3', type: 'lainnya', name: 'Renang' }).ok);
  assert.ok(L.validatePlanItem({ day: '8', type: 'gym' }).errors.day);
});

test('pengaturan: batas dan urutan defisit', () => {
  assert.ok(L.validateSettings({ proteinFactor: '1,8', deficitMin: '200', deficitMax: '400' }).ok);
  assert.ok(L.validateSettings({ proteinFactor: '5', deficitMin: '200', deficitMax: '400' }).errors.proteinFactor);
  assert.ok(L.validateSettings({ proteinFactor: '1,8', deficitMin: '500', deficitMax: '400' }).errors.deficitMax);
});

const base = () => ({ settings: { ...L.DEFAULT_SETTINGS }, weighins: [], daily: [], plan: [], logs: [] });

test('ringkasan: kosong', () => {
  const s = L.weekSummary(base(), '2026-12-14', TODAY);
  assert.equal(s.hasAny, false);
  assert.match(s.advice, /Mulai/);
});

test('ringkasan: minggu tanpa timbang memakai hasil terakhir + saran timbang', () => {
  const d = base();
  d.weighins.push({ date: '2026-12-07', weight: 70, bmi: 22, bodyFat: 22, muscle: 54, visceral: 4, bodyAge: 39, bodyScore: 78 });
  const s = L.weekSummary(d, '2026-12-14', TODAY);
  assert.equal(s.current.date, '2026-12-07');
  assert.equal(s.weighedThisWeek, false);
  assert.match(s.advice, /Timbang di gym/);
  assert.equal(s.protein.target, 70 * 1.8);
});

test('ringkasan: perubahan dibanding timbang sebelumnya', () => {
  const d = base();
  d.weighins.push({ date: '2026-12-07', weight: 70.5, bmi: 22.2, bodyFat: 22.6, muscle: 53.8, visceral: 4, bodyAge: 40, bodyScore: 77 });
  d.weighins.push({ date: '2026-12-14', weight: 70, bmi: 22.1, bodyFat: 22, muscle: 54, visceral: 4, bodyAge: 39, bodyScore: 78 });
  const s = L.weekSummary(d, '2026-12-14', TODAY);
  assert.equal(s.weighedThisWeek, true);
  assert.equal(s.deltas.weight, -0.5);
  assert.equal(s.deltas.bodyFat, -0.6);
  assert.equal(s.deltas.muscle, 0.2);
  assert.equal(s.deltas.visceral, 0);
});

function weekData(over) {
  const d = base();
  d.weighins.push({ date: '2026-12-14', weight: 70, bmi: 22.1, bodyFat: 22, muscle: 54, visceral: 4, bodyAge: 39, bodyScore: 78 });
  for (let i = 0; i < 5; i++) d.daily.push({ date: L.addDays('2026-12-14', i), protein: over.protein, kcalIn: over.kin, kcalOut: over.kout });
  return d;
}

test('saran: protein di bawah 90% target', () => {
  const s = L.weekSummary(weekData({ protein: 100, kin: 2200, kout: 2500 }), '2026-12-14', TODAY); // target 126, 100 = 79%
  assert.match(s.advice, /protein/i);
});
test('saran: defisit terlalu besar / kurang / surplus / sesuai', () => {
  assert.match(L.weekSummary(weekData({ protein: 126, kin: 1800, kout: 2500 }), '2026-12-14', TODAY).advice, /melebihi batas/);
  assert.match(L.weekSummary(weekData({ protein: 126, kin: 2400, kout: 2500 }), '2026-12-14', TODAY).advice, /baru 100 kkal/);
  assert.match(L.weekSummary(weekData({ protein: 126, kin: 2700, kout: 2500 }), '2026-12-14', TODAY).advice, /surplus/);
  const ok = L.weekSummary(weekData({ protein: 126, kin: 2200, kout: 2500 }), '2026-12-14', TODAY);
  assert.equal(ok.calories.status, 'sesuai');
  assert.equal(ok.calories.net, -1500);
  assert.match(ok.advice, /sudah baik/);
});
test('saran: sesi tertinggal dihitung sampai hari ini saja (minggu berjalan)', () => {
  const d = weekData({ protein: 126, kin: 2200, kout: 2500 });
  d.plan = [{ id: 'a', day: 1, type: 'gym', name: '' }, { id: 'b', day: 5, type: 'tenis', name: '' }, { id: 'c', day: 6, type: 'padel', name: '' }];
  // hari ini Jumat (5): rencana hingga hari ini = 2 (Senin, Jumat); belum ada log
  let s = L.weekSummary(d, '2026-12-14', TODAY);
  assert.equal(s.sessions.plannedSoFar, 2);
  assert.equal(s.sessions.planned, 3);
  assert.match(s.advice, /Baru 0 dari 2/);
  d.logs.push({ id: L.logId('a', '2026-12-14'), date: '2026-12-14', type: 'gym', name: '', duration: 60, planId: 'a' });
  d.logs.push({ id: L.logId('b', '2026-12-18'), date: '2026-12-18', type: 'tenis', name: '', duration: 70, planId: 'b' });
  d.logs.push({ id: 'x', date: '2026-12-16', type: 'lainnya', name: 'Lari', duration: 30, planId: null });
  s = L.weekSummary(d, '2026-12-14', TODAY);
  assert.equal(s.sessions.done, 2); assert.equal(s.sessions.extra, 1); assert.equal(s.sessions.minutes, 160);
  assert.match(s.advice, /sudah baik/);
});
test('ringkasan: hari dengan kalori keluar kosong tidak ikut selisih', () => {
  const d = weekData({ protein: 126, kin: 2200, kout: 2500 });
  d.daily.push({ date: '2026-12-19', protein: 100, kcalIn: 2000, kcalOut: null });
  const s = L.weekSummary(d, '2026-12-14', TODAY);
  assert.equal(s.calories.days, 5);
});

test('data contoh valid, deterministik, dan lolos validasi cadangan', () => {
  const a = L.generateSample(TODAY), b = L.generateSample(TODAY);
  assert.deepEqual(a, b);
  assert.equal(a.weighins.length, 4);
  const bk = L.makeBackup({ ...a }, '2026-12-18T00:00:00Z');
  const v = L.validateBackup(JSON.parse(JSON.stringify(bk)), TODAY);
  assert.ok(v.ok, JSON.stringify(v.errors));
  const s = L.weekSummary(a, L.weekStart(TODAY), TODAY);
  assert.ok(s.weighedThisWeek);
  assert.ok(s.advice.length > 10);
});

test('pulihkan: file salah ditolak tanpa mengubah apa pun', () => {
  assert.equal(L.validateBackup({ foo: 1 }, TODAY).ok, false);
  assert.equal(L.validateBackup(null, TODAY).ok, false);
  const bk = L.makeBackup(L.generateSample(TODAY), 'x');
  bk.data.weighins[0].bodyFat = 99;
  const v = L.validateBackup(bk, TODAY);
  assert.equal(v.ok, false);
  assert.match(v.errors[0], /Body Fat/);
  const bk2 = L.makeBackup(L.generateSample(TODAY), 'x'); delete bk2.data.logs;
  assert.equal(L.validateBackup(bk2, TODAY).ok, false);
});

test('pulihkan: gabung memakai versi file pada tanggal sama dan memetakan id rencana', () => {
  const existing = base();
  existing.weighins.push({ date: '2026-12-07', weight: 71, bmi: 22.4, bodyFat: 23, muscle: 53, visceral: 5, bodyAge: 41, bodyScore: 74 });
  existing.plan.push({ id: 'e1', day: 1, type: 'gym', name: '' });
  existing.logs.push({ id: L.logId('e1', '2026-12-07'), date: '2026-12-07', type: 'gym', name: '', duration: 50, planId: 'e1' });
  const inc = base();
  inc.weighins.push({ date: '2026-12-07', weight: 70, bmi: 22.1, bodyFat: 22, muscle: 54, visceral: 4, bodyAge: 39, bodyScore: 78 });
  inc.weighins.push({ date: '2026-12-14', weight: 69.5, bmi: 22, bodyFat: 21.5, muscle: 54, visceral: 4, bodyAge: 39, bodyScore: 79 });
  inc.plan.push({ id: 'f1', day: 1, type: 'gym', name: '' }, { id: 'f2', day: 3, type: 'lainnya', name: 'Renang' });
  inc.logs.push({ id: L.logId('f1', '2026-12-14'), date: '2026-12-14', type: 'gym', name: '', duration: 65, planId: 'f1' });
  const m = L.mergeData(existing, inc);
  assert.equal(m.weighins.length, 2);
  assert.equal(m.weighins[0].weight, 70);
  assert.equal(m.plan.length, 2);                       // gym Senin tidak dobel
  assert.equal(m.logs.find((l) => l.date === '2026-12-14').planId, 'e1'); // dipetakan ke id yang ada
  assert.equal(m.logs.length, 2);
});
