// מיצוי תקציבים: בקשות מרכב"ה – מעקב תוקף, ממתינות לאישור, ללא תוקף, וכל הבקשות. כולל עדכון מקובץ וקישור לפרויקטים
import { rows, backend, loadAll, store, canEditAll } from '../api.js';
import { esc, fmtMoney, fmtDate } from '../util.js';
import { icon, toast, toastErr, modal } from '../ui.js';
import { canImportNhs } from './nhs-import.js';

export const ACTIVE = ['התחיבות מאושרת', 'בבדיקת חשבות', 'הועבר לאישור התחיבות', 'שונתה בוועדה'];
const REJECT = ['בוטלה לפני דיון', 'נדחתה על הסף'];
const NOT_APPROVED = ['ממתין לדיון בוועדה', 'הוגשה טיוטה', 'מצב טיוטה', 'הועבר לאישור התחיבות', 'בבדיקת חשבות'];
const HORIZONS = [['expired', 'פג תוקף'], ['30', '30 יום'], ['90', '90 יום'], ['180', 'חצי שנה'], ['365', 'שנה']];
const MS_DAY = 86400000;

const st = { focus: null, tab: 'exp', horizon: '90', min: 'all', year: 'all', q: '', pendSt: 'all', onlyBal: true, limit: 50, pending: null };

const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
export const daysLeft = (iso) => (iso ? Math.round((new Date(iso + 'T00:00:00') - today()) / MS_DAY) : null);
const bal = (r) => Math.max(0, Number(r.approved || 0) - Number(r.paid || 0));
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const short = (v) => { v = Number(v || 0); return Math.abs(v) >= 1e6 ? `₪${(v / 1e6).toFixed(1)} מ'` : Math.abs(v) >= 1e3 ? `₪${Math.round(v / 1e3)} א'` : fmtMoney(v); };
const normReq = (v) => String(v ?? '').trim().replace(/\.0+$/, '').replace(/^0+(?=\d)/, '');

// הרשאה במערכת שמקושרת לבקשה (לפי מספר מרכבה)
export function authForReq(req) {
  const k = normReq(req);
  return rows('authorizations').find((a) => normReq(a.merkava_number) === k);
}
export const requestFor = (merkavaNo) => { const k = normReq(merkavaNo); return k ? rows('merkava_requests').find((r) => r.req_no === k) : null; };

function filtered() {
  const q = st.q.trim();
  return rows('merkava_requests').filter((r) => (st.min === 'all' || r.ministry === st.min) && (st.year === 'all' || String(r.year) === st.year)
    && (!q || [r.req_no, r.purpose, r.ministry, r.call_no].some((x) => String(x || '').includes(q))));
}

export function renderMerkava(el, args = []) {
  if (args[0]) { st.q = decodeURIComponent(args[0]); st.tab = 'all'; st.focus = st.q; history.replaceState(null, '', '#/merkava'); }
  const all = rows('merkava_requests');
  const last = [...rows('nhs_imports')].filter((x) => x.kind === 'merkava').sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
  const list = filtered();
  const active = list.filter((r) => ACTIVE.includes(r.status));
  const approved = active.reduce((a, r) => a + Number(r.approved || 0), 0), paid = active.reduce((a, r) => a + Number(r.paid || 0), 0);
  const withExp = active.filter((r) => r.expiry && bal(r) > 0);
  const exp90 = withExp.filter((r) => { const d = daysLeft(r.expiry); return d >= 0 && d <= 90; });
  const expired = withExp.filter((r) => daysLeft(r.expiry) < 0);
  const pend = list.filter((r) => NOT_APPROVED.includes(r.status));
  const noExp = active.filter((r) => !r.expiry);
  const ministries = [...new Set(all.map((r) => r.ministry).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'he'));
  const years = [...new Set(all.map((r) => String(r.year || '')).filter(Boolean))].sort().reverse();

  el.innerHTML = `<div class="page-head"><h1>מיצוי תקציבים (מרכב"ה)</h1>
      ${canImportNhs() ? `<label class="btn btn-primary">${icon('download', 16)} העלאת פלט מרכב"ה<input type="file" id="mkFile" accept=".xls,.xlsx" hidden></label>` : ''}</div>
    <p class="muted small">${all.length ? `${all.length.toLocaleString('he-IL')} בקשות · עודכן ${last ? fmtDate(String(last.created_at).slice(0, 10)) + (last.file_name ? ` מהקובץ ${esc(last.file_name)}` : '') : ''}` : 'עדיין לא נטען פלט מרכב"ה.'}</p>
    ${st.pending ? pendingBox() : ''}
    ${all.length ? `
    <div class="mk-kpis">
      <div class="kpi"><span>אושר (התחייבויות פעילות)</span><b>${short(approved)}</b></div>
      <div class="kpi"><span>שולם</span><b>${short(paid)}</b><small>${pct(paid, approved)}% מיצוי</small></div>
      <div class="kpi warn"><span>יפוג ב-90 יום</span><b>${short(exp90.reduce((a, r) => a + bal(r), 0))}</b><small>${exp90.length} התחייבויות</small></div>
      <div class="kpi bad"><span>כבר פג, נשארה יתרה</span><b>${short(expired.reduce((a, r) => a + bal(r), 0))}</b><small>${expired.length} התחייבויות</small></div>
      <div class="kpi"><span>ממתינות לאישור</span><b>${pend.length}</b><small>${short(pend.reduce((a, r) => a + Number(r.requested || 0), 0))} מבוקש</small></div>
    </div>
    <div class="filters mk-filters">
      <input type="search" id="mkQ" placeholder="חיפוש: מספר בקשה, מטרה, קול קורא" value="${esc(st.q)}">
      <select id="mkMin"><option value="all">כל המשרדים</option>${ministries.map((m) => `<option ${st.min === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select>
      <select id="mkYear"><option value="all">כל השנים</option>${years.map((y) => `<option ${st.year === y ? 'selected' : ''}>${esc(y)}</option>`).join('')}</select>
    </div>
    <nav class="tabs">${[['exp', 'מעקב תוקף', withExp.length], ['pend', 'ממתינות לאישור', pend.length], ['noexp', 'מאושרות ללא תוקף', noExp.length], ['all', 'כל הבקשות', list.length]]
      .map(([k, l, n]) => `<a href="javascript:void 0" data-tab="${k}" class="${st.tab === k ? 'on' : ''}">${l} <i class="tab-cnt">${n}</i></a>`).join('')}</nav>
    <div class="card">${st.tab === 'exp' ? expTab(withExp) : st.tab === 'pend' ? pendTab(pend) : st.tab === 'noexp' ? noExpTab(noExp) : allTab(list)}</div>` : ''}`;
  wire(el);
}

function projCell(r) {
  const a = authForReq(r.req_no);
  const p = a && rows('projects').find((x) => x.id === a.project_id);
  if (p) return `<a href="#/project/${p.id}/budget" class="mk-proj" title="${esc(p.name)}">${icon('projects', 12)} ${esc(p.name)}</a>${canEditAll() ? `<button class="icon-btn mk-unlink" data-unlink="${a.id}" title="ביטול הקישור">${icon('close', 12)}</button>` : ''}`;
  return canEditAll() ? `<button class="btn btn-xs" data-link="${esc(r.req_no)}">${icon('plus', 12)} קישור</button>` : '';
}
const statusPill = (s) => `<span class="pill ${ACTIVE.includes(s) ? 'st-green' : REJECT.includes(s) ? 'st-red' : NOT_APPROVED.includes(s) ? 'st-amber' : 'st-gray'}">${esc(s || '—')}</span>`;
const daysPill = (d) => (d === null ? '—' : `<span class="days ${d < 0 ? 'd-bad' : d <= 30 ? 'd-warn' : d <= 90 ? 'd-soon' : ''}">${d < 0 ? `פג לפני ${-d} ימים` : `${d} ימים`}</span>`);
const purpose = (r) => `<div class="mk-pur">${esc(r.purpose || '')}</div><div class="muted small">${esc(r.ministry || '')}${r.call_no ? ` · קול קורא ${esc(r.call_no)}` : ''}</div>`;
function more(n) { return n > st.limit ? `<div class="more"><button class="btn" data-more>הצגת עוד (${n - st.limit} נוספות)</button></div>` : ''; }

function expTab(withExp) {
  const sel = withExp.filter((r) => { const d = daysLeft(r.expiry); return st.horizon === 'expired' ? d < 0 : d >= 0 && d <= Number(st.horizon); })
    .sort((a, b) => daysLeft(a.expiry) - daysLeft(b.expiry));
  // לפי חודש, בשנה הקרובה
  const months = [];
  const t = today();
  for (let i = 0; i < 12; i++) { const d = new Date(t.getFullYear(), t.getMonth() + i, 1); months.push({ k: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, l: d.toLocaleDateString('he-IL', { month: 'short', year: '2-digit' }), v: 0 }); }
  withExp.forEach((r) => { const m = months.find((x) => x.k === String(r.expiry).slice(0, 7)); if (m) m.v += bal(r); });
  const max = Math.max(1, ...months.map((m) => m.v));
  return `<div class="mk-exp-head"><div class="seg">${HORIZONS.map(([k, l]) => `<button class="${st.horizon === k ? 'on' : ''}" data-h="${k}">${l}</button>`).join('')}</div>
      <span class="muted">${sel.length} התחייבויות · יתרה ${fmtMoney(sel.reduce((a, r) => a + bal(r), 0))}</span></div>
    <div class="mk-months" title="יתרה שתפוג בכל חודש">${months.map((m) => `<div><i style="height:${Math.round((m.v / max) * 70)}px" title="${fmtMoney(m.v)}"></i><span>${m.l}</span></div>`).join('')}</div>
    <div class="tbl-wrap"><table class="tbl mk-tbl"><thead><tr><th>מס' בקשה</th><th>מטרה</th><th>תוקף</th><th>נותרו</th><th>אושר</th><th>שולם</th><th>יתרה</th><th>פרויקט</th></tr></thead><tbody>
    ${sel.slice(0, st.limit).map((r) => `<tr><td class="ltr-cell">${esc(r.req_no)}</td><td>${purpose(r)}</td><td class="nowrap">${fmtDate(r.expiry)}</td><td>${daysPill(daysLeft(r.expiry))}</td>
      <td class="num">${fmtMoney(r.approved)}</td><td class="num">${fmtMoney(r.paid)}<small class="muted"> ${pct(r.paid, r.approved)}%</small></td><td class="num"><b>${fmtMoney(bal(r))}</b></td><td>${projCell(r)}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">אין התחייבויות בטווח הזה</td></tr>'}
    </tbody></table></div>${more(sel.length)}`;
}

function pendTab(pend) {
  const counts = NOT_APPROVED.map((s) => [s, pend.filter((r) => r.status === s).length]).filter(([, n]) => n);
  const sel = pend.filter((r) => st.pendSt === 'all' || r.status === st.pendSt).sort((a, b) => String(b.year).localeCompare(String(a.year)));
  return `<div class="seg wrap">${[['all', `הכול (${pend.length})`], ...counts.map(([s, n]) => [s, `${s} (${n})`])].map(([k, l]) => `<button class="${st.pendSt === k ? 'on' : ''}" data-ps="${esc(k)}">${esc(l)}</button>`).join('')}</div>
    <div class="tbl-wrap"><table class="tbl mk-tbl"><thead><tr><th>מס' בקשה</th><th>מטרה</th><th>שנה</th><th>סטטוס</th><th>מבוקש</th><th>מועד אחרון להגשה</th><th>פרויקט</th></tr></thead><tbody>
    ${sel.slice(0, st.limit).map((r) => `<tr><td class="ltr-cell">${esc(r.req_no)}</td><td>${purpose(r)}</td><td>${esc(r.year || '')}</td><td>${statusPill(r.status)}</td><td class="num">${fmtMoney(r.requested)}</td><td class="nowrap">${fmtDate(r.last_date)}</td><td>${projCell(r)}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">אין בקשות</td></tr>'}
    </tbody></table></div>${more(sel.length)}`;
}

function noExpTab(noExp) {
  const sel = noExp.filter((r) => !st.onlyBal || bal(r) > 0).sort((a, b) => bal(b) - bal(a));
  return `<div class="seg"><button class="${st.onlyBal ? 'on' : ''}" data-ob="1">עם יתרה (${noExp.filter((r) => bal(r) > 0).length})</button><button class="${!st.onlyBal ? 'on' : ''}" data-ob="0">כולן (${noExp.length})</button>
      <span class="muted">יתרה ${fmtMoney(sel.reduce((a, r) => a + bal(r), 0))}</span></div>
    <div class="tbl-wrap"><table class="tbl mk-tbl"><thead><tr><th>מס' בקשה</th><th>מטרה</th><th>שנה</th><th>סטטוס</th><th>אושר</th><th>שולם</th><th>יתרה</th><th>פרויקט</th></tr></thead><tbody>
    ${sel.slice(0, st.limit).map((r) => `<tr><td class="ltr-cell">${esc(r.req_no)}</td><td>${purpose(r)}</td><td>${esc(r.year || '')}</td><td>${statusPill(r.status)}</td><td class="num">${fmtMoney(r.approved)}</td><td class="num">${fmtMoney(r.paid)}</td><td class="num"><b>${fmtMoney(bal(r))}</b></td><td>${projCell(r)}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">אין</td></tr>'}
    </tbody></table></div>${more(sel.length)}`;
}

function allTab(list) {
  const sel = [...list].sort((a, b) => String(b.year).localeCompare(String(a.year)) || Number(b.req_no) - Number(a.req_no));
  return `<div class="tbl-wrap"><table class="tbl mk-tbl"><thead><tr><th>מס' בקשה</th><th>מטרה</th><th>שנה</th><th>סטטוס</th><th>מבוקש</th><th>אושר</th><th>שולם</th><th>תוקף</th><th>פרויקט</th></tr></thead><tbody>
    ${sel.slice(0, st.limit).map((r) => `<tr class="${r.in_last_import === false ? 'muted' : ''} ${st.focus === r.req_no ? 'mk-focus' : ''}"><td class="ltr-cell">${esc(r.req_no)}</td><td>${purpose(r)}</td><td>${esc(r.year || '')}</td><td>${statusPill(r.status)}</td><td class="num">${fmtMoney(r.requested)}</td><td class="num">${fmtMoney(r.approved)}</td><td class="num">${fmtMoney(r.paid)}</td><td class="nowrap">${fmtDate(r.expiry)}</td><td>${projCell(r)}</td></tr>`).join('')}
    </tbody></table></div>${more(sel.length)}`;
}

function wire(el) {
  const rerender = () => renderMerkava(el);
  el.querySelectorAll('[data-tab]').forEach((a) => { a.onclick = () => { st.tab = a.dataset.tab; st.limit = 50; rerender(); }; });
  el.querySelectorAll('[data-h]').forEach((b) => { b.onclick = () => { st.horizon = b.dataset.h; st.limit = 50; rerender(); }; });
  el.querySelectorAll('[data-ps]').forEach((b) => { b.onclick = () => { st.pendSt = b.dataset.ps; st.limit = 50; rerender(); }; });
  el.querySelectorAll('[data-ob]').forEach((b) => { b.onclick = () => { st.onlyBal = b.dataset.ob === '1'; rerender(); }; });
  el.querySelector('[data-more]')?.addEventListener('click', () => { st.limit += 100; rerender(); });
  const q = el.querySelector('#mkQ'); let t;
  if (q) q.oninput = () => { clearTimeout(t); t = setTimeout(() => { st.q = q.value; st.limit = 50; rerender(); el.querySelector('#mkQ')?.focus(); const i = el.querySelector('#mkQ'); if (i) i.setSelectionRange(i.value.length, i.value.length); }, 250); };
  el.querySelector('#mkMin')?.addEventListener('change', (e) => { st.min = e.target.value; rerender(); });
  el.querySelector('#mkYear')?.addEventListener('change', (e) => { st.year = e.target.value; rerender(); });
  el.querySelectorAll('[data-link]').forEach((b) => { b.onclick = () => linkModal(b.dataset.link, rerender); });
  el.querySelectorAll('[data-unlink]').forEach((b) => { b.onclick = async () => { try { await backend.update('authorizations', b.dataset.unlink, { merkava_number: null }); await loadAll(); toast('הקישור בוטל'); rerender(); } catch (err) { toastErr(err); } }; });
  const f = el.querySelector('#mkFile'); if (f) f.onchange = () => f.files[0] && readFile(el, f.files[0]);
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
      <label>פרויקט<select id="lkP"><option value="">— בחירה —</option>
        ${sugg.length ? `<optgroup label="מוצעים">${sugg.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</optgroup>` : ''}
        <optgroup label="כל הפרויקטים">${projects.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</optgroup></select></label>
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
