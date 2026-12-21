// רכיבי ממשק משותפים: הודעות, חלונות, טפסים ועריכה במקום
import { esc, fmtAmount, parseAmount } from './util.js';
import { update } from './api.js';

// ===== אייקונים =====
const P = {
  dashboard: '<path d="M3 13h8V3H3zm0 8h8v-6H3zm10 0h8V11h-8zm0-18v6h8V3z"/>',
  projects: '<path d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8z"/>',
  tasks: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  meeting: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="M21 2l-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  play: '<path d="M5 3l14 9-14 9z"/>',
  close: '<path d="M18 6L6 18M6 6l12 12"/>',
  menu: '<path d="M3 12h18M3 6h18M3 18h18"/>',
  left: '<path d="M15 18l-6-6 6-6"/>',
  right: '<path d="M9 18l6-6-6-6"/>',
  up: '<path d="M18 15l-6-6-6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 6l-10 7L2 6"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>',
  full: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  sort: '<path d="M3 6h13M3 12h9M3 18h5M17 8V20m0 0-3-3m3 3 3-3"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  star: '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"/>',
  money: '<path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  clock: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
};
export const icon = (name, size = 18) =>
  `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;

// ===== הודעות קופצות =====
export function toast(msg, type = 'ok') {
  let box = document.getElementById('toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.classList.add('out'), type === 'err' ? 5000 : 2200);
  setTimeout(() => el.remove(), type === 'err' ? 5400 : 2600);
}
export const toastErr = (e) => toast(e?.message || String(e), 'err');

// ===== חלון =====
export function modal({ title, body, wide = false, onClose }) {
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
    <div class="modal-head"><h3>${esc(title)}</h3><button class="icon-btn" data-close title="סגירה">${icon('close')}</button></div>
    <div class="modal-body"></div></div>`;
  const bodyEl = back.querySelector('.modal-body');
  if (typeof body === 'string') bodyEl.innerHTML = body; else if (body) bodyEl.appendChild(body);
  const close = () => { back.remove(); if (!document.querySelector('.modal-back')) document.body.classList.remove('modal-open'); document.removeEventListener('keydown', onKey); onClose && onClose(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  back.querySelector('[data-close]').onclick = close;
  document.addEventListener('keydown', onKey);
  document.body.appendChild(back);
  document.body.classList.add('modal-open');
  return { el: back, body: bodyEl, close };
}

export function confirmBox(message, { okLabel = 'אישור', danger = true } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const m = modal({
      title: 'אישור פעולה',
      body: `<p class="confirm-msg">${esc(message)}</p><div class="form-actions">
        <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(okLabel)}</button>
        <button class="btn" data-cancel>ביטול</button></div>`,
      onClose: () => { if (!done) resolve(false); },
    });
    m.body.querySelector('[data-ok]').onclick = () => { done = true; m.close(); resolve(true); };
    m.body.querySelector('[data-cancel]').onclick = () => m.close();
    m.body.querySelector('[data-ok]').focus();
  });
}

// ===== טופס בחלון =====
// field: {name,label,type:text|number|date|time|select|multiselect|textarea|checkbox|color|password|order, options:[{value,label}], value, required, help, placeholder, full}
export function formModal({ title, fields, submitLabel = 'שמירה', onSubmit, wide = false, extraHtml = '' }) {
  const form = document.createElement('form');
  form.className = 'form-grid';
  form.innerHTML = fields.map(fieldHtml).join('') + extraHtml +
    `<div class="form-actions full"><button type="submit" class="btn btn-primary">${esc(submitLabel)}</button><button type="button" class="btn" data-cancel>ביטול</button></div>`;
  const m = modal({ title, body: form, wide });
  form.querySelector('[data-cancel]').onclick = () => m.close();
  wireOrderFields(form);
  const first = form.querySelector('input:not([type=checkbox]),select,textarea');
  if (first) setTimeout(() => first.focus(), 30);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const values = readForm(form, fields);
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      const r = await onSubmit(values, m);
      if (r !== false) m.close();
    } catch (err) { toastErr(err); } finally { btn.disabled = false; }
  };
  return m;
}

function fieldHtml(f) {
  const id = 'f_' + f.name;
  const req = f.required ? 'required' : '';
  const v = f.value ?? '';
  const cls = f.full || ['textarea', 'multiselect', 'order'].includes(f.type) ? 'field full' : 'field';
  let input;
  switch (f.type) {
    case 'textarea': input = `<textarea id="${id}" name="${f.name}" rows="${f.rows || 3}" ${req} placeholder="${esc(f.placeholder || '')}">${esc(v)}</textarea>`; break;
    case 'select': input = `<select id="${id}" name="${f.name}" ${req} ${f.search ? 'data-projsel' : ''}>${f.allowEmpty !== false ? `<option value="">${esc(f.emptyLabel || '— בחירה —')}</option>` : ''}${(f.options || []).map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(v) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`; break;
    case 'multiselect': {
      const sel = new Set((v || []).map(String));
      input = `<div class="checklist" id="${id}" data-name="${f.name}">${(f.options || []).map((o) => `<label class="chk"><input type="checkbox" value="${esc(o.value)}" ${sel.has(String(o.value)) ? 'checked' : ''}> ${esc(o.label)}</label>`).join('') || '<span class="muted">אין פריטים</span>'}</div>`;
      break;
    }
    case 'order': {
      // רשימה מסודרת: חיפוש/הוספה (בודד, הכל, לפי קטגוריה) + סדר. במצב agenda: דקות לכל פריט והפסקות
      const items = (v || []).map((x) => (typeof x === 'string' ? { type: 'project', id: x } : x));
      const optMap = new Map((f.options || []).map((o) => [String(o.value), o]));
      const chosenIds = new Set(items.filter((x) => x.type === 'project').map((x) => String(x.id)));
      const listHtml = items.filter((x) => x.type === 'break' || optMap.has(String(x.id)))
        .map((x) => orderItem(x.type === 'break' ? { type: 'break', minutes: x.minutes, label: x.label, note: x.note, auto: x.auto } : { type: 'project', id: x.id, label: optMap.get(String(x.id)).label, minutes: x.minutes, manual: x.manual, peopleText: peopleText(optMap.get(String(x.id)).people, f.names) }, f.agenda)).join('');
      input = `<div class="order-field ${f.agenda ? 'agenda' : ''}" data-name="${f.name}" data-names="${esc(JSON.stringify(f.names || {}))}" data-core="${esc((f.core || []).join(' '))}">
        <div class="order-bulk">
          <button type="button" class="btn btn-sm" data-bulk="all">הוספת כל הפרויקטים</button>
          ${f.agenda ? (() => { const n = (f.options || []).filter((o) => o.strategic).length; return `<button type="button" class="btn btn-sm strat-btn" data-bulk="strategic" ${n ? '' : 'disabled'} title="${n ? 'סדר היום יכלול רק את הפרויקטים שסומנו כאסטרטגיים' : 'עדיין לא סומנו פרויקטים אסטרטגיים. מנהל המערכת מסמן אותם במסך הפרויקטים או בדף הפרויקט.'}">★ רק הפרויקטים האסטרטגיים (${n})</button>`; })() : ''}
          ${f.agenda ? `<button type="button" class="btn btn-sm" data-bulk="break">☕ הוספת הפסקה</button>` : ''}
          ${f.agenda && f.names ? `<button type="button" class="btn btn-sm btn-accent" data-bulk="arrange" title="קיבוץ פרויקטים עם אותם אנשי צוות, והפסקה בכל החלפת משתתפים">${icon('users', 14)} סידור אוטומטי לפי צוותים</button>` : ''}
          <button type="button" class="btn btn-sm" data-bulk="clear">ניקוי הרשימה</button>
        </div>
        ${(f.groups || []).length ? `<div class="order-groups"><span class="muted">הוספה לפי קטגוריה:</span>${f.groups.map((g) => `<button type="button" class="cat-tag grp-btn" style="--c:${esc(g.color || '#64748b')}" data-group="${esc(g.id)}">+ ${esc(g.name)}</button>`).join('')}</div>` : ''}
        <div class="order-add">
          <div class="order-search-row"><input type="search" class="order-search" placeholder="או חיפוש והוספה של פרויקט בודד…">${f.agenda ? `<label class="strat-only"><input type="checkbox" class="order-strat-only"> ★ אסטרטגיים בלבד</label>` : ''}</div>
          <div class="order-pool">${(f.options || []).map((o) => `<button type="button" class="pool-item" data-value="${esc(o.value)}" data-groups="${esc((o.groups || []).join(' '))}" data-people="${esc((o.people || []).join(' '))}"${o.strategic ? ' data-strategic="1"' : ''} ${chosenIds.has(String(o.value)) ? 'hidden' : ''}><span class="pool-name">${esc(o.label)}</span>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}<span class="pool-plus">+</span></button>`).join('')}
            <div class="pool-empty muted" hidden>לא נמצאו פרויקטים</div></div>
        </div>
        <div class="order-head">סדר ${f.agenda ? 'הדיון' : 'ההצגה'} · נבחרו <b class="order-count">${chosenIds.size}</b> פרויקטים (אפשר לשנות סדר בחיצים)
          ${f.agenda ? `<div class="agenda-sum"><span class="agenda-total"></span><button type="button" class="btn btn-sm" data-bulk="split">חלוקת הזמן שווה בין הפרויקטים</button></div>` : ''}</div>
        <ol class="order-list">${listHtml}</ol>
      </div>`;
      break;
    }
    case 'checkbox': return `<label class="${cls} chk-field"><input type="checkbox" name="${f.name}" ${v ? 'checked' : ''}> ${esc(f.label)}${f.help ? `<small>${esc(f.help)}</small>` : ''}</label>`;
    case 'money': input = `<span class="money-in"><input id="${id}" name="${f.name}" type="text" inputmode="decimal" data-money value="${esc(fmtAmount(v))}" ${req} placeholder="${esc(f.placeholder || '0')}" autocomplete="off"><span class="cur">ש״ח</span></span>`; break;
    default: input = `<input id="${id}" name="${f.name}" type="${f.type || 'text'}" value="${esc(v)}" ${req} ${f.type === 'number' ? 'step="any"' : ''} placeholder="${esc(f.placeholder || '')}" ${f.dir ? `dir="${f.dir}"` : ''} autocomplete="${f.autocomplete || 'off'}">`;
  }
  return `<div class="${cls}"><label for="${id}">${esc(f.label)}${f.required ? ' *' : ''}</label>${input}${f.help ? `<small>${esc(f.help)}</small>` : ''}</div>`;
}

const peopleText = (ids, names) => (ids || []).map((id) => names?.[id]).filter(Boolean).join(', ');
const orderItem = (it, agenda) => `<li data-type="${it.type}" data-value="${esc(it.type === 'break' ? 'break' : it.id)}" ${it.manual ? 'data-manual="1"' : ''} ${it.auto ? 'data-auto="1"' : ''} data-note="${esc(it.note || '')}" class="${it.type === 'break' ? 'is-break' : ''}">
  <span class="order-name">${it.type === 'break' ? `☕ <input class="break-label" value="${esc(it.label || 'הפסקה')}" aria-label="שם ההפסקה">` : esc(it.label)}</span>
  ${agenda ? `<span class="order-min"><input type="number" min="0" step="1" inputmode="numeric" value="${esc(it.minutes ?? (it.type === 'break' ? 10 : 0))}" aria-label="דקות"> דק׳<span class="order-time"></span></span>` : ''}
  <span class="order-btns"><button type="button" class="icon-btn sm" data-up title="למעלה">${icon('up', 14)}</button><button type="button" class="icon-btn sm" data-down title="למטה">${icon('down', 14)}</button><button type="button" class="icon-btn sm" data-del title="הסרה">${icon('close', 14)}</button></span>
  ${it.type === 'break' && it.note ? `<div class="order-note">${esc(it.note)}</div>` : ''}
  ${it.type === 'project' && it.peopleText ? `<div class="order-people">${icon('users', 12)} ${esc(it.peopleText)}</div>` : ''}</li>`;

const toMin = (t) => { if (!t) return null; const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
const fmtMin = (x) => `${String(Math.floor(x / 60) % 24).padStart(2, '0')}:${String(Math.round(x % 60)).padStart(2, '0')}`;

function wireOrderFields(root) {
  root.querySelectorAll('.order-field').forEach((of) => {
    const agenda = of.classList.contains('agenda');
    const form = of.closest('form');
    const list = of.querySelector('.order-list');
    const pool = of.querySelector('.order-pool');
    const search = of.querySelector('.order-search');
    const count = of.querySelector('.order-count');
    const total = () => {
      const s = toMin(form?.querySelector('[name=start_time]')?.value), e = toMin(form?.querySelector('[name=end_time]')?.value);
      return s != null && e != null && e > s ? { s, e, len: e - s } : null;
    };
    // חלוקה אוטומטית של הזמן שנותר בין הפרויקטים שלא נקבע להם זמן ידנית
    const autoSplit = (force = false) => {
      if (!agenda) return;
      const t = total(); if (!t) return;
      const lis = [...list.children];
      const fixed = lis.filter((li) => li.dataset.type === 'break' || (!force && li.dataset.manual));
      const free = lis.filter((li) => !fixed.includes(li));
      if (force) lis.forEach((li) => delete li.dataset.manual);
      const used = fixed.reduce((a, li) => a + (Number(li.querySelector('.order-min input').value) || 0), 0);
      const rest = Math.max(0, t.len - used);
      if (!free.length) return;
      const per = Math.max(1, Math.floor(rest / free.length));
      free.forEach((li, i) => { li.querySelector('.order-min input').value = i === free.length - 1 ? Math.max(1, rest - per * (free.length - 1)) : per; });
    };
    const schedule = () => {
      if (!agenda) return;
      const t = total();
      let cur = t ? t.s : null, sum = 0;
      for (const li of list.children) {
        const m = Number(li.querySelector('.order-min input').value) || 0;
        sum += m;
        const el = li.querySelector('.order-time');
        el.textContent = cur != null ? ` · ${fmtMin(cur)}–${fmtMin(cur + m)}` : '';
        if (cur != null) cur += m;
      }
      const tot = of.querySelector('.agenda-total');
      if (tot) {
        tot.textContent = t ? `מתוכנן: ${sum} דק׳ מתוך ${t.len} דק׳ של הישיבה` : `סה"כ ${sum} דק׳ (כדי לחשב שעות, הגדירו "משעה" ו"עד שעה")`;
        tot.className = 'agenda-total' + (t && sum > t.len ? ' late-txt' : '');
      }
    };
    const refresh = (resplit = true) => {
      const q = search.value.trim().toLowerCase();
      const stratOnly = !!of.querySelector('.order-strat-only')?.checked;
      const chosen = new Set([...list.children].filter((li) => li.dataset.type !== 'break').map((li) => li.dataset.value));
      let shown = 0;
      pool.querySelectorAll('.pool-item').forEach((b) => {
        const vis = !chosen.has(b.dataset.value) && (!q || b.textContent.toLowerCase().includes(q)) && (!stratOnly || !!b.dataset.strategic);
        b.hidden = !vis; if (vis) shown++;
      });
      pool.querySelector('.pool-empty').hidden = shown > 0;
      count.textContent = chosen.size;
      if (resplit) autoSplit();
      schedule();
    };
    search.addEventListener('input', () => refresh(false));
    of.querySelector('.order-strat-only')?.addEventListener('change', () => refresh(false));
    search.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); pool.querySelector('.pool-item:not([hidden])')?.click(); } });
    const names = JSON.parse(of.dataset.names || '{}');
    const core = (of.dataset.core || '').split(' ').filter(Boolean);
    const peopleOf = (val) => (pool.querySelector(`.pool-item[data-value="${CSS.escape(val)}"]`)?.dataset.people || '').split(' ').filter(Boolean);
    const add = (b) => list.insertAdjacentHTML('beforeend', orderItem({ type: 'project', id: b.dataset.value, label: b.querySelector('.pool-name').textContent, peopleText: peopleText(peopleOf(b.dataset.value), names) }, agenda));
    // קיבוץ לפי צוותים: פרויקטים שהצוות שלהם מוכל בצוות של קבוצה קיימת נכנסים אליה; בין קבוצות – הפסקה להחלפת משתתפים
    const arrange = () => {
      const projs = [...list.children].filter((li) => li.dataset.type === 'project');
      if (!projs.length) { toast('בחרו קודם פרויקטים לסדר היום', 'err'); return; }
      const items = projs.map((li) => ({ li, set: new Set(peopleOf(li.dataset.value)) }));
      items.sort((a, b) => b.set.size - a.set.size);
      const sections = [];
      const coreOnly = { people: new Set(), items: [] };
      for (const it of items) {
        if (!it.set.size) { coreOnly.items.push(it); continue; }
        let sec = sections.find((x) => [...it.set].every((pid) => x.people.has(pid)));
        if (!sec) {
          // אם אין קבוצה מכילה – קבוצה עם חפיפה גבוהה (לפחות חצי מהאנשים)
          sec = sections.find((x) => { const inter = [...it.set].filter((pid) => x.people.has(pid)).length; return inter / it.set.size >= 0.5 && inter / x.people.size >= 0.5; });
          if (sec) it.set.forEach((pid) => sec.people.add(pid));
        }
        if (!sec) { sec = { people: new Set(it.set), items: [] }; sections.push(sec); }
        sec.items.push(it);
      }
      // סדר הקבוצות: מתחילים בצוות הקבוע בלבד, ואז כל פעם הקבוצה עם החפיפה הגדולה ביותר לקודמת
      const ordered = coreOnly.items.length ? [coreOnly] : [];
      const rest = [...sections];
      let prev = ordered[0] || null;
      while (rest.length) {
        let bi = 0;
        if (prev) {
          let best = -1;
          rest.forEach((x, i) => { const inter = [...x.people].filter((pid) => prev.people.has(pid)).length; const sc = inter / (new Set([...x.people, ...prev.people]).size || 1); if (sc > best) { best = sc; bi = i; } });
        }
        prev = rest.splice(bi, 1)[0]; ordered.push(prev);
      }
      const keepBreaks = [...list.children].filter((li) => li.dataset.type === 'break' && !li.dataset.auto);
      list.innerHTML = '';
      const nm = (set) => [...set].map((pid) => names[pid]).filter(Boolean).join(', ');
      ordered.forEach((sec, k) => {
        if (k > 0) {
          const before = ordered[k - 1].people;
          const inn = new Set([...sec.people].filter((pid) => !before.has(pid)));
          const out = new Set([...before].filter((pid) => !sec.people.has(pid)));
          const note = [inn.size ? `נכנסים: ${nm(inn)}` : '', out.size ? `יוצאים: ${nm(out)}` : ''].filter(Boolean).join(' · ');
          list.insertAdjacentHTML('beforeend', orderItem({ type: 'break', minutes: 5, label: 'הפסקה – החלפת משתתפים', note, auto: true }, true));
        }
        sec.items.forEach((it) => list.appendChild(it.li));
      });
      keepBreaks.forEach((li) => list.appendChild(li));
      // המשתתפים: הצוות הקבוע + כל אנשי הצוות של הפרויקטים שנבחרו
      const all = new Set(core);
      items.forEach((it) => it.set.forEach((pid) => all.add(pid)));
      form?.querySelectorAll('.checklist[data-name="participant_ids"] input').forEach((cb) => { if (all.has(cb.value)) cb.checked = true; });
      refresh();
      toast(`סודרו ${ordered.length} קבוצות עם ${Math.max(0, ordered.length - 1)} הפסקות להחלפת משתתפים${keepBreaks.length ? '. הפסקות שהוספתם ידנית הועברו לסוף – אפשר להזיז אותן' : ''}`);
    };
    pool.onclick = (e) => { const b = e.target.closest('.pool-item'); if (!b) return; add(b); refresh(); };
    of.addEventListener('click', (e) => {
      const bulk = e.target.closest('[data-bulk]');
      const grp = e.target.closest('[data-group]');
      if (!bulk && !grp) return;
      const mode = bulk?.dataset.bulk;
      if (mode === 'clear') { list.innerHTML = ''; refresh(); return; }
      if (mode === 'split') { autoSplit(true); schedule(); return; }
      if (mode === 'arrange') { arrange(); return; }
      if (mode === 'break') { list.insertAdjacentHTML('beforeend', orderItem({ type: 'break', minutes: 10, label: 'הפסקה' }, true)); refresh(); list.lastElementChild.scrollIntoView({ block: 'nearest' }); return; }
      if (mode === 'strategic') { list.querySelectorAll(':scope > li[data-type="project"]').forEach((li) => li.remove()); refresh(); }
      const chosen = new Set([...list.children].map((li) => li.dataset.value));
      let n = 0;
      pool.querySelectorAll('.pool-item').forEach((b) => {
        if (chosen.has(b.dataset.value)) return;
        if (grp && !b.dataset.groups.split(' ').includes(grp.dataset.group)) return;
        if (mode === 'strategic' && !b.dataset.strategic) return;
        add(b); n++;
      });
      refresh();
      if (grp && !n) toast('כל הפרויקטים בקטגוריה כבר ברשימה');
      if (mode === 'strategic') toast(n ? `סדר היום כולל עכשיו ${n} פרויקטים אסטרטגיים` : 'אין פרויקטים פעילים שמסומנים כאסטרטגיים');
    });
    list.onclick = (e) => {
      const li = e.target.closest('li'); if (!li) return;
      if (e.target.closest('[data-up]') && li.previousElementSibling) { list.insertBefore(li, li.previousElementSibling); schedule(); }
      if (e.target.closest('[data-down]') && li.nextElementSibling) { list.insertBefore(li.nextElementSibling, li); schedule(); }
      if (e.target.closest('[data-del]')) { li.remove(); refresh(); }
    };
    list.addEventListener('input', (e) => {
      if (e.target.closest('.order-min')) { const li = e.target.closest('li'); if (li.dataset.type !== 'break') li.dataset.manual = '1'; schedule(); }
    });
    list.addEventListener('change', (e) => { if (e.target.closest('.order-min') && e.target.closest('li').dataset.type === 'break') { autoSplit(); schedule(); } });
    form?.querySelectorAll('[name=start_time],[name=end_time]').forEach((el) => el.addEventListener('change', () => { autoSplit(); schedule(); }));
    schedule();
  });
}

function readForm(form, fields) {
  const out = {};
  for (const f of fields) {
    if (f.type === 'multiselect') {
      out[f.name] = [...form.querySelectorAll(`.checklist[data-name="${f.name}"] input:checked`)].map((i) => i.value);
    } else if (f.type === 'order') {
      const lis = [...form.querySelectorAll(`.order-field[data-name="${f.name}"] .order-list > li`)];
      out[f.name] = f.agenda
        ? lis.map((li) => {
          const minutes = Math.max(0, Math.round(Number(li.querySelector('.order-min input').value) || 0));
          return li.dataset.type === 'break'
            ? { type: 'break', minutes, label: li.querySelector('.break-label').value.trim() || 'הפסקה', ...(li.dataset.note ? { note: li.dataset.note } : {}), ...(li.dataset.auto ? { auto: true } : {}) }
            : { type: 'project', id: li.dataset.value, minutes, ...(li.dataset.manual ? { manual: true } : {}) };
        })
        : lis.map((li) => li.dataset.value);
    } else if (f.type === 'checkbox') {
      out[f.name] = form.querySelector(`[name="${f.name}"]`).checked;
    } else {
      const el = form.querySelector(`[name="${f.name}"]`);
      let val = el.value.trim();
      if (f.type === 'number') val = val === '' ? 0 : Number(val);
      else if (f.type === 'money') val = parseAmount(val);
      else if (val === '' && ['date', 'time', 'select'].includes(f.type)) val = null;
      out[f.name] = val;
    }
  }
  return out;
}

// ===== עריכה במקום (שמירה אוטומטית) =====
// <input data-save="table:id:field" data-kind="number|date|bool|text|select">
export function inlineInput(table, row, field, { kind = 'text', options = null, editable = true, cls = '', placeholder = '', rows = 2, emptyLabel = '—' } = {}) {
  const v = row[field];
  const attrs = `data-save="${table}:${row.id}:${field}" data-kind="${kind}" class="inl ${cls}" ${editable ? '' : 'disabled'}`;
  if (options) {
    return `<select ${attrs}>${kind === 'select-null' || kind === 'select' ? `<option value="">${esc(emptyLabel)}</option>` : ''}${options.map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(v ?? '') ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
  }
  if (kind === 'bool') return `<input type="checkbox" ${attrs} ${v ? 'checked' : ''}>`;
  if (kind === 'money') { const t = fmtAmount(v ?? 0); return `<span class="money-in"><input type="text" inputmode="decimal" data-money data-fit ${attrs} value="${esc(t)}"><span class="cur">ש״ח</span></span>`; }
  if (kind === 'textarea') return `<textarea ${attrs} rows="${rows}" placeholder="${esc(placeholder)}">${esc(v ?? '')}</textarea>`;
  // טקסט חופשי: שדה שגדל לפי התוכן (נשבר לשורות) במקום להיחתך – חוץ משדות קוד/מספרים קצרים
  if (kind === 'text' && !/\b(code-in|num-sm)\b/.test(cls)) return `<textarea rows="1" cols="8" ${attrs.replace('class="inl ', 'class="inl autogrow ')} placeholder="${esc(placeholder)}">${esc(v ?? '')}</textarea>`;
  const type = kind === 'number' || kind === 'progress' ? 'number' : kind === 'date' ? 'date' : kind === 'time' ? 'time' : 'text';
  const extra = kind === 'progress' ? 'min="0" max="100" step="5" inputmode="numeric"' : type === 'number' ? 'step="any" inputmode="decimal"' : '';
  // שדות קוד/מספר קצרים (מס׳ מרכב״ה, תקנה, תב״ר): רוחב לפי התוכן כדי שלא ייחתכו
  const fit = type === 'text' && /\bcode-in\b/.test(cls) ? ' data-fit' : '';
  return `<input type="${type}" ${attrs} value="${esc(v ?? '')}" placeholder="${esc(placeholder)}" ${extra}${fit}>`;
}

export function wireInlineSave(root = document) {
  root.addEventListener('change', async (e) => {
    const el = e.target.closest('[data-save]');
    if (!el) return;
    const [table, id, field] = el.dataset.save.split(':');
    const kind = el.dataset.kind;
    let val;
    if (kind === 'bool') val = el.checked;
    else if (kind === 'number') val = el.value === '' ? 0 : Number(el.value);
    else if (kind === 'money') { val = parseAmount(el.value); el.value = fmtAmount(val); }
    else if (kind === 'progress') val = Math.max(0, Math.min(100, Math.round(Number(el.value) || 0)));
    else { val = el.value.trim(); if (val === '' && kind !== 'text' && kind !== 'textarea') val = null; }
    if (field === 'name' || field === 'title') { if (!val) { toast('השדה לא יכול להיות ריק', 'err'); return; } }
    el.classList.add('saving');
    try {
      await update(table, id, { [field]: val });
      el.classList.remove('saving'); el.classList.add('saved');
      setTimeout(() => el.classList.remove('saved'), 900);
    } catch (err) { el.classList.remove('saving'); toastErr(err); }
  });
}

export const opts = (arr, labelKey = 'name') => arr.map((r) => ({ value: r.id, label: r[labelKey] }));
export const mapOpts = (obj) => Object.entries(obj).map(([value, label]) => ({ value, label }));

export function emptyState(text, actionHtml = '') {
  return `<div class="empty">${esc(text)}${actionHtml ? `<div class="empty-act">${actionHtml}</div>` : ''}</div>`;
}

export function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ===== רשימת בחירה עם חיפוש בראש הרשימה הנפתחת (לרשימות פרויקטים): מסמנים <select data-projsel> =====
// ה-select המקורי נשאר (מוסתר) ומחזיק את הערך – כך טפסים, סינונים ואירועי change ממשיכים לעבוד כרגיל
const norm = (x) => String(x || '').toLowerCase().replace(/["'״׳\s]+/g, ' ').trim();
let ssOpen = null;
function ssClose() { if (ssOpen) { ssOpen.pop.remove(); ssOpen.btn.setAttribute('aria-expanded', 'false'); ssOpen = null; } }
export function searchableSelect(sel) {
  if (sel.dataset.ss) return;
  sel.dataset.ss = '1';
  const wrap = document.createElement('div');
  wrap.className = 'ss-wrap';
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'ss-btn'; btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false');
  sel.parentNode.insertBefore(wrap, sel);
  wrap.appendChild(btn); wrap.appendChild(sel);
  sel.classList.add('ss-native'); sel.tabIndex = -1;
  const paint = () => {
    const o = sel.options[sel.selectedIndex];
    btn.innerHTML = `<span class="ss-val ${o && o.value ? '' : 'ph'}">${esc(o ? o.textContent : '')}</span><span class="ss-caret">▾</span>`;
    btn.disabled = sel.disabled;
  };
  paint();
  sel.addEventListener('change', paint);
  btn.addEventListener('click', (e) => { e.stopPropagation(); if (ssOpen && ssOpen.sel === sel) { ssClose(); return; } open(); });

  function open() {
    ssClose();
    const pop = document.createElement('div');
    pop.className = 'ss-pop'; pop.setAttribute('role', 'listbox');
    pop.innerHTML = `<div class="ss-search">${icon('search', 15)}<input type="search" placeholder="${esc(sel.dataset.ssPh || 'חיפוש פרויקט / מספר תב״ר…')}" aria-label="חיפוש ברשימה"></div><div class="ss-list"></div>`;
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect();
    const w = Math.max(r.width, Math.min(420, window.innerWidth - 16));
    const right = Math.max(8, window.innerWidth - r.right);
    pop.style.width = w + 'px';
    pop.style.right = Math.min(right, window.innerWidth - w - 8) + 'px';
    const below = window.innerHeight - r.bottom;
    if (below < 280 && r.top > below) { pop.style.bottom = (window.innerHeight - r.top + 4) + 'px'; pop.style.maxHeight = Math.min(380, r.top - 12) + 'px'; }
    else { pop.style.top = (r.bottom + 4) + 'px'; pop.style.maxHeight = Math.min(380, below - 12) + 'px'; }
    const q = pop.querySelector('input'); const list = pop.querySelector('.ss-list');
    let active = -1;
    const items = () => [...list.querySelectorAll('.ss-opt')];
    const setActive = (i) => { const it = items(); if (!it.length) return; active = (i + it.length) % it.length; it.forEach((x, k) => x.classList.toggle('act', k === active)); it[active].scrollIntoView({ block: 'nearest' }); };
    const render = () => {
      const t = norm(q.value); let html = ''; let n = 0;
      const opt = (o) => {
        if (t && (!o.value || o.value === 'all' || !norm(o.textContent).includes(t))) return '';
        n++;
        return `<div class="ss-opt ${o.value === sel.value ? 'sel' : ''} ${o.value ? '' : 'ph'}" role="option" data-v="${esc(o.value)}">${esc(o.textContent)}</div>`;
      };
      for (const node of sel.children) {
        if (node.tagName === 'OPTGROUP') { const inner = [...node.children].map(opt).join(''); if (inner) html += `<div class="ss-grp">${esc(node.label)}</div>${inner}`; }
        else html += opt(node);
      }
      list.innerHTML = html || '<div class="ss-none">לא נמצא פרויקט מתאים</div>';
      active = -1;
      if (t) setActive(items().findIndex((x) => x.dataset.v));
      else { const k = items().findIndex((x) => x.classList.contains('sel')); if (k >= 0) { active = k; items()[k].scrollIntoView({ block: 'nearest' }); } }
    };
    const pick = (v) => { if (sel.value !== v) { sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); } paint(); ssClose(); btn.focus(); };
    list.addEventListener('mousedown', (e) => e.preventDefault());
    list.addEventListener('click', (e) => { const o = e.target.closest('.ss-opt'); if (o) pick(o.dataset.v); });
    q.addEventListener('input', render);
    q.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
      else if (e.key === 'Enter') { e.preventDefault(); const it = items()[active]; if (it) pick(it.dataset.v); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); ssClose(); btn.focus(); }
    });
    render();
    ssOpen = { pop, btn, sel };
    btn.setAttribute('aria-expanded', 'true');
    q.focus();
  }
}
if (typeof document !== 'undefined' && !window.__ssObs) {
  const scan = () => {
    document.querySelectorAll('select[data-projsel]:not([data-ss])').forEach(searchableSelect);
    if (ssOpen && !document.body.contains(ssOpen.btn)) ssClose();
  };
  window.__ssObs = new MutationObserver(scan);
  const start = () => { window.__ssObs.observe(document.body, { childList: true, subtree: true }); scan(); };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  document.addEventListener('mousedown', (e) => { if (ssOpen && !ssOpen.pop.contains(e.target) && !ssOpen.btn.contains(e.target)) ssClose(); });
  window.addEventListener('resize', ssClose);
  document.addEventListener('scroll', (e) => { if (ssOpen && !ssOpen.pop.contains(e.target)) ssClose(); }, true);
}

// שדות סכום: פסיקים נוספים תוך כדי הקלדה (שומרים על מיקום הסמן)
if (typeof document !== 'undefined' && !window.__moneyFmt) {
  window.__moneyFmt = true;
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!el.matches || !el.matches('input[data-money]')) return;
    const raw = el.value; const caret = el.selectionStart ?? raw.length;
    const digitsBefore = raw.slice(0, caret).replace(/[^\d.]/g, '').length;
    let clean = raw.replace(/[^\d.]/g, '');
    const dot = clean.indexOf('.');
    if (dot >= 0) clean = clean.slice(0, dot + 1) + clean.slice(dot + 1).replace(/\./g, '').slice(0, 2);
    const [intPart, dec] = clean.split('.');
    const formatted = (intPart ? Number(intPart).toLocaleString('en-US') : (dec !== undefined ? '0' : '')) + (dec !== undefined ? '.' + dec : '');
    if (formatted === raw) return;
    el.value = formatted;
    let pos = 0, seen = 0;
    while (pos < formatted.length && seen < digitsBefore) { if (/[\d.]/.test(formatted[pos])) seen++; pos++; }
    try { el.setSelectionRange(pos, pos); } catch { /* */ }
  });
}

// שדות סכום/מספר בטבלאות: הרוחב נמדד לפי הטקסט בפועל (בגופן שמוצג) – בלי רווח ריק בתוך השדה
let __fitSpan = null;
export function fitInput(el) {
  if (typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content') && el.closest('.tbl')) return; // CSS מטפל
  const cs = getComputedStyle(el);
  if (!__fitSpan) { __fitSpan = document.createElement('span'); __fitSpan.style.cssText = 'position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;white-space:pre;z-index:-1'; document.body.appendChild(__fitSpan); }
  ['fontFamily', 'fontSize', 'fontWeight', 'letterSpacing', 'fontVariantNumeric'].forEach((k) => { __fitSpan.style[k] = cs[k]; });
  __fitSpan.textContent = el.value || el.placeholder || '0';
  const pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
  el.style.width = Math.ceil(__fitSpan.getBoundingClientRect().width + pad + 2) + 'px';
  __fitSpan.textContent = '';
}
// תאריך ריק: בלי "dd/mm/yyyy" בולט – מוצג בצבע חלש
const markDate = (el) => el.classList.toggle('is-empty', !el.value);
if (typeof document !== 'undefined' && !window.__fitInputs) {
  window.__fitInputs = true;
  const scan = () => {
    document.querySelectorAll('input[data-fit]:not([data-fitted])').forEach((el) => { el.dataset.fitted = '1'; fitInput(el); });
    document.querySelectorAll('input.inl[type=date]:not([data-dm])').forEach((el) => { el.dataset.dm = '1'; markDate(el); });
  };
  new MutationObserver(() => requestAnimationFrame(scan)).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('input', (e) => { if (e.target.matches?.('input[data-fit]')) fitInput(e.target); if (e.target.matches?.('input.inl[type=date]')) markDate(e.target); });
  document.addEventListener('change', (e) => { if (e.target.matches?.('input[data-fit]')) fitInput(e.target); if (e.target.matches?.('input.inl[type=date]')) markDate(e.target); });
  const refit = () => document.querySelectorAll('input[data-fit]').forEach(fitInput);
  document.fonts?.ready?.then(refit);
  document.fonts?.addEventListener?.('loadingdone', refit);
}

// שדות טקסט שגדלים לפי התוכן: Enter שומר (לא שורה חדשה), הגובה מותאם לתוכן
function growTA(t) { t.style.height = 'auto'; t.style.height = (t.scrollHeight + 2) + 'px'; }
if (typeof document !== 'undefined' && !window.__autoGrow) {
  window.__autoGrow = true;
  const scanTA = () => document.querySelectorAll('textarea.autogrow:not([data-g])').forEach((t) => { t.dataset.g = '1'; requestAnimationFrame(() => growTA(t)); });
  new MutationObserver(scanTA).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('input', (e) => { if (e.target.matches?.('textarea.autogrow')) growTA(e.target); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.('textarea.autogrow')) { e.preventDefault(); e.target.blur(); } });
  window.addEventListener('resize', () => document.querySelectorAll('textarea.autogrow').forEach(growTA));
}

// שמות ארוכים שמקוצרים לשתי שורות – הטקסט המלא מופיע במעבר עכבר
if (typeof document !== 'undefined' && !window.__clampTitles) {
  window.__clampTitles = true;
  const SEL = '.tbl a[href^="#/project/"], .act-ph a, .my-meta a, .pc-top b, .my-side a, .order-item a, .agenda a';
  const run = () => document.querySelectorAll(SEL).forEach((a) => { if (!a.title) a.title = a.textContent.trim(); });
  new MutationObserver(() => requestAnimationFrame(run)).observe(document.documentElement, { childList: true, subtree: true });
}
