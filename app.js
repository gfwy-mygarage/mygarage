'use strict';
(() => {
const VERSION = '1.0.3';
const CFG = Object.assign({feedbackUrl: '', nudgeAfterDays: 14, nudgeAfterEntries: 10}, window.MYGARAGE_CONFIG || {});
const TYPES = ['Service', 'Repair', 'Tyres', 'Mod', 'Fuel', 'Road tax', 'Insurance', 'Mileage update', 'Other'];
const NO_ITEMS = ['Fuel', 'Road tax', 'Insurance', 'Mileage update'];
const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const PAL = ['#C8102E', '#2E6F8E', '#E07A1F', '#5DB592', '#8A6FB0', '#4A4D55', '#C2185B', '#6D8B2F', '#B8860B', '#455A64'];
const REL = {Me: 'Mine', Wife: 'Wife', Husband: 'Husband', Child: 'Children', Other: 'Others'};
const PIE = {Service: '#B23F14', Maintenance: '#E59A2F', Modifications: '#2E6F8E', 'Road tax': '#5DB592', Insurance: '#8A6FB0', Others: '#9A9184'};
const CAT = {Service: 'Service', Repair: 'Maintenance', Tyres: 'Maintenance', Mod: 'Modifications', 'Road tax': 'Road tax', Insurance: 'Insurance'};
const GENERIC = [
  ['Engine oil & filter', 10000, 12, 'General rule for a modern petrol engine. Check your owner’s manual.'],
  ['Tyre rotation', 10000, 0, 'Rotate at every service.'],
  ['Engine air filter', 20000, 24, 'Dusty roads need it sooner.'],
  ['Cabin (pollen) filter', 20000, 12, ''],
  ['Brake fluid', 40000, 24, 'Whichever comes first.'],
  ['Spark plugs', 40000, 0, 'Copper plugs; iridium plugs last about 100,000 km.'],
  ['Engine coolant', 40000, 48, ''],
  ['Transmission fluid', 60000, 0, 'Some gearboxes say “lifetime”. Check the manual.'],
  ['Drive belt', 60000, 0, 'Inspect at every service.'],
  ['Timing belt', 100000, 0, 'Only if the engine has a belt, not a chain.']
];

/* ---------- helpers ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = s => { if (s == null) return null; const t = String(s).replace(/[,\s]|RM/gi, ''); return t === '' || isNaN(+t) ? null : +t; };
const km = n => n == null ? '' : Math.round(n).toLocaleString('en-MY') + ' km';
const rm = n => n == null ? '' : 'RM ' + n.toLocaleString('en-MY', {minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2});
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const pDate = s => {
  s = String(s || '');
  let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(+m[1], m[2] - 1, +m[3]);
  m = s.match(/(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})/);
  if (m) { const i = MON.findIndex(x => x.toLowerCase() === m[2].toLowerCase()); if (i >= 0) return new Date(+m[3], i, +m[1]); }
  return null;
};
const fd = d => d ? `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}` : '';
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addMonths = (d, n) => { const x = new Date(d); x.setMonth(x.getMonth() + n); return x; };
const daysAgo = n => { const d = today(); d.setDate(d.getDate() - n); return iso(d); };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);
const DAY = 864e5;
const ownerText = o => o.rel === 'Me' ? 'Me' + (o.name ? ` (${o.name})` : '') : o.rel === 'Wife' ? (o.name ? `${o.name} (wife)` : 'My wife') : o.rel === 'Husband' ? (o.name ? `${o.name} (husband)` : 'My husband') : o.rel === 'Child' ? (o.name ? `${o.name} (child)` : 'My child') : o.rel ? (o.name || 'Someone else') : 'Not set';
const byDateDesc = (a, b) => (b.d || 0) - (a.d || 0) || (b.km || 0) - (a.km || 0);
const genericSched = () => GENERIC.map(([item, int, months, note]) => ({id: uid(), item, int, months, note}));

/* ---------- storage (IndexedDB, with a memory fallback) ---------- */
const store = {
  db: null, mem: {kv: {}, photos: {}}, ok: true,
  open() {
    return new Promise(res => {
      let r;
      try { r = indexedDB.open('mygarage', 1); } catch (_) { this.ok = false; return res(); }
      r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('photos'); };
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => { this.ok = false; res(); };
    });
  },
  tx(s, mode, fn) {
    if (!this.db) return Promise.resolve(fn(null, this.mem[s]));
    return new Promise((ok, no) => {
      const t = this.db.transaction(s, mode), os = t.objectStore(s); let out;
      const r = fn(os); if (r) r.onsuccess = () => out = r.result;
      t.oncomplete = () => ok(out); t.onerror = t.onabort = () => no(t.error);
    });
  },
  get(s, k) { return this.tx(s, 'readonly', (os, m) => os ? os.get(k) : m[k]); },
  put(s, k, v) { return this.tx(s, 'readwrite', (os, m) => os ? os.put(v, k) : (m[k] = v, null)); },
  del(s, k) { return this.tx(s, 'readwrite', (os, m) => os ? os.delete(k) : (delete m[k], null)); },
  clear(s) { return this.tx(s, 'readwrite', (os, m) => os ? os.clear() : (Object.keys(m).forEach(k => delete m[k]), null)); },
  // Swap in a whole garage in one step: either everything is replaced or nothing is.
  replaceAll(data, photos) {
    if (!this.db) { this.mem = {kv: {data}, photos: Object.assign({}, photos)}; return Promise.resolve(); }
    return new Promise((ok, no) => {
      const t = this.db.transaction(['kv', 'photos'], 'readwrite');
      t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error);
      const ps = t.objectStore('photos'); ps.clear();
      Object.entries(photos).forEach(([id, b]) => ps.put(b, id));
      t.objectStore('kv').put(data, 'data');
    });
  },
  async keys(s) { return this.db ? this.tx(s, 'readonly', os => os.getAllKeys()) : Object.keys(this.mem[s]); }
};

let D = null;              // all data
const PH = {};             // photo id -> object URL
const UI = {own: 'all', car: 'all', type: 'all', q: '', more: 0, edit: null};
const persist = async () => {
  await store.put('kv', 'data', D);
  if (navigator.storage && navigator.storage.persist && !D.meta.persistAsked && D.cars.some(c => !c.demo)) {
    D.meta.persistAsked = true; navigator.storage.persist().catch(() => {}); store.put('kv', 'data', D);
  }
};

/* ---------- demo garage ---------- */
function demoData() {
  const s = () => genericSched();
  const a = {id: uid(), demo: true, name: 'Perodua Myvi 1.5 AV', year: '2019', reg: 'DEMO 1', engine: '1.5L', trans: 'Auto', colour: 'Granite Grey', owner: {rel: 'Me', name: ''}, color: '#C8102E', photo: '', hidden: false, sched: s()};
  const b = {id: uid(), demo: true, name: 'Honda City 1.5 V', year: '2017', reg: 'DEMO 2', engine: '1.5L', trans: 'CVT', colour: 'White Orchid', owner: {rel: 'Wife', name: ''}, color: '#2E6F8E', photo: '', hidden: false, sched: s()};
  const c = {id: uid(), demo: true, name: 'Proton Saga 1.3', year: '2021', reg: 'DEMO 3', engine: '1.3L', trans: 'Auto', colour: 'Ruby Red', owner: {rel: 'Child', name: 'Adam'}, color: '#E07A1F', photo: '', hidden: false, sched: s()};
  const it = (car, name) => car.sched.find(x => x.item === name).id;
  const e = (car, days, type, kmv, rmv, extra = {}) => Object.assign({id: uid(), demo: true, car: car.id, date: daysAgo(days), type, km: kmv, rm: rmv, l: null, shop: '', inv: '', next: '', notes: '', done: []}, extra);
  const log = [
    e(a, 400, 'Service', 52100, 210, {shop: 'Demo Auto Service', done: [it(a, 'Engine oil & filter'), it(a, 'Tyre rotation')], notes: 'Oil and filter, rotate tyres'}),
    e(a, 330, 'Road tax', null, 90, {notes: 'Road tax renewed for a year'}),
    e(a, 330, 'Insurance', null, 1150, {notes: 'Comprehensive cover'}),
    e(a, 150, 'Tyres', 60400, 760, {shop: 'Demo Tyre Centre', notes: '4 new tyres, alignment and balancing'}),
    e(a, 60, 'Service', 62050, 380, {shop: 'Demo Auto Service', done: [it(a, 'Engine oil & filter'), it(a, 'Tyre rotation'), it(a, 'Cabin (pollen) filter'), it(a, 'Engine air filter')], next: '72,050 km', notes: 'Full service, air and cabin filters'}),
    e(a, 21, 'Fuel', 63180, 62, {l: 30.5, shop: 'Demo petrol station'}),
    e(a, 5, 'Fuel', 63560, 58, {l: 28.7, shop: 'Demo petrol station'}),
    e(b, 520, 'Service', 98200, 420, {shop: 'Demo Honda Centre', done: [it(b, 'Engine oil & filter'), it(b, 'Brake fluid'), it(b, 'Spark plugs')], notes: 'Major service, brake fluid and plugs'}),
    e(b, 300, 'Repair', 103900, 650, {shop: 'Demo Auto Service', notes: 'Front brake pads and discs'}),
    e(b, 200, 'Mod', null, 480, {shop: 'Demo Accessories', notes: 'Dashcam, front and rear'}),
    e(b, 45, 'Mileage update', 109400, null, {notes: 'Odometer reading'}),
    e(c, 380, 'Service', 18100, 160, {shop: 'Demo Proton Centre', done: [it(c, 'Engine oil & filter')], next: '28,100 km', notes: 'Oil and filter'}),
    e(c, 90, 'Fuel', 26700, 45, {l: 22}),
    e(c, 12, 'Mileage update', 27350, null, {notes: 'Odometer reading'})
  ];
  return {cars: [a, b, c], log};
}
function freshData() {
  const dm = demoData();
  return {format: 1, cars: dm.cars, log: dm.log, meta: {created: Date.now(), firstOpen: Date.now(), added: 0, sinceBackup: 0, lastBackup: 0, bkSnooze: 0, fbDone: false, fbSnooze: 0, fbAsks: 0}};
}

/* ---------- derived values ---------- */
function derive(c) {
  const log = D.log.filter(e => e.car === c.id).map(e => Object.assign({}, e, {d: pDate(e.date)}));
  log.sort(byDateDesc);
  let odoE = null;
  log.forEach(e => { if (e.km != null && (!odoE || e.km > odoE.km)) odoE = e; });
  const odo = odoE ? odoE.km : null;
  const svc = log.find(e => e.type === 'Service');
  // A "next service due" note only counts until a newer service is logged.
  const nextI = log.findIndex(e => e.next), svcI = svc ? log.indexOf(svc) : -1;
  const nextE = nextI >= 0 && !(svcI >= 0 && svcI < nextI) ? log[nextI] : null;
  const sched = (c.sched || []).map(s => {
    const done = log.filter(e => (e.done || []).includes(s.id));
    const kms = done.filter(e => e.km != null).map(e => e.km);
    const lastKm = kms.length ? Math.max(...kms) : null;
    const lastDate = done.length ? done[0].d : null;
    const dueKm = lastKm != null && s.int ? lastKm + s.int : null;
    const leftKm = dueKm != null && odo != null ? dueKm - odo : null;
    const dueDate = lastDate && s.months ? addMonths(lastDate, s.months) : null;
    const leftDays = dueDate ? Math.round((dueDate - today()) / DAY) : null;
    let status, cls, sev;
    if (!done.length) { status = 'No record'; cls = 'nil'; sev = 2; }
    else if ((leftKm != null && leftKm < 0) || (leftDays != null && leftDays < 0)) { status = 'Overdue'; cls = 'bad'; sev = 0; }
    else if ((leftKm != null && leftKm <= 2000) || (leftDays != null && leftDays <= 30)) { status = 'Due soon'; cls = 'warn'; sev = 1; }
    else if (leftKm == null && leftDays == null) { status = 'Add odometer'; cls = 'warn'; sev = 3; }
    else { status = 'OK'; cls = 'ok'; sev = 3; }
    const pctKm = leftKm != null && s.int ? 1 - leftKm / s.int : null;
    const pctD = leftDays != null && s.months ? 1 - leftDays / (s.months * 30.4) : null;
    const pct = Math.max(0, Math.min(1, Math.max(pctKm ?? 0, pctD ?? 0))) * 100;
    return Object.assign({}, s, {lastKm, lastDate, dueKm, leftKm, dueDate, leftDays, status, cls, sev, pct, done: done.length});
  });
  const split = ['Service', 'Maintenance', 'Modifications', 'Road tax', 'Insurance', 'Others'].map(k => ({k, rm: 0}));
  log.forEach(e => { if (e.rm) split.find(s => s.k === (CAT[e.type] || 'Others')).rm += e.rm; });
  const total = split.reduce((a, s) => a + s.rm, 0);
  split.forEach(s => s.share = total ? Math.round(s.rm / total * 100) + '%' : '');
  const must = split.filter(s => !['Modifications', 'Others'].includes(s.k)).reduce((a, s) => a + s.rm, 0);
  const words = c.name.toLowerCase().split(/\s+/).filter(w => w.length >= 3 && !/^\d/.test(w));
  const v = Object.assign({}, c, {
    log, odo, odoAsOf: odoE ? odoE.d : null, lastSvc: svc ? svc.d : null, lastSvcKm: svc ? svc.km : null,
    nextDue: nextE ? nextE.next : '', schedD: sched, split, total, mustdo: {rm: must, share: total ? Math.round(must / total * 100) + '%' : ''},
    short: (c.name.split(/\s+/).slice(1).find(w => !/^\d/.test(w) && w.length > 1)) || c.name,
    keys: [...words, c.reg ? c.reg.toLowerCase().replace(/\s+/g, '') : ''].filter(Boolean)
  });
  v.items = dueItems(v);
  return v;
}

function dueItems(v) {
  const out = [];
  if (v.odo == null) out.push({v, sev: 2, title: 'Odometer reading', sub: 'No reading yet, so km-based items can’t be tracked', tag: 'Add odometer', cls: 'warn'});
  if (v.nextDue) {
    const nd = pDate(v.nextDue);
    const kmDue = num((v.nextDue.match(/^[\d,]+/) || [''])[0]);
    const kmLeft = kmDue != null && v.odo != null ? kmDue - v.odo : null;
    const kmTxt = kmLeft == null ? '' : kmLeft >= 0 ? ` · ${km(kmLeft)} to go` : ` · ${km(-kmLeft)} over`;
    const days = nd ? Math.round((today() - nd) / DAY) : null;
    if ((days != null && days > 0) || (kmLeft != null && kmLeft < 0)) {
      out.push({v, sev: 0, title: 'Next service', sub: (nd ? `Due ${fd(nd)} by date` : `Due at ${km(kmDue)}`) + kmTxt, tag: days > 0 ? plural(days, 'day') + ' late' : km(-kmLeft) + ' over', cls: 'bad'});
    } else if ((days != null && days > -31) || (kmLeft != null && kmLeft <= 2000)) {
      out.push({v, sev: 1, title: 'Next service', sub: (nd ? `Due ${fd(nd)}` : `Due at ${km(kmDue)}`) + kmTxt, tag: days != null && days > -31 ? `in ${plural(-days, 'day')}` : km(kmLeft) + ' left', cls: 'warn'});
    }
  }
  v.schedD.forEach(s => {
    if (s.sev === 0) out.push({v, sev: 0, title: s.item, sub: schedSub(s), tag: s.leftKm != null && s.leftKm < 0 ? km(-s.leftKm) + ' over' : plural(-s.leftDays, 'day') + ' late', cls: 'bad'});
    else if (s.sev === 1) out.push({v, sev: 1, title: s.item, sub: schedSub(s), tag: s.leftKm != null && s.leftKm <= 2000 ? km(s.leftKm) + ' left' : `in ${plural(s.leftDays, 'day')}`, cls: 'warn'});
    else if (s.sev === 2) out.push({v, sev: 2, title: s.item, sub: `${every(s)} · no record yet`, tag: 'No record', cls: 'nil'});
  });
  return out;
}
const every = s => 'Every ' + [s.int ? km(s.int) : '', s.months ? plural(s.months, 'month') : ''].filter(Boolean).join(' or ');
function schedSub(s) {
  if (!s.done) return `${every(s)} · no record yet`;
  const p = [];
  if (s.leftKm != null) p.push(s.leftKm >= 0 ? `${km(s.leftKm)} left` : `${km(-s.leftKm)} over`);
  if (s.leftDays != null) p.push(s.leftDays >= 0 ? `due ${fd(s.dueDate)}` : `was due ${fd(s.dueDate)}`);
  if (!p.length) p.push(`last done ${s.lastKm != null ? 'at ' + km(s.lastKm) : fd(s.lastDate)}`);
  return p.join(' · ');
}

let CACHE = null;
const cars = () => CACHE || (CACHE = D.cars.filter(c => !c.hidden).map(derive));
const hiddenCars = () => D.cars.filter(c => c.hidden);
const carById = id => cars().find(c => c.id === id);
const allItems = () => cars().flatMap(c => c.items).sort((a, b) => a.sev - b.sev);
const changed = () => { CACHE = null; };
const hasDemo = () => D.cars.some(c => c.demo);
const realCars = () => D.cars.filter(c => !c.demo);

/* ---------- photos ---------- */
async function loadPhotos() {
  const ids = await store.keys('photos');
  for (const id of ids) { const b = await store.get('photos', id); if (b) PH[id] = URL.createObjectURL(b); }
}
async function shrink(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, {imageOrientation: 'from-image'}); }
  catch (_) {
    try { bmp = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); }); }
    catch (_) { throw {code: 'decode'}; }
  }
  const w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight;
  const k = Math.min(1, 1600 / Math.max(w, h));
  const cv = document.createElement('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  return new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no({code: 'decode'}), 'image/jpeg', 0.85));
}
async function savePhoto(file) {
  const b = await shrink(file), id = 'p' + uid();
  await store.put('photos', id, b);
  PH[id] = URL.createObjectURL(b);
  return id;
}
async function dropPhoto(id) {
  if (!id) return;
  if (D.cars.some(c => c.photo === id) || D.log.some(e => (e.photos || []).includes(id))) return;
  await store.del('photos', id).catch(() => {});
  if (PH[id]) { URL.revokeObjectURL(PH[id]); delete PH[id]; }
}
const photoErr = e => e && e.code === 'decode' ? 'That photo couldn’t be opened. Try a JPEG or PNG.' : 'The photo couldn’t be saved. Your device may be low on space.';

/* ---------- views ---------- */
const backBtn = (to, label) => `<a class="back" href="#${to}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>${esc(label)}</a>`;
const plusIcon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';

function itemRow(it, showCar) {
  return `<button data-go="car-${esc(it.v.id)}"><span class="dot" style="background:${it.v.color}"></span><span class="grow"><span class="t1" style="display:block">${showCar ? esc(it.v.short) + ' · ' : ''}${esc(it.title)}</span><span class="t2">${esc(it.sub)}</span></span><span class="tag ${it.cls}">${esc(it.tag)}</span></button>`;
}
function carStatus(c) {
  const bad = c.items.filter(i => i.sev === 0);
  if (bad.length === 1) return `<span class="st bad">${esc(bad[0].title)} overdue</span>`;
  if (bad.length) return `<span class="st bad">${bad.length} items overdue</span>`;
  if (c.odo == null) return `<span class="st warn">Add odometer</span>`;
  const soon = c.items.filter(i => i.sev === 1);
  if (soon.length) return `<span class="st warn">${esc(soon[0].title)} due soon</span>`;
  return `<span class="st ok">${c.lastSvc ? 'Serviced ' + esc(fd(c.lastSvc)) : 'All up to date'}</span>`;
}
const carCard = c => `<button class="card car${c.photo && PH[c.photo] ? ' hasph' : ''}" data-go="car-${esc(c.id)}">${c.photo && PH[c.photo] ? `<span class="ph"><img src="${PH[c.photo]}" alt="" loading="lazy"></span>` : ''}<span class="bar" style="background:${c.color}"></span><span class="nm">${esc(c.name)}</span><span class="t2">${esc([c.year, c.reg].filter(Boolean).join(' · '))}</span>${c.owner.rel ? `<span class="t2">Owner: ${esc(ownerText(c.owner))}</span>` : ''}<span class="t1" ${c.odo == null ? 'style="color:var(--mu)"' : ''}>${c.odo == null ? 'No reading yet' : esc(km(c.odo))}</span>${carStatus(c)}</button>`;

function banners() {
  let h = '';
  const m = D.meta, now = Date.now();
  if (hasDemo()) h += `<div class="banner demo"><span class="t1">This is a demo garage</span><span>The cars and records here are made up so you can look around. When you’re ready, start your own garage. Everything you add stays on this device.</span><div class="btns"><button class="btn" data-act="startown">Start my own garage</button></div></div>`;
  const wantBk = realCars().length && m.sinceBackup > 0 && now > m.bkSnooze &&
    (m.sinceBackup >= 10 || (!m.lastBackup && m.added >= 5) || (m.lastBackup && now - m.lastBackup > 30 * DAY));
  if (wantBk) h += `<div class="banner warn"><span class="t1">Back up your garage</span><span>Your records are only on this device. ${m.lastBackup ? `Last backup ${esc(fd(new Date(m.lastBackup)))}, ${plural(m.sinceBackup, 'change')} since.` : `You haven’t made a backup yet.`} Save a backup file somewhere safe, like Google Drive or your email.</span><div class="btns"><button class="btn" data-act="backup">Back up now</button><button class="btn o" data-act="bklater">Later</button></div></div>`;
  const wantFb = CFG.feedbackUrl && !m.fbDone && now > m.fbSnooze && !hasDemo() &&
    (now - m.firstOpen >= CFG.nudgeAfterDays * DAY || m.added >= CFG.nudgeAfterEntries);
  if (wantFb && !wantBk) h += `<div class="banner ok"><span class="t1">How’s MyGarage working for you?</span><span>It takes a minute, and it helps make the app better.</span><div class="btns"><a class="btn" href="${esc(CFG.feedbackUrl)}" target="_blank" rel="noopener" data-act="fbgo">Give feedback</a><button class="btn o" data-act="fblater">Not now</button></div></div>`;
  return h;
}

function vGarage() {
  const cs = cars(), t = today();
  const items = allItems(), over = items.filter(i => i.sev === 0).length;
  const top = items.filter(i => i.sev < 2).slice(0, 4);
  const groups = ['Me', 'Wife', 'Husband', 'Child', 'Other', ''].filter(g => cs.some(c => (c.owner.rel || '') === g));
  if (!groups.includes(UI.own)) UI.own = 'all';
  return `<div class="hd"><div><div class="mu">${DAYS[t.getDay()]}, ${t.getDate()} ${MON[t.getMonth()]}</div><h1>My Garage</h1></div></div>
  ${banners()}
  ${cs.length ? `<h2 style="margin-top:4px">Vehicles <span class="mu" style="font:500 13px Inter,sans-serif">${over ? plural(over, 'item') + ' overdue' : 'Nothing overdue'}</span></h2>
  ${groups.length > 1 ? `<div class="chips" role="group" aria-label="Owner" style="margin-bottom:10px">${[['all', 'Everyone'], ...groups.map(g => [g, REL[g] || 'Owner not set'])].map(([k, l]) => `<button class="chip" data-fown="${esc(k)}" aria-pressed="${UI.own === k}">${esc(l)}</button>`).join('')}</div>` : ''}
  ${groups.filter(g => UI.own === 'all' || UI.own === g).map(g => `${groups.length > 1 ? `<div class="yr">${esc(REL[g] || 'Owner not set')}</div>` : ''}<div class="cars">${cs.filter(c => (c.owner.rel || '') === g).map(carCard).join('')}</div>`).join('')}` :
  `<div class="card empty" style="text-align:center;padding:28px 16px"><div class="t1" style="font-size:16px;color:var(--ink)">Your garage is empty</div><div style="margin-top:4px">Add your first vehicle to start its logbook.</div></div>`}
  <button class="btn ${cs.length ? 'o' : ''}" data-act="newcar" style="margin-top:10px;width:100%">${plusIcon}Add vehicle</button>
  ${cs.length ? `<h2>Needs attention <a href="#due">See all</a></h2>
  <div class="card list">${top.length ? top.map(i => itemRow(i, true)).join('') : '<div class="empty">Nothing due right now.</div>'}</div>` : ''}`;
}

function vDue() {
  const it = allItems(), g = [[0, 'Overdue'], [1, 'Coming up'], [2, 'No record yet']];
  return `<div class="hd"><div><div class="mu">${it.filter(i => i.sev === 0).length} overdue · ${it.filter(i => i.sev === 1).length} coming up</div><h1>Due</h1></div></div>
  ${cars().length ? g.map(([s, label]) => { const xs = it.filter(i => i.sev === s); return `<h2>${label}</h2><div class="card list">${xs.length ? xs.map(i => itemRow(i, true)).join('') : '<div class="empty">None.</div>'}</div>`; }).join('') +
  `<p class="note">Items come from each car’s service schedule. Due soon means within 2,000 km or 30 days. Tick an item under “Done at this visit” when you log a service to reset it.</p>` : '<div class="card empty">Add a vehicle first.</div>'}`;
}

function vCar(id) {
  const c = carById(id);
  if (!c) return `${backBtn('garage', 'Garage')}<p class="mu">That vehicle isn’t in your garage.</p>`;
  const nd = c.nextDue ? (/^\d[\d,]*$/.test(c.nextDue.trim()) ? km(num(c.nextDue)) : c.nextDue) : '—';
  const recent = c.log.slice(0, 5);
  const bad = c.items.filter(i => i.sev < 2);
  const ph = c.photo && PH[c.photo];
  return `${backBtn('garage', 'Garage')}
  <div class="vhero${ph ? ' hasph' : ''}" style="background:${c.color}">
    ${ph ? `<img class="hbg" src="${ph}" alt="">` : ''}
    <button class="phbtn" data-photo="${esc(c.id)}" aria-label="${ph ? 'Change photo' : 'Add photo'}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>${ph ? 'Change photo' : 'Add photo'}</button>
    <div class="sub">${esc([c.year, c.engine, c.trans, c.colour].filter(Boolean).join(' · '))}</div>
    <h1 style="color:#fff">${esc(c.name)}</h1>
    <div class="sub">${esc([c.reg, c.owner.rel ? 'Owner: ' + ownerText(c.owner) : ''].filter(Boolean).join(' · '))}</div>
    <div class="big">${c.odo == null ? 'No reading' : esc(km(c.odo))}</div>
    <div class="sub">${c.odo == null ? 'Add an odometer reading to track km-based items' : 'Odometer as of ' + esc(fd(c.odoAsOf))}</div>
  </div>
  <div class="btns" style="margin-top:12px"><button class="btn" data-add="${esc(c.id)}">Add entry</button><button class="btn o" data-odo="${esc(c.id)}">Update odometer</button><button class="btn o" data-vedit="${esc(c.id)}">Edit vehicle</button></div>
  <div class="kv">
    <div class="card"><span class="t2">Last service</span><b>${c.lastSvc ? esc(fd(c.lastSvc)) : '—'}</b><span class="t2">${c.lastSvcKm != null ? esc(km(c.lastSvcKm)) : ''}</span></div>
    <div class="card"><span class="t2">Next service due</span><b>${esc(nd)}</b></div>
    <div class="card" style="grid-column:1/-1"><span class="t2">Records</span><b>${c.log.length}</b></div>
  </div>
  ${bad.length ? `<h2>Needs attention</h2><div class="card list">${bad.map(i => itemRow(i, false)).join('')}</div>` : ''}
  <h2>Spending</h2>
  ${spendCard(c)}
  <h2>Service schedule <button class="link" data-sched="${esc(c.id)}">Edit</button></h2>
  <div class="card sch">${c.schedD.map(s => {
    return `<details><summary><span class="top"><span class="grow t1">${esc(s.item)}</span><span class="tag ${s.cls}">${esc(s.status)}</span></span>${s.done && (s.leftKm != null || s.leftDays != null) ? `<span class="track"><i style="width:${s.pct.toFixed(1)}%;background:var(--${s.cls === 'bad' ? 'bad' : s.cls === 'warn' ? 'warn' : 'ok'})"></i></span>` : ''}<span class="t2">${esc(schedSub(s))}</span></summary><p>${esc(every(s))}.${s.done ? ` Last done ${s.lastDate ? esc(fd(s.lastDate)) : ''}${s.lastKm != null ? ' at ' + esc(km(s.lastKm)) : ''}.` : ''}${s.note ? ' ' + esc(s.note) : ''}</p></details>`;
  }).join('') || '<div class="empty">No schedule yet. Tap Edit to add one.</div>'}</div>
  <h2>Recent records <button class="link" data-carlog="${esc(c.id)}">See all ${c.log.length}</button></h2>
  <div class="card">${recent.length ? recent.map(entRow).join('') : '<div class="empty">No records yet. Add the first one.</div>'}</div>`;
}

function spendCard(c) {
  const parts = c.split.filter(s => s.rm > 0), tot = c.total;
  if (!tot) return '<div class="card empty">No spending logged yet.</div>';
  const R = 70, C = 2 * Math.PI * R; let off = 0;
  const segs = parts.map(s => { const len = s.rm / tot * C, g = parts.length > 1 ? 1.5 : 0;
    const el = `<circle r="${R}" cx="90" cy="90" fill="none" stroke="${PIE[s.k]}" stroke-width="34" stroke-dasharray="${Math.max(0, len - g).toFixed(2)} ${(C - len + g).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"/>`;
    off += len; return el; }).join('');
  return `<div class="card spend">
    <div class="pie"><svg viewBox="0 0 180 180" role="img" aria-label="Spending split for ${esc(c.name)}"><g transform="rotate(-90 90 90)">${segs}</g></svg>
      <div class="mid"><span class="t2">Total</span><b>${esc(rm(Math.round(tot)))}</b></div></div>
    <div class="leg">${c.split.map(s => `<div><span class="dot" style="background:${PIE[s.k]}"></span><span class="grow">${esc(s.k)}</span><span class="r">${esc(rm(Math.round(s.rm * 100) / 100))}</span><span class="r t2">${esc(s.share)}</span></div>`).join('')}</div>
    <div class="must"><span class="grow">Must-do spend<span class="t2" style="display:block">Everything except mods and others (fuel and extras)</span></span><b>${esc(rm(Math.round(c.mustdo.rm)))}</b><span class="t2">${esc(c.mustdo.share)}</span></div>
  </div>`;
}

function entRow(e) {
  const c = carById(e.car);
  return `<button class="ent" data-edit="${esc(e.id)}">
    <span class="l1"><span class="dot" style="background:${c ? c.color : '#999'}"></span><span class="grow t1">${esc(e.type || 'Entry')} · ${esc(c ? c.short : '')}</span><span class="t2">${esc(e.d ? fd(e.d) : e.date)}</span></span>
    <span class="l1"><span class="grow t2">${esc([e.shop, e.km != null ? km(e.km) : '', e.l != null ? e.l + ' L' : '', (e.photos || []).length ? plural(e.photos.length, 'receipt photo') : ''].filter(Boolean).join(' · '))}</span><span class="t1">${esc(rm(e.rm))}</span></span>
    ${e.notes ? `<span class="nt">${esc(e.notes)}</span>` : ''}</button>`;
}

function vLog() {
  const cs = cars();
  if (UI.car !== 'all' && !carById(UI.car)) UI.car = 'all';
  const types = [...new Set(cs.flatMap(c => c.log.map(e => e.type)).filter(Boolean))].sort();
  const q = UI.q.trim().toLowerCase();
  let es = cs.flatMap(c => c.log).filter(e => (UI.car === 'all' || e.car === UI.car) && (UI.type === 'all' || e.type === UI.type) &&
    (!q || [e.type, e.shop, e.inv, e.notes, e.date, carById(e.car)?.name].join(' ').toLowerCase().includes(q)));
  es.sort(byDateDesc);
  const sum = es.reduce((a, e) => a + (e.rm || 0), 0);
  const lim = 60 + UI.more, shown = es.slice(0, lim);
  let yr = null, body = '';
  shown.forEach(e => {
    const y = e.d ? e.d.getFullYear() : 'Undated';
    if (y !== yr) { if (yr !== null) body += '</div>'; body += `<div class="yr">${y}</div><div class="card">`; yr = y; }
    body += entRow(e);
  });
  if (yr !== null) body += '</div>';
  return `<div class="hd"><div><div class="mu">Every service, repair and fill-up</div><h1>Logbook</h1></div>${cs.length ? `<button class="icon" data-add="${UI.car === 'all' ? '' : esc(UI.car)}" aria-label="Add entry">${plusIcon}</button>` : ''}</div>
  ${cs.length ? `<div class="filters">
    <input class="search" id="q" type="search" placeholder="Search workshop, part, invoice…" value="${esc(UI.q)}" aria-label="Search the logbook">
    <div class="chips" role="group" aria-label="Vehicle">${[['all', 'All', ''], ...cs.map(c => [c.id, c.short, c.color])].map(([id, l, co]) => `<button class="chip" data-fcar="${esc(id)}" aria-pressed="${UI.car === id}">${co ? `<span class="dot" style="background:${co}"></span>` : ''}${esc(l)}</button>`).join('')}</div>
    ${types.length ? `<div class="chips" role="group" aria-label="Type">${['all', ...types].map(t => `<button class="chip" data-ftype="${esc(t)}" aria-pressed="${UI.type === t}">${t === 'all' ? 'All types' : esc(t)}</button>`).join('')}</div>` : ''}
  </div>
  <div class="sum"><span>${plural(es.length, 'record')}</span>${UI.car !== 'all' ? `<span>Spent: ${esc(rm(Math.round(sum * 100) / 100))}</span>` : ''}</div>
  ${body || '<div class="card empty">No records match.</div>'}
  ${es.length > lim ? `<div class="center" style="margin-top:12px"><button class="btn o" data-act="more">Show more (${es.length - lim} left)</button></div>` : ''}` : '<div class="card empty">Add a vehicle first.</div>'}`;
}

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
function vVoice() {
  return `<div class="hd"><div><div class="mu">Say what happened, then check and save</div><h1>Speak an update</h1></div></div>
  <button class="mic" id="mic" aria-label="Start speaking" ${SR ? '' : 'hidden'}><svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>
  <p class="center mu" id="micst">${SR ? 'Tap the mic and speak, or use your keyboard’s mic in the box below.' : 'Tap the box below, then tap the mic on your keyboard and speak. Or just type.'}</p>
  <label class="fld">What happened<textarea id="vt" placeholder="Pumped 30 litres in the Myvi at 63,900 km, RM 62"></textarea></label>
  <div class="btns" style="margin-top:10px"><button class="btn" data-act="parse">Check and save</button><button class="btn o" data-act="clearv">Clear</button></div>
  <div class="ex"><span class="t2">Try saying</span>
    ${voiceExamples().map(x => `<button data-ex="${esc(x)}">“${esc(x)}”</button>`).join('')}
  </div>`;
}
function voiceExamples() {
  const cs = cars();
  if (!cs.length) return ['Pumped 30 litres at 63,900 km, RM 62'];
  const a = cs[0].short.split(' ')[0], b = (cs[1] || cs[0]).short.split(' ')[0];
  const o = cs[0].odo || 50000;
  return [`Pumped 30 litres in the ${a} at ${(Math.round((o + 400) / 100) * 100).toLocaleString('en-MY')} km, RM 62`, `${b} odometer is ${(Math.round(((cs[1] || cs[0]).odo || 50000) / 100) * 100 + 800).toLocaleString('en-MY')} km`, `${a} brake pads changed at Demo Auto Service, RM 180`];
}

let installEvt = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function vMe() {
  const m = D.meta, rc = realCars().length;
  const nRec = D.log.filter(e => !e.demo).length, nPh = Object.keys(PH).length;
  return `<div class="hd"><div><div class="mu">Your data, backups and settings</div><h1>Me</h1></div></div>
  <div class="card list">
    <div><span class="dot" style="background:var(--ok)"></span><span class="grow"><span class="t1" style="display:block">Saved on this device</span><span class="t2">${plural(rc, 'vehicle')} · ${plural(nRec, 'record')}${nPh ? ' · ' + plural(nPh, 'photo') : ''}${hasDemo() ? ' · plus demo cars' : ''}. Nothing is sent anywhere.</span></span></div>
    <div><span class="dot" style="background:${m.lastBackup ? 'var(--ok)' : 'var(--warn)'}"></span><span class="grow"><span class="t1" style="display:block">${m.lastBackup ? 'Last backup ' + esc(fd(new Date(m.lastBackup))) : 'No backup yet'}</span><span class="t2">${m.sinceBackup ? plural(m.sinceBackup, 'change') + ' since then' : m.lastBackup ? 'Up to date' : 'Back up so you don’t lose your records'}</span></span></div>
  </div>
  ${store.ok ? '' : '<div class="banner bad">This browser isn’t letting MyGarage save data (private browsing can do this). Anything you add will be lost when you close it.</div>'}
  <h2>Backup and export</h2>
  <div class="card list">
    <button data-act="backup"><span class="grow"><span class="t1" style="display:block">Back up</span><span class="t2">One file with all your cars, records and photos. Keep it in Google Drive, iCloud or your email.</span></span><span class="t2">↓</span></button>
    <button data-act="restore"><span class="grow"><span class="t1" style="display:block">Restore from backup</span><span class="t2">Load a backup file, for example on a new phone. Replaces what’s on this device.</span></span><span class="t2">↑</span></button>
    <button data-act="csv"><span class="grow"><span class="t1" style="display:block">Export logbook to a spreadsheet</span><span class="t2">A CSV file that opens in Excel or Google Sheets. A one-off copy.</span></span><span class="t2">↓</span></button>
  </div>
  ${CFG.feedbackUrl ? `<h2>Feedback</h2><div class="card list"><a href="${esc(CFG.feedbackUrl)}" target="_blank" rel="noopener" data-act="fbgo"><span class="grow"><span class="t1" style="display:block">Send feedback</span><span class="t2">Tell us what works, what doesn’t and what’s missing.</span></span><span class="t2">↗</span></a></div>` : ''}
  <h2>Install</h2>
  <div class="card" style="padding:14px;font-size:14px;display:grid;gap:10px">
    ${standalone() ? '<span>MyGarage is installed on this device. It works with no internet.</span>' :
      installEvt ? '<span>Install MyGarage so it opens like an app and works offline.</span><div class="btns"><button class="btn" data-act="install">Install MyGarage</button></div>' :
      isIOS() ? '<span>To install on iPhone or iPad: open this page in Safari, tap the Share button, then <b>Add to Home Screen</b>.</span>' :
      '<span>To install: open your browser’s menu and choose <b>Install app</b> or <b>Add to Home screen</b>. Once it’s loaded, MyGarage also works offline in the browser.</span>'}
  </div>
  ${hiddenCars().length ? `<h2>Hidden vehicles</h2><div class="card list">${hiddenCars().map(c => `<div><span class="grow"><span class="t1" style="display:block">${esc(c.name)}</span><span class="t2">Hidden from your garage. Its history is kept.</span></span><button class="btn o" data-unhide="${esc(c.id)}">Show again</button></div>`).join('')}</div>` : ''}
  ${hasDemo() ? `<h2>Demo</h2><div class="card list"><button data-act="cleardemo"><span class="grow"><span class="t1" style="display:block">Remove the demo cars</span><span class="t2">Deletes the made-up cars and their records. Your own cars stay.</span></span></button></div>` : rc ? '' : `<h2>Demo</h2><div class="card list"><button data-act="loaddemo"><span class="grow"><span class="t1" style="display:block">Show the demo garage again</span><span class="t2">Adds three made-up cars to look around with.</span></span></button></div>`}
  <h2>Erase</h2>
  <div class="card" style="padding:14px;display:grid;gap:10px"><span class="t2">Delete every car, record and photo from this device. Make a backup first if you might want them back.</span><div class="btns"><button class="btn o" data-act="erase" style="color:var(--bad)">Erase everything…</button></div></div>
  <p class="note">MyGarage ${VERSION}. Works offline. Your data never leaves this device unless you back it up or export it yourself.</p>`;
}

/* ---------- render & routing ---------- */
function route() { return (location.hash || '#garage').slice(1); }
function render() {
  const r = route(), view = $('view');
  const keepQ = document.activeElement && document.activeElement.id === 'q';
  const vt = $('vt') ? $('vt').value : null;
  view.innerHTML = r.startsWith('car-') ? vCar(r.slice(4)) : r === 'logbook' ? vLog() : r === 'due' ? vDue() : r === 'voice' ? vVoice() : r === 'me' ? vMe() : vGarage();
  const tab = r.startsWith('car-') ? 'garage' : r;
  document.querySelectorAll('nav a').forEach(a => a.setAttribute('aria-current', a.dataset.tab === tab ? 'page' : 'false'));
  if (keepQ && $('q')) { const q = $('q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
  if (vt != null && $('vt')) $('vt').value = vt;
}
let lastRoute = route();
addEventListener('hashchange', () => { const r = route(); if (r !== lastRoute) { scrollTo(0, 0); UI.more = 0; } lastRoute = r; render(); });

/* ---------- entry form ---------- */
let fDone = new Set();
let fPhotos = [], fTouched = [], fSession = 0;   // receipt photos on the open form
function renderRcs() {
  $('f-rcs').innerHTML = fPhotos.filter(id => PH[id]).map((id, i) => `<div class="rc"><button type="button" class="rcimg" data-rcview="${esc(id)}" aria-label="View receipt photo ${i + 1}"><img src="${PH[id]}" alt=""></button><button type="button" class="link" data-rcrm="${esc(id)}" aria-label="Remove receipt photo ${i + 1}">Remove</button></div>`).join('');
}
function closeRview() { $('rview').hidden = true; $('rv-img').removeAttribute('src'); }
function renderDone() {
  const c = carById($('f-car').value), t = $('f-type').value;
  $('f-donewrap').hidden = !c || !c.schedD.length || NO_ITEMS.includes(t);
  $('f-done').innerHTML = c ? c.schedD.map(s => `<button type="button" class="chip" data-done="${esc(s.id)}" aria-pressed="${fDone.has(s.id)}">${esc(s.item)}</button>`).join('') : '';
}
// First step of adding: pick photo, voice, odometer or the full form.
let aCar;
function openAdd(car) {
  if (!cars().length) { toast('Add a vehicle first.'); return; }
  aCar = car && carById(car) ? car : undefined;
  $('ascrim').hidden = false; setTimeout(() => { const b = document.querySelector('#ascrim .way'); if (b) b.focus(); }, 50);
}
const closeA = () => { $('ascrim').hidden = true; };
function chooseWay(w) {
  if (w === 'photo') { $('afile').click(); return; }
  closeA();
  if (w === 'voice') { UI.vcar = aCar; location.hash = 'voice'; }
  else if (w === 'odo') { openForm(null, {car: aCar, type: 'Mileage update', notes: 'Odometer reading'}); setTimeout(() => $('f-km').focus(), 80); }
  else openForm(null, {car: aCar});
}
function openForm(e, preset) {
  const cs = cars();
  if (!cs.length) { toast('Add a vehicle first.'); return; }
  UI.edit = e || null;
  const p = e || preset || {};
  $('f-title').textContent = e ? 'Edit entry' : 'Add entry';
  $('f-car').innerHTML = cs.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
  $('f-car').value = p.car && carById(p.car) ? p.car : (UI.car !== 'all' && carById(UI.car) ? UI.car : cs[0].id);
  const types = [...new Set([...TYPES, ...D.log.map(x => x.type).filter(Boolean)])];
  if (p.type && !types.includes(p.type)) types.push(p.type);
  $('f-type').innerHTML = types.map(t => `<option>${esc(t)}</option>`).join('');
  $('f-type').value = p.type || 'Service';
  $('f-date').value = p.d ? iso(p.d) : p.date || iso(today());
  $('f-km').value = p.km ?? ''; $('f-rm').value = p.rm ?? ''; $('f-l').value = p.l ?? '';
  $('f-shop').value = p.shop || ''; $('f-inv').value = p.inv || ''; $('f-next').value = p.next || ''; $('f-notes').value = p.notes || '';
  fDone = new Set(e ? (e.done || []) : []);
  if (!e && $('f-type').value === 'Service') { const c = carById($('f-car').value); const oil = c && c.schedD.find(s => /oil/i.test(s.item)); if (oil) fDone.add(oil.id); }
  fPhotos = e ? [...(e.photos || [])] : []; fTouched = [...fPhotos]; fSession++; renderRcs(); $('f-save').disabled = false;
  renderDone();
  $('f-del').hidden = !e;
  $('f-msg').textContent = ''; $('f-msg').className = 'msg';
  $('scrim').hidden = false;
  $('form').scrollTop = 0;
  setTimeout(() => $('f-type').focus(), 50);
}
function closeForm() {
  $('scrim').hidden = true; UI.edit = null; fSession++;
  const ids = fTouched; fTouched = []; fPhotos = [];
  ids.forEach(id => dropPhoto(id));   // only removes photos no record uses
}

async function save(ev) {
  ev.preventDefault();
  const car = $('f-car').value, c = carById(car); if (!c) return;
  const date = $('f-date').value;
  if (!date) { $('f-msg').textContent = 'Add a date.'; $('f-msg').className = 'msg e'; return; }
  const n = id => { const x = $(id).value.trim(); return x === '' || isNaN(+x) ? null : +x; };
  const type = $('f-type').value;
  const rec = {car, date, type, km: n('f-km'), rm: n('f-rm'), l: n('f-l'), shop: $('f-shop').value.trim(), inv: $('f-inv').value.trim(),
    next: $('f-next').value.trim(), notes: $('f-notes').value.trim(), photos: [...fPhotos], done: NO_ITEMS.includes(type) ? [] : [...fDone].filter(id => c.schedD.some(s => s.id === id))};
  if (rec.km == null && rec.rm == null && !rec.notes && !rec.done.length && !rec.photos.length) { $('f-msg').textContent = 'Add the mileage, a cost, a note or a receipt photo.'; $('f-msg').className = 'msg e'; return; }
  const wasEdit = !!UI.edit, before = {log: [...D.log], added: D.meta.added, since: D.meta.sinceBackup};
  if (wasEdit) { const i = D.log.findIndex(x => x.id === UI.edit.id); if (i >= 0) D.log[i] = Object.assign({}, D.log[i], rec); }
  else { D.log.push(Object.assign({id: uid()}, rec)); if (!c.demo) D.meta.added++; }
  if (!c.demo) D.meta.sinceBackup++;
  changed();
  try { await persist(); } catch (_) { D.log = before.log; D.meta.added = before.added; D.meta.sinceBackup = before.since; changed(); toast('Couldn’t save on this device. It may be out of space.'); return; }
  closeForm();
  toast(wasEdit ? 'Entry updated' : `Saved to ${c.short}`);
  if ($('vt') && !wasEdit) $('vt').value = '';
  render();
}
async function deleteEntry() {
  const e = UI.edit; if (!e) return;
  if (!confirm('Delete this entry? This can’t be undone.')) return;
  D.log = D.log.filter(x => x.id !== e.id);
  const c = D.cars.find(x => x.id === e.car); if (c && !c.demo) D.meta.sinceBackup++;
  changed(); await persist(); closeForm(); toast('Entry deleted'); render();
}

/* ---------- vehicle form ---------- */
const VF = [['v-make', 'name'], ['v-year', 'year'], ['v-reg', 'reg'], ['v-engine', 'engine'], ['v-trans', 'trans'], ['v-colour', 'colour']];
let vEdit = null, vPhoto = '';
function showPrev() {
  $('v-phprev').innerHTML = vPhoto && PH[vPhoto] ? `<img src="${PH[vPhoto]}" alt="Vehicle photo">` : '<span>No photo</span>';
  $('v-phrm').hidden = !vPhoto;
}
function openVForm(c) {
  vEdit = c ? D.cars.find(x => x.id === c.id) : null;
  $('v-title').textContent = vEdit ? 'Edit vehicle' : 'Add vehicle';
  VF.forEach(([id, k]) => $(id).value = vEdit ? vEdit[k] || '' : '');
  vPhoto = vEdit ? vEdit.photo : ''; showPrev();
  $('v-rel').value = vEdit ? (vEdit.owner.rel || '') : 'Me'; $('v-oname').value = vEdit ? vEdit.owner.name : '';
  $('v-danger').hidden = !vEdit; $('v-del').hidden = true; $('v-confirm').value = '';
  vmsg(vEdit ? '' : 'It starts with a general service schedule you can edit.');
  $('v-save').disabled = false; $('v-save').textContent = vEdit ? 'Save changes' : 'Add vehicle';
  $('vscrim').hidden = false; setTimeout(() => $('v-make').focus(), 50);
}
const closeV = () => { $('vscrim').hidden = true; vEdit = null; };
const vmsg = (t, e) => { $('v-msg').textContent = t; $('v-msg').className = 'msg' + (e ? ' e' : ''); };

async function saveVehicle(ev) {
  ev.preventDefault();
  const make = $('v-make').value.trim();
  if (!make) { vmsg('Add the make and model.', 1); return; }
  const vals = {}; VF.forEach(([id, k]) => vals[k] = $(id).value.trim());
  vals.owner = {rel: $('v-rel').value, name: $('v-oname').value.trim()};
  let target;
  if (vEdit) {
    const old = vEdit.photo;
    Object.assign(vEdit, vals, {photo: vPhoto});
    target = vEdit;
    if (old && old !== vPhoto) setTimeout(() => dropPhoto(old));
    if (!vEdit.demo) D.meta.sinceBackup++;
  } else {
    const used = D.cars.map(c => c.color);
    target = Object.assign({id: uid(), photo: vPhoto, hidden: false, color: PAL.find(p => !used.includes(p)) || PAL[D.cars.length % PAL.length], sched: genericSched()}, vals);
    D.cars.push(target); D.meta.sinceBackup++;
  }
  changed();
  try { await persist(); } catch (_) { vmsg('Couldn’t save on this device. It may be out of space.', 1); return; }
  const isNew = !vEdit;
  closeV(); toast(isNew ? `${make} added` : 'Vehicle details saved');
  if (isNew) location.hash = 'car-' + target.id; else render();
}
async function setHidden(id, hidden) {
  const c = D.cars.find(x => x.id === id); if (!c) return;
  c.hidden = hidden; changed(); await persist(); closeV();
  toast(hidden ? 'Vehicle hidden. Bring it back from the Me tab.' : 'Vehicle is back in your garage');
  if (hidden) location.hash = 'garage'; render();
}
async function deleteVehicle() {
  const c = vEdit; if (!c) return;
  if ($('v-confirm').value.trim().toUpperCase() !== 'DELETE') { vmsg('Type DELETE to confirm.', 1); return; }
  const rcs = D.log.filter(e => e.car === c.id).flatMap(e => e.photos || []);
  D.cars = D.cars.filter(x => x.id !== c.id); D.log = D.log.filter(e => e.car !== c.id);
  if (!c.demo) D.meta.sinceBackup++;
  changed(); await persist(); for (const p of [c.photo, ...rcs]) await dropPhoto(p);
  closeV(); toast(`${c.name} deleted`); location.hash = 'garage'; render();
}

/* ---------- schedule editor ---------- */
let sCar = null;
const sRow = s => `<div class="srow" data-sid="${esc(s.id)}">
  <label class="fld">Item<input class="s-item" type="text" value="${esc(s.item)}" required></label>
  <label class="fld">Every km<input class="s-int" type="number" inputmode="numeric" min="0" step="500" value="${s.int || ''}"></label>
  <label class="fld">Months<input class="s-mon" type="number" inputmode="numeric" min="0" step="1" value="${s.months || ''}"></label>
  <button type="button" class="rm" data-srm aria-label="Remove ${esc(s.item || 'item')}">✕</button>
  <label class="fld note-in">Note<input class="s-note" type="text" value="${esc(s.note || '')}" placeholder="Optional"></label></div>`;
function openSched(id) {
  sCar = D.cars.find(x => x.id === id); if (!sCar) return;
  $('s-title').textContent = 'Schedule · ' + sCar.name;
  $('s-rows').innerHTML = sCar.sched.map(sRow).join('');
  $('s-msg').textContent = ''; $('sscrim').hidden = false;
}
const closeS = () => { $('sscrim').hidden = true; sCar = null; };
async function saveSched(ev) {
  ev.preventDefault(); if (!sCar) return;
  const rows = [...$('s-rows').querySelectorAll('.srow')].map(r => ({id: r.dataset.sid, item: r.querySelector('.s-item').value.trim(),
    int: num(r.querySelector('.s-int').value) || 0, months: num(r.querySelector('.s-mon').value) || 0, note: r.querySelector('.s-note').value.trim()})).filter(r => r.item);
  if (rows.some(r => !r.int && !r.months)) { $('s-msg').textContent = 'Give every item a km or months interval.'; $('s-msg').className = 'msg e'; return; }
  sCar.sched = rows; if (!sCar.demo) D.meta.sinceBackup++;
  changed(); await persist(); closeS(); toast('Schedule saved'); render();
}

/* ---------- backup / restore / export ---------- */
const blobToData = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
async function dataToBlob(u) { return (await fetch(u)).blob(); }
async function deliver(blob, name) {
  const file = new File([blob], name, {type: blob.type});
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare && navigator.canShare({files: [file]})) {
    try { await navigator.share({files: [file], title: name}); return true; }
    catch (e) { if (e && e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return true;
}
async function backup() {
  try {
    const photos = {};
    for (const id of await store.keys('photos')) { const b = await store.get('photos', id); if (b) photos[id] = await blobToData(b); }
    const data = Object.assign({}, D, {meta: Object.assign({}, D.meta)});
    const out = {app: 'MyGarage', format: 1, version: VERSION, exported: new Date().toISOString(), data, photos};
    const ok = await deliver(new Blob([JSON.stringify(out)], {type: 'application/json'}), `mygarage-backup-${iso(today())}.json`);
    if (!ok) return;
    D.meta.lastBackup = Date.now(); D.meta.sinceBackup = 0; D.meta.bkSnooze = 0;
    await persist(); toast('Backup saved'); render();
  } catch (_) { toast('The backup couldn’t be made. Try again.'); }
}
async function restore(file) {
  let j;
  try { j = JSON.parse(await file.text()); } catch (_) { toast('That isn’t a MyGarage backup file.'); return; }
  if (!j || j.app !== 'MyGarage' || !j.data || !Array.isArray(j.data.cars) || !Array.isArray(j.data.log)) { toast('That isn’t a MyGarage backup file.'); return; }
  const nc = j.data.cars.filter(c => !c.demo).length, nl = j.data.log.filter(e => !e.demo).length;
  if (!confirm(`Restore this backup from ${j.exported ? fd(new Date(j.exported)) : 'an earlier date'}? It has ${plural(nc, 'vehicle')} and ${plural(nl, 'record')}, and replaces everything on this device.`)) return;
  // Check the whole file first. Nothing on the device changes until it has all passed.
  const old = D, blobs = {}; let next;
  try {
    for (const [id, u] of Object.entries(j.photos || {})) {
      if (!/^[\w-]+$/.test(id) || !/^data:image\/[\w.+-]+;base64,/.test(u)) throw 0;
      const b = await dataToBlob(u); if (!b.size) throw 0;
      (await createImageBitmap(b)).close(); blobs[id] = b;
    }
    const meta = Object.assign({}, D.meta, j.data.meta || {}, {lastBackup: Date.now(), sinceBackup: 0, firstOpen: D.meta.firstOpen});
    next = Object.assign({format: 1}, j.data, {meta});
    next.cars.forEach(c => {
      if (!c.id || typeof c.name !== 'string') throw 0;
      c.owner = c.owner || {rel: '', name: ''}; c.sched = c.sched || [];
      if (!/^#[0-9a-f]{3,8}$/i.test(c.color)) c.color = PAL[0];
    });
    next.log.forEach(e => { e.id = e.id || uid(); e.done = e.done || []; e.photos = e.photos || []; });
    D = next; next.cars.forEach(derive);
  } catch (_) { D = old; changed(); toast('That backup file is damaged. Nothing on this device was changed.'); return; }
  D = old;
  try { await store.replaceAll(next, blobs); }
  catch (_) { toast('Not enough space to restore. Nothing on this device was changed.'); return; }
  D = next;
  Object.values(PH).forEach(u => URL.revokeObjectURL(u)); Object.keys(PH).forEach(k => delete PH[k]);
  Object.entries(blobs).forEach(([id, b]) => PH[id] = URL.createObjectURL(b));
  changed(); location.hash = 'garage'; render(); toast('Backup restored');
}
const csvCell = v => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
async function exportCsv() {
  const rows = [['Vehicle', 'Reg no.', 'Owner', 'Date', 'Type', 'Mileage (km)', 'Cost (RM)', 'Litres', 'Workshop', 'Invoice no.', 'Items done', 'Next service due', 'Notes']];
  const cs = D.cars;
  [...D.log].sort((a, b) => (a.car > b.car ? 1 : a.car < b.car ? -1 : 0) || String(a.date).localeCompare(String(b.date))).forEach(e => {
    const c = cs.find(x => x.id === e.car) || {name: '?', owner: {}, sched: []};
    rows.push([c.name, c.reg, c.owner.rel ? ownerText(c.owner) : '', e.date, e.type, e.km, e.rm, e.l, e.shop, e.inv,
      (e.done || []).map(id => (c.sched.find(s => s.id === id) || {}).item).filter(Boolean).join('; '), e.next, e.notes]);
  });
  const text = '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');
  await deliver(new Blob([text], {type: 'text/csv'}), `mygarage-logbook-${iso(today())}.csv`);
}

/* ---------- voice ---------- */
function parseSpeech(t) {
  const s = ' ' + t.toLowerCase() + ' ', o = {notes: t.trim(), d: today()};
  const flat = s.replace(/\s+/g, '');
  const car = cars().find(c => c.keys.some(k => new RegExp('\\b' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(s) || (k.length > 4 && flat.includes(k))));
  if (car) o.car = car.id;
  const TK = [['Fuel', /petrol|fuel|pump|fill(ed)? up|full tank|ron ?9[57]|diesel|(isi|tuang) (penuh|tangki)|minyak(?! *(hitam|en[jg]in|gear|brek|pelincir))/], ['Road tax', /road ?tax|cukai jalan/], ['Insurance', /insurance|insurans|takaful/], ['Tyres', /tyre|\btires?\b|tayar|alignment|balancing/],
    ['Mod', /\bmods?\b|upgrade|aftermarket|install|\bpasang/], ['Service', /servic|servis|oil change|minyak *(hitam|en[jg]in|pelincir)/], ['Repair', /repair|fix|replac|broke|changed|new |baiki|rosak|ganti|tukar|\bbaru\b/], ['Mileage update', /mileage|odometer|\bodo\b|clock|\bmeter\b|bacaan/]];
  const n = x => +x.replace(/,/g, '');
  let m = s.match(/(?:rm|ringgit)\s*(\d[\d,]*(?:\.\d+)?)/) || s.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:ringgit|rm\b)/);
  if (m) o.rm = n(m[1]);
  m = s.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:km|kilomet|k\.m)/) || s.match(/(?:at|odometer|mileage|odo|meter|bacaan)\s*(?:is|of|reads|at|sekarang)?\s*(\d{1,3}(?:,\d{3})+|\d{4,7})\b/);
  if (m) o.km = n(m[1]);
  m = s.match(/(\d+(?:\.\d+)?)\s*(?:l\b|litre|liter|ltr)/);
  if (m) o.l = n(m[1]);
  if (/yesterday|semalam/.test(s)) { const d = today(); d.setDate(d.getDate() - 1); o.d = d; }
  m = (' ' + t + ' ').match(/\b(?:at|from|di|dekat|kat)\s+([a-z][a-z0-9&' ]{2,30}?)(?=,|\.|\s\d|\srm\d|\s(?:for|rm|today|yesterday|semalam|hari ini|harga)\b|\s*$)/i);
  if (m && !cars().some(c => c.keys.includes(m[1].trim().toLowerCase()))) o.shop = m[1].trim().replace(/^\w/, x => x.toUpperCase());
  // Work out the type without the workshop's name, so "at Demo Auto Service" doesn't turn a repair into a service.
  const noShop = o.shop ? s.replace(o.shop.toLowerCase(), ' ') : s;
  const hit = TK.find(([, re]) => re.test(noShop)) || TK.find(([, re]) => re.test(s));
  if (hit) o.type = hit[0];
  if (o.type === 'Mileage update' && o.km == null && o.rm == null) { m = s.match(/\b(\d{1,3}(?:,\d{3})+|\d{4,7})\b/); if (m) o.km = n(m[1]); }
  if (o.type === 'Mileage update') o.notes = 'Odometer reading';
  return o;
}
let rec = null, listening = false;
function setListening(on) {
  listening = on;
  const mb = $('mic'), st = $('micst');
  if (mb) mb.classList.toggle('on', on);
  if (st && on) st.textContent = 'Listening… tap again when you’re done.';
  if (st && !on && !st.dataset.err) st.textContent = 'Tap the mic and speak, or use your keyboard’s mic in the box below.';
}
function toggleMic() {
  if (!SR) return;
  if (listening && rec) { rec.stop(); return; }
  const st = $('micst'); if (st) delete st.dataset.err;
  rec = new SR(); rec.lang = navigator.language || 'en-MY'; rec.interimResults = true; rec.continuous = false;
  const base = $('vt').value.trim();
  rec.onresult = ev => { let t = ''; for (const r of ev.results) t += r[0].transcript; if ($('vt')) $('vt').value = (base ? base + ' ' : '') + t; };
  rec.onstart = () => setListening(true);
  rec.onend = () => setListening(false);
  rec.onerror = e => {
    const st = $('micst'); if (!st) return; st.dataset.err = 1;
    st.textContent = e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Microphone not allowed. Use your keyboard’s mic in the box below instead.'
      : e.error === 'network' ? 'Speech needs internet in this browser. Use your keyboard’s mic in the box below instead.'
      : e.error === 'no-speech' ? 'Didn’t hear anything. Tap the mic to try again.' : 'Couldn’t listen. Use your keyboard’s mic in the box below instead.';
  };
  try { rec.start(); } catch (_) { setListening(false); }
}

/* ---------- toast ---------- */
let tt;
function toast(m) { const t = $('toast'); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, 3200); }

/* ---------- events ---------- */
let photoFor = null;
document.addEventListener('click', async ev => {
  const el = ev.target.closest('button,a'); if (!el) return;
  const d = el.dataset;
  if (d.go) { location.hash = d.go; return; }
  if (el.id === 'mic') { toggleMic(); return; }
  if (d.rcview) { $('rv-img').src = PH[d.rcview]; $('rview').hidden = false; $('rv-close').focus(); return; }
  if (d.rcrm) { fPhotos = fPhotos.filter(id => id !== d.rcrm); renderRcs(); return; }
  if (d.done) { fDone.has(d.done) ? fDone.delete(d.done) : fDone.add(d.done); el.setAttribute('aria-pressed', fDone.has(d.done)); return; }
  if ('srm' in d) { el.closest('.srow').remove(); return; }
  if ('add' in d) { openAdd(d.add || (route().startsWith('car-') ? route().slice(4) : '')); return; }
  if (d.way) { chooseWay(d.way); return; }
  if (d.odo) { openForm(null, {car: d.odo, type: 'Mileage update', notes: 'Odometer reading'}); setTimeout(() => $('f-km').focus(), 80); return; }
  if (d.edit) { const e = cars().flatMap(c => c.log).find(x => x.id === d.edit); if (e) openForm(e); return; }
  if (d.fcar) { UI.car = d.fcar; UI.more = 0; render(); return; }
  if (d.ftype) { UI.type = d.ftype; UI.more = 0; render(); return; }
  if (d.carlog) { UI.car = d.carlog; UI.type = 'all'; UI.q = ''; location.hash = 'logbook'; return; }
  if (d.ex) { $('vt').value = d.ex; return; }
  if (d.fown) { UI.own = d.fown; render(); return; }
  if (d.photo) { photoFor = d.photo; $('pfile').click(); return; }
  if (d.vedit) { openVForm(carById(d.vedit)); return; }
  if (d.sched) { openSched(d.sched); return; }
  if (d.unhide) { setHidden(d.unhide, false); return; }
  switch (d.act) {
    case 'more': UI.more += 60; render(); return;
    case 'newcar': openVForm(null); return;
    case 'startown':
      if (!confirm('Remove the demo cars and start your own garage?')) return;
      await clearDemo(); openVForm(null); return;
    case 'cleardemo': if (confirm('Remove the demo cars and their records?')) { await clearDemo(); toast('Demo cars removed'); } return;
    case 'loaddemo': { const dm = demoData(); D.cars.push(...dm.cars); D.log.push(...dm.log); changed(); await persist(); location.hash = 'garage'; render(); return; }
    case 'backup': backup(); return;
    case 'bklater': D.meta.bkSnooze = Date.now() + 7 * DAY; await persist(); render(); return;
    case 'restore': $('rfile').click(); return;
    case 'csv': exportCsv(); return;
    case 'fbgo': D.meta.fbDone = true; persist(); setTimeout(render, 300); return;
    case 'fblater': D.meta.fbAsks++; if (D.meta.fbAsks >= 2) D.meta.fbDone = true; D.meta.fbSnooze = Date.now() + 14 * DAY; await persist(); render(); return;
    case 'install': if (installEvt) { installEvt.prompt(); const r = await installEvt.userChoice.catch(() => null); installEvt = null; if (r && r.outcome === 'accepted') toast('Installing MyGarage'); render(); } return;
    case 'erase':
      if (prompt('This deletes every car, record and photo on this device. Type ERASE to confirm.') !== 'ERASE') return;
      await store.clear('photos'); Object.values(PH).forEach(u => URL.revokeObjectURL(u)); Object.keys(PH).forEach(k => delete PH[k]);
      D = freshData(); D.cars = []; D.log = []; changed(); await persist(); location.hash = 'garage'; render(); toast('Everything erased'); return;
    case 'clearv': $('vt').value = ''; return;
    case 'parse': {
      const t = $('vt').value.trim();
      if (!t) { toast('Say or type what happened first.'); return; }
      const sp = parseSpeech(t); if (!sp.car) sp.car = UI.vcar; openForm(null, sp); return;
    }
  }
});
async function clearDemo() {
  const ids = D.cars.filter(c => c.demo).map(c => c.id);
  const photos = [...D.cars.filter(c => c.demo && c.photo).map(c => c.photo), ...D.log.filter(e => ids.includes(e.car)).flatMap(e => e.photos || [])];
  D.cars = D.cars.filter(c => !c.demo); D.log = D.log.filter(e => !ids.includes(e.car));
  for (const p of photos) await dropPhoto(p);
  D.meta.firstOpen = Date.now();
  changed(); await persist(); location.hash = 'garage'; render();
}
document.addEventListener('input', ev => { if (ev.target.id === 'q') { UI.q = ev.target.value; UI.more = 0; render(); } });
$('f-car').addEventListener('change', () => { fDone = new Set(); renderDone(); });
$('f-type').addEventListener('change', renderDone);
$('rv-close').addEventListener('click', closeRview);
$('f-addrc').addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); $('f-file').click(); } });
$('f-file').addEventListener('change', ev => { const fs = [...ev.target.files]; ev.target.value = ''; addReceipts(fs); });
$('afile').addEventListener('change', ev => {
  const fs = [...ev.target.files]; ev.target.value = ''; if (!fs.length) return;
  closeA(); openForm(null, {car: aCar}); addReceipts(fs);
});
$('a-close').addEventListener('click', closeA);
$('ascrim').addEventListener('click', ev => { if (ev.target.id === 'ascrim') closeA(); });
async function addReceipts(fs) {
  const ses = fSession; if (!fs.length) return;
  const msg = (t, e) => { $('f-msg').textContent = t; $('f-msg').className = 'msg' + (e ? ' e' : ''); };
  msg('Preparing photo…'); $('f-save').disabled = true;
  let err = null;
  for (const f of fs) {
    try {
      const id = await savePhoto(f);
      if (ses !== fSession) { dropPhoto(id); return; }   // form was closed meanwhile
      fPhotos.push(id); fTouched.push(id); renderRcs();
    } catch (e) { err = e; }
    if (ses !== fSession) return;
  }
  msg(err ? photoErr(err) : 'Receipt photo ready. Save to keep it.', err); $('f-save').disabled = false;
}
$('form').addEventListener('submit', save);
$('f-close').addEventListener('click', closeForm);
$('f-cancel').addEventListener('click', closeForm);
$('f-del').addEventListener('click', deleteEntry);
$('scrim').addEventListener('click', ev => { if (ev.target.id === 'scrim') closeForm(); });
$('vform').addEventListener('submit', saveVehicle);
$('v-close').addEventListener('click', closeV);
$('v-cancel').addEventListener('click', closeV);
$('vscrim').addEventListener('click', ev => { if (ev.target.id === 'vscrim') closeV(); });
$('v-hide').addEventListener('click', () => {
  if (!vEdit) return;
  if (cars().length < 2) { vmsg('You can’t hide your only vehicle.', 1); return; }
  setHidden(vEdit.id, true);
});
$('v-delask').addEventListener('click', () => { $('v-del').hidden = false; $('v-confirm').focus(); });
$('v-delgo').addEventListener('click', deleteVehicle);
$('v-file').addEventListener('change', async ev => {
  const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
  vmsg('Preparing photo…'); $('v-save').disabled = true;
  try { vPhoto = await savePhoto(f); showPrev(); vmsg('Photo ready. Save to keep it.'); }
  catch (e) { vmsg(photoErr(e), 1); }
  $('v-save').disabled = false;
});
$('v-phrm').addEventListener('click', () => { vPhoto = ''; showPrev(); vmsg('Photo removed. Save to keep the change.'); });
$('pfile').addEventListener('change', async ev => {
  const f = ev.target.files[0]; ev.target.value = ''; const c = D.cars.find(x => x.id === photoFor); if (!f || !c) return;
  try {
    const old = c.photo; c.photo = await savePhoto(f);
    if (!c.demo) D.meta.sinceBackup++;
    changed(); await persist(); await dropPhoto(old); render(); toast('Photo saved');
  } catch (e) { toast(photoErr(e)); }
});
$('rfile').addEventListener('change', ev => { const f = ev.target.files[0]; ev.target.value = ''; if (f) restore(f); });
$('sform').addEventListener('submit', saveSched);
$('s-close').addEventListener('click', closeS);
$('s-cancel').addEventListener('click', closeS);
$('s-add').addEventListener('click', () => { $('s-rows').insertAdjacentHTML('beforeend', sRow({id: uid(), item: '', int: 10000, months: 12, note: ''})); const ins = $('s-rows').querySelectorAll('.s-item'); ins[ins.length - 1].focus(); });
$('s-reset').addEventListener('click', () => { if (confirm('Replace this schedule with the general one? Ticks on past entries for removed items will no longer count.')) $('s-rows').innerHTML = genericSched().map(sRow).join(''); });
$('sscrim').addEventListener('click', ev => { if (ev.target.id === 'sscrim') closeS(); });
addEventListener('keydown', ev => {
  if (ev.key !== 'Escape') return;
  if (!$('rview').hidden) closeRview(); else if (!$('ascrim').hidden) closeA(); else if (!$('scrim').hidden) closeForm(); else if (!$('vscrim').hidden) closeV(); else if (!$('sscrim').hidden) closeS();
});
addEventListener('beforeinstallprompt', ev => { ev.preventDefault(); installEvt = ev; if (route() === 'me') render(); });
addEventListener('appinstalled', () => { installEvt = null; toast('MyGarage installed'); });

/* ---------- boot ---------- */
(async () => {
  await store.open();
  try { D = await store.get('kv', 'data'); } catch (_) { D = null; }
  if (!D || !Array.isArray(D.cars)) { D = freshData(); await persist().catch(() => {}); }
  D.meta = Object.assign({added: 0, sinceBackup: 0, lastBackup: 0, bkSnooze: 0, fbDone: false, fbSnooze: 0, fbAsks: 0, firstOpen: Date.now()}, D.meta || {});
  await loadPhotos().catch(() => {});
  render();
})();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) toast('MyGarage was updated. Reopen it to see what’s new.'); });
}
})();
