import { STORY, ROOMS, OFFICE, SAFE_CODE, TEACHER_CODE, MEMO, MEMO_INFO, LOGO_COLORS, FINALE, GREETINGS, HUB_INTRO } from './data.js?v=4';
import { pano, initPano, loadPano, sizePano, turnPano, project } from './pano.js?v=2';
import * as SND from './audio.js?v=2';
const AVA = { ed: 'הארגז' };
const CIPHER = {}, CIPHER_MSG = '', XWORD = { rows: 0, cols: 0, words: [], marks: [] };
const avaImg = () => `<span class="ava-emo" aria-hidden="true">🧳</span>`;

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const h = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); } if (html) e.innerHTML = html; return e; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const roomById = id => ROOMS.find(r => r.id === id);

/* ---------------- מצב ושמירה ---------------- */
const KEY = 'tali_journey_v1';
// קצב הזמנים במשחק (ברירת מחדל: זמנים אמיתיים)
const TS = /[?&]fast=1(&|$)/.test(location.search) ? 0.1 : 1;
const HINT1_MS = 45000 * TS, HINT2_MS = 30000 * TS, COOL_MS = 15000 * TS, PEN_MS = 60000, PEEK_MS = 6000 * (TS < 1 ? 0.3 : 1);
const fresh = () => ({ v: 1, group: '', timer: { mode: 'stopwatch', minutes: 45 }, started: 0, finishMs: 0, solved: [], words: ['', '', '', '', ''], clues: {}, hints: {}, step: {}, timeUpShown: false, seen: [], enter: {}, hintT: {}, wrong: {}, cool: {} });
let S = load();
function load() { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 1) return Object.assign(fresh(), s); } catch (e) { } return fresh(); }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }
let TEACHER = sessionStorage.getItem('tj_teacher') === '1';
const isSolved = id => S.solved.includes(id);
const isOpen = id => TEACHER || (id === 'office' ? ROOMS.every(r => isSolved(r.id)) : true);
const found = (rid, cid) => (S.clues[rid] || []).includes(cid);
function markFound(rid, cid) { S.clues[rid] = S.clues[rid] || []; if (!S.clues[rid].includes(cid)) { S.clues[rid].push(cid); save(); SND.sfx('clue'); } refreshMarkers(); renderPanel(); }
const spot = id => id === 'office' ? OFFICE : roomById(id);
const cl4 = id => spot(id).clues.filter(c => !c.gate);
const cluesDone = id => cl4(id).every(c => found(id, c.id));
const isGateSpot = (v, id) => v !== 'hub' && v !== 'office' && !!(spot(v).clues.find(c => c.id === id) || {}).gate;
const allFound = id => spot(id).clues.every(c => found(id, c.id));

/* ---------------- נרמול תשובות ---------------- */
const FIN = { 'ם': 'מ', 'ן': 'נ', 'ץ': 'צ', 'ף': 'פ', 'ך': 'כ' };
export const norm = s => String(s).toLowerCase().replace(/[\u0591-\u05C7]/g, '').replace(/[םןץףך]/g, c => FIN[c]).replace(/^\s*the\s+/, '').replace(/[^a-z\u05d0-\u05ea]/g, '').replace(/ה/g, '');
const nl = s => String(s).trim().replace(/[םןץףך]/g, c => FIN[c]);
function lev(a, b) { const m = a.length, n = b.length; const d = Array.from({ length: m + 1 }, (_, i) => [i]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; }
export function accepts(input, list) { const x = norm(input); if (!x) return false; return list.some(a => { const y = norm(a); if (x === y) return true; if (y.length >= 5 && x.includes(y)) return true; const tol = y.length >= 10 ? 2 : y.length >= 6 ? 1 : 0; return lev(x, y) <= tol; }); }

/* ---------------- טיימר ---------------- */
const fmt = ms => { const neg = ms < 0; ms = Math.abs(ms); const t = Math.floor(ms / 1000), m = Math.floor(t / 60), s = t % 60; return (neg ? '+' : '') + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0'); };
const elapsed = () => S.started ? ((S.finishMs || Date.now()) - S.started) : 0;
const penalty = () => totalHints() * PEN_MS;
const gameMs = () => elapsed() + penalty();
function tickTimer() {
  const el = $('#timer'); if (!el) return;
  const mode = S.timer.mode;
  if (mode === 'none' || !S.started) { el.hidden = true; return; } el.hidden = false;
  if (mode === 'stopwatch') { el.textContent = '⏱ ' + fmt(gameMs()); el.classList.remove('late', 'warn'); return; }
  const left = S.timer.minutes * 60000 - gameMs();
  if (left > 0) { el.textContent = '⏳ ' + fmt(left); el.classList.toggle('warn', left < 60000); el.classList.remove('late'); return; }
  el.textContent = '⏳ +' + fmt(-left); el.classList.add('late');
  if (!S.timeUpShown && !S.finishMs && !$('#game').hidden) { S.timeUpShown = true; save(); openModal({ title: '⏰ הזמן נגמר!', html: '<p class="big">הזמן שנקבע נגמר.</p><p>אבל במזכירות הפדגוגית לא מוותרים – אפשר להמשיך ולפתור. השעון ימשיך לספור כמה זמן עבר מעבר לזמן.</p>', buttons: [{ t: 'ממשיכים 💪', primary: true }] }); }
}
setInterval(tickTimer, 1000);

/* ---------------- מודאל ---------------- */
let modalClose = null, modalAt = 0;
function openModal({ title, html = '', node = null, wide = false, buttons = [], onClose = null, cls = '' }) {
  const m = $('#modal'), body = $('#mbody');
  $('#mtitle').textContent = title || '';
  body.innerHTML = html; if (node) body.appendChild(node);
  const bb = h('div', { class: 'mbtns' });
  buttons.forEach(b => bb.appendChild(h('button', { class: 'btn ' + (b.primary ? 'primary' : 'ghost'), onclick: () => { if (b.fn) { if (b.fn() === false) return; } if (!b.keep) closeModal(); } }, b.t)));
  if (buttons.length) body.appendChild(bb);
  $('#mcard').className = 'mcard ' + (wide ? 'wide ' : '') + cls;
  m.hidden = false; modalClose = onClose; body.scrollTop = 0; modalAt = performance.now();
  requestAnimationFrame(() => { const f = body.querySelector('input,button'); if (f && matchMedia('(pointer:fine)').matches) f.focus({ preventScroll: true }); });
}
function closeModal() { const m = $('#modal'); if (m.hidden) return; m.hidden = true; $('#mbody').innerHTML = ''; const f = modalClose; modalClose = null; if (f) f(); }
let toastT = 0;
function toast(t, ms = 2600) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), ms); }
function wrongFx(el, msg = 'נסו שוב 🙂') { SND.sfx('wrong'); if (el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); } const f = $('#mbody .feedback'); if (f) { f.className = 'feedback bad'; f.textContent = msg; } }
function okFx(msg) { SND.sfx('ok'); const f = $('#mbody .feedback'); if (f) { f.className = 'feedback good'; f.textContent = msg; } }

/* ---------------- רמזים ---------------- */
function hintInfo(key, hints) {
  const n = S.hints[key] || 0, now = Date.now();
  if (n >= hints.length) return { n, done: true };
  if (TEACHER) return { n, ready: true };
  if (n === 0) { const at = (S.enter[key] || now) + HINT1_MS; return at <= now ? { n, ready: true } : { n, wait: at - now }; }
  if (n === 1) { const at = ((S.hintT[key] || [])[0] || now) + HINT2_MS; return at <= now ? { n, ready: true } : { n, wait: at - now }; }
  const w = S.wrong[key] || 0; return w >= 2 ? { n, ready: true } : { n, needWrong: 2 - w };
}
const LIVE = new Set();
function liveTick() { LIVE.forEach(f => { if (!f._el.isConnected) LIVE.delete(f); else f(); }); applyCool(); }
setInterval(liveTick, 1000);
function hintBox(key, hints) {
  const wrap = h('div', { class: 'hints' });
  const list = h('ol', { class: 'hint-list' });
  const btn = h('button', { class: 'btn hint-btn', type: 'button' });
  const note = h('p', { class: 'hint-rule' }, 'רמז 1 נפתח 45 שניות אחרי שנכנסים לחדר, רמז 2 – 30 שניות אחרי שפתחתם את רמז 1, ורמז 3 – רק אחרי 2 ניסיונות שגויים במנעול. <b>כל רמז מוסיף דקה לזמן הצוות.</b>');
  let shown = -1;
  const draw = () => {
    if (TEACHER) { if (shown !== 99) { list.innerHTML = hints.map(x => `<li>${x}</li>`).join(''); shown = 99; } btn.hidden = true; note.textContent = '👩‍🏫 מצב מורה: כל הרמזים גלויים, בלי המתנה ובלי תוספת זמן.'; return; }
    const st = hintInfo(key, hints);
    if (st.n !== shown) { list.innerHTML = hints.slice(0, st.n).map(x => `<li>${x}</li>`).join(''); shown = st.n; }
    btn.hidden = false; btn.classList.toggle('ready', !!st.ready); btn.classList.toggle('locked', !st.ready && !st.done);
    if (st.done) { btn.textContent = '💡 פתחתם את כל הרמזים'; btn.disabled = true; }
    else if (st.ready) { btn.textContent = `💡 לפתוח רמז ${st.n + 1} מתוך ${hints.length} (+1 דקה)`; btn.disabled = false; }
    else if (st.wait) { btn.innerHTML = `🔒 רמז ${st.n + 1} ייפתח בעוד <b class="hcd">${fmt(Math.ceil(st.wait / 1000) * 1000)}</b>`; btn.disabled = true; }
    else { btn.textContent = `🔒 רמז 3 ייפתח אחרי 2 ניסיונות שגויים במנעול${st.needWrong === 1 ? ' (נשאר עוד אחד)' : ''}`; btn.disabled = true; }
  };
  btn.addEventListener('click', () => { const st = hintInfo(key, hints); if (!st.ready || TEACHER) return; S.hints[key] = st.n + 1; S.hintT[key] = [...(S.hintT[key] || []), Date.now()]; save(); SND.sfx('click'); toast('💡 רמז נפתח · +1 דקה לזמן הצוות'); tickTimer(); liveTick(); });
  draw._el = wrap; LIVE.add(draw); draw(); wrap.append(btn, list, note); return wrap;
}
/* ---------- נעילת 15 שניות אחרי תשובה שגויה ---------- */
const coolLeft = key => TEACHER ? 0 : Math.max(0, (S.cool[key] || 0) - Date.now());
function lockWrong(key, el, msg) {
  wrongFx(el, msg);
  if (TEACHER) return;
  S.wrong[key] = (S.wrong[key] || 0) + 1; S.cool[key] = Date.now() + COOL_MS; save();
  liveTick();
}
function applyCool() {
  const w = $('#mbody .lock');
  if (w && w.dataset.key) {
    const left = coolLeft(w.dataset.key), body = w.querySelector('.lbody'); let ov = body && body.querySelector('.cool');
    if (left > 0 && body) { if (!ov) { ov = h('div', { class: 'cool', role: 'status' }); body.appendChild(ov); } ov.innerHTML = `<div><span class="cl-ic">🔒</span><b>המנעול ננעל אחרי תשובה שגויה</b><span class="cl-t">${fmt(Math.ceil(left / 1000) * 1000)}</span><small>אפשר לנסות שוב כשהשעון יגיע ל-00:00. בינתיים חשבו ביחד או הסתכלו שוב ברמזים.</small></div>`; w.classList.add('cooling'); }
    else if (ov) { ov.remove(); w.classList.remove('cooling'); const f = w.querySelector('.feedback'); if (f && f.classList.contains('bad')) { f.className = 'feedback'; f.textContent = 'המנעול פתוח שוב – נסו עכשיו 🙂'; } }
  }
  const lb = $('#panel .lockbtn'); if (lb && lb.dataset.key) { const left = coolLeft(lb.dataset.key); const base = lb.dataset.base; lb.textContent = left > 0 ? `🔒 ${base} – נעול עוד ${fmt(Math.ceil(left / 1000) * 1000)}` : lb.dataset.label; }
}
const totalHints = () => Object.values(S.hints).reduce((a, b) => a + b, 0);

/* ======================= סצנות מצוירות (תלת ממד מרונדר) ======================= */
let curView = 'hub', cur = null, spotEls = [], panX = 0, panY = 0, lay = null;
const MEDIA = {};
const M = p => (MEDIA[p] || '') + p;
const SCN_Z = { hub: 1 };
const SCN = {
  hub: { img: 'map', spots: [
    { id: 'go:class', x: 11, y: 45, r: [3.5, 19, 14.5, 34] },
    { id: 'go:trail', x: 23.5, y: 46, r: [18.5, 24, 9.5, 28] },
    { id: 'go:library', x: 32.2, y: 42, r: [28.5, 22, 8, 29] },
    { id: 'go:office', x: 66.2, y: 34, r: [61, 17, 10.5, 34] },
    { id: 'go:lecture', x: 80.5, y: 45, r: [76, 20, 9, 32] },
    { id: 'go:chair', x: 91.5, y: 45, r: [86, 21, 11.5, 34] } ] },
  class: { img: 'class', spots: [
    { id: 'diary', x: 80.75, y: 52.00 },
    { id: 'service', x: 70.60, y: 44.80 },
    { id: 'diploma', x: 97.25, y: 50.50 },
    { id: 'stars', x: 50.50, y: 74.50 },
    { id: 'bell', x: 34.75, y: 66.20 },
    { id: 'note', x: 23.40, y: 65.50 },
    { id: 'x1', x: 61.60, y: 70.30, decoy: 'תפוח לבן-ירוק. נראה טעים, אבל אין בו פתק 🍎' },
    { id: 'x2', x: 92.75, y: 59.80, decoy: 'מישהו שכח את המטאטא אחרי ההפסקה. לא רמז 🧹' },
    { id: 'lock', x: 49.90, y: 46.50 } ] },
  trail: { img: 'trail', spots: [
    { id: 'sign', x: 31.10, y: 44.00 },
    { id: 'badge', x: 92.50, y: 64.80 },
    { id: 'binoculars', x: 61.60, y: 37.20 },
    { id: 'map', x: 51.60, y: 45.20 },
    { id: 'boots', x: 30.60, y: 68.00 },
    { id: 'notebook', x: 1.60, y: 57.80 },
    { id: 'x1', x: 34.60, y: 54.00, decoy: 'ברווז גומי. מישהו שכח אותו על המעקה. לא רמז, אבל חמוד 🦆' },
    { id: 'x2', x: 70.15, y: 64.00, decoy: 'קרם הגנה SPF 50. מומלץ, אבל לא רמז 🧴' },
    { id: 'lock', x: 72.40, y: 54.60 } ] },
  library: { img: 'library', spots: [
    { id: 'thesis', x: 95.75, y: 51.00 },
    { id: 'phd', x: 32.75, y: 78.80 },
    { id: 'masks', x: 59.00, y: 46.20 },
    { id: 'tales', x: 50.00, y: 64.00 },
    { id: 'articles', x: 88.40, y: 46.80 },
    { id: 'research', x: 4.00, y: 47.00 },
    { id: 'x1', x: 60.50, y: 66.80, decoy: 'כוס קפה קרה. מישהו נטש אותה בצד השולחן. אין בה פתק ☕' },
    { id: 'x2', x: 4.50, y: 65.50, decoy: 'תיבה נעולה. בפנים רק אבק, לא רמזים 🧳' },
    { id: 'lock', x: 66.00, y: 58.50 } ] },
  lecture: { img: 'lecture', spots: [
    { id: 'door', x: 88.00, y: 47.80 },
    { id: 'program', x: 74.75, y: 52.00 },
    { id: 'board', x: 59.85, y: 47.20 },
    { id: 'verse', x: 49.85, y: 36.00 },
    { id: 'student', x: 7.00, y: 42.20 },
    { id: 'x1', x: 60.75, y: 74.20, decoy: 'גיר אדום. נשאר על השולחן. לא רמז 🖍️' },
    { id: 'x2', x: 26.55, y: 38.50, decoy: 'שעון קיר ישן. מאחר בחמש דקות, ולא רמז 🕰️' },
    { id: 'lock', x: 65.90, y: 58.80 } ] },
  chair: { img: 'chair', spots: [
    { id: 'green', x: 44.30, y: 41.50 },
    { id: 'blue', x: 5.85, y: 52.00 },
    { id: 'oldsign', x: 64.10, y: 45.20 },
    { id: 'newsign', x: 77.00, y: 54.00 },
    { id: 'letter', x: 88.75, y: 61.00 },
    { id: 'chairseat', x: 20.00, y: 61.00 },
    { id: 'sail', x: 59.00, y: 44.00 },
    { id: 'x1', x: 60.65, y: 55.30, decoy: 'המדפסת. נגמר הנייר. כמו תמיד 🖨️' },
    { id: 'x2', x: 64.60, y: 58.00, decoy: 'עציץ יבש. מישהו שכח להשקות. לא רמז 🌿' },
    { id: 'lock', x: 57.50, y: 62.20 } ] },
  office: { img: 'chapterb', spots: [
    { id: 'notebook', x: 48.75, y: 80.00 },
    { id: 'boots', x: 74.60, y: 66.20 },
    { id: 'pen', x: 30.30, y: 58.80 },
    { id: 'books', x: 16.00, y: 52.20 },
    { id: 'invite', x: 90.60, y: 47.00 },
    { id: 'x1', x: 39.10, y: 72.80, decoy: 'כוס קפה. עוד חמה. מישהו רק יצא לרגע ☕' },
    { id: 'x2', x: 59.35, y: 54.80, decoy: 'המדפסת. נגמר הנייר 🖨️' },
    { id: 'seal', x: 95.00, y: 61.80 },
    { id: 'bluestone', x: 72.35, y: 45.50 },
    { id: 'lock', x: 68.75, y: 59.80 } ] }
};
// האבנים שנדלקות: במפה (על מכסה הארגז) ובכל פרק (היהלום על הקיר)
const HUB_GLOWS = [
  { id: 'class', x: 36.2, y: 62.6, s: 4.6, round: true }, { id: 'trail', x: 43.2, y: 62.4, s: 4.6, round: true }, { id: 'library', x: 50.2, y: 62.4, s: 4.6, round: true },
  { id: 'lecture', x: 57.3, y: 62.4, s: 4.6, round: true }, { id: 'chair', x: 64.3, y: 62.6, s: 4.6, round: true }];
const glowOn = id => id === 'office' ? ROOMS.every(r => isSolved(r.id)) : isSolved(id);
function drawGlows(view, box) {
  const list = view === 'hub' ? HUB_GLOWS : view === 'office' ? [] : [{ id: view, ...roomById(view).glow }];
  list.forEach(g => { const el = h('div', { class: 'gdia' + (g.round ? ' round' : '') + (glowOn(g.id) ? ' on' : ''), 'data-g': g.id, 'aria-hidden': 'true', style: `left:${g.x}%;top:${g.y}%;width:${(g.round ? g.s : g.s / 1.414).toFixed(2)}%;--gc:${LOGO_COLORS[g.id]}` }); box.appendChild(el); });
}
function refreshGlows() { $$('#spots .gdia').forEach(el => el.classList.toggle('on', glowOn(el.dataset.g))); }
const IMG_W = 1672, IMG_H = 941;
const ICON = { clue: '?', found: '✓', lock: '🔒', locked: '🔒', open: '', solved: '✓', office: '🔐' };
const isPano = () => pano.ok && curView !== 'hub'; // המסך הראשי שטוח, החדרים ב-360
function init3d() {
  const v = $('#view3d');
  new ResizeObserver(layout).observe(v);
  const cv = h('canvas', { id: 'scnPano', 'aria-hidden': 'true' }); $('#scnKb').insertBefore(cv, $('#spots'));
  initPano(cv, placePano);
  let down = null;
  v.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, px: panX, py: panY, moved: false }; });
  window.addEventListener('pointermove', e => {
    if (down) { const dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.hypot(dx, dy) > 8) down.moved = true; if (down.moved && isPano()) { turnPano(e.clientX - (down.lx ?? down.x), e.clientY - (down.ly ?? down.y)); down.lx = e.clientX; down.ly = e.clientY; } else if (down.moved && lay && (lay.ox || lay.oy)) { panX = down.px + dx; panY = down.py + dy; applyPan(); } }
    if (!(down && down.moved) && e.pointerType === 'mouse' && lay && v.contains(e.target)) { const r = v.getBoundingClientRect(); const nx = (e.clientX - r.left) / r.width - .5, ny = (e.clientY - r.top) / r.height - .5; if (!isPano()) $('#scnPar').style.transform = `translate(${-nx * 14}px,${-ny * 10}px)`; glintNear(e.clientX, e.clientY); }
  });
  window.addEventListener('pointerup', () => { if (down && down.moved) { v.dataset.dragged = '1'; setTimeout(() => { delete v.dataset.dragged; }, 50); } down = null; });
  v.addEventListener('pointerleave', () => { $('#scnPar').style.transform = ''; glintNear(-1e4, -1e4); });
}
// נצנוץ שמתחזק ככל שהעכבר מתקרב לחפץ (במחשב)
function glintNear(x, y) { $$('#spots .hs').forEach(el => { const b = el.getBoundingClientRect(); const d = Math.hypot(x - (b.left + b.width / 2), y - (b.top + b.height / 2)); const R = Math.max(110, b.width * 1.6); el.style.setProperty('--g', d < R ? (1 - d / R).toFixed(2) : 0); }); }
function layout() {
  const v = $('#view3d'); const w = v.clientWidth, hh = v.clientHeight; if (!w || !hh) return;
  if (isPano()) {
    const box = $('#scnBox'); box.style.width = w + 'px'; box.style.height = hh + 'px'; $('#scnPan').style.transform = 'none'; lay = { w, h: hh, bw: w, bh: hh, ox: 0, oy: 0 }; sizePano(w, hh);
    const dh = $('.drag-hint'); dh.style.animation = 'none'; void dh.offsetWidth; dh.style.animation = ''; dh.textContent = curView === 'hub' ? '↔ גררו כדי להסתובב 360° · לחצו על קשת של פרק' : '↔ גררו כדי להסתובב 360° · חפשו חפצים שמנצנצים';
    return;
  }
  const s0 = Math.min(w / IMG_W, hh / IMG_H), s1 = Math.max(w / IMG_W, hh / IMG_H), s = Math.min(s1, s0 * (SCN_Z[curView] || 1.1));
  const bw = IMG_W * s, bh = IMG_H * s; const box = $('#scnBox'); box.style.width = bw + 'px'; box.style.height = bh + 'px';
  lay = { w, h: hh, bw, bh, ox: Math.max(0, bw - w), oy: Math.max(0, bh - hh) };
  panX = (w - bw) / 2; panY = (hh - bh) / 2;
  applyPan();
  const dh = $('.drag-hint'); dh.style.animation = 'none'; void dh.offsetWidth; dh.style.animation = '';
  const touch = matchMedia('(hover:none)').matches;
  dh.textContent = curView === 'hub' ? ((lay.ox > 4 || lay.oy > 4) ? 'לחצו על קשת · גררו להזזה' : 'לחצו על קשת של פרק') : ((lay.ox > 4 || lay.oy > 4) ? 'גררו כדי להסתכל מסביב · חפשו חפצים שמנצנצים' : (touch ? 'חפשו חפצים שמנצנצים מדי פעם' : 'הזיזו את העכבר על החפצים – משהו ינצנץ'));
}
function applyPan() {
  if (!lay || isPano()) return;
  panX = lay.bw > lay.w ? Math.min(0, Math.max(lay.w - lay.bw, panX)) : (lay.w - lay.bw) / 2;
  panY = lay.bh > lay.h ? Math.min(0, Math.max(lay.h - lay.bh, panY)) : (lay.h - lay.bh) / 2;
  $('#scnPan').style.transform = `translate(${panX}px,${panY}px)`;
  // סימנים שיוצאים מגבולות התצוגה נצמדים לשוליים כדי שתמיד יהיה אפשר ללחוץ עליהם
  spotEls.forEach(el => { const x = el._x / 100 * lay.bw + panX, y = el._y / 100 * lay.bh + panY; const cx = Math.min(lay.w - 26, Math.max(26, x)), cy = Math.min(lay.h - 30, Math.max(30, y)); el.style.setProperty('--dx', (cx - x) + 'px'); el.style.setProperty('--dy', (cy - y) + 'px'); });
}
// מציב את הנקודות, האזורים והאבנים לפי כיוון המבט
function placePano() {
  if (!isPano()) return;
  const full = 2 * Math.PI * pano.f; // רוחב כל הפנורמה בפיקסלים של המסך
  $$('#spots > *').forEach(el => {
    const d = el.dataset; if (d.u === undefined) return;
    const p = project(+d.u, +d.v), mark = el.classList.contains('spot');
    let x = p.x, y = p.y;
    if (mark) { // סימנים שיוצאים מהמסך נצמדים לשוליים כדי שתמיד יהיה אפשר ללחוץ עליהם
      if (!p.front) x = p.side > 0 ? pano.w : 0;
      const off = !p.front || x < 30 || x > pano.w - 30; if (off && curView === 'hub') y += (parseInt(el.style.getPropertyValue('--i'), 10) - 2) * 30;
      x = Math.min(pano.w - 30, Math.max(30, x)); y = Math.min(pano.h - 34, Math.max(34, y));
    }
    el.style.visibility = mark || p.front ? '' : 'hidden'; el.style.left = x + 'px'; el.style.top = y + 'px';
    if (d.w) el.style.width = (+d.w / 100 * full) + 'px';
    if (d.h) el.style.height = (+d.h / 100 * full / 2) + 'px';
  });
}
function tagPano() {
  if (!isPano()) return;
  const sp = Object.fromEntries(cur.spots.map(m => [m.id, m]));
  $$('#spots > *').forEach(el => {
    const d = el.dataset;
    if (el.classList.contains('gdia')) { const g = (curView === 'hub' ? HUB_GLOWS : [{ id: curView, ...roomById(curView).glow }]).find(k => k.id === d.g); d.u = g.x; d.v = g.y; d.w = g.round ? g.s : g.s / 1.414; return; }
    const m = sp[d.id]; if (!m) return;
    if (el.classList.contains('area')) { d.u = m.r[0] + m.r[2] / 2; d.v = m.r[1] + m.r[3] / 2; d.w = m.r[2]; d.h = m.r[3]; el.style.transform = 'translate(-50%,-50%)'; }
    else { d.u = m.x; d.v = m.y; if (el.classList.contains('hs')) d.w = 3.6; }
  });
}
function showScene(view) {
  const tp = $('#tip'); if (tp) tp.hidden = true;
  curView = view; cur = SCN[view]; $('#view3d').classList.toggle('pano', isPano()); $('#scnPar').style.transform = '';
  const img = $('#scnImg'), bg = $('#scnBg'), src = M(`img/sc-${cur.img}.jpg`) + '?v=4';
  if (!isPano()) img.src = src; bg.style.backgroundImage = `url("${src}")`; img.alt = view === 'hub' ? 'עליית גג בבית אבן: ארגז עם חמש אבנים, חמש קשתות של פרקים ודלת זהובה' : (spot(view).name || '');
  const kb = $('#scnKb'); kb.classList.remove('enter'); void kb.offsetWidth; kb.classList.add('enter');
  const box = $('#spots'); box.innerHTML = ''; spotEls = []; drawGlows(view, box);
  cur.spots.forEach((m, i) => {
    if (m.r) { const ar = h('button', { class: 'area', type: 'button', 'data-id': m.id, 'aria-hidden': 'true', tabindex: '-1', style: `left:${m.r[0]}%;top:${m.r[1]}%;width:${m.r[2]}%;height:${m.r[3]}%` }); ar.addEventListener('click', ev => clickSpot(ev, m.id)); ar.addEventListener('mouseenter', () => box.querySelector(`.spot[data-id="${m.id}"]`)?.classList.add('hov')); ar.addEventListener('mouseleave', () => box.querySelector(`.spot[data-id="${m.id}"]`)?.classList.remove('hov')); box.appendChild(ar); }
    if (view !== 'hub' && m.id !== 'lock' && !isGateSpot(view, m.id)) { // חפץ נסתר: נצנוץ עדין בלבד, בלי סימן
      const hs = h('button', { class: 'hs', type: 'button', 'data-id': m.id, 'aria-label': 'חפץ בחדר', style: `left:${m.x}%;top:${m.y}%;--i:${(i * 7) % 5}` }, '<span class="glint"></span><span class="ok">✓</span>');
      hs.addEventListener('click', ev => clickSpot(ev, m.id)); box.appendChild(hs); return;
    }
    const el = h('button', { class: 'spot', type: 'button', 'data-id': m.id, style: `left:${m.x}%;top:${m.y}%;--i:${i}` }, '<span class="dot"><span class="ic"></span></span><span class="lab"></span>');
    el._x = m.x; el._y = m.y; el.addEventListener('click', ev => clickSpot(ev, m.id)); box.appendChild(el); spotEls.push(el);
  });
  refreshMarkers(); tagPano(); if (isPano()) loadPano(src); layout();
}
function clickSpot(ev, id) { ev.stopPropagation(); if ($('#view3d').dataset.dragged) return; SND.sfx('click'); onPick(id); }
function refreshMarkers() {
  const box = $('#spots'); if (!box) return;
  box.querySelectorAll('.hs').forEach(el => { const id = el.dataset.id; const c = !/^x\d/.test(id) && found(curView, id); el.classList.toggle('found', !!c); el.title = c ? ((spot(curView).clues.find(x => x.id === id) || {}).title || '') : ''; });
  box.querySelectorAll('.spot, .area').forEach(el => {
    const id = el.dataset.id; let k = 'clue', lab = '';
    if (curView === 'hub') { const rid = id.slice(3); if (rid === 'office') { k = isOpen('office') ? 'office' : 'locked'; lab = OFFICE.name; } else { const r = roomById(rid); k = isSolved(rid) ? 'solved' : isOpen(rid) ? 'open' : 'locked'; lab = `${r.n}. ${r.name}`; } }
    else if (id === 'lock') { k = isSolved(curView) ? 'solved' : (allFound(curView) || TEACHER) ? 'lock' : 'locked'; if (curView === 'office' && !ROOMS.every(r => isSolved(r.id)) && !TEACHER) k = 'locked'; lab = spot(curView).lock.title; }
    else if (isGateSpot(curView, id)) { k = found(curView, id) ? 'solved' : (cluesDone(curView) || TEACHER) ? 'lock' : 'locked'; lab = (spot(curView).clues.find(c => c.id === id) || {}).title; }
    else { k = found(curView, id) ? 'found' : 'clue'; lab = found(curView, id) ? (spot(curView).clues.find(c => c.id === id) || {}).title : 'מה יש כאן?'; }
    el.className = (el.classList.contains('area') ? 'area ' : 'spot ') + k;
    if (el.classList.contains('spot')) { const n = curView === 'hub' && id !== 'go:office' ? String(roomById(id.slice(3)).n) : ''; el.querySelector('.ic').textContent = k === 'open' ? n : (k === 'office' ? '🔐' : ICON[k]); el.querySelector('.lab').textContent = lab; el.setAttribute('aria-label', lab + (k === 'locked' ? ' (נעול)' : '')); if (isGateSpot(curView, id) && k === 'lock') el.querySelector('.ic').textContent = '🌍'; }
  });
  refreshGlows();
  if (curView === 'hub') { const nx = [...ROOMS, { id: 'office' }].find(r => isOpen(r.id) && !isSolved(r.id)); box.querySelectorAll('.next').forEach(e => e.classList.remove('next')); if (nx) box.querySelectorAll(`[data-id="go:${nx.id}"]`).forEach(e => e.classList.add('next')); }
}
function tipText(id) {
  if (id.startsWith('go:')) { const rid = id.slice(3); const nm = rid === 'office' ? OFFICE.name : roomById(rid).name; return nm + (isOpen(rid) ? '' : ' 🔒'); }
  if (id === 'lock') return spot(curView).lock.title;
  const c = spot(curView).clues.find(c => c.id === id); return c ? (found(curView, id) ? c.title : 'מה יש כאן?') : '';
}
function onPick(id) {
  if (id.startsWith('go:')) return go(id.slice(3));
  const dm = cur && cur.spots.find(s => s.id === id); if (dm && dm.decoy) { toast('🔎 ' + dm.decoy, 2400); return; }
  if (id === 'lock') return openLock(curView);
  openClue(curView, id);
}

/* ======================= קליפים ======================= */
const CLIPS = {};
const IMGCLIP = { intro: 'img/sc-map.jpg?v=4', finale: 'img/sc-chapterb.jpg' };
let clipDone = null;
function playClip(name, caps, done, minDur = 0) {
  const ov = $('#clip'), vd = $('#clipVid'), im = $('#clipImg'), cp = $('#clipCap'), pb = $('#clipPlay');
  closeModal(); clipDone = done || null; ov.hidden = false; ov.classList.remove('out'); cp.innerHTML = ''; pb.hidden = true;
  const tok = ov._tok = (ov._tok || 0) + 1;
  let last = -1, t0 = 0, ended = false; const total = Math.max(minDur, caps.length ? caps[caps.length - 1][0] + 2.4 : 0);
  const tick = () => {
    if (ov.hidden || clipDone === undefined) return;
    const t = t0 ? (performance.now() - t0) / 1000 : 0; let idx = -1; caps.forEach((c, i) => { if (t >= c[0]) idx = i; });
    if (idx !== last) { last = idx; cp.innerHTML = idx >= 0 ? `<span>${caps[idx][1]}</span>` : ''; }
    if (ended && t >= total) return endClip();
    ov._raf = requestAnimationFrame(tick);
  };
  cancelAnimationFrame(ov._raf);
  if (!CLIPS[name]) { // "קליפ" מתמונה מצוירת: תנועת מצלמה איטית
    vd.hidden = true; im.hidden = false; im.className = 'kb-' + name; im.src = M(IMGCLIP[name]) + '?v=1'; void im.offsetWidth; im.classList.add('go');
    t0 = performance.now(); ended = true; ov._raf = requestAnimationFrame(tick); return;
  }
  im.hidden = true; vd.hidden = false;
  vd.muted = true; vd.defaultMuted = true; vd.playsInline = true; vd.setAttribute('playsinline', ''); vd.setAttribute('muted', '');
  vd.poster = M(CLIPS[name].replace('.mp4', '.jpg')) + '?v=2'; vd.removeAttribute('src');
  vd.onplaying = () => { if (!t0) t0 = performance.now(); };
  vd.onended = () => { ended = true; };
  vd.onerror = () => { ended = true; if (!t0) t0 = performance.now(); };
  ov._raf = requestAnimationFrame(tick);
  clipURL(name).then(u => { if (ov._tok !== tok || ov.hidden) return; vd.src = u; const pr = vd.play(); if (pr && pr.catch) pr.catch(() => { if (ov._tok === tok && !ov.hidden) pb.hidden = false; }); });
}
const BLOBS = {};
function clipURL(name) {
  if (BLOBS[name]) return BLOBS[name];
  const url = M(CLIPS[name]) + '?v=2';
  if (/^https?:/.test(url) && !url.startsWith(location.origin)) return (BLOBS[name] = Promise.resolve(url));
  return (BLOBS[name] = fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(b => URL.createObjectURL(b)).catch(() => { delete BLOBS[name]; return url; }));
}
function endClip() {
  const ov = $('#clip'), vd = $('#clipVid'); if (ov.hidden) return;
  cancelAnimationFrame(ov._raf); vd.onended = vd.onplaying = vd.onerror = null; try { vd.pause(); } catch (e) { }
  ov.classList.add('out'); setTimeout(() => { ov.hidden = true; vd.removeAttribute('src'); vd.load(); }, 350);
  const f = clipDone; clipDone = null; if (f) f();
}
function wireClip() {
  $('#clipSkip').addEventListener('click', () => { SND.sfx('click'); endClip(); });
  $('#clipPlay').addEventListener('click', () => { $('#clipPlay').hidden = true; $('#clipVid').play().catch(() => { $('#clipVid').onerror(); }); });
}

/* ======================= ניווט ופאנל ======================= */
function go(id) {
  if (!isOpen(id)) { SND.sfx('wrong'); const left = ROOMS.filter(r => !isSolved(r.id)).length; toast(`🔒 הדלת הזהובה נפתחת רק כשכל חמש האבנים דולקות. נשארו עוד ${left} ${left === 1 ? 'פרק' : 'פרקים'}`, 3200); return; }
  if (!S.enter[id] && !isSolved(id)) { S.enter[id] = Date.now(); save(); }
  showScene(id); renderPanel(); $('#panel').scrollTop = 0;
  S.seen = S.seen || [];
  if (!S.seen.includes(id)) { S.seen.push(id); save(); const nm = id === 'office' ? OFFICE.name : roomById(id).name; toast(`🧳 הגעתם אל ${nm}. חפשו חפצים שמנצנצים…`, 3200); }
}
function goHub() { showScene('hub'); renderPanel(); }
function say(who, text) { return `<div class="say"><div class="ava">${avaImg(who)}</div><div class="bubble"><b class="who">${AVA[who]}:</b> ${text}</div></div>`; }
function renderPanel() {
  const p = $('#panel'); if (!p) return; p.innerHTML = '';
  if (curView === 'hub') {
    const n = S.solved.length;
    p.appendChild(h('div', { class: 'ptitle' }, `<span class="pico">🧳</span><div><h2>חדר הזיכרונות</h2><div class="psub">צוות ${esc(S.group || 'המסע')} · ${n} מתוך 5 פרקים · ${n} מתוך 5 אבנים 💎</div></div>`));
    p.insertAdjacentHTML('beforeend', n === 0 ? say('ed', HUB_INTRO) : n < 5 ? say('ed', `יפה מאוד! ${n === 1 ? 'אבן אחת כבר דולקת' : `${n} אבנים כבר דולקות`}. נשארו עוד ${5 - n} ${5 - n === 1 ? 'פרק' : 'פרקים'} – ממשיכים!`) : say('ed', 'כל חמש האבנים דולקות, והדלת הזהובה נפתחה! היכנסו אל <b>הפרק הבא</b> ופתחו את הכספת.'));
    const list = h('div', { class: 'places' });
    [...ROOMS, { id: 'office', n: 6, name: OFFICE.name, icon: OFFICE.icon, color: OFFICE.color }].forEach(r => {
      const st = isSolved(r.id) ? 'solved' : isOpen(r.id) ? 'open' : 'locked';
      const lab = st === 'solved' ? `💎 ${r.word}` : st === 'open' ? 'פתוח – כנסו!' : '🔒 נעול';
      list.appendChild(h('button', { class: 'place ' + st, style: `--c:${r.color}`, onclick: () => { SND.sfx('click'); go(r.id); } }, `<span class="pnum">${r.n < 6 ? r.n : '★'}</span><span class="picon">${r.icon}</span><span class="pname">${r.name}</span><span class="pstate">${lab}</span>`));
    });
    p.appendChild(list);
    const ws = ROOMS.filter(r => isSolved(r.id));
    if (ws.length) p.insertAdjacentHTML('beforeend', `<div class="wishes"><h3>💌 משאלות לפרק הבא</h3>${ws.map(r => `<p style="--c:${r.color}">${r.wish}</p>`).join('')}</div>`);
    p.insertAdjacentHTML('beforeend', '<p class="tip">💡 לחצו על קשת בציור או ברשימה. הדלת הזהובה נעולה עד שכל חמשת הפרקים נפתרים.</p>');
    return;
  }
  const sp = spot(curView), isOff = curView === 'office';
  p.appendChild(h('button', { class: 'btn back', onclick: () => { SND.sfx('click'); goHub(); } }, '→ חזרה לחדר הזיכרונות'));
  p.appendChild(h('div', { class: 'ptitle', style: `--c:${sp.color || '#3F4FC4'}` }, `<span class="pico">${sp.icon}</span><div><h2>${isOff ? '' : sp.n + '. '}${sp.name}</h2>${isOff ? '<div class="psub">הכספת והספר הפתוח</div>' : `<div class="psub">פרק ${sp.n} מתוך 5</div>`}</div>`));
  p.insertAdjacentHTML('beforeend', say('ed', sp.intro));
  const nfd = cl4(curView).filter(c => found(curView, c.id)).length;
  p.appendChild(h('h3', { class: 'clue-h' }, `🔎 רמזים שמצאתם: ${nfd} מתוך ${cl4(curView).length}`));
  const cl = h('div', { class: 'clues' });
  cl4(curView).forEach(c => { const f = found(curView, c.id); cl.appendChild(h('button', { class: 'clue ' + (f ? 'found' : ''), onclick: () => { if (f) openClue(curView, c.id); else { toast(matchMedia('(hover:none)').matches ? 'חפשו בתמונה חפץ שמנצנץ מדי פעם 👀' : 'הזיזו את העכבר על החפצים בתמונה – רמז מנצנץ כשמתקרבים 👀'); } } }, f ? `✓ ${c.title}` : '❓ רמז שעוד לא נמצא')); });
  p.appendChild(cl);
  const gc = sp.clues.find(c => c.gate);
  if (gc) { const gs = found(curView, gc.id), go2 = TEACHER || cluesDone(curView); p.appendChild(h('button', { class: 'btn wide gatebtn' + (gs ? ' done' : go2 ? '' : ' dim'), onclick: () => { SND.sfx('click'); openClue(curView, gc.id); } }, gs ? `✓ ${gc.title} – פתרתם!` : go2 ? `🌍 ${gc.title} נדלקה – לחצו לפתרון` : `🔒 ${gc.title} (נפתח אחרי שתמצאו ותקראו את כל ${cl4(curView).length} הרמזים)`)); }
  const solved = isSolved(curView);
  const ready = TEACHER || (allFound(curView) && (!isOff || ROOMS.every(r => isSolved(r.id))));
  if (solved && !isOff) { p.insertAdjacentHTML('beforeend', `<div class="solved-box">💎 הפרק נפתר והאבן נדלקה! המילה: <b>${sp.word}</b> · הספרה: <b>${sp.digit}</b><small>${sp.topic}</small><small>💌 ${sp.wish}</small></div>`); p.appendChild(h('button', { class: 'btn primary wide', onclick: goHub }, '🧳 חזרה לחדר הזיכרונות – לפרק הבא')); }
  else { const lab = `🔐 ${sp.lock.title}` + (ready ? '' : (gc && cluesDone(curView)) ? ` (פתרו קודם את ${gc.title})` : ' (מצאו קודם את כל הרמזים)'); const lb = h('button', { class: 'btn primary wide lockbtn' + (ready ? '' : ' dim'), onclick: () => openLock(curView), 'data-key': curView, 'data-base': sp.lock.title, 'data-label': lab }, lab); p.appendChild(lb);
    const hb = hintBox(curView, sp.lock.hints); hb.classList.add('phints'); hb.insertBefore(h('h3', { class: 'clue-h' }, '💡 רמזים לפתרון המנעול'), hb.firstChild); p.appendChild(hb); applyCool(); }
  if (isOff && S.finishMs) p.appendChild(h('button', { class: 'btn wide', onclick: showEnding }, '📖 לספר הפתוח'));
  p.insertAdjacentHTML('beforeend', '<p class="tip">🔎 הרמזים לא מסומנים: חפשו בסצנה חפצים שמנצנצים (במחשב – כשהעכבר מתקרב, בטלפון – נצנוץ עדין מדי כמה שניות). לא כל חפץ הוא רמז! כל רמז נותן רק חלק מהמידע – חברו ביניהם. תשובה שגויה נועלת את המנעול ל-15 שניות.</p>');
}
/* ======================= רמזים (קלפים) ======================= */
function openClue(rid, cid) {
  const sp = spot(rid), c = sp.clues.find(x => x.id === cid); if (!c) return;
  if (c.gate && !TEACHER && !cluesDone(rid)) { SND.sfx('wrong'); const left = cl4(rid).filter(x => !found(rid, x.id)).length; toast(`🔒 ${c.title} עוד כבוי. מצאו וקראו קודם את כל ${cl4(rid).length} הרמזים (נשארו ${left})`, 3200); return; }
  if (c.widget === 'cipher') return cipherWidget(rid, c);
  if (c.widget === 'key') { openModal({ title: '✉️ ' + c.title, html: '<p>במעטפה כרטיס עם טבלה: לכל אות – אימוג\'י. בעזרתה אפשר לפענח את ההודעה שעל הלוח.</p>' + keyTable() + '<p class="credit">כתב הסתרים מהחדר המקורי של עינבל אריאלי</p>', wide: true, buttons: [{ t: 'הבנתי 👍', primary: true }] }); markFound(rid, cid); return; }
  if (c.widget === 'xword') return xwordWidget(rid, c);
  if (c.widget === 'memory') return memoryWidget(rid, c);
  openModal({ title: c.title, html: c.html, buttons: [{ t: 'הבנתי 👍', primary: true }] });
  markFound(rid, cid);
}
function keyTable() { return `<div class="ckey">${Object.entries(CIPHER).map(([l, e]) => `<div><b>${l}</b><span>${e}</span></div>`).join('')}</div>`; }
function cipherWidget(rid, c) {
  const words = CIPHER_MSG.split(' ');
  const wrap = h('div', { class: 'cipher' });
  const haveKey = found(rid, 'envelope') || TEACHER;
  wrap.innerHTML = `<p>על הלוח, בגיר, נוגה כתבה הודעה בכתב סתרים. כל אימוג'י הוא אות אחת. קוראים מימין לשמאל.</p>
  <div class="cmsg">${words.map(w => `<span class="cw">${[...w].map(ch => `<span class="cl"><span class="ce">${CIPHER[ch]}</span><input maxlength="1" aria-label="אות" data-a="${ch}"></span>`).join('')}</span>`).join('')}</div>
  ${haveKey ? '<details class="kd"><summary>🔑 מפתח הצופן (מהמעטפה)</summary>' + keyTable() + '</details>' : '<p class="note">🔑 בלי מפתח קשה לפענח… אולי הוא מסתתר איפשהו בכיתה?</p>'}
  <p class="center small">אפשר להקליד את האותיות מתחת לאימוג'ים – אות נכונה נצבעת בירוק.</p><div class="feedback"></div><p class="credit">כתב הסתרים מהחדר המקורי של עינבל אריאלי</p>`;
  const ins = $$('input', wrap);
  const chk = () => { let all = true; ins.forEach(i => { const ok = i.value && nl(i.value) === nl(i.dataset.a); i.classList.toggle('ok', !!ok); if (!ok) all = false; }); if (all) { okFx('פענחתם! "סוציוס" = חברה, "לוגוס" = תורה 🎉'); } };
  ins.forEach((i, k) => i.addEventListener('input', () => { chk(); if (i.value && ins[k + 1]) ins[k + 1].focus(); }));
  openModal({ title: '🧑‍🏫 ' + c.title, node: wrap, wide: true, buttons: [{ t: 'סגירה' }] });
  markFound(rid, c.id);
}
function xwordWidget(rid, c) {
  const X = XWORD, wrap = h('div', { class: 'xw' });
  const cells = {}; const nums = {}; let n = 0;
  const starts = X.words.map(w => [w.r, w.c]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  starts.forEach(([r, cc]) => { const k = r + ',' + cc; if (!nums[k]) nums[k] = ++n; });
  X.words.forEach(w => { [...w.w].forEach((ch, i) => { const r = w.r + (w.dir === 'd' ? i : 0), cc = w.c + (w.dir === 'a' ? i : 0); cells[r + ',' + cc] = ch; }); w.num = nums[w.r + ',' + w.c]; });
  const mark = new Set(X.marks.map(m => m.join(',')));
  let grid = '';
  for (let r = 0; r < X.rows; r++) for (let cc = 0; cc < X.cols; cc++) { const k = r + ',' + cc; grid += cells[k] ? `<span class="xc${mark.has(k) ? ' mk' : ''}" style="grid-row:${r + 1};grid-column:${cc + 1}">${nums[k] ? `<i>${nums[k]}</i>` : ''}<input maxlength="1" data-a="${cells[k]}" data-k="${k}" aria-label="משבצת" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="next"></span>` : ''; }
  const clue = d => X.words.filter(w => w.dir === d).sort((a, b) => a.num - b.num).map(w => `<li data-d="${w.dir}" data-n="${w.num}"><b>${w.num}.</b> ${w.clue} <small>(${w.w.length})</small></li>`).join('');
  wrap.innerHTML = `<p>באלבום, בין התמונות, נוגה הדביקה תשבץ. פתרו אותו – והאותיות במשבצות <span class="mkx">הצבועות</span> יוצרות מילה (לא לפי הסדר).</p>
  <div class="xwrap"><div class="xgrid" style="grid-template-columns:repeat(${X.cols},var(--xs));grid-template-rows:repeat(${X.rows},var(--xs))">${grid}</div>
  <div class="xclues"><h4>מאוזן ←</h4><ol>${clue('a')}</ol><h4>מאונך ↓</h4><ol>${clue('d')}</ol></div></div><div class="feedback"></div><p class="credit">התשבץ מהחדר המקורי של עינבל אריאלי</p>`;
  const ins = $$('input', wrap);
  S.xw = S.xw || {};
  const at = (r, cc) => wrap.querySelector(`input[data-k="${r},${cc}"]`);
  const inWord = (inp, d) => X.words.some(w => w.dir === d && [...w.w].some((_, i) => (w.r + (d === 'd' ? i : 0)) + ',' + (w.c + (d === 'a' ? i : 0)) === inp.dataset.k));
  const wordFull = (inp, d) => { const w = X.words.find(w => w.dir === d && w.r + ',' + w.c === inp.dataset.k); return !!w && [...w.w].every((_, k) => { const e = at(w.r + (d === 'd' ? k : 0), w.c + (d === 'a' ? k : 0)); return e && e.value; }); };
  const isStart = (inp, d) => X.words.some(w => w.dir === d && w.r + ',' + w.c === inp.dataset.k);
  let dir = 'a', last = null;
  const step = (inp, k) => { const [r, cc] = inp.dataset.k.split(',').map(Number); return dir === 'a' ? at(r, cc + k) : at(r + k, cc); };
  const go = el => { if (el) { el.focus(); try { el.select(); } catch (e) { } } };
  const chk = (quiet) => { let all = true; ins.forEach(i => { const ok = i.value && nl(i.value) === nl(i.dataset.a); i.classList.toggle('ok', !!ok); if (!ok) all = false; });
    if (all) { okFx('פתרתם את התשבץ! עכשיו חברו את האותיות הצבועות למילה אחת 🧩'); if (!quiet) markFound(rid, c.id); } };
  ins.forEach(i => {
    i.value = S.xw[i.dataset.k] || '';
    i.addEventListener('focus', () => { if (last !== i) { const sa = isStart(i, 'a'), sd = isStart(i, 'd'); if (sd && !sa) dir = 'd'; else if (sa && !sd) dir = 'a'; else if (sa && sd) { if (wordFull(i, dir)) dir = dir === 'a' ? 'd' : 'a'; } else if (!inWord(i, dir)) dir = dir === 'a' ? 'd' : 'a'; } last = i; try { i.select(); } catch (e) { } });
    i.addEventListener('click', () => { if (document.activeElement === i && i.dataset.tapped && inWord(i, dir === 'a' ? 'd' : 'a')) dir = dir === 'a' ? 'd' : 'a'; i.dataset.tapped = '1'; });
    i.addEventListener('blur', () => { delete i.dataset.tapped; });
    i.addEventListener('input', e => {
      let v = i.value.replace(/\s/g, ''); v = v ? v.slice(-1) : ''; i.value = v;
      S.xw[i.dataset.k] = v; save(); chk();
      if (v) { const nx = step(i, 1); if (nx) go(nx); }
    });
    i.addEventListener('keydown', e => {
      if (e.key === 'Backspace' && !i.value) { e.preventDefault(); const pv = step(i, -1); if (pv) { pv.value = ''; S.xw[pv.dataset.k] = ''; save(); chk(); go(pv); } }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); dir = 'a'; go(step(i, e.key === 'ArrowLeft' ? 1 : -1)); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); dir = 'd'; go(step(i, e.key === 'ArrowDown' ? 1 : -1)); }
      else if (e.key === 'Enter') { e.preventDefault(); go(step(i, 1)); }
    });
  });
  $$('.xclues li', wrap).forEach(li => { const w = X.words.find(w => w.dir === li.dataset.d && String(w.num) === li.dataset.n); if (!w) return; li.style.cursor = 'pointer'; li.addEventListener('click', () => { const e = at(w.r, w.c); last = e; dir = w.dir; go(e); }); });
  chk(true);
  openModal({ title: '📖 ' + c.title, node: wrap, wide: true, buttons: [{ t: 'סגירה' }] });
  markFound(rid, c.id);
}



function memoryWidget(rid, c) {
  const wrap = h('div', { class: 'memo' }); const PK = PEEK_MS * 2.2; const N = MEMO.length;
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const piece = `<p class="piece">${MEMO_INFO.piece}</p>`;
  let deck = [], first = null, busy = false, pairs = 0, tries = 0, peekT = 0;
  const intro = () => {
    wrap.innerHTML = `<p class="big">${c.title}</p><p>${MEMO_INFO.intro}</p><p>טעיתם? זה בסדר. אפשר ללחוץ "הציצו שוב".</p>${found(rid, c.id) ? piece : ''}<button class="btn primary go">${found(rid, c.id) ? 'לשחק שוב ▶' : 'מתחילים ▶'}</button>`;
    wrap.querySelector('.go').addEventListener('click', start);
  };
  const start = () => {
    deck = shuffle([...MEMO.map((m, i) => ({ i, t: 'k' })), ...MEMO.map((m, i) => ({ i, t: 'e' }))]); first = null; busy = true; pairs = 0; tries = 0;
    wrap.innerHTML = `<div class="mm-head"><span class="mm-st">שננו! הקלפים יתהפכו בעוד <b class="mm-cd"></b></span><span class="mm-score">זוגות: <b class="mm-p">0</b>/${N}</span></div><div class="mm-wall mm-${N}">${deck.map((d, i) => `<button class="mm" type="button" data-i="${i}" data-k="${d.i}" aria-label="קלף ${i + 1}"><span class="mm-in"><span class="mm-back"><span>${MEMO_INFO.back}</span></span><span class="mm-front ${d.t}">${d.t === 'k' ? `<b>${MEMO[d.i].k}</b>` : `<span class="mi">${MEMO[d.i].ic}</span><span class="mword" dir="auto">${MEMO[d.i].e}</span>`}</span></span></button>`).join('')}</div><div class="row center mm-btns"><button class="btn ghost again" type="button" disabled>👀 הציצו שוב</button></div><div class="feedback"></div>`;
    const cards = $$('.mm', wrap); cards.forEach(b => b.classList.add('up'));
    const t0 = performance.now(); const cd = wrap.querySelector('.mm-cd');
    const tick = () => { if (!wrap.isConnected) return; const left = PK - (performance.now() - t0); if (left > 0) { cd.textContent = Math.ceil(left / 1000); peekT = requestAnimationFrame(tick); } else { cards.forEach(b => b.classList.remove('up')); busy = false; wrap.querySelector('.mm-st').textContent = 'מצאו זוגות: לחצו על שפה ועל ה"תודה" שלה'; wrap.querySelector('.again').disabled = false; } };
    tick();
    wrap.querySelector('.mm-wall').addEventListener('click', e => { const b = e.target.closest('.mm'); if (!b || busy || b.classList.contains('up') || b.classList.contains('done')) return; flip(b); });
    wrap.querySelector('.again').addEventListener('click', () => { if (busy) return; busy = true; SND.sfx('click'); const hid = cards.filter(b => !b.classList.contains('done')); hid.forEach(b => b.classList.add('up')); first = null; setTimeout(() => { hid.forEach(b => b.classList.remove('up')); busy = false; }, PK * 0.6); });
  };
  const flip = b => {
    SND.sfx('tick'); b.classList.add('up');
    if (!first) { first = b; return; }
    const a = first; first = null; tries++;
    if (a.dataset.k === b.dataset.k) {
      a.classList.add('done'); b.classList.add('done'); pairs++; wrap.querySelector('.mm-p').textContent = pairs; SND.sfx('ok');
      const f = wrap.querySelector('.feedback'); f.className = 'feedback good'; f.textContent = `זוג! ${MEMO[+a.dataset.k].k}: ${MEMO[+a.dataset.k].e} ✓`;
      if (pairs === N) done();
    } else {
      busy = true; const f = wrap.querySelector('.feedback'); f.className = 'feedback bad'; f.textContent = 'לא זוג. הציצו שוב או נסו זוג אחר 🙂'; SND.sfx('wrong');
      setTimeout(() => { a.classList.remove('up'); b.classList.remove('up'); busy = false; }, 1300);
    }
  };
  const done = () => {
    okFx(''); const st = wrap.querySelector('.mm-st'); st.innerHTML = `<b>כל הכבוד! מצאתם את כל ${N} הזוגות ב-${tries} ניסיונות 🎉</b>`;
    wrap.querySelector('.mm-btns').innerHTML = ''; wrap.querySelector('.feedback').insertAdjacentHTML('afterend', piece); markFound(rid, c.id); if (!isSolved(rid)) { const gb = h('button', { class: 'btn primary wide', onclick: () => { closeModal(); openLock(rid); } }, MEMO_INFO.lockBtn); wrap.querySelector('.piece').after(gb); }
  };
  intro();
  openModal({ title: '🌍 ' + c.title, node: wrap, wide: true, buttons: [{ t: 'סגירה' }], onClose: () => cancelAnimationFrame(peekT) });
}
/* ======================= מנעולים ======================= */
function openLock(rid) {
  const sp = spot(rid), isOff = rid === 'office';
  if (isSolved(rid) && !isOff) { openModal({ title: sp.lock.title, html: `<p class="big">✓ כבר פתרתם! המילה: <b>${sp.word}</b> · הספרה: <b>${sp.digit}</b></p>`, buttons: [{ t: 'סגירה' }] }); return; }
  if (!TEACHER) {
    if (isOff && !ROOMS.every(r => isSolved(r.id))) { toast('🔒 צריך את כל חמש הספרות כדי לפתוח את הכספת'); return; }
    if (!allFound(rid)) { SND.sfx('wrong'); const left = cl4(rid).filter(c => !found(rid, c.id)).length; const g = sp.clues.find(c => c.gate); if (!left && g) { toast(`🔒 קודם פתרו את ${g.title}`); return; } toast(`🔒 המנעול סגור. נשארו עוד ${left} ${left === 1 ? 'רמז' : 'רמזים'} למצוא כאן`); return; }
  }
  const L = sp.lock, key = rid;
  if (L.type === 'safe') return lockSafe(rid, sp, L, key);
  lockSteps(rid, sp, L, key);
}
function lockShell(sp, L, key, node, extra = {}) {
  const wrap = h('div', { class: 'lock', 'data-key': key }); if (L.prompt) wrap.appendChild(h('p', { class: 'lprompt' }, L.prompt));
  if (sp.clues && sp.clues.some(c => c.widget === 'memory')) wrap.appendChild(h('div', { class: 'pieces' }, found(sp.id, 'board') ? MEMO_INFO.pieceLock : MEMO_INFO.pieceNone));
  const body = h('div', { class: 'lbody' }); body.appendChild(node); wrap.appendChild(body);
  wrap.appendChild(h('div', { class: 'feedback', 'aria-live': 'polite' })); wrap.appendChild(hintBox(key, L.hints));
  openModal({ title: '🔐 ' + L.title, node: wrap, wide: true, ...extra }); applyCool(); return wrap;
}
function selectable(root) {
  let sel = null;
  const api = { get: () => sel, set: el => { if (sel) sel.classList.remove('sel'); sel = el; if (el) el.classList.add('sel'); }, clear: () => api.set(null) };
  return api;
}
// מנעול רב-שלבי: כל שלב הוא מיון / התאמה / שאלה פתוחה / בחירה / סידור לפי סדר
function lockSteps(rid, sp, L, key) {
  const node = h('div', { class: 'steps' });
  const N = L.stages.length;
  const run = () => {
    const i = Math.min(S.step[key] || 0, N - 1); const st = L.stages[i];
    const fb = node.closest('.lock') && node.closest('.lock').querySelector('.feedback'); if (fb && fb.classList.contains('good') && (S.step[key] || 0) > 0 && !node.dataset.keepfb) { }
    node.innerHTML = N > 1 ? `<div class="stepdots">${L.stages.map((_, k) => `<span class="${k < i ? 'done' : k === i ? 'cur' : ''}">${k + 1}</span>`).join('')}</div>` : '';
    const box = h('div', { class: 'stage' }); node.appendChild(box);
    const ok = (msg) => { if (i + 1 < N) { S.step[key] = i + 1; save(); okFx(msg + ' עוברים לשלב הבא…'); setTimeout(run, 900 * (TS < 1 ? 0.3 : 1)); } else { S.step[key] = N; save(); okFx(msg); successNext(node, sp); } };
    ({ sort: stageSort, match: stageMatch, text: stageText, mc: stageMc, order: stageOrder })[st.type](box, st, key, ok);
  };
  run(); lockShell(sp, L, key, node);
}
function stageSort(box, L, key, ok) {
  box.className = 'stage sort';
  const order = L.items.map((_, i) => i).sort(() => Math.random() - 0.5);
  box.innerHTML = `<p class="lprompt">${L.prompt}</p><div class="pool zone" data-z="-1"></div><div class="cols">${L.cols.map((c, i) => `<div class="col zone" data-z="${i}"><div class="colh">${c}</div><div class="colb"></div></div>`).join('')}</div><div class="movebar" hidden><span>להעביר ל:</span>${L.cols.map((c, i) => `<button class="btn mv" data-z="${i}">${c}</button>`).join('')}</div><button class="btn primary check" disabled>בדיקה ✔</button>`;
  const pool = box.querySelector('.pool'); const sel = selectable(box); const mb = box.querySelector('.movebar');
  const _set = sel.set; sel.set = el => { _set(el); mb.hidden = !el; };
  mb.querySelectorAll('.mv').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); if (sel.get()) place(sel.get(), +b.dataset.z); }));
  order.forEach(i => { const it = h('div', { class: 'card', draggable: 'true', 'data-i': i, tabindex: '0' }, `📝 ${L.items[i].t}`); pool.appendChild(it); });
  const place = (card, z) => { (z < 0 ? pool : box.querySelector(`.col[data-z="${z}"] .colb`)).appendChild(card); sel.clear(); SND.sfx('click'); upd(); };
  const upd = () => { box.querySelector('.check').disabled = pool.children.length > 0; box.querySelectorAll('.card').forEach(c => c.classList.remove('ok', 'no')); };
  box.addEventListener('click', e => {
    const card = e.target.closest('.card'), zone = e.target.closest('.zone'), cs = sel.get();
    if (card) { if (cs && cs !== card && cs.closest('.zone') !== zone) { place(cs, +zone.dataset.z); return; } sel.set(cs === card ? null : card); SND.sfx('click'); return; }
    if (zone && cs) place(cs, +zone.dataset.z);
  });
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('card')) sel.set(e.target); });
  box.addEventListener('dragstart', e => { const c = e.target.closest('.card'); if (c) { sel.set(c); e.dataTransfer.setData('text/plain', c.dataset.i); } });
  box.querySelectorAll('.zone').forEach(z => { z.addEventListener('dragover', e => { e.preventDefault(); z.classList.add('over'); }); z.addEventListener('dragleave', () => z.classList.remove('over')); z.addEventListener('drop', e => { e.preventDefault(); z.classList.remove('over'); const c = sel.get(); if (c) place(c, +z.dataset.z); }); });
  box.querySelector('.check').addEventListener('click', () => {
    if (coolLeft(key)) return;
    let n = 0; box.querySelectorAll('.col').forEach(col => col.querySelectorAll('.card').forEach(c => { if (L.items[c.dataset.i].c === +col.dataset.z) n++; }));
    if (n === L.items.length) { box.querySelectorAll('.card').forEach(c => c.classList.add('ok')); box.querySelector('.check').remove(); ok('מושלם! הכל במקום 🎉'); }
    else lockWrong(key, box.querySelector('.cols'), `${n} מתוך ${L.items.length} במקום הנכון. נסו שוב 🙂`);
  });
}
function stageMatch(box, L, key, ok) {
  box.className = 'stage match'; const sel = selectable(box); const asg = {};
  box.innerHTML = `<p class="lprompt">${L.prompt}</p><div class="chips">${L.chips.map(c => `<button class="chip" draggable="true" data-c="${c}">${c}</button>`).join('')}</div><div class="mrows">${L.rows.map((r, i) => `<div class="mrow" data-f="${i}"><span class="mt">📝 ${r.t}</span><span class="slot">?</span></div>`).join('')}</div><button class="btn primary check" disabled>בדיקה ✔</button>`;
  const draw = () => { box.querySelectorAll('.mrow').forEach(f => { const v = asg[f.dataset.f]; const s = f.querySelector('.slot'); s.textContent = v || '?'; s.classList.toggle('full', !!v); f.classList.remove('ok', 'no'); }); box.querySelectorAll('.chip').forEach(c => c.classList.toggle('used', Object.values(asg).includes(c.dataset.c))); box.querySelector('.check').disabled = Object.keys(asg).length < L.rows.length; };
  const assign = (f, chip) => { for (const k in asg) if (asg[k] === chip) delete asg[k]; asg[f] = chip; sel.clear(); SND.sfx('click'); draw(); };
  box.addEventListener('click', e => { const chip = e.target.closest('.chip'); const f = e.target.closest('.mrow'); if (chip) { sel.set(chip === sel.get() ? null : chip); return; } if (f) { if (sel.get()) assign(f.dataset.f, sel.get().dataset.c); else if (asg[f.dataset.f]) { delete asg[f.dataset.f]; draw(); } else toast('בחרו קודם מושג מהרשימה למעלה'); } });
  box.addEventListener('dragstart', e => { const c = e.target.closest('.chip'); if (c) { sel.set(c); e.dataTransfer.setData('text/plain', c.dataset.c); } });
  box.querySelectorAll('.mrow').forEach(f => { f.addEventListener('dragover', e => { e.preventDefault(); f.classList.add('over'); }); f.addEventListener('dragleave', () => f.classList.remove('over')); f.addEventListener('drop', e => { e.preventDefault(); f.classList.remove('over'); if (sel.get()) assign(f.dataset.f, sel.get().dataset.c); }); });
  box.querySelector('.check').addEventListener('click', () => {
    if (coolLeft(key)) return;
    const n = L.rows.filter((r, i) => asg[i] === r.a).length;
    if (n === L.rows.length) { box.querySelectorAll('.mrow').forEach(f => f.classList.add('ok')); box.querySelector('.check').remove(); ok(L.okMsg || 'מעולה! הכל במקום 🎉'); }
    else lockWrong(key, box.querySelector('.mrows'), `${n} מתוך ${L.rows.length} נכונים. ${L.wrongMsg || 'קראו שוב את הרמזים 🙂'}`);
  });
  draw();
}
function stageText(box, L, key, ok) {
  box.className = 'stage tlock';
  box.innerHTML = `<p class="lprompt">${L.prompt}</p>`;
  const form = h('form', { class: 'row tform' }, `<input type="text" class="ans" autocomplete="off" placeholder="הקלידו את התשובה כאן" aria-label="תשובה"><button class="btn primary" type="submit">בדיקה ✔</button>`);
  box.appendChild(form);
  form.addEventListener('submit', e => { e.preventDefault(); if (coolLeft(key)) return; const v = form.querySelector('.ans').value.trim(); if (!v) return;
    if (L.exact ? L.accept.some(a => norm(a) === norm(v)) : accepts(v, L.accept)) { form.querySelector('.ans').disabled = true; form.querySelector('button').remove(); ok('נכון מאוד! 🎉'); return; }
    const nk = Object.keys(L.near || {}).sort((a, b) => b.length - a.length).find(k => norm(v).includes(norm(k))); lockWrong(key, form, nk ? L.near[nk] : 'לא נכון 🙂 נסו לחבר את כל הרמזים מהפרק'); });
}
function stageMc(box, L, key, ok) {
  box.className = 'stage mc';
  box.innerHTML = `<p class="lprompt">${L.q}</p><div class="row opts">${L.options.map((o, i) => `<button class="btn opt" data-i="${i}">${o}</button>`).join('')}</div>`;
  box.querySelectorAll('.opt').forEach(b => b.addEventListener('click', () => { if (coolLeft(key)) return; if (+b.dataset.i === L.answer) { b.classList.add('right'); box.querySelectorAll('.opt').forEach(x => x.disabled = true); ok('נכון! 🎉'); } else lockWrong(key, b, L.wrong); }));
}
function stageOrder(box, L, key, ok) {
  box.className = 'stage freud';
  const N = L.items.length;
  let order = (S.step['order_' + key] && S.step['order_' + key].length === N) ? [...S.step['order_' + key]] : [...L.startOrder];
  box.innerHTML = `<p class="lprompt">${L.prompt}</p><p class="dhow"><span aria-hidden="true">⠿</span> גררו את הכרטיסים או לחצו על החצים כדי לשנות את הסדר</p><div class="drawers"></div><button class="btn primary check">בדיקה ✔</button>`;
  const node = box; box = node.querySelector('.drawers'); const dr = box;
  const commit = () => { S.step['order_' + key] = [...order]; save(); };
  const draw = () => { box.innerHTML = order.map((id, i) => { const st = L.items.find(s => s.id === id); return `<div class="drawer" data-id="${id}" data-i="${i}"><div class="dtop"><span class="dgrip" title="גררו כדי להזיז" aria-hidden="true">⠿</span><span class="dnum">${i + 1}</span></div><span class="dsvg">${st.ic}</span><span class="dcap">${st.cap}</span><div class="darrows"><button type="button" class="dmv" data-d="-1" aria-label="הזזת הכרטיס למקום ${i}"${i === 0 ? ' disabled' : ''}><span class="ah">▶</span><span class="av">▲</span></button><button type="button" class="dmv" data-d="1" aria-label="הזזת הכרטיס למקום ${i + 2}"${i === N - 1 ? ' disabled' : ''}><span class="ah">◀</span><span class="av">▼</span></button></div></div>`; }).join(''); };
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const flipDraw = (focusId, focusD) => { // redraw with a smooth slide from the old places
      const before = {}; box.querySelectorAll('.drawer').forEach(d => { before[d.dataset.id] = d.getBoundingClientRect(); });
      draw();
      if (!reduce) box.querySelectorAll('.drawer').forEach(d => { const b = before[d.dataset.id]; if (!b) return; const a = d.getBoundingClientRect(); const dx = b.left - a.left, dy = b.top - a.top; if (!dx && !dy) return;
        d.style.transition = 'none'; d.style.transform = `translate(${dx}px,${dy}px)`; d.getBoundingClientRect(); d.style.transition = 'transform .28s cubic-bezier(.2,.8,.2,1)'; d.style.transform = ''; d.addEventListener('transitionend', () => { d.style.transition = ''; }, { once: true }); });
      if (focusId) { const d = box.querySelector(`.drawer[data-id="${focusId}"]`); const b = d && (d.querySelector(`.dmv[data-d="${focusD}"]:not(:disabled)`) || d.querySelector('.dmv:not(:disabled)')); if (b) b.focus({ preventScroll: true }); if (d) { d.classList.add('moved'); setTimeout(() => d.classList.remove('moved'), 450); } }
    };
    // arrows
    box.addEventListener('click', e => { const b = e.target.closest('.dmv'); if (!b || box.classList.contains('done') || box.classList.contains('dragging')) return;
      const d = b.closest('.drawer'), i = +d.dataset.i, j = i + (+b.dataset.d); if (j < 0 || j > N - 1) return;
      [order[i], order[j]] = [order[j], order[i]]; commit(); SND.sfx('click'); flipDraw(d.dataset.id, b.dataset.d); });
    // drag & drop (mouse: whole drawer; touch/pen: the ⠿ handle)
    const scroller = () => { let el = box.parentElement; while (el && el !== document.body) { const s = getComputedStyle(el); if (/(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight) return el; el = el.parentElement; } return null; };
    let drag = null;
    box.addEventListener('pointerdown', e => {
      if (box.classList.contains('done') || drag || e.button > 0) return;
      const d = e.target.closest('.drawer'); if (!d || e.target.closest('.dmv')) return;
      const onGrip = !!e.target.closest('.dgrip');
      if (e.pointerType !== 'mouse' && !onGrip) return;
      if (onGrip) e.preventDefault();
      const els = [...box.querySelectorAll('.drawer')], br = box.getBoundingClientRect();
      const slots = els.map(x => { const r = x.getBoundingClientRect(); return { x: r.left - br.left, y: r.top - br.top, w: r.width, h: r.height }; });
      const from = +d.dataset.i, r0 = slots[from];
      drag = { d, els, slots, from, to: from, id: e.pointerId, sx: e.clientX, sy: e.clientY, cx: e.clientX, cy: e.clientY, gx: e.clientX - br.left - r0.x, gy: e.clientY - br.top - r0.y, started: onGrip, sc: scroller(), raf: 0 };
      if (onGrip) startDrag();
      window.addEventListener('pointermove', onMove, { passive: false }); window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onUp);
    });
    const startDrag = () => {
      drag.started = true; box.classList.add('dragging'); drag.d.classList.add('lifted');
      drag.ph = document.createElement('div'); drag.ph.className = 'dph'; box.appendChild(drag.ph); placePh();
      drag.els.forEach(x => { if (x !== drag.d) x.style.transition = reduce ? 'none' : 'transform .22s cubic-bezier(.2,.8,.2,1)'; });
      try { navigator.vibrate && navigator.vibrate(12); } catch (e) { }
      SND.sfx('click'); const loop = () => { if (!drag) return; autoScroll(); drag.raf = requestAnimationFrame(loop); }; drag.raf = requestAnimationFrame(loop);
    };
    const placePh = () => { const s = drag.slots[drag.to]; Object.assign(drag.ph.style, { left: s.x + 'px', top: s.y + 'px', width: s.w + 'px', height: s.h + 'px' }); };
    const layout = () => {
      const br = box.getBoundingClientRect(), s0 = drag.slots[drag.from];
      const px = drag.cx - br.left - drag.gx, py = drag.cy - br.top - drag.gy;
      drag.d.style.transform = `translate(${px - s0.x}px,${py - s0.y}px) scale(1.05) rotate(-1.5deg)`;
      const mx = px + s0.w / 2, my = py + s0.h / 2; let best = drag.to, bd = Infinity;
      drag.slots.forEach((s, k) => { const dd = Math.hypot(s.x + s.w / 2 - mx, s.y + s.h / 2 - my); if (dd < bd) { bd = dd; best = k; } });
      if (best !== drag.to) { drag.to = best; placePh(); SND.sfx('click');
        const tmp = order.filter((_, k) => k !== drag.from); tmp.splice(drag.to, 0, order[drag.from]);
        drag.els.forEach((x, k) => { if (x === drag.d) return; const nk = tmp.indexOf(order[k]); const a = drag.slots[k], b = drag.slots[nk]; x.style.transform = nk === k ? '' : `translate(${b.x - a.x}px,${b.y - a.y}px)`; }); }
    };
    const autoScroll = () => { const sc = drag && drag.started && drag.sc; if (!sc) return; const r = sc.getBoundingClientRect(), m = 56; let v = 0;
      if (drag.cy < r.top + m) v = -Math.ceil((r.top + m - drag.cy) / 4); else if (drag.cy > r.bottom - m) v = Math.ceil((drag.cy - (r.bottom - m)) / 4);
      if (v) { const t = sc.scrollTop; sc.scrollTop += v; if (sc.scrollTop !== t) layout(); } };
    const onMove = e => { if (!drag || e.pointerId !== drag.id) return; drag.cx = e.clientX; drag.cy = e.clientY;
      if (!drag.started) { if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6) return; startDrag(); }
      e.preventDefault(); layout(); };
    const onUp = e => { if (!drag || e.pointerId !== drag.id) return;
      window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp);
      const g = drag; drag = null; cancelAnimationFrame(g.raf); if (!g.started) return;
      const a = g.slots[g.from], b = g.slots[g.to];
      g.d.classList.remove('lifted'); g.d.classList.add('dropping'); g.d.style.transition = reduce ? 'none' : 'transform .2s ease-out'; g.d.style.transform = `translate(${b.x - a.x}px,${b.y - a.y}px)`;
      const fin = () => { if (g.ph) g.ph.remove(); box.classList.remove('dragging');
        if (g.to !== g.from) { const id = order.splice(g.from, 1)[0]; order.splice(g.to, 0, id); commit(); }
        draw(); if (g.to !== g.from) { const nd = box.querySelector(`.drawer[data-id="${g.d.dataset.id}"]`); if (nd) { nd.classList.add('moved'); setTimeout(() => nd.classList.remove('moved'), 450); } } };
      if (reduce) fin(); else setTimeout(fin, 210);
    };
  node.querySelector('.check').addEventListener('click', () => {
    if (coolLeft(key)) return;
    const right = L.items.map(s => s.id); const n = order.filter((id, i) => id === right[i]).length;
    if (n === right.length) { dr.classList.add('done'); dr.querySelectorAll('.darrows,.dgrip').forEach(x => x.remove()); dr.querySelectorAll('.drawer').forEach((d, i) => d.insertAdjacentHTML('beforeend', `<span class="dname">${L.items[i].name}</span>`)); node.querySelector('.check').remove(); node.querySelector('.dhow')?.remove(); SND.sfx('unlock'); ok(L.okMsg || 'נכון! 🎉'); }
    else lockWrong(key, dr, `${n} מתוך ${right.length} כרטיסים במקום. נסו שוב 🙂`);
  });
  draw();
}
function letterLights(node, sp) {
  const scr = [...sp.word].sort(() => 0.5 - Math.random());
  const box = h('div', { class: 'letters' }, scr.map(l => `<span>${l}</span>`).join('')); node.querySelector('.check').replaceWith(box);
  $$('span', box).forEach((s, i) => setTimeout(() => { s.classList.add('lit'); SND.sfx('type'); }, 300 + i * 350));
  setTimeout(() => { box.insertAdjacentHTML('afterend', '<p class="center">האותיות נדלקו – אבל מה המילה? קחו את זכוכית המגדלת…</p>'); const b = h('button', { class: 'btn primary wide', onclick: () => reveal(sp) }, '🔍 לחשיפת המילה'); node.appendChild(b); }, 500 + scr.length * 350);
}
function successNext(node, sp, msg) { const b = h('button', { class: 'btn primary wide', onclick: () => reveal(sp) }, '🔍 לחשיפת המילה והספרה'); if (msg) node.appendChild(h('p', { class: 'center' }, msg)); node.appendChild(b); b.scrollIntoView({ block: 'nearest' }); }



function dateOk(v) {
  const n = (String(v).match(/\d+/g) || []).map(Number);
  if (n.length >= 3 && n[0] === 3 && n[1] === 1 && (n[2] === 27 || n[2] === 2027)) return true;
  if (/ינואר|january|jan/i.test(v) && n.includes(3) && (n.includes(27) || n.includes(2027))) return true;
  return false;
}
function lockSafe(rid, sp, L, key) {
  const node = h('div', { class: 'safe' });
  const keypad = () => {
    let code = ''; const LEN = SAFE_CODE.length; const blank = '_'.repeat(LEN);
    node.innerHTML = `${L.pre ? '<div class="stepdots"><span class="done">1</span><span class="cur">2</span></div>' : ''}<p class="lprompt">${L.pre ? 'שלב 2: ' : ''}על הכספת מקלדת: הקלידו קוד של ${LEN} ספרות – הספרה מכל פרק לפי הסדר, ובסוף הספרה של האבן הכחולה.</p><div class="wordpins small">${ROOMS.map((r, i) => `<span class="pin" style="--c:${r.color}"><small>${r.n}. ${r.name}</small>${S.words[i] ? `${S.words[i]} · <b>${r.digit}</b>` : '?'}</span>`).join('')}</div><div class="sdisp">${blank}</div><div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '⌫', 0, '✔'].map(k => `<button class="btn key" data-k="${k}">${k}</button>`).join('')}</div>`;
    const disp = node.querySelector('.sdisp'); const draw = () => { disp.textContent = (code + blank).slice(0, LEN); };
    const press = k => { if (coolLeft(key)) return; if (k === '⌫') code = code.slice(0, -1); else if (k === '✔') return check(); else if (code.length < LEN) code += k; SND.sfx('tick'); draw(); };
    const check = () => { if (code === SAFE_CODE) { SND.sfx('unlock'); disp.classList.add('open'); disp.textContent = '✔ נפתח'; finishGame(); } else { if (code.length < LEN) wrongFx(disp, `צריך ${LEN} ספרות`); else lockWrong(key, disp, 'הכספת לא נפתחה. בדקו את סדר הספרות – ואת התאריך 🙂'); code = ''; setTimeout(draw, 500); } };
    node.querySelectorAll('.key').forEach(b => b.addEventListener('click', () => press(b.dataset.k)));
    const kh = e => { if ($('#modal').hidden || !node.isConnected) return document.removeEventListener('keydown', kh); if (e.target && e.target.tagName === 'INPUT') return; if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('⌫'); else if (e.key === 'Enter') press('✔'); };
    document.addEventListener('keydown', kh);
  };
  const pre = () => {
    node.innerHTML = `<div class="stepdots"><span class="cur">1</span><span>2</span></div><p class="lprompt">${L.pre.prompt}</p>`;
    const form = h('form', { class: 'row tform' }, '<input type="text" class="ans" autocomplete="off" inputmode="text" placeholder="למשל: 1.2.33" aria-label="תאריך לועזי"><button class="btn primary" type="submit">בדיקה ✔</button>');
    node.appendChild(form);
    form.addEventListener('submit', e => { e.preventDefault(); if (coolLeft(key)) return; const v = form.querySelector('.ans').value.trim(); if (!v) return;
      if (dateOk(v)) { form.querySelector('.ans').disabled = true; form.querySelector('button').remove(); S.step[key] = 1; save(); okFx(L.pre.ok + ' עוברים לכספת…'); setTimeout(keypad, 1100 * (TS < 1 ? 0.3 : 1)); }
      else lockWrong(key, form, 'זה לא התאריך 🙂 בדקו בממיר תאריכים עברי-לועזי.'); });
  };
  if (L.pre && !(S.step[key] >= 1)) pre(); else keypad();
  lockShell(sp, L, key, node);
}
/* ======================= זכוכית מגדלת ======================= */
function reveal(sp) {
  const word = sp.word;
  const wrap = h('div', { class: 'mag' });
  wrap.innerHTML = `<p class="center">העבירו את זכוכית המגדלת על הדף ומצאו את המילה הנסתרת</p><div class="parch"><div class="w faint">${word}</div><div class="w sharp">${word}</div><div class="lens"><span></span></div></div><div class="mag-after" hidden></div><button class="btn ghost giveup" hidden>לא מצליחים? חשפו את המילה</button>`;
  const par = wrap.querySelector('.parch'), sharp = wrap.querySelector('.sharp');
  const seen = new Set(); let done = false;
  const move = (x, y) => { par.style.setProperty('--x', x + 'px'); par.style.setProperty('--y', y + 'px'); const wb = sharp.getBoundingClientRect(), pb = par.getBoundingClientRect(); const rx = x - (wb.left - pb.left), ry = y - (wb.top - pb.top); if (rx > -20 && rx < wb.width + 20 && ry > -40 && ry < wb.height + 40) { seen.add(Math.max(0, Math.min(9, Math.floor(rx / wb.width * 10)))); if (seen.size >= 7) finish(); } };
  par.addEventListener('pointermove', e => { const b = par.getBoundingClientRect(); move(e.clientX - b.left, e.clientY - b.top); });
  par.addEventListener('pointerdown', e => { par.setPointerCapture(e.pointerId); const b = par.getBoundingClientRect(); move(e.clientX - b.left, e.clientY - b.top); });
  const finish = () => {
    if (done) return; done = true; par.classList.add('revealed'); SND.sfx('win');
    const a = wrap.querySelector('.mag-after'); a.hidden = false; wrap.querySelector('.giveup').hidden = true;
    a.innerHTML = `<p class="big center">מצאתם את המילה: <b class="theword">${word}</b> ✨</p><p class="center digitline">ובפינת הדף, בעיפרון: <span class="dg">${sp.digit}</span> ← הספרה לכספת</p><p class="center">${sp.topic}</p><p class="center wishline">💌 ${sp.wish}</p>`;
    a.appendChild(h('button', { class: 'btn primary wide', onclick: () => collect(sp) }, '📥 שמרו במגש למעלה'));
  };
  setTimeout(() => { const g = wrap.querySelector('.giveup'); if (g && !done) { g.hidden = false; g.addEventListener('click', finish); } }, 6000 * (TS < 1 ? 0.2 : 1));
  openModal({ title: '🔍 זכוכית המגדלת', node: wrap, wide: true, cls: 'magcard', onClose: () => { if (done && !isSolved(sp.id)) collect(sp, true); } });
  requestAnimationFrame(() => { const b = par.getBoundingClientRect(); move(b.width * 0.85, b.height * 0.25); });
}
function collect(sp, silent) {
  if (isSolved(sp.id)) { closeModal(); return; }
  const from = $('#mbody .theword'); const slot = $(`#tray .slot[data-n="${sp.n}"]`);
  if (from && slot && !silent) { const a = from.getBoundingClientRect(), b = slot.getBoundingClientRect(); const fly = h('div', { class: 'fly' }, sp.word); document.body.appendChild(fly); fly.style.left = a.left + 'px'; fly.style.top = a.top + 'px'; requestAnimationFrame(() => { fly.style.transform = `translate(${b.left - a.left}px, ${b.top - a.top}px) scale(.6)`; fly.style.opacity = '.3'; }); setTimeout(() => fly.remove(), 900); }
  S.solved.push(sp.id); S.words[sp.n - 1] = sp.word; save();
  if (!silent) closeModal();
  setTimeout(() => { drawTray(); const s = $(`#tray .slot[data-n="${sp.n}"]`); if (s) s.classList.add('pop'); }, silent ? 0 : 800);
  refreshMarkers(); renderPanel();
  const left = ROOMS.filter(r => !isSolved(r.id)).length; setTimeout(() => { toast(left ? `💎 אבן "${sp.name}" נדלקה! עוד ${left} ${left === 1 ? 'אבן' : 'אבנים'} לדלת הזהובה` : '💎 כל האבנים דולקות! הדלת הזהובה נפתחה…', 3200); setTimeout(goHub, 1400); }, silent ? 200 : 900);
}
function drawTray() { const t = $('#tray'); t.innerHTML = logoMini() + ROOMS.map(r => `<div class="slot ${S.words[r.n - 1] ? 'full' : ''}" data-n="${r.n}" title="${r.name}" style="--c:${r.color}"><span class="si">${r.icon}</span><span class="sw">${S.words[r.n - 1] || '?'}</span>${S.words[r.n - 1] ? `<span class="sd">${r.digit}</span>` : ''}</div>`).join(''); }
function logoMini() {
  return `<div class="lmini" title="האבנים על הארגז: כל פרק שנפתר מדליק אבן"><svg viewBox="0 0 68 14" aria-hidden="true">${ROOMS.map((r, i) => `<circle cx="${61 - i * 13.5}" cy="7" r="5.5" fill="${glowOn(r.id) ? r.color : '#cfd3dc'}" class="${glowOn(r.id) ? 'lit' : ''}"/>`).join('')}</svg></div>`;
}
/* ======================= סיום ותעודה ======================= */
function finishGame() {
  if (!S.finishMs) { S.finishMs = Date.now(); save(); }
  setTimeout(() => { closeModal(); playClip('finale', [[0, '🔓 הכספת נפתחה!'], [1.6, 'מכסה הארגז נפתח לאט, ומתוכו עולה אור…'], [3.6, 'בפנים מחכה ספר אחד.']], showEnding, 6.4); }, 900);
}
function showEnding() {
  SND.sfx('win');
  const e = $('#ending'); const nh = totalHints(); const hl = nh ? ` · רמזים: <b>${nh}</b> (+${nh} ${nh === 1 ? 'דקה' : 'דקות'})` : ' · בלי רמזים! 🌟'; const tm = S.timer.mode === 'none' ? `💡 רמזים: <b>${nh}</b>` : `⏱ זמן: <b>${fmt(gameMs())}</b>${hl}`;
  e.innerHTML = `<div class="bk-wrap">
    <div class="bk"><img src="img/sc-book.jpg?v=1" alt="ספר פתוח על שולחן עץ">
      <div class="bk-page bk-l"><h2>${FINALE.leftTitle}</h2>${FINALE.left.map((l, i) => `<p style="--d:${0.5 + i * 0.6}s;--c:${ROOMS[i].color}">${l}</p>`).join('')}</div>
      <div class="bk-page bk-r"><h1>${FINALE.rightTitle}</h1>${FINALE.right.map(l => `<p>${l}</p>`).join('')}<div class="bk-lines">${ROOMS.map(r => `<i style="--c:${r.color}"></i>`).join('')}</div></div>
    </div>
    <div class="bk-side"><div class="dec-tablet"><div class="dt-scr"><b>${FINALE.tablet[0]}</b><span>${FINALE.tablet[1]}</span></div></div>
    <div class="dec-team">🏆 צוות <b>"${esc(S.group || 'המסע')}"</b> פתח את הארגז של טלי!<div class="etime">${tm}</div></div>
    <div class="ewords">${S.words.map((w, i) => `<span style="--c:${ROOMS[i].color}">${w}<b>${ROOMS[i].digit}</b></span>`).join('')}</div>
    <div class="dec-btns"><button class="btn primary" id="greetBtn">💌 קיר הברכות לטלי</button><button class="btn" id="certBtn">🖨️ תעודה לצוות</button><button class="btn ghost" id="endBack">✕ סיום</button></div></div></div><canvas id="confetti"></canvas>`;
  e.hidden = false; $('#certBtn').addEventListener('click', printCert); $('#greetBtn').addEventListener('click', showGreetings); $('#endBack').addEventListener('click', () => { e.hidden = true; });
  confetti($('#confetti'));
  // חמש המילים עפות מהעמוד השמאלי אל השורות הריקות של הפרק הבא
  clearTimeout(e._t); e._t = setTimeout(() => {
    const lines = $$('.bk-lines i', e);
    $$('.bk-l b[data-w]', e).forEach((w, i) => setTimeout(() => {
      if (e.hidden || !lines[i]) return;
      const a = w.getBoundingClientRect(), b = lines[i].getBoundingClientRect();
      const fly = h('div', { class: 'fly bkfly', style: `--c:${ROOMS[i].color}` }, w.textContent); document.body.appendChild(fly); fly.style.left = a.left + 'px'; fly.style.top = a.top + 'px';
      requestAnimationFrame(() => { fly.style.transform = `translate(${b.left + b.width / 2 - a.left - a.width / 2}px, ${b.top - a.top - a.height / 2}px) scale(.5)`; fly.style.opacity = '.15'; });
      setTimeout(() => { fly.remove(); lines[i].classList.add('on'); SND.sfx('type'); }, 1200);
    }, i * 450));
  }, 4600);
}
function showGreetings() {
  let v = $('#greetView'); if (!v) { v = h('div', { id: 'greetView', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'קיר הברכות' }); document.body.appendChild(v); }
  const list = GREETINGS.map((g, i) => ({ ...g, i })).filter(g => !g.extra || g.video || g.text);
  const hasV = list.some(g => g.video);
  v.innerHTML = `<div class="gw-stage"><img src="img/sc-greetingwall.webp?v=1" alt="" class="gw-bg"><div class="gw-head"><img src="img/mazhap.png" alt="המזכירות הפדגוגית" class="gw-logo"><h2>קיר הברכות לטלי</h2><p>בחרו משבצת כדי לשמוע את הברכה${hasV ? ', או נגנו את כולן ברצף' : ''}.</p></div>
   ${list.map((g, k) => { const c = k % 3, r = Math.floor(k / 3); const L = [62.9, 40.1, 17.4][c], T = [26.4, 49.9, 73.6, 91][r]; return `<button class="gw-tile${g.video || g.text ? ' has' : ''}" data-i="${g.i}" style="left:${L}%;top:${T}%"><span class="gw-ic">${g.icon}</span><span class="gw-wing">${g.wing}</span><span class="gw-name">${g.name}</span><span class="gw-st">${g.video ? '▶ צפייה בברכה' : g.text ? '💌 קריאת הברכה' : 'הברכה בדרך 💌'}</span></button>`; }).join('')}</div>
   <div class="gw-bar">${hasV ? '<button class="btn primary" data-a="all">▶ לנגן את כולן ברצף</button>' : ''}<button class="btn ghost" data-a="close">✕ סגירה</button></div>`;
  v.hidden = false;
  v.onclick = e => { const b = e.target.closest('button'); if (!b) return; SND.sfx('click');
    if (b.dataset.a === 'close') { v.hidden = true; return; }
    if (b.dataset.a === 'all') return playGreets(GREETINGS.map((g, i) => i).filter(i => GREETINGS[i].video));
    if (b.dataset.i != null) { const g = GREETINGS[+b.dataset.i]; if (g.video) playGreets([+b.dataset.i]); else if (g.text) openModal({ title: `${g.icon} ${g.wing}`, html: `<p class="big">${g.text}</p><p class="center"><b>${g.name}</b></p>`, buttons: [{ t: 'סגירה' }] }); else toast('💌 הברכה של ' + g.wing + ' עוד בדרך'); } };
}
function playGreets(list) {
  if (!list.length) return; let k = 0;
  const node = h('div', { class: 'gvid' }); const cap = h('p', { class: 'center gcap' }); const vd = h('video', { controls: '', playsinline: '', autoplay: '' });
  node.append(cap, vd);
  const show = () => { const g = GREETINGS[list[k]]; cap.innerHTML = `${g.icon} <b>${g.wing}</b> · ${g.name}${list.length > 1 ? ` <small>(${k + 1}/${list.length})</small>` : ''}`; vd.src = 'greetings/' + g.video; vd.play().catch(() => { }); };
  vd.addEventListener('ended', () => { if (++k < list.length) show(); });
  SND.setMuted && SND.isMuted && (node._m = SND.isMuted(), SND.setMuted(true));
  openModal({ title: '💌 ברכה לטלי', node, wide: true, buttons: list.length > 1 ? [{ t: 'לברכה הבאה ⏭', keep: true, fn: () => { if (k + 1 < list.length) { k++; show(); } } }, { t: 'סגירה' }] : [{ t: 'סגירה' }], onClose: () => { try { vd.pause(); } catch (e) { } if (node._m === false) SND.setMuted(false); } });
  show();
}
function confetti(cv) { const c = cv.getContext('2d'); const W = cv.width = innerWidth, H = cv.height = innerHeight; const P = Array.from({ length: 140 }, () => ({ x: Math.random() * W, y: -Math.random() * H, v: 2 + Math.random() * 3, r: 4 + Math.random() * 6, c: Object.values(LOGO_COLORS)[Math.random() * 6 | 0], a: Math.random() * 6 })); let n = 0; const f = () => { c.clearRect(0, 0, W, H); P.forEach(p => { p.y += p.v; p.a += 0.1; c.fillStyle = p.c; c.save(); c.translate(p.x + Math.sin(p.a) * 10, p.y); c.rotate(p.a); c.rotate(Math.PI / 4); c.fillRect(-p.r / 2, -p.r / 2, p.r, p.r); c.restore(); }); if (++n < 420 && !$('#ending').hidden) requestAnimationFrame(f); else c.clearRect(0, 0, W, H); }; f(); }
function printArea(html, cls) { const p = $('#print-area'); p.innerHTML = html; document.body.classList.add('printing', cls); const done = () => { document.body.classList.remove('printing', cls); window.removeEventListener('afterprint', done); }; window.addEventListener('afterprint', done); setTimeout(() => window.print(), 300); }
function certHTML() {
  return `<div class="cert"><div class="cin"><h1>תעודת סיום</h1><p class="cto">בוגרי ובוגרות המסע של טלי · מוענקת לצוות</p><div class="cgroup">${esc(S.group || 'המסע')}</div>
  <p class="cwhy">על פתיחת הארגז של ד"ר טלי יניב</p><div class="cwords">${S.words.map(w => `<span>${w}</span>`).join('')}</div>
  <p class="cmeta">${S.timer.mode === 'none' ? '' : `זמן: <b>${fmt(gameMs())}</b> · `}רמזים שנפתחו: <b>${totalHints()}</b>${totalHints() ? ` (+${totalHints()} דק')` : ''} · כ"ד בטבת תשפ"ז</p><div class="csig2"><b>חתומה על ידי: הארגז</b></div><img src="img/mazhap.png" alt="המזכירות הפדגוגית" class="clogo clogo-m small"><div class="ccredit">חדר הבריחה: עינבל אריאלי</div></div></div>`;
}
function printCert() { // תעודה על המסך (מותאמת לטלפון) + כפתור הדפסה
  let v = $('#certView'); if (!v) { v = h('div', { id: 'certView', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'תעודה' }); document.body.appendChild(v); }
  v.innerHTML = `<div class="cv-bar"><button class="btn primary" type="button" data-a="print">🖨️ הדפסה / שמירה כ-PDF</button><button class="btn ghost" type="button" data-a="close">✕ סגירה</button></div><div class="cv-wrap">${certHTML()}</div>`;
  v.hidden = false;
  v.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.a === 'close') v.hidden = true; if (b.dataset.a === 'print') printArea(certHTML(), 'p-cert'); };
}
/* ======================= מורה ======================= */
function teacherLogin() {
  const node = h('form', { class: 'row tform' }, '<input type="password" inputmode="numeric" class="tc" placeholder="קוד מורה" aria-label="קוד מורה" autocomplete="off"><button class="btn primary" type="submit">כניסה</button>');
  const wrap = h('div'); wrap.appendChild(h('p', {}, 'כניסה למורים: תשובות לכל החדרים, פתיחת חדרים ואיפוס התקדמות.')); wrap.appendChild(node); wrap.appendChild(h('div', { class: 'feedback' }));
  node.addEventListener('submit', e => { e.preventDefault(); if (node.querySelector('.tc').value.trim() === TEACHER_CODE) { TEACHER = true; sessionStorage.setItem('tj_teacher', '1'); closeModal(); teacherPanel(); updTeacherBadge(); refreshMarkers(); renderPanel(); } else wrongFx(node, 'קוד שגוי'); });
  openModal({ title: '👩‍🏫 כניסת מורה', node: wrap });
}
function whereHTML(id) { const sp = spot(id), sc = SCN[id]; const nd = sc.spots.filter(s => s.decoy).length; return `<p class="where">🔎 חפצי הרמז: ${sp.clues.map(x => x.title).join(' · ')} <small>(ועוד ${nd} חפצי הסחה שמראים רק משפט קצר)</small></p>`; }
function stageAns(st) {
  if (st.type === 'mc') return `<p>שאלה: ${st.q}<br>תשובה: <b>${st.options[st.answer]}</b></p>`;
  if (st.type === 'text') return `<p>${st.prompt}<br>תשובה: <b>${st.accept[0]}</b> <small>(מתקבל גם: ${st.accept.slice(1).join(', ') || '—'}; בלי תלות ברווחים, באות ה\' ובאותיות סופיות, וטעות הקלדה קטנה)</small></p>`;
  if (st.type === 'sort') return `<p>${st.prompt}</p><table><tr>${st.cols.map(c => `<th>${c}</th>`).join('')}</tr><tr>${st.cols.map((c, i) => `<td>${st.items.filter(x => x.c === i).map(x => x.t).join('<br>')}</td>`).join('')}</tr></table>`;
  if (st.type === 'match') return `<p>${st.prompt.replace(/\(.*\)/, '')}</p><ul>${st.rows.map(r => `<li>${r.t} ← <b>${r.a}</b></li>`).join('')}</ul>`;
  if (st.type === 'order') return `<p>הסדר הנכון: ${st.items.map((s, i) => `${i + 1}. <b>${s.cap}</b>`).join(' · ')}</p>`;
  return '';
}
function answersHTML() {
  return `<section class="ans"><h3>⏱ כללי המשחק</h3><p>הרמזים בכל פרק לא מסומנים: חפץ מנצנץ כשהעכבר מתקרב (בטלפון – נצנוץ עדין כל כמה שניות). בכל חדר יש גם 2 חפצי הסחה. אפשר להתחיל מכל פרק; חדר הפרק הבא נפתח אחרי חמשת הפרקים. תשובה שגויה במנעול נועלת אותו ל-15 שניות. רמז 1 נפתח 45 שניות אחרי הכניסה, רמז 2 – 30 שניות אחרי פתיחת רמז 1, רמז 3 – אחרי 2 ניסיונות שגויים. כל רמז מוסיף דקה. במצב מורה אין המתנה, אין נעילה ואין תוספת זמן.</p></section>
  ${ROOMS.map(r => `<section class="ans"><h3>${r.n}. ${r.icon} ${r.name} → <b>${r.word}</b> · ספרה <b>${r.digit}</b></h3>${whereHTML(r.id)}${r.lock.stages.map((s, i) => `<div class="stg"><b>${r.lock.stages.length > 1 ? 'שלב ' + (i + 1) + ': ' : ''}</b>${stageAns(s)}</div>`).join('')}</section>`).join('')}
  <section class="ans"><h3>📖 הכספת בחדר הפרק הבא</h3>${whereHTML('office')}<p>שלב 1: התאריך הלועזי של כ"ד בטבת תשפ"ז = <b>3.1.27</b> (מתקבל גם: 3/1/27, 03.01.2027, 3 בינואר 2027).</p><p>שלב 2: הספרות לפי סדר הפרקים (ועוד 7 מהאבן הכחולה: הספרה האחרונה של 2027): ${ROOMS.map(r => `${r.word} = ${r.digit}`).join(' · ')} → קוד הכספת: <b class="code">${SAFE_CODE}</b></p></section>`;
}
function teacherPanel() {
  const CK = getClock();
  const node = h('div', { class: 'teacher' });
  node.innerHTML = `<div class="row tbtns"><button class="btn primary" data-a="print">🖨️ דף תשובות להדפסה</button><button class="btn" data-a="reset">🔄 איפוס התקדמות לצוות הבא</button><button class="btn ghost" data-a="exit">יציאה ממצב מורה</button></div>
  <p class="tnote">במצב מורה כל הפרקים וחדר הפרק הבא פתוחים, המנעולים נפתחים בלי לחפש רמזים, כל הרמזים גלויים בלי המתנה ובלי תוספת זמן, ואין נעילה של 15 שניות. המצב נשמר רק בלשונית הזו.</p>
  <h3>⏱ שעון לצוותים</h3><div class="tclock"><p class="tnote">ברירת המחדל: שעון עצר. ההגדרה נשמרת במכשיר הזה וחלה על כל צוות חדש שמתחילה בו. המשתתפים לא בוחרים שעון.</p>
   <div class="row"><label class="radio"><input type="radio" name="tcm" value="stopwatch" ${CK.mode === 'stopwatch' ? 'checked' : ''}> ⏱ שעון עצר</label><label class="radio"><input type="radio" name="tcm" value="countdown" ${CK.mode === 'countdown' ? 'checked' : ''}> ⏳ ספירה לאחור <select class="tcmins" aria-label="דקות">${[15, 20, 25, 30, 35, 40, 45, 50, 60].map(m => `<option value="${m}" ${CK.minutes === m ? 'selected' : ''}>${m} דקות</option>`).join('')}</select></label><label class="radio"><input type="radio" name="tcm" value="none" ${CK.mode === 'none' ? 'checked' : ''}> 🚫 בלי שעון</label></div>
   <p class="tnote tcnow">מוגדר עכשיו: <b>${clockLabel(CK)}</b></p><p class="tnote">קישור למשתתפים עם ההגדרה הזו (כל מכשיר שייפתח ממנו יקבל אותה): <code class="tclink">${esc(clockLink(CK))}</code> <button type="button" class="btn small" data-a="copyclock">📋 העתקה</button></p></div>
  <h3>פתיחת פרק ישירות</h3><div class="row tbtns">${ROOMS.map(r => `<button class="btn" data-go="${r.id}">${r.icon} ${r.name}</button>`).join('')}<button class="btn" data-go="office">📖 חדר הפרק הבא</button><button class="btn" data-go="hub">🧳 חדר הזיכרונות</button></div>
  <h3>התשובות</h3>${answersHTML()}`;
  node.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.go) { closeModal(); if (!$('#game').hidden) { b.dataset.go === 'hub' ? goHub() : go(b.dataset.go); } else enterGame(true, b.dataset.go); }
    if (b.dataset.a === 'print') printArea(`<div class="ansheet"><h1>הארגז של טלי – דף תשובות למנחה</h1><p>קוד מורה: ${TEACHER_CODE} · קוד הכספת: ${SAFE_CODE}</p>${answersHTML()}</div>`, 'p-ans');
    if (b.dataset.a === 'reset') { if (confirm('לאפס את כל ההתקדמות במכשיר הזה? (שם הצוות, הזמן, המילים והרמזים יימחקו)')) { localStorage.removeItem(KEY); S = fresh(); closeModal(); location.reload(); } }
    if (b.dataset.a === 'copyclock') { const t = node.querySelector('.tclink').textContent; (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('הקישור הועתק 📋')).catch(() => { const r = document.createRange(); r.selectNodeContents(node.querySelector('.tclink')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }); }
    if (b.dataset.a === 'exit') { exitTeacher(); closeModal(); }
  });
  node.addEventListener('change', e => { if (!e.target.closest('.tclock')) return; const m = node.querySelector('input[name=tcm]:checked').value; const c = { mode: m, minutes: +node.querySelector('.tcmins').value }; setClock(c); node.querySelector('.tcnow b').textContent = clockLabel(c); node.querySelector('.tclink').textContent = clockLink(c); });
  openModal({ title: '👩‍🏫 מצב מורה – כל התשובות', node, wide: true, cls: 'tcard' });
}
function updTeacherBadge() { const b = $('#tbadge'); if (b) b.hidden = true; const sb = $('#startTeacher'); if (sb) sb.textContent = TEACHER ? '👩‍🏫 פאנל מורה' : '👩‍🏫 כניסת מורה';
  document.body.classList.toggle('tmode', TEACHER); $$('.tstrip').forEach(x => x.hidden = !TEACHER); const tn = $('#tmNote'); if (tn) tn.hidden = !TEACHER; }
function exitTeacher() { const was = TEACHER; TEACHER = false; try { sessionStorage.removeItem('tj_teacher'); } catch (e) { } updTeacherBadge(); if (was && !$('#game').hidden) { refreshMarkers(); renderPanel(); } }
function wireStrips() { $$('.tstrip').forEach(st => st.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.t === 'panel') teacherPanel(); if (b.dataset.t === 'exit') { exitTeacher(); closeModal(); toast('יצאת ממצב מורה'); } })); }
const CLOCK_KEY = 'tali_journey_clock';
function getClock() { try { const c = JSON.parse(localStorage.getItem(CLOCK_KEY)); if (c && ['stopwatch', 'countdown', 'none'].includes(c.mode)) return { mode: c.mode, minutes: +c.minutes || 45 }; } catch (e) { } return { mode: 'stopwatch', minutes: 45 }; }
function setClock(c) { try { localStorage.setItem(CLOCK_KEY, JSON.stringify(c)); } catch (e) { } }
(function clockFromURL() { try { const q = new URLSearchParams(location.search).get('clock'); if (!q) return; const m = /^(stopwatch|none|countdown)(\d+)?$/.exec(q); if (!m) return; setClock({ mode: m[1], minutes: m[1] === 'countdown' ? Math.min(120, Math.max(5, +m[2] || 45)) : 45 }); } catch (e) { } })();
function clockLabel(c) { return c.mode === 'countdown' ? `⏳ ספירה לאחור, ${c.minutes} דקות` : c.mode === 'none' ? '🚫 בלי שעון' : '⏱ שעון עצר'; }
function clockLink(c) { const u = new URL(location.href); u.search = ''; u.hash = ''; if (c.mode !== 'stopwatch') u.searchParams.set('clock', c.mode === 'countdown' ? 'countdown' + c.minutes : 'none'); return u.toString(); }

/* ======================= מסך פתיחה ======================= */
function deckle(n) { const pts = []; const j = () => (Math.random() * 3.5).toFixed(1) + 'px'; for (let i = 0; i <= n; i++) pts.push(`${(i / n * 100).toFixed(2)}% ${j()}`); for (let i = 1; i <= n; i++) pts.push(`calc(100% - ${j()}) ${(i / n * 100).toFixed(2)}%`); for (let i = n - 1; i >= 0; i--) pts.push(`${(i / n * 100).toFixed(2)}% calc(100% - ${j()})`); for (let i = n - 1; i > 0; i--) pts.push(`${j()} ${(i / n * 100).toFixed(2)}%`); return `polygon(${pts.join(',')})`; }
function startScreen() {
  const st = $('#start');
  const has = !!S.started;
  st.innerHTML = `<div class="tag-screen">
   <div class="tag-card">
    <span class="tag-hole" aria-hidden="true"></span>
    <div class="tag-kicker">🧳 הארגז של טלי – והפרק הבא</div>
    <h1>${STORY.headline}</h1>
    <p class="tag-sub">${STORY.sub}</p>
    ${STORY.body.map(p => `<p>${p}</p>`).join('')}
    <blockquote>"${STORY.note}"</blockquote>
    <div class="tag-sign">${STORY.sign}</div>
    <form id="sform">
      <label>שם הצוות<input id="gname" maxlength="40" placeholder="למשל: צוות השביל" value="${esc(S.group)}" required></label>
      <div class="tag-btns">${has ? `<button type="button" class="btn primary" id="contBtn">▶ המשך המשחק של "${esc(S.group)}"</button><button type="submit" class="btn">🆕 צוות חדש</button>` : '<button type="submit" class="btn primary">🧳 פותחים את הארגז!</button>'}</div>
      <div class="gz-tmnote" id="tmNote" hidden>👩‍🏫 מצב מורה פעיל כרגע. כניסה כצוות יוצאת ממצב המורה, והמשחק יהיה רגיל, בלי תשובות.</div>
    </form>
    <div class="tag-foot"><button class="btn ghost" id="startTeacher" type="button">👩‍🏫 כניסת מורה</button></div>
   </div></div>`;
  $('#sform').addEventListener('submit', e => { e.preventDefault(); const name = $('#gname').value.trim(); if (!name) { $('#gname').focus(); return; } exitTeacher();
    try { localStorage.removeItem(KEY); } catch (e) { } S = fresh(); S.group = name; S.timer = getClock(); save(); try { SND.init(); SND.sfx('click'); } catch (e) { } showGate(); });
  const cb = $('#contBtn'); if (cb) cb.addEventListener('click', () => { exitTeacher(); enterGame(); });
  $('#startTeacher').addEventListener('click', () => TEACHER ? teacherPanel() : teacherLogin());
  updTeacherBadge();
}
function showStart() { closeModal(); $('#game').hidden = true; $('#ending').hidden = true; $('#gate').hidden = true; $('#start').hidden = false; startScreen(); window.scrollTo(0, 0); }
/* ======================= שער הוראות ======================= */
function showGate() { closeModal(); $('#game').hidden = true; $('#ending').hidden = true; $('#start').hidden = true; $('#gate').hidden = false; $('#gate').scrollTop = 0; updTeacherBadge(); }
function wireGate() {
  const d = $('#gtDust'); if (d && !d.childElementCount) { for (let i = 0; i < 34; i++) { const p = document.createElement('i'); const z = Math.random(); p.style.cssText = `left:${(Math.random() * 100).toFixed(1)}%;top:${(Math.random() * 100).toFixed(1)}%;--s:${(2 + z * 5).toFixed(1)}px;--d:${(7 + Math.random() * 10).toFixed(1)}s;--dl:-${(Math.random() * 12).toFixed(1)}s;--x:${(Math.random() * 60 - 30).toFixed(0)}px;--c:${['#ffe08a', '#ffd23f', '#9ff3ff', '#ffb3e6', '#fff'][i % 5]}`; d.appendChild(p); } }
  $('#gateGo').addEventListener('click', () => { try { SND.init(); SND.sfx('click'); } catch (e) { } const isNew = !S.started; if (isNew) { S.group = S.group || 'המסע'; S.timer = getClock(); S.started = Date.now(); save(); } enterGame(); if (isNew) playClip('intro', [[0, 'היום האחרון של טלי. על המכסה – חמש אבנים.'], [3, 'חמישה פרקים, חמש מילים, חמש ספרות.'], [6, 'כל פרק שנפתר מדליק אבן אחת 💎']], null, 8.6); });
}
let inited = false;
function enterGame(teacherJump = false, where = null) {
  SND.init(); SND.startMusic();
  if (teacherJump && !S.started) { S.group = S.group || 'מנחה'; S.started = Date.now(); save(); }
  $('#start').hidden = true; $('#gate').hidden = true; $('#game').hidden = false;
  drawTray(); tickTimer(); updTeacherBadge();
  if (!inited) { init3d(); inited = true; setTimeout(() => { if (CLIPS.finale) clipURL('finale'); else { const i = new Image(); i.src = M(IMGCLIP.finale) + '?v=1'; const j = new Image(); j.src = 'img/sc-book.jpg?v=1'; } }, 3500); }
  if (where && where !== 'hub') { showScene(where); renderPanel(); } else goHub();
  if (S.finishMs && !where) setTimeout(showEnding, 300);
}
/* ======================= חיבורים כלליים ======================= */
function wire() {
  wireClip();
  document.addEventListener('click', e => { if (e.detail > 0 && performance.now() - modalAt < 400 && $('#modal').contains(e.target)) { e.stopPropagation(); e.preventDefault(); } }, true);
  $('#mclose').addEventListener('click', closeModal);
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal' && performance.now() - modalAt > 600) closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
  const vol = $('#vol'), mute = $('#mute');
  vol.value = SND.getVolume(); const mi = () => { mute.textContent = SND.isMuted() || +vol.value === 0 ? '🔇' : '🔊'; mute.setAttribute('aria-pressed', SND.isMuted() ? 'true' : 'false'); }; mi();
  vol.addEventListener('input', () => { SND.init(); SND.setVolume(+vol.value); mi(); });
  mute.addEventListener('click', () => { SND.init(); SND.startMusic(); SND.setMuted(!SND.isMuted()); mi(); });
  $('#tbadge').addEventListener('click', teacherPanel); wireStrips();
  $('#homeBtn').addEventListener('click', () => { if (!$('#game').hidden) goHub(); });
  $('#menuBtn').addEventListener('click', showStart);
}
document.fonts && document.fonts.load('700 40px Heebo').catch(() => { });
(document.fonts ? Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 2500))]) : Promise.resolve()).then(() => { wire(); wireGate(); showStart(); window.__PE = { S: () => S, view: () => curView }; });
