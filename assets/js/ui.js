// רכיבי ממשק משותפים: הודעות, חלונות, טפסים ועריכה במקום
import { esc } from './util.js';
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
  money: '<path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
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
    case 'select': input = `<select id="${id}" name="${f.name}" ${req}>${f.allowEmpty !== false ? `<option value="">${esc(f.emptyLabel || '— בחירה —')}</option>` : ''}${(f.options || []).map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(v) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`; break;
    case 'multiselect': {
      const sel = new Set((v || []).map(String));
      input = `<div class="checklist" id="${id}" data-name="${f.name}">${(f.options || []).map((o) => `<label class="chk"><input type="checkbox" value="${esc(o.value)}" ${sel.has(String(o.value)) ? 'checked' : ''}> ${esc(o.label)}</label>`).join('') || '<span class="muted">אין פריטים</span>'}</div>`;
      break;
    }
    case 'order': {
      // רשימה מסודרת: בחירה + סדר
      const selected = (v || []).map(String);
      const optMap = new Map((f.options || []).map((o) => [String(o.value), o.label]));
      const rest = (f.options || []).filter((o) => !selected.includes(String(o.value)));
      input = `<div class="order-field" data-name="${f.name}">
        <ol class="order-list">${selected.filter((s) => optMap.has(s)).map((s) => orderItem(s, optMap.get(s))).join('')}</ol>
        <div class="order-add"><select>${'<option value="">+ הוספה לרשימה</option>' + rest.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('')}</select></div></div>`;
      break;
    }
    case 'checkbox': return `<label class="${cls} chk-field"><input type="checkbox" name="${f.name}" ${v ? 'checked' : ''}> ${esc(f.label)}${f.help ? `<small>${esc(f.help)}</small>` : ''}</label>`;
    default: input = `<input id="${id}" name="${f.name}" type="${f.type || 'text'}" value="${esc(v)}" ${req} ${f.type === 'number' ? 'step="any"' : ''} placeholder="${esc(f.placeholder || '')}" ${f.dir ? `dir="${f.dir}"` : ''} autocomplete="${f.autocomplete || 'off'}">`;
  }
  return `<div class="${cls}"><label for="${id}">${esc(f.label)}${f.required ? ' *' : ''}</label>${input}${f.help ? `<small>${esc(f.help)}</small>` : ''}</div>`;
}

const orderItem = (value, label) => `<li data-value="${esc(value)}"><span>${esc(label)}</span>
  <span class="order-btns"><button type="button" class="icon-btn sm" data-up title="למעלה">${icon('up', 14)}</button><button type="button" class="icon-btn sm" data-down title="למטה">${icon('down', 14)}</button><button type="button" class="icon-btn sm" data-del title="הסרה">${icon('close', 14)}</button></span></li>`;

function wireOrderFields(root) {
  root.querySelectorAll('.order-field').forEach((of) => {
    const list = of.querySelector('.order-list');
    const sel = of.querySelector('select');
    sel.onchange = () => {
      if (!sel.value) return;
      const opt = sel.selectedOptions[0];
      list.insertAdjacentHTML('beforeend', orderItem(opt.value, opt.textContent));
      opt.remove(); sel.value = '';
    };
    list.onclick = (e) => {
      const li = e.target.closest('li'); if (!li) return;
      if (e.target.closest('[data-up]') && li.previousElementSibling) list.insertBefore(li, li.previousElementSibling);
      if (e.target.closest('[data-down]') && li.nextElementSibling) list.insertBefore(li.nextElementSibling, li);
      if (e.target.closest('[data-del]')) {
        sel.insertAdjacentHTML('beforeend', `<option value="${esc(li.dataset.value)}">${esc(li.querySelector('span').textContent)}</option>`);
        li.remove();
      }
    };
  });
}

function readForm(form, fields) {
  const out = {};
  for (const f of fields) {
    if (f.type === 'multiselect') {
      out[f.name] = [...form.querySelectorAll(`.checklist[data-name="${f.name}"] input:checked`)].map((i) => i.value);
    } else if (f.type === 'order') {
      out[f.name] = [...form.querySelectorAll(`.order-field[data-name="${f.name}"] li`)].map((li) => li.dataset.value);
    } else if (f.type === 'checkbox') {
      out[f.name] = form.querySelector(`[name="${f.name}"]`).checked;
    } else {
      const el = form.querySelector(`[name="${f.name}"]`);
      let val = el.value.trim();
      if (f.type === 'number') val = val === '' ? 0 : Number(val);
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
  if (kind === 'textarea') return `<textarea ${attrs} rows="${rows}" placeholder="${esc(placeholder)}">${esc(v ?? '')}</textarea>`;
  const type = kind === 'number' || kind === 'progress' ? 'number' : kind === 'date' ? 'date' : kind === 'time' ? 'time' : 'text';
  const extra = kind === 'progress' ? 'min="0" max="100" step="5" inputmode="numeric"' : type === 'number' ? 'step="any" inputmode="decimal"' : '';
  return `<input type="${type}" ${attrs} value="${esc(v ?? '')}" placeholder="${esc(placeholder)}" ${extra}>`;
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
