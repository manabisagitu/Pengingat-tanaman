import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';

const native = Capacitor.isNativePlatform();
const CATALOG = [
  // nama, emoji, interval hari: siram, semprot daun, pupuk, pangkas (0 = mati)
  ['Monstera', '🌿', 5, 3, 30, 60], ['Aglonema', '🍃', 3, 2, 30, 60],
  ['Lidah Mertua', '🪴', 14, 0, 60, 0], ['Kaktus', '🌵', 14, 0, 60, 0],
  ['Anggrek', '🌸', 4, 2, 14, 0], ['Mawar', '🌹', 1, 0, 14, 30],
  ['Sirih Gading', '🌱', 4, 3, 30, 45], ['Cabai', '🌶️', 1, 0, 14, 30],
  ['Tomat', '🍅', 1, 0, 14, 21], ['Lidah Buaya', '🎍', 10, 0, 60, 0],
];
const TASKS = [
  { key: 'siram', label: 'Siram', icon: '💧' },
  { key: 'semprot', label: 'Semprot daun', icon: '💦' },
  { key: 'pupuk', label: 'Beri pupuk', icon: '🧪' },
  { key: 'pangkas', label: 'Pangkas', icon: '✂️' },
];

let state = { onboarded: false, time: '07:00', plants: [], streak: 0, lastDone: '' };
let view = 'welcome';
let picked = [];      // tanaman terpilih saat menambah
let queue = [];       // antrean tanaman yang perlu difoto
let draft = null;
let current = null;   // id tanaman di halaman detail
let permission = 'prompt';

/* ---------- tanggal ---------- */
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const today = () => iso(new Date());
const diff = s => Math.round((parse(s) - parse(today())) / 864e5);
const when = s => { const n = diff(s); return n < 0 ? `Telat ${-n} hari` : n === 0 ? 'Hari ini' : n === 1 ? 'Besok' : `${n} hari lagi`; };

/* ---------- penyimpanan (IndexedDB, muat banyak foto) ---------- */
const db = new Promise((ok, fail) => {
  const r = indexedDB.open('tanaman', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => fail(r.error);
});
async function load() {
  const d = await db;
  return new Promise((ok, fail) => {
    const r = d.transaction('kv').objectStore('kv').get('state');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
async function save() {
  const d = await db;
  await new Promise((ok, fail) => {
    const t = d.transaction('kv', 'readwrite');
    t.objectStore('kv').put(state, 'state');
    t.oncomplete = ok;
    t.onerror = () => fail(t.error);
  });
}

/* ---------- notifikasi ---------- */
const CHANNEL = 'perawatan';
async function checkPermission() {
  if (native) permission = (await LocalNotifications.checkPermissions()).display;
  else permission = window.Notification?.permission ?? 'denied';
}
async function askPermission() {
  if (native) permission = (await LocalNotifications.requestPermissions()).display;
  else permission = (await window.Notification?.requestPermission()) ?? 'denied';
  await reschedule();
}
// Satu notifikasi ringkasan per hari, untuk 60 hari ke depan.
async function reschedule() {
  if (!native) return;
  const { notifications } = await LocalNotifications.getPending();
  if (notifications.length) await LocalNotifications.cancel({ notifications: notifications.map(n => ({ id: n.id })) });
  if (permission !== 'granted') return;
  await LocalNotifications.createChannel({ id: CHANNEL, name: 'Perawatan tanaman', importance: 4, visibility: 1 });
  const [h, m] = state.time.split(':').map(Number);
  const list = [];
  for (let i = 0; i < 60; i++) {
    const day = addDays(today(), i);
    const at = parse(day); at.setHours(h, m, 0, 0);
    if (at <= new Date()) continue;
    const due = [];
    for (const p of state.plants) for (const t of TASKS) {
      const x = p.tasks[t.key];
      if (x.every && x.next <= day) due.push(`${t.icon} ${t.label} ${p.name}`);
    }
    if (!due.length) continue;
    list.push({
      id: i + 1, channelId: CHANNEL,
      title: `🌱 ${due.length} tugas untuk tanamanmu`,
      body: due.join(', '), largeBody: due.join('\n'),
      schedule: { at, allowWhileIdle: true },
      isExactNotification: false,
    });
  }
  if (list.length) await LocalNotifications.schedule({ notifications: list });
}
async function testNotification() {
  if (permission !== 'granted') await askPermission();
  if (permission !== 'granted') return alert('Izin notifikasi belum diberikan. Aktifkan di Pengaturan HP.');
  if (!native) return new Notification('🌱 Tes notifikasi', { body: 'Berhasil!' });
  await LocalNotifications.schedule({ notifications: [{ id: 999, channelId: CHANNEL, title: '🌱 Tes notifikasi', body: 'Berhasil! Tanamanmu akan diingatkan.', schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true }, isExactNotification: false }] });
  alert('Notifikasi tes akan muncul beberapa detik lagi.');
}
async function commit() {
  await save();
  render();
  try { await reschedule(); } catch (e) { console.error(e); }
}

/* ---------- tampilan ---------- */
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const bg = p => p.photo ? `style="background-image:url('${p.photo}')"` : '';
const face = p => p.photo ? '' : p.emoji;

const views = {
  welcome: () => `<div class="center"><div class="big">🪴</div>
    <h1>Tanaman sehat,<br><span class="hi">tak lupa disiram.</span></h1>
    <p class="mute" style="margin:14px 0 26px">Pilih tanamanmu, foto, lalu biarkan kami yang mengingatkan.</p>
    <button class="btn" data-a="go" data-v="pick">Mulai 🌱</button></div>`,

  pick: () => `<h1>Pilih <span class="hi">tanaman</span></h1><p class="mute">Boleh lebih dari satu.</p>
    <div class="grid">${[...CATALOG, ...picked.filter(p => !CATALOG.includes(p))].map(c =>
      `<button class="pick ${picked.includes(c) ? 'on' : ''}" data-a="pick" data-v="${esc(c[0])}"><span class="em">${c[1]}</span><b>${esc(c[0])}</b><span class="mute">siram tiap ${c[2]} hari</span></button>`).join('')}</div>
    <h2>Tidak ada di daftar?</h2>
    <div class="row"><input id="custom" type="text" maxlength="30" placeholder="Nama tanaman lain"><button class="chip on" data-a="custom">Tambah</button></div>
    <button class="btn" data-a="next" ${picked.length ? '' : 'disabled'}>Lanjut (${picked.length})</button>
    ${state.onboarded ? '<button class="btn ghost" data-a="go" data-v="home">Batal</button>' : ''}`,

  photo: () => `<p class="mute">${queue.length} tanaman lagi</p><h1>Foto <span class="hi">${esc(draft.type)}</span>-mu</h1>
    <div class="photo" ${bg(draft)}>${face(draft)}</div>
    <div class="row">
      <label class="btn">📷 Kamera<input hidden type="file" accept="image/*" capture="environment" data-c="photo"></label>
      <label class="btn ghost">🖼️ Galeri<input hidden type="file" accept="image/*" data-c="photo"></label>
    </div>
    <h2>Nama panggilan</h2><input id="name" type="text" maxlength="30" value="${esc(draft.name)}" data-c="name">
    <h2>Terakhir disiram?</h2>
    <div class="chips">${[[0, 'Hari ini'], [1, 'Kemarin'], [99, 'Sudah lama / lupa']].map(([v, l]) =>
      `<button class="chip ${draft.last === v ? 'on' : ''}" data-a="last" data-v="${v}">${l}</button>`).join('')}</div>
    <button class="btn" data-a="savePlant">${draft.photo ? 'Simpan' : 'Simpan tanpa foto'}</button>`,

  notify: () => `<div class="center"><div class="big">🔔</div><h1>Izinkan <span class="hi">notifikasi</span></h1>
    <p class="mute" style="margin:14px 0 20px">Supaya kami bisa mengingatkan walau aplikasi ditutup.</p>
    <label class="mute">Jam pengingat harian<input type="time" value="${state.time}" data-c="time"></label>
    <button class="btn" data-a="allow">Izinkan notifikasi</button>
    <button class="btn ghost" data-a="finish">Nanti saja</button></div>`,

  home: () => {
    const all = state.plants.flatMap(p => TASKS.filter(t => p.tasks[t.key].every).map(t => ({ p, t, next: p.tasks[t.key].next })));
    const due = all.filter(x => diff(x.next) <= 0).sort((a, b) => a.next.localeCompare(b.next));
    const soon = all.filter(x => diff(x.next) > 0).sort((a, b) => a.next.localeCompare(b.next)).slice(0, 3);
    const streak = state.lastDone && diff(state.lastDone) >= -1 ? state.streak : 0;
    const hour = new Date().getHours();
    const row = (x, btn) => `<div class="task"><div class="ava" ${bg(x.p)}>${face(x.p)}</div>
      <div class="grow"><b>${x.t.icon} ${x.t.label}</b><div class="mute">${esc(x.p.name)} · <span class="${diff(x.next) < 0 ? 'late' : ''}">${when(x.next)}</span></div></div>
      ${btn ? `<button class="done" data-a="done" data-id="${x.p.id}" data-v="${x.t.key}">✓ Sudah</button>` : ''}</div>`;
    return `<p class="mute">Selamat ${hour < 11 ? 'pagi' : hour < 15 ? 'siang' : hour < 18 ? 'sore' : 'malam'} 👋</p>
      <h1>Kebun <span class="hi">kamu</span></h1>
      <div class="stats">
        <div class="stat" style="background:var(--lime)"><b>${state.plants.length}</b>Tanaman</div>
        <div class="stat" style="background:var(--sky)"><b>${due.length}</b>Tugas hari ini</div>
        <div class="stat" style="background:var(--sun)"><b>${streak}🔥</b>Hari beruntun</div>
      </div>
      ${permission !== 'granted' ? '<button class="btn ghost" data-a="allow">🔔 Aktifkan notifikasi</button>' : ''}
      <h2>Perlu dirawat</h2>
      ${due.map(x => row(x, true)).join('') || '<div class="box center">✨ Semua tanaman sudah terawat.</div>'}
      ${soon.length ? '<h2>Berikutnya</h2>' + soon.map(x => row(x, false)).join('') : ''}
      <h2>Tanamanku</h2>
      <div class="grid">${state.plants.map(p => `<button class="plant" data-a="open" data-id="${p.id}"><div class="img" ${bg(p)}>${face(p)}</div>
        <div class="info"><b>${esc(p.name)}</b><span class="mute">${p.tasks.siram.every ? '💧 ' + when(p.tasks.siram.next) : 'Tanpa jadwal siram'}</span></div></button>`).join('')}</div>
      <h2>Pengaturan</h2>
      <div class="box"><label class="mute">Jam pengingat harian<input type="time" value="${state.time}" data-c="time"></label>
        <button class="btn ghost" data-a="test">Tes notifikasi</button></div>
      <button class="fab" data-a="add">＋ Tambah tanaman</button>`;
  },

  detail: () => {
    const p = state.plants.find(x => x.id === current);
    return `<button class="chip" data-a="go" data-v="home">← Kembali</button>
      <div class="photo" ${bg(p)}>${face(p)}</div>
      <label class="btn ghost">🖼️ Ganti foto<input hidden type="file" accept="image/*" data-c="rephoto"></label>
      <h1 style="margin-top:18px">${esc(p.name)}</h1><p class="mute">${esc(p.type)}</p>
      <h2>Jadwal (setiap … hari, 0 = mati)</h2>
      ${TASKS.map(t => { const x = p.tasks[t.key]; return `<div class="box row"><div class="grow"><b>${t.icon} ${t.label}</b><div class="mute">${x.every ? when(x.next) : 'Mati'}</div></div>
        <input type="number" inputmode="numeric" min="0" max="365" value="${x.every}" data-c="every" data-v="${t.key}">
        ${x.every ? `<button class="done" data-a="done" data-id="${p.id}" data-v="${t.key}">✓</button>` : ''}</div>`; }).join('')}
      <button class="btn danger" data-a="remove">Hapus tanaman</button>`;
  },
};

function render() { document.getElementById('app').innerHTML = views[view](); }
function go(v) { view = v; render(); window.scrollTo(0, 0); }

function nextDraft() {
  const c = queue.shift();
  if (!c) { picked = []; return state.onboarded ? go('home') : go('notify'); }
  draft = { type: c[0], emoji: c[1], intervals: c.slice(2), name: c[0], photo: '', last: 0 };
  go('photo');
}

// Kecilkan foto agar hemat penyimpanan.
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, 800 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8);
  } finally { URL.revokeObjectURL(url); }
}

const actions = {
  go: el => go(el.dataset.v),
  add: () => { picked = []; go('pick'); },
  pick: el => {
    const c = picked.find(x => x[0] === el.dataset.v) || CATALOG.find(x => x[0] === el.dataset.v);
    picked = picked.includes(c) ? picked.filter(x => x !== c) : [...picked, c];
    render();
  },
  custom: () => {
    const n = document.getElementById('custom').value.trim();
    if (n && ![...CATALOG, ...picked].some(c => c[0].toLowerCase() === n.toLowerCase())) picked.push([n, '🌼', 3, 0, 30, 0]);
    render();
  },
  next: () => { queue = [...picked]; nextDraft(); },
  last: el => { draft.last = Number(el.dataset.v); render(); },
  savePlant: async () => {
    const now = today();
    const tasks = {};
    TASKS.forEach((t, i) => {
      const every = draft.intervals[i];
      let next = addDays(now, every);
      if (t.key === 'siram') next = draft.last === 99 ? now : addDays(now, Math.max(0, every - draft.last));
      tasks[t.key] = { every, next };
    });
    state.plants.push({ id: Date.now(), type: draft.type, emoji: draft.emoji, name: draft.name.trim() || draft.type, photo: draft.photo, tasks });
    await save();
    nextDraft();
  },
  allow: async () => {
    await askPermission();
    if (!state.onboarded) return actions.finish();
    if (permission !== 'granted') alert('Izin ditolak. Aktifkan lewat Pengaturan HP → Aplikasi → Pengingat Tanaman → Notifikasi.');
    render();
  },
  finish: async () => { state.onboarded = true; view = 'home'; await commit(); },
  open: el => { current = Number(el.dataset.id); go('detail'); },
  done: async el => {
    const x = state.plants.find(p => p.id === Number(el.dataset.id)).tasks[el.dataset.v];
    x.next = addDays(today(), x.every);
    if (state.lastDone !== today()) {
      state.streak = state.lastDone && diff(state.lastDone) === -1 ? state.streak + 1 : 1;
      state.lastDone = today();
    }
    await commit();
  },
  remove: async () => {
    if (!confirm('Hapus tanaman ini?')) return;
    state.plants = state.plants.filter(p => p.id !== current);
    view = 'home';
    await commit();
  },
  test: () => testNotification(),
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (el) actions[el.dataset.a](el);
});
document.addEventListener('input', e => { if (e.target.dataset.c === 'name') draft.name = e.target.value; });
document.addEventListener('change', async e => {
  const el = e.target;
  const c = el.dataset.c;
  if (c === 'photo' || c === 'rephoto') {
    if (!el.files[0]) return;
    let photo;
    try { photo = await shrink(el.files[0]); } catch { return alert('Foto tidak bisa dibaca, coba foto lain.'); }
    if (c === 'photo') { draft.photo = photo; render(); }
    else { state.plants.find(p => p.id === current).photo = photo; await commit(); }
  }
  if (c === 'time' && el.value) { state.time = el.value; await save(); await reschedule(); }
  if (c === 'every') {
    const x = state.plants.find(p => p.id === current).tasks[el.dataset.v];
    x.every = Math.min(365, Math.max(0, Math.round(Number(el.value) || 0)));
    x.next = addDays(today(), x.every);
    await commit();
  }
});

(async () => {
  state = { ...state, ...(await load()) };
  await checkPermission();
  view = state.onboarded ? 'home' : state.plants.length ? 'notify' : 'welcome';
  render();
  if (!native) return;
  App.addListener('backButton', () => {
    if (view === 'detail' || (view === 'pick' && state.onboarded)) go('home');
    else App.exitApp();
  });
  App.addListener('resume', async () => {
    await checkPermission();
    if (view === 'home') render();
    await reschedule();
  });
  await reschedule();
})();
