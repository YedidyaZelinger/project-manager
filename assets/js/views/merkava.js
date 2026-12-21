// מיצוי תקציבים: בקשות מרכב"ה – מעקב תוקף, ממתינות לאישור, ללא תוקף, וכל הבקשות. כולל עדכון מקובץ וקישור לפרויקטים
import { rows, backend, loadAll, store, canViewMerkava } from '../api.js';
import { esc, fmtMoney, fmtDate } from '../util.js';
import { icon, toast, toastErr, modal } from '../ui.js';
import { projLabel } from '../model.js';

export const ACTIVE = ['התחיבות מאושרת', 'בבדיקת חשבות', 'הועבר לאישור התחיבות', 'שונתה בוועדה'];
const REJECT = ['בוטלה לפני דיון', 'נדחתה על הסף'];
const PENDING = ['ממתין לדיון בוועדה', 'הוגשה טיוטה', 'מצב טיוטה'];
const NOT_APPROVED = ['ממתין לדיון בוועדה', 'הוגשה טיוטה', 'מצב טיוטה', 'הועבר לאישור התחיבות', 'בבדיקת חשבות'];
const MS_DAY = 86400000;

// מצב המסך (נשמר בין מעברים)
const st = {
  focus: null, pending: null, year: 'all', min: 'all', status: 'all', q: '', horizon: '90', wtab: 'exp', pendSt: 'all', nOnlyBal: true,
  wSort: ['days', 1], pSort: ['year', -1], nSort: ['bal', -1], rSort: ['exp', 1], wLimit: 25, limit: 50,
};

const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
export const daysLeft = (iso) => (iso ? Math.round((new Date(iso + 'T00:00:00') - today()) / MS_DAY) : null);
const bal = (r) => Math.max(0, Number(r.approved || 0) - Number(r.paid || 0));
const pct = (a, b) => (Number(b) > 0 ? Math.round((Number(a) / Number(b)) * 100) : 0);
const nf = new Intl.NumberFormat('he-IL');
const ils = (v) => `\u2067\u2066${Math.round(Number(v || 0)).toLocaleString('en-US')}\u2069 ש״ח\u2069`;
const short = (v) => { v = Number(v || 0); const a = Math.abs(v); return a >= 1e6 ? `\u2067\u2066${(v / 1e6).toFixed(a >= 1e7 ? 0 : 1)}\u2069 מ׳ ש״ח\u2069` : a >= 1e3 ? `\u2067\u2066${Math.round(v / 1e3)}\u2069 א׳ ש״ח\u2069` : ils(v); };
const normReq = (v) => String(v ?? '').trim().replace(/\.0+$/, '').replace(/^0+(?=\d)/, '');
const stGroup = (s) => (ACTIVE.includes(s) ? 'active' : REJECT.includes(s) ? 'rejected' : PENDING.includes(s) ? 'pending' : /סגור|נסגר|הסתיים/.test(s || '') ? 'closed' : 'other');

// הרשאה במערכת שמקושרת לבקשה (לפי מספר מרכבה)
export function authForReq(req) {
  const k = normReq(req);
  return rows('authorizations').find((a) => normReq(a.merkava_number) === k);
}
export const requestFor = (merkavaNo) => { const k = normReq(merkavaNo); return k ? rows('merkava_requests').find((r) => r.req_no === k) : null; };

function filtered(ministryOnly = false) {
  const q = st.q.trim().toLowerCase();
  return rows('merkava_requests').filter((r) => {
    if (st.min !== 'all' && r.ministry !== st.min) return false;
    if (ministryOnly) return true;
    if (st.year !== 'all' && String(r.year) !== st.year) return false;
    if (st.status !== 'all' && stGroup(r.status) !== st.status) return false;
    if (q && !`${r.purpose} ${r.ministry} ${r.req_no} ${r.call_no}`.toLowerCase().includes(q)) return false;
    return true;
  });
}
const watchRows = () => filtered(true).filter((r) => { const g = stGroup(r.status); return r.expiry && (g === 'active' || g === 'other') && bal(r) > 0.5; });
const pendingRows = () => filtered(true).filter((r) => NOT_APPROVED.includes(r.status));
const noExpRows = () => filtered(true).filter((r) => stGroup(r.status) === 'active' && !r.expiry);

// ===== מסך =====
export function renderMerkava(el, args = []) {
  if (args[0]) { st.q = decodeURIComponent(args[0]); st.focus = st.q; st.year = 'all'; st.status = 'all'; st.min = 'all'; history.replaceState(null, '', '#/merkava'); setTimeout(() => document.getElementById('mk-register')?.scrollIntoView({ behavior: 'smooth' }), 50); }
  const all = rows('merkava_requests');
  const last = [...rows('nhs_imports')].filter((x) => x.kind === 'merkava').sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const keepY = window.scrollY;
  el.innerHTML = `<div class="mk">
    ${header(all, last)}
    ${st.pending ? pendingBox() : ''}
    ${all.length ? `${filters(all)}${kpis()}${watch()}<div class="mk-grid2">${yearChart()}${timeline()}</div>${ministryChart()}${register()}` : '<section class="mk-panel"><p class="muted">עדיין לא נטען פלט מרכב"ה. מעלים את קובץ האקסל ממרכב"ה בכפתור למעלה.</p></section>'}
  </div>`;
  wire(el);
  window.scrollTo(0, keepY);
}

function header(all, last) {
  const l = last[0];
  return `<header class="mk-top">
    <div><div class="mk-eyebrow">מועצה מקומית קרית ארבע חברון · בקשות תמיכה ממשרדי ממשלה</div>
      <h1>מיצוי תקציבים</h1>
      ${l ? `<div class="mk-meta">עודכן ${fmtDate(String(l.created_at).slice(0, 10))} · קובץ: ${esc(l.file_name || '')} · ${nf.format(all.length)} בקשות</div>` : ''}
      ${last.length ? `<details class="mk-hist"><summary>היסטוריית עדכונים (${last.length})</summary><ul>${last.slice(0, 30).map((h) => `<li>${new Date(h.created_at).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })} · ${esc(h.file_name || '')} · ${nf.format(h.summary?.upserted || 0)} בקשות${rows('profiles').find((u) => u.id === h.user_id) ? ' · ' + esc(rows('profiles').find((u) => u.id === h.user_id).full_name) : ''}</li>`).join('')}</ul></details>` : ''}
    </div>
    ${canViewMerkava() ? `<label class="btn btn-primary">${icon('download', 16)} העלאת אקסל עדכון<input type="file" id="mkFile" accept=".xls,.xlsx" hidden></label>` : ''}
  </header>`;
}

function filters(all) {
  const years = [...new Set(all.map((r) => String(r.year || '')).filter(Boolean))].sort();
  const mins = [...new Set(all.map((r) => r.ministry).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'he'));
  const STS = [['all', 'כל הסטטוסים'], ['active', 'התחייבות פעילה'], ['closed', 'סגורה'], ['pending', 'בטיפול / טיוטה'], ['rejected', 'בוטלה / נדחתה'], ['other', 'אחר']];
  return `<div class="mk-filters">
    <div class="mk-chips" role="group" aria-label="שנת בקשה">${['all', ...years].map((y) => `<button class="mk-chip" aria-pressed="${st.year === y}" data-year="${esc(y)}">${y === 'all' ? 'כל השנים' : esc(y)}</button>`).join('')}</div>
    <label>משרד <select id="mkMin"><option value="all">כל המשרדים</option>${mins.map((m) => `<option ${st.min === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></label>
    <label>סטטוס <select id="mkSt">${STS.map(([k, l]) => `<option value="${k}" ${st.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  </div>`;
}

function kpis() {
  const list = filtered();
  let req = 0, app = 0, paid = 0, open = 0, active = 0;
  list.forEach((r) => { req += Number(r.requested || 0); app += Number(r.approved || 0); paid += Number(r.paid || 0); if (stGroup(r.status) === 'active') { active++; open += bal(r); } });
  const u = pct(paid, app);
  const k = (label, v, d, extra = '') => `<div class="mk-kpi"><div class="k">${label}</div><div class="v">${v}</div>${d ? `<div class="d">${d}</div>` : ''}${extra}</div>`;
  return `<section class="mk-kpis" aria-label="סיכום">
    ${k('סכום מבוקש', short(req), `${nf.format(list.length)} בקשות`)}
    ${k('סכום מאושר', short(app), `${pct(app, req)}% מהמבוקש`)}
    ${k('סכום ששולם', short(paid), ils(paid))}
    ${k('אחוז מיצוי', `${u}%`, 'שולם מתוך מאושר', `<div class="mk-bar"><i style="width:${Math.min(100, u)}%"></i></div>`)}
    ${k('יתרה בהתחייבויות פעילות', short(open), `${nf.format(active)} התחייבויות פעילות`)}
  </section>`;
}

// טבלה ממוינת: cols = [key, label, numeric?]
function sortTable(name, cols, list, valFn, rowFn, limit) {
  const [sk, sd] = st[name];
  list.sort((a, b) => { const va = valFn(a, sk), vb = valFn(b, sk); return (va > vb ? 1 : va < vb ? -1 : 0) * sd; });
  return `<div class="tbl-wrap"><table class="mk-tbl"><thead><tr>${cols.map(([k, l, n]) => `<th class="sortable ${n ? 'n' : ''}" data-sort="${name}:${k}:${n ? 1 : 0}">${l}${sk === k ? (sd > 0 ? ' ↑' : ' ↓') : ''}</th>`).join('')}</tr></thead>
    <tbody>${list.slice(0, limit).map(rowFn).join('')}</tbody></table></div>
    ${list.length > limit ? `<div class="mk-more"><button class="btn" data-more="${name === 'rSort' ? 'limit' : 'wLimit'}">הצגת עוד (${nf.format(list.length - limit)} נוספות)</button></div>` : ''}`;
}
const val = (r, k) => (k === 'bal' ? bal(r) : k === 'util' ? pct(r.paid, r.approved) : k === 'days' ? daysLeft(r.expiry) : k === 'exp' ? (r.expiry || '9999') : k === 'last' ? (r.last_date || '0')
  : ['requested', 'approved', 'paid'].includes(k) ? Number(r[k] || 0) : String(r[k] ?? ''));
const purposeCell = (r, extra) => `<td class="purpose">${esc(r.purpose || '—')}<small>בקשה ${esc(r.req_no)}${extra ? ' · ' + extra : ''}</small>${projLink(r)}</td>`;
const utilCell = (r) => { const u = pct(r.paid, r.approved); return `<td class="n">${Number(r.approved) > 0 ? `${u}%<span class="mini"><i style="width:${Math.min(100, u)}%"></i></span>` : '—'}</td>`; };
const stPill = (s) => `<span class="pill ${s === 'הוגשה טיוטה' || s === 'מצב טיוטה' ? 'p-draft' : NOT_APPROVED.includes(s) ? 'p-pend' : 'p-st'}">${esc(s || '—')}</span>`;
function pillFor(d) {
  if (d === null) return '';
  if (d < 0) return `<span class="pill p-exp">פג לפני ${-d} ימים</span>`;
  return `<span class="pill ${d <= 30 ? 'p-30' : d <= 90 ? 'p-90' : d <= 180 ? 'p-180' : 'p-365'}">${d === 0 ? 'היום' : `עוד ${d} ימים`}</span>`;
}
function projLink(r) {
  const a = authForReq(r.req_no);
  const p = a && rows('projects').find((x) => x.id === a.project_id);
  if (p) return `<div class="mk-plink"><a href="#/project/${p.id}/budget">${icon('projects', 12)} ${esc(p.name)}</a>${canViewMerkava() ? `<button class="icon-btn mk-unlink" data-unlink="${a.id}" title="ביטול הקישור">${icon('close', 12)}</button>` : ''}</div>`;
  return canViewMerkava() ? `<div class="mk-plink"><button class="linkish" data-link="${esc(r.req_no)}">${icon('plus', 12)} קישור לפרויקט</button></div>` : '';
}

function watch() {
  const nExp = watchRows().filter((r) => daysLeft(r.expiry) <= 90).length;
  const nNo = noExpRows().filter((r) => bal(r) > 0.5).length;
  const tabs = [['exp', 'תוקף מסתיים', nExp], ['pend', 'ממתינות לאישור', pendingRows().length], ['noexp', 'מאושרות ללא תאריך תוקף', nNo]];
  return `<section class="mk-panel mk-watch"><div class="mk-tabs" role="tablist">${tabs.map(([k, l, n]) => `<button class="mk-tab" role="tab" aria-selected="${st.wtab === k}" data-wtab="${k}">${l}<span class="cnt">${n}</span></button>`).join('')}</div>
    ${st.wtab === 'pend' ? pendingContent() : st.wtab === 'noexp' ? noExpContent() : expiringContent()}</section>`;
}

const BUCKETS = [['exp', 'פג תוקף, נותרה יתרה', 'b-exp'], ['30', 'תוך 30 יום', 'b-30'], ['90', 'תוך 90 יום', 'b-90'], ['180', 'תוך חצי שנה', 'b-180'], ['365', 'תוך שנה', 'b-365']];
function expiringContent() {
  const list0 = watchRows().map((r) => ({ r, d: daysLeft(r.expiry), b: bal(r) }));
  const sum = (f) => list0.filter(f).reduce((o, x) => ({ n: o.n + 1, v: o.v + x.b }), { n: 0, v: 0 });
  const inH = (h) => (x) => (h === 'exp' ? x.d < 0 : x.d >= 0 && x.d <= Number(h));
  const list = list0.filter(inH(st.horizon)).map((x) => x.r);
  const hLabel = st.horizon === 'exp' ? 'שפג תוקפן ונותרה בהן יתרה' : `שתוקפן מסתיים ב-${st.horizon} הימים הקרובים`;
  const cols = [['days', 'תוקף'], ['ministry', 'משרד'], ['purpose', 'מטרת הבקשה'], ['approved', 'מאושר', 1], ['paid', 'שולם', 1], ['bal', 'יתרה לניצול', 1], ['util', 'מיצוי', 1], ['status', 'סטטוס']];
  return `<div class="mk-watch-head"><div><h2>התחייבויות שתוקפן עומד להסתיים</h2><div class="sub">התחייבויות פעילות עם יתרה שטרם שולמה, לפי תאריך תוקף ההתחייבות. סינון משרד חל גם כאן.</div></div></div>
    <div class="mk-buckets">${BUCKETS.map(([k, l, c]) => { const s = sum(inH(k)); return `<button class="mk-bucket ${c}" aria-pressed="${st.horizon === k}" data-h="${k}"><span class="bl">${l}</span><span class="bv">${short(s.v)}</span><span class="bc">${s.n} התחייבויות · יתרה לא מומשה</span></button>`; }).join('')}</div>
    <div class="sub mk-gap">${list.length} התחייבויות ${hLabel} · סה"כ יתרה ${ils(list.reduce((a, r) => a + bal(r), 0))}</div>
    ${list.length ? sortTable('wSort', cols, list, val, (r) => `<tr class="${st.focus === r.req_no ? 'mk-focus' : ''}"><td>${pillFor(daysLeft(r.expiry))}<div class="note">${fmtDate(r.expiry)}</div></td><td>${esc(r.ministry || '')}</td>${purposeCell(r, esc(r.year || ''))}
      <td class="n">${ils(r.approved)}</td><td class="n">${ils(r.paid)}</td><td class="n b">${ils(bal(r))}</td>${utilCell(r)}<td>${stPill(r.status)}</td></tr>`, st.wLimit) : `<div class="empty">אין התחייבויות פעילות עם יתרה ${hLabel}.</div>`}`;
}

function pendingContent() {
  const all = pendingRows();
  const by = {}; all.forEach((r) => { by[r.status] = (by[r.status] || 0) + 1; });
  const list = all.filter((r) => st.pendSt === 'all' || r.status === st.pendSt);
  const cols = [['status', 'סטטוס'], ['ministry', 'משרד'], ['purpose', 'מטרת הבקשה'], ['year', 'שנה'], ['last', 'מועד אחרון להגשה'], ['requested', 'סכום מבוקש', 1]];
  return `<div class="mk-watch-head"><div><h2>בקשות שעדיין לא אושרו</h2><div class="sub">בקשות בשלב טיוטה, בהמתנה לדיון בוועדה או בבדיקה לקראת התחייבות. סינון משרד חל גם כאן.</div></div></div>
    <div class="mk-chips mk-gap">${[['all', 'כל הסטטוסים', all.length], ...NOT_APPROVED.filter((s) => by[s]).map((s) => [s, s, by[s]])].map(([k, l, n]) => `<button class="mk-chip" aria-pressed="${st.pendSt === k}" data-ps="${esc(k)}">${esc(l)} (${n})</button>`).join('')}</div>
    <div class="sub mk-gap">${list.length} בקשות · סה"כ מבוקש ${ils(list.reduce((a, r) => a + Number(r.requested || 0), 0))}</div>
    ${list.length ? sortTable('pSort', cols, list, val, (r) => `<tr><td>${stPill(r.status)}</td><td>${esc(r.ministry || '')}</td>${purposeCell(r, r.call_no && !/^0+$/.test(r.call_no) ? 'קול קורא ' + esc(String(r.call_no).replace(/^0+/, '')) : '')}
      <td>${esc(r.year || '')}</td><td>${fmtDate(r.last_date) || '—'}</td><td class="n b">${ils(r.requested)}</td></tr>`, st.wLimit) : '<div class="empty">אין בקשות ממתינות לאישור.</div>'}`;
}

function noExpContent() {
  const all = noExpRows();
  const list = all.filter((r) => !st.nOnlyBal || bal(r) > 0.5);
  const cols = [['ministry', 'משרד'], ['purpose', 'מטרת הבקשה'], ['year', 'שנה'], ['approved', 'מאושר', 1], ['paid', 'שולם', 1], ['bal', 'יתרה לניצול', 1], ['util', 'מיצוי', 1], ['status', 'סטטוס']];
  return `<div class="mk-watch-head"><div><h2>התחייבויות מאושרות ללא תאריך תוקף</h2><div class="sub">התחייבויות פעילות שלא הוזן להן תאריך תוקף בדוח, ולכן אינן מופיעות במעקב התוקף. רובן תקציבים שוטפים. סינון משרד חל גם כאן.</div></div></div>
    <div class="mk-chips mk-gap"><button class="mk-chip" aria-pressed="${st.nOnlyBal}" data-ob="1">רק עם יתרה לניצול</button><button class="mk-chip" aria-pressed="${!st.nOnlyBal}" data-ob="0">כולן (${all.length})</button></div>
    <div class="sub mk-gap">${list.length} התחייבויות · סה"כ יתרה ${ils(list.reduce((a, r) => a + bal(r), 0))}</div>
    ${list.length ? sortTable('nSort', cols, list, val, (r) => `<tr><td>${esc(r.ministry || '')}</td>${purposeCell(r, esc(r.support_type || ''))}<td>${esc(r.year || '')}</td>
      <td class="n">${ils(r.approved)}</td><td class="n">${ils(r.paid)}</td><td class="n b">${ils(bal(r))}</td>${utilCell(r)}<td>${stPill(r.status)}</td></tr>`, st.wLimit) : '<div class="empty">אין התחייבויות מאושרות ללא תאריך תוקף.</div>'}`;
}

// ===== גרפים =====
const niceMax = (v) => { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)); const m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; };
const C = { req: '#cbd5e1', app: '#93c5fd', paid: '#1e3a8a', warn: '#ea580c', soon: '#f59e0b', grid: '#e2e8f0', ink: '#334155' };
function yearChart() {
  const by = {};
  filtered().forEach((r) => { const y = r.year || '?'; by[y] = by[y] || [0, 0, 0]; by[y][0] += Number(r.requested || 0); by[y][1] += Number(r.approved || 0); by[y][2] += Number(r.paid || 0); });
  const years = Object.keys(by).sort();
  const W = 560, H = 260, ml = 8, mr = 52, mt = 10, mb = 28, iw = W - ml - mr, ih = H - mt - mb;
  const mx = niceMax(Math.max(1, ...years.map((y) => by[y][0])));
  let g = '';
  for (let i = 0; i <= 4; i++) { const v = (mx * i) / 4, y = mt + ih - (ih * v) / mx; g += `<line x1="${ml}" x2="${ml + iw}" y1="${y}" y2="${y}" stroke="${C.grid}"/><text x="${W - 4}" y="${y + 4}" text-anchor="end">${short(v)}</text>`; }
  const gw = iw / Math.max(1, years.length), bw = Math.min(22, (gw - 14) / 3), cols = [C.req, C.app, C.paid], names = ['מבוקש', 'מאושר', 'שולם'];
  years.forEach((yr, gi) => {
    const gx = ml + gi * gw + (gw - bw * 3 - 4) / 2;
    [0, 1, 2].forEach((k) => { const v = by[yr][k], h = (ih * v) / mx; g += `<rect x="${gx + k * (bw + 2)}" y="${mt + ih - h}" width="${bw}" height="${Math.max(0, h)}" fill="${cols[k]}" rx="2"><title>${yr} · ${names[k]}: ${ils(v)}${k === 2 ? ` (מיצוי ${pct(by[yr][2], by[yr][1])}%)` : ''}</title></rect>`; });
    g += `<text x="${ml + gi * gw + gw / 2}" y="${H - 8}" text-anchor="middle">${esc(yr)}</text>`;
  });
  return `<section class="mk-panel"><h2>לפי שנת בקשה</h2><div class="sub">מבוקש מול מאושר מול שולם</div>
    <div class="mk-chart"><svg viewBox="0 0 ${W} ${H}" width="100%" direction="ltr">${g}</svg></div>
    <div class="mk-legend">${names.map((n, i) => `<span><i style="background:${cols[i]}"></i>${n}</span>`).join('')}</div></section>`;
}
function timeline() {
  const t0 = today(), months = [];
  for (let i = 0; i < 12; i++) { const d = new Date(t0.getFullYear(), t0.getMonth() + i, 1); months.push({ key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: d.toLocaleDateString('he-IL', { month: 'short' }), yr: String(d.getFullYear()).slice(2), v: 0, n: 0, start: d }); }
  let expV = 0, expN = 0;
  watchRows().forEach((r) => { if (daysLeft(r.expiry) < 0) { expV += bal(r); expN++; return; } const m = months.find((x) => x.key === r.expiry.slice(0, 7)); if (m) { m.v += bal(r); m.n++; } });
  const W = 560, H = 260, ml = 8, mr = 52, mt = 10, mb = 40, iw = W - ml - mr, ih = H - mt - mb;
  const mx = niceMax(Math.max(1, ...months.map((m) => m.v)));
  let g = '';
  for (let j = 0; j <= 4; j++) { const v = (mx * j) / 4, y = mt + ih - (ih * v) / mx; g += `<line x1="${ml}" x2="${ml + iw}" y1="${y}" y2="${y}" stroke="${C.grid}"/><text x="${W - 4}" y="${y + 4}" text-anchor="end">${short(v)}</text>`; }
  const gw = iw / 12, bw = Math.min(28, gw - 8);
  months.forEach((m, i) => {
    const x = ml + iw - (i + 1) * gw + (gw - bw) / 2, h = (ih * m.v) / mx, dd = Math.round((m.start - t0) / MS_DAY);
    const col = i === 0 || dd <= 30 ? C.warn : dd <= 90 ? C.soon : C.app;
    g += `<rect x="${x}" y="${mt + ih - h}" width="${bw}" height="${Math.max(0, h)}" fill="${col}" rx="2"><title>${m.label} ${m.key.slice(0, 4)}: ${ils(m.v)} יתרה · ${m.n} התחייבויות פוקעות</title></rect>
      <text x="${x + bw / 2}" y="${H - 22}" text-anchor="middle">${m.label}</text>${i === 0 || m.key.endsWith('-01') ? `<text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle">'${m.yr}</text>` : ''}`;
  });
  return `<section class="mk-panel"><h2>פקיעת תוקף ב-12 החודשים הקרובים</h2><div class="sub">יתרה לא מנוצלת בהתחייבויות פעילות, לפי חודש סיום התוקף. בנוסף: ${ils(expV)} ב-${expN} התחייבויות שכבר פג תוקפן.</div>
    <div class="mk-chart"><svg viewBox="0 0 ${W} ${H}" width="100%" direction="ltr">${g}</svg></div></section>`;
}
function ministryChart() {
  const by = {};
  filtered().forEach((r) => { const m = r.ministry || '—'; by[m] = by[m] || [0, 0, 0]; by[m][0] += Number(r.approved || 0); by[m][1] += Number(r.paid || 0); by[m][2]++; });
  const list = Object.entries(by).map(([m, v]) => ({ m, a: v[0], p: v[1], n: v[2] })).filter((x) => x.a > 0).sort((a, b) => b.a - a.a);
  const top = list.slice(0, 12);
  if (!top.length) return '';
  return `<section class="mk-panel"><h2>מיצוי לפי משרד</h2><div class="sub">סכום מאושר (רקע) ושולם (פס פנימי). לחיצה על משרד מסננת את המסך.${list.length > 12 ? ` מוצגים 12 המשרדים הגדולים מתוך ${list.length}.` : ''}</div>
    <div class="mk-mbars">${top.map((x) => { const w = (x.a / top[0].a) * 100, wp = Math.min(100, (x.p / x.a) * 100); return `<button class="mk-mrow" data-min="${esc(x.m)}" title="${esc(x.m)} · מאושר ${ils(x.a)} · שולם ${ils(x.p)} · ${x.n} בקשות">
      <span class="ml">${esc(x.m)}</span><span class="mtrack"><span class="ma" style="width:${w}%"><span class="mp" style="width:${wp}%"></span></span><span class="mv">${short(x.a)} · ${pct(x.p, x.a)}%</span></span></button>`; }).join('')}</div>
    <div class="mk-legend"><span><i style="background:${C.app}"></i>מאושר</span><span><i style="background:${C.paid}"></i>שולם</span></div></section>`;
}

function register() {
  const list = filtered();
  const cols = [['ministry', 'משרד'], ['purpose', 'מטרת הבקשה'], ['year', 'שנה'], ['status', 'סטטוס'], ['requested', 'מבוקש', 1], ['approved', 'מאושר', 1], ['paid', 'שולם', 1], ['util', 'מיצוי', 1], ['exp', 'תוקף התחייבות']];
  return `<section class="mk-panel" id="mk-register"><div class="mk-watch-head"><div><h2>כל הבקשות</h2><div class="sub">${nf.format(list.length)} בקשות תואמות לסינון</div></div>
      <input type="search" id="mkQ" placeholder="חיפוש במטרה, משרד או מספר בקשה" value="${esc(st.q)}"></div>
    ${list.length ? sortTable('rSort', cols, list, val, (r) => { const g = stGroup(r.status), dl = daysLeft(r.expiry); return `<tr class="${r.in_last_import === false ? 'muted' : ''} ${st.focus === r.req_no ? 'mk-focus' : ''}"><td>${esc(r.ministry || '')}</td>${purposeCell(r, esc(r.support_type || ''))}
      <td>${esc(r.year || '')}</td><td><span class="pill p-st">${esc(r.status || '—')}</span></td><td class="n">${ils(r.requested)}</td><td class="n">${ils(r.approved)}</td><td class="n">${ils(r.paid)}</td>${utilCell(r)}
      <td>${r.expiry ? `${fmtDate(r.expiry)}${g === 'active' && bal(r) > 0.5 ? `<div>${pillFor(dl)}</div>` : ''}` : '—'}</td></tr>`; }, st.limit) : '<div class="empty">לא נמצאו בקשות התואמות לסינון.</div>'}
  </section>`;
}

function wire(el) {
  const rerender = () => renderMerkava(el);
  const on = (sel, ev, fn) => el.querySelectorAll(sel).forEach((n) => n.addEventListener(ev, () => fn(n)));
  on('[data-year]', 'click', (b) => { st.year = b.dataset.year; st.limit = 50; rerender(); });
  on('#mkMin', 'change', (s) => { st.min = s.value; st.limit = 50; rerender(); });
  on('#mkSt', 'change', (s) => { st.status = s.value; st.limit = 50; rerender(); });
  on('[data-wtab]', 'click', (b) => { st.wtab = b.dataset.wtab; st.wLimit = 25; rerender(); });
  on('[data-h]', 'click', (b) => { st.horizon = b.dataset.h; st.wLimit = 25; rerender(); });
  on('[data-ps]', 'click', (b) => { st.pendSt = b.dataset.ps; st.wLimit = 25; rerender(); });
  on('[data-ob]', 'click', (b) => { st.nOnlyBal = b.dataset.ob === '1'; rerender(); });
  on('[data-min]', 'click', (b) => { st.min = b.dataset.min; st.limit = 50; rerender(); });
  on('[data-more]', 'click', (b) => { st[b.dataset.more] += b.dataset.more === 'limit' ? 100 : 50; rerender(); });
  on('[data-sort]', 'click', (th) => {
    const [name, k, n] = th.dataset.sort.split(':');
    st[name] = st[name][0] === k ? [k, -st[name][1]] : [k, n === '1' || k === 'year' ? -1 : 1];
    rerender();
  });
  const q = el.querySelector('#mkQ'); let t;
  if (q) q.oninput = () => { clearTimeout(t); t = setTimeout(() => { st.q = q.value; st.focus = null; st.limit = 50; rerender(); const n = document.getElementById('mkQ'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250); };
  on('[data-link]', 'click', (b) => linkModal(b.dataset.link, rerender));
  on('[data-unlink]', 'click', async (b) => { try { await backend.update('authorizations', b.dataset.unlink, { merkava_number: null }); await loadAll(); toast('הקישור בוטל'); rerender(); } catch (err) { toastErr(err); } });
  const f = el.querySelector('#mkFile'); if (f) f.onchange = () => { if (f.files[0]) readFile(el, f.files[0]); f.value = ''; };
  el.querySelector('[data-act=mk-cancel]')?.addEventListener('click', () => { st.pending = null; rerender(); });
  el.querySelector('[data-act=mk-save]')?.addEventListener('click', (e) => save(el, e.currentTarget));
}

// ===== קישור בקשה לפרויקט: מסמנים את מספר הבקשה על הרשאה קיימת או יוצרים הרשאה חדשה =====
function linkModal(reqNo, done) {
  const r = rows('merkava_requests').find((x) => x.req_no === reqNo);
  const projects = [...rows('projects')].sort((a, b) => a.name.localeCompare(b.name, 'he'));
  const words = new Set(String(r.purpose || '').split(/\s+/).filter((w) => w.length >= 3));
  const score = (p) => p.name.split(/\s+/).filter((w) => words.has(w)).length;
  const sugg = projects.map((p) => [p, score(p)]).filter(([, s]) => s >= 2).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([p]) => p);
  const m = modal({
    title: `קישור בקשה ${r.req_no} לפרויקט`,
    body: `<p class="muted">${esc(r.purpose || '')}<br>${esc(r.ministry || '')} · אושר ${fmtMoney(r.approved)} · שולם ${fmtMoney(r.paid)}</p>
      <label>פרויקט<select id="lkP" data-projsel><option value="">— בחירה —</option>
        ${sugg.length ? `<optgroup label="מוצעים">${sugg.map((p) => `<option value="${p.id}">${esc(projLabel(p))}</option>`).join('')}</optgroup>` : ''}
        <optgroup label="כל הפרויקטים">${projects.map((p) => `<option value="${p.id}">${esc(projLabel(p))}</option>`).join('')}</optgroup></select></label>
      <label>הרשאה בפרויקט<select id="lkA" disabled><option value="">— קודם בוחרים פרויקט —</option></select></label>
      <p class="muted small">בהעלאות הבאות של פלט מרכב"ה ההרשאה תתעדכן לבד: סכום מאושר, שולם, תוקף ומצב אישור.</p>
      <div class="form-actions"><button class="btn btn-primary" id="lkOk">${icon('check', 16)} קישור</button></div>`,
  });
  const P = m.el.querySelector('#lkP'), A = m.el.querySelector('#lkA');
  P.onchange = () => {
    const free = rows('authorizations').filter((a) => a.project_id === P.value && !a.merkava_number);
    A.disabled = !P.value;
    A.innerHTML = `<option value="new">+ הרשאה חדשה מהבקשה</option>${free.map((a) => `<option value="${a.id}" ${Math.abs(Number(a.amount) - Number(r.approved)) < 1 ? 'selected' : ''}>${esc(a.source || '')} · ${fmtMoney(a.amount)}${a.description ? ' · ' + esc(a.description) : ''}</option>`).join('')}`;
  };
  m.el.querySelector('#lkOk').onclick = async () => {
    if (!P.value) return toast('נא לבחור פרויקט', 'err');
    const vals = syncValues(r);
    try {
      if (A.value === 'new') await backend.insert('authorizations', { project_id: P.value, source: r.ministry || 'לא צוין', description: r.purpose, merkava_number: r.req_no, amount_reported: 0, ...vals });
      else await backend.update('authorizations', A.value, { merkava_number: r.req_no, ...vals });
      await loadAll(); m.close();
      toast('הבקשה קושרה לפרויקט'); done();
    } catch (err) { toastErr(err); }
  };
}
// הערכים שעוברים מהבקשה להרשאה
export const syncValues = (r) => ({ amount: Number(r.approved || r.requested || 0), amount_received: Number(r.paid || 0), expiry_date: r.expiry || null, is_approved: ACTIVE.includes(r.status) });

// ===== קריאת הקובץ =====
async function loadXlsx() {
  if (window.XLSX) return window.XLSX;
  await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'assets/vendor/xlsx.js'; s.onload = res; s.onerror = () => rej(new Error('טעינת רכיב האקסל נכשלה')); document.head.appendChild(s); });
  return window.XLSX;
}
const num = (v) => { const x = Number(String(v ?? '').replace(/[,₪\s]/g, '')); return isNaN(x) ? 0 : Math.round(x * 100) / 100; };
function isoDate(v) {
  if (v instanceof Date && !isNaN(v)) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  const m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})/.exec(String(v || '').trim());
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
}
export function parseMerkava(table) {
  const hi = table.findIndex((r) => r.some((c) => String(c).trim() === "מס' בקשה"));
  if (hi < 0) throw new Error('לא נמצאה עמודת "מס\' בקשה". הקובץ צריך להיות פלט בקשות ממרכב"ה');
  const h = table[hi].map((c) => String(c).trim());
  const col = (pred) => h.findIndex(pred);
  const C = { min: col((x) => x === 'משרד תומך'), type: col((x) => x === 'סוג תמיכה'), req: col((x) => x === "מס' בקשה"), pur: col((x) => x === 'מטרת הבקשה'), year: col((x) => x === 'שנת בקשה'),
    st: col((x) => x === 'סטטוס הבקשה'), last: col((x) => x === 'תאריך אחרון להגשה'), app: col((x) => x === 'סכום מאושר'), paid: col((x) => x.startsWith('סכום ששולם')), sub: col((x) => x === 'הוגש'),
    exp: col((x) => x.startsWith('תאריך תוקף')), call: col((x) => x.startsWith('מספר קול')), reqd: col((x) => x === 'סכום מבוקש') };
  for (const k of ['min', 'st', 'app', 'paid']) if (C[k] < 0) throw new Error('חסרות עמודות בקובץ (משרד תומך / סטטוס הבקשה / סכום מאושר / סכום ששולם)');
  const g = (r, k) => (C[k] >= 0 ? r[C[k]] : '');
  const out = new Map(); let total = 0;
  for (const r of table.slice(hi + 1)) {
    const req = normReq(g(r, 'req'));
    if (!req && !String(g(r, 'min')).trim()) continue;
    total++;
    out.set(req || `row${total}`, { req_no: req || `row${total}`, ministry: String(g(r, 'min')).trim(), support_type: String(g(r, 'type')).trim(), purpose: String(g(r, 'pur')).trim(), year: String(g(r, 'year')).trim().replace(/\.0+$/, ''),
      status: String(g(r, 'st')).trim(), last_date: isoDate(g(r, 'last')), approved: num(g(r, 'app')), paid: num(g(r, 'paid')), submitted: String(g(r, 'sub')).trim(), expiry: isoDate(g(r, 'exp')), call_no: String(g(r, 'call')).trim().replace(/\.0+$/, ''), requested: num(g(r, 'reqd')) });
  }
  return { rows: [...out.values()], total, dupes: total - out.size };
}

async function readFile(el, f) {
  try {
    const X = await loadXlsx();
    const wb = X.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
    const table = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: true });
    const p = parseMerkava(table);
    const old = new Map(rows('merkava_requests').map((r) => [r.req_no, r]));
    let added = 0, changed = 0, stChanged = 0, paidDelta = 0;
    for (const r of p.rows) {
      const o = old.get(r.req_no);
      if (!o) { added++; paidDelta += r.paid; continue; }
      if (o.status !== r.status) stChanged++;
      if (o.status !== r.status || Number(o.paid) !== r.paid || Number(o.approved) !== r.approved || (o.expiry || null) !== r.expiry) changed++;
      paidDelta += r.paid - Number(o.paid || 0);
    }
    const inFile = new Set(p.rows.map((r) => r.req_no));
    const removed = [...old.keys()].filter((k) => !inFile.has(k)).length;
    const linked = p.rows.filter((r) => authForReq(r.req_no)).length;
    st.pending = { fileName: f.name, ...p, added, changed, stChanged, paidDelta, removed, linked };
    renderMerkava(el);
  } catch (err) { toastErr(err); }
}

function pendingBox() {
  const p = st.pending;
  const c = (v, l) => `<div><b>${v}</b><span>${l}</span></div>`;
  return `<div class="card mk-pending"><h2>עדכון מהקובץ ${esc(p.fileName)}</h2>
    <div class="mk-prow">${c(p.rows.length.toLocaleString('he-IL'), `בקשות בקובץ${p.dupes ? ` (הוסרו ${p.dupes} כפולות)` : ''}`)}${c(p.added, 'בקשות חדשות')}${c(p.changed, 'בקשות שהשתנו')}${c(p.stChanged, 'שינויי סטטוס')}${c(short(p.paidDelta), 'שינוי בסכום ששולם')}${c(p.removed, 'לא מופיעות בקובץ (יישמרו)')}${c(p.linked, 'מקושרות לפרויקטים – יתעדכנו')}</div>
    <div class="form-actions"><button class="btn btn-primary" data-act="mk-save">${icon('check', 16)} שמירת העדכון</button><button class="btn" data-act="mk-cancel">ביטול</button></div></div>`;
}

async function save(el, btn) {
  btn.disabled = true; btn.textContent = 'שומר…';
  try {
    const p = st.pending;
    const r = await backend.fn('merkava_apply', { file_name: p.fileName, rows: p.rows });
    st.pending = null;
    await loadAll();
    toast(`נשמר: ${r.result?.upserted ?? p.rows.length} בקשות, ${r.result?.auths_updated ?? 0} הרשאות בפרויקטים עודכנו`);
    renderMerkava(el);
  } catch (err) { toastErr(err); btn.disabled = false; btn.textContent = 'שמירת העדכון'; }
}

// ===== מצד הפרויקט: בחירת בקשה במרכב"ה וקישורה להרשאה (קיימת או חדשה) =====
export function pickRequestModal(project, auth, done) {
  const linked = new Set(rows('authorizations').map((a) => normReq(a.merkava_number)).filter(Boolean));
  const words = new Set(`${project.name} ${auth?.description || ''}`.split(/[\s,\-–()"]+/).filter((w) => w.length >= 3));
  const score = (r) => String(r.purpose || '').split(/[\s,\-–()"]+/).filter((w) => words.has(w)).length + (auth && Math.abs(Number(r.approved) - Number(auth.amount)) < 1 ? 3 : 0);
  const all = rows('merkava_requests');
  const m = modal({
    title: auth ? 'קישור ההרשאה לבקשה במרכב"ה' : `קישור בקשה במרכב"ה לפרויקט`,
    wide: true,
    body: `<p class="muted small">${esc(project.name)}${auth ? ` · ${esc(auth.source || '')} · ${fmtMoney(auth.amount)}` : ''}</p>
      <input type="search" id="pkQ" placeholder="חיפוש לפי מספר בקשה, מטרה, משרד או קול קורא" autofocus>
      <div id="pkList" class="pk-list"></div>
      ${auth ? '' : `<label>הרשאה בפרויקט<select id="pkA"><option value="new">+ הרשאה חדשה מהבקשה</option>${rows('authorizations').filter((a) => a.project_id === project.id && !a.merkava_number).map((a) => `<option value="${a.id}">${esc(a.source || '')} · ${fmtMoney(a.amount)}${a.description ? ' · ' + esc(a.description) : ''}</option>`).join('')}</select></label>`}
      <p class="muted small">אחרי הקישור, כל העלאה של פלט מרכב"ה תעדכן את ההרשאה: סכום מאושר, שולם, תוקף ומצב אישור.</p>`,
  });
  const Q = m.el.querySelector('#pkQ'), L = m.el.querySelector('#pkList');
  const draw = () => {
    const q = Q.value.trim();
    let list = all.filter((r) => !linked.has(r.req_no) || normReq(auth?.merkava_number) === r.req_no);
    if (q) list = list.filter((r) => [r.req_no, r.purpose, r.ministry, r.call_no].some((x) => String(x || '').includes(q)));
    else list = list.map((r) => [r, score(r)]).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).map(([r]) => r);
    L.innerHTML = list.slice(0, 40).map((r) => `<button class="pk-item" data-req="${esc(r.req_no)}"><b class="ltr-cell">${esc(r.req_no)}</b> ${esc(r.purpose || '')}
        <span class="muted small">${esc(r.ministry || '')} · ${esc(r.status || '')} · אושר ${fmtMoney(r.approved)}${r.expiry ? ' · תוקף ' + fmtDate(r.expiry) : ''}</span></button>`).join('')
      || `<p class="muted">${q ? 'לא נמצאו בקשות' : 'אין הצעות אוטומטיות – אפשר לחפש לפי מספר בקשה או מילה מהמטרה'}</p>`;
    L.querySelectorAll('[data-req]').forEach((b) => { b.onclick = () => choose(b.dataset.req); });
  };
  const choose = async (reqNo) => {
    const r = all.find((x) => x.req_no === reqNo);
    const vals = syncValues(r);
    try {
      const target = auth ? auth.id : m.el.querySelector('#pkA').value;
      if (target === 'new') await backend.insert('authorizations', { project_id: project.id, source: r.ministry || 'לא צוין', description: r.purpose, merkava_number: r.req_no, amount_reported: 0, ...vals });
      else await backend.update('authorizations', target, { merkava_number: r.req_no, ...vals });
      await loadAll(); m.close(); toast(`בקשה ${r.req_no} קושרה`); done && done();
    } catch (err) { toastErr(err); }
  };
  Q.oninput = draw; draw();
}
