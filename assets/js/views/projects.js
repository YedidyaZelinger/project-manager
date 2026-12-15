// רשימת הפרויקטים לפי קטגוריות
import { rows, get, insert, canEditAll, canEditContacts, canManageProjects } from '../api.js';
import { esc, fmtMoneyShort, fmtDate, PROJECT_STATUS, HEALTH, todayISO, approvalBadges } from '../util.js';
import { projectSummary, contactName, sortedCategories, sortedContacts, catsOf, hasCat } from '../model.js';
import { icon, formModal, opts, mapOpts, emptyState, toast } from '../ui.js';

const filters = { q: '', status: 'live', cat: '', apv: '' };

export function renderProjects(el) {
  const cats = sortedCategories();
  const q = filters.q.trim().toLowerCase();
  let list = rows('projects').filter((p) => {
    if (filters.status === 'live' && ['done', 'cancelled'].includes(p.status)) return false;
    if (filters.status && filters.status !== 'live' && filters.status !== 'all' && p.status !== filters.status) return false;
    if (filters.apv === 'no-ple' && p.plenary_status !== 'pending') return false;
    if (filters.apv === 'no-sup' && p.supervisor_status !== 'pending') return false;
    if (filters.apv === 'both' && !(p.plenary_status !== 'pending' && p.supervisor_status !== 'pending')) return false;
    if (filters.cat && (filters.cat === 'none' ? catsOf(p).length : !hasCat(p, filters.cat))) return false;
    if (q) {
      const codes = rows('budget_codes').filter((b) => b.project_id === p.id).map((b) => b.code).join(' ')
        + ' ' + rows('authorizations').filter((a) => a.project_id === p.id).map((a) => `${a.merkava_number || ''} ${a.source}`).join(' ');
      const hay = `${p.name} ${p.description || ''} ${contactName(p.manager_contact_id)} ${codes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  list.sort((a, b) => a.name.localeCompare(b.name, 'he'));

  const groups = [...cats.map((c) => ({ cat: c, items: list.filter((p) => hasCat(p, c.id)) })),
    { cat: null, items: list.filter((p) => !catsOf(p).length) }].filter((g) => g.items.length);

  el.innerHTML = `
  <div class="page-head"><h1>פרויקטים</h1>
    <div class="head-actions">
      ${canManageProjects() ? `<button class="btn btn-primary" data-action="new">${icon('plus')} פרויקט חדש</button>` : ''}${canEditAll() ? `<a class="btn" href="#/settings/categories">ניהול קטגוריות</a>` : ''}
    </div>
  </div>
  <div class="filters">
    <label class="search">${icon('search', 16)}<input type="search" id="pq" placeholder="חיפוש לפי שם, מנהל, תב״ר, מרכב״ה או משרד" value="${esc(filters.q)}"></label>
    <select id="pstatus">
      <option value="live" ${filters.status === 'live' ? 'selected' : ''}>פרויקטים פעילים</option>
      <option value="all" ${filters.status === 'all' ? 'selected' : ''}>כל הפרויקטים</option>
      ${Object.entries(PROJECT_STATUS).map(([k, v]) => `<option value="${k}" ${filters.status === k ? 'selected' : ''}>${v}</option>`).join('')}
    </select>
    <select id="pcat"><option value="">כל הקטגוריות</option>${cats.map((c) => `<option value="${c.id}" ${filters.cat === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}<option value="none" ${filters.cat === 'none' ? 'selected' : ''}>ללא קטגוריה</option></select>
    <select id="papv"><option value="">כל מצבי האישור</option><option value="no-ple" ${filters.apv === 'no-ple' ? 'selected' : ''}>חסר אישור מליאה (1)</option><option value="no-sup" ${filters.apv === 'no-sup' ? 'selected' : ''}>חסר אישור ממונה (2)</option><option value="both" ${filters.apv === 'both' ? 'selected' : ''}>עברו או לא נדרשים (שניהם)</option></select>
    <span class="muted">${list.length} פרויקטים</span>
  </div>
  ${groups.length ? groups.map((g) => `
    <section class="cat-group">
      <h2 class="cat-title"><span class="cat-dot" style="background:${esc(g.cat?.color || '#94a3b8')}"></span>${esc(g.cat?.name || 'ללא קטגוריה')} <span class="muted">(${g.items.length})</span></h2>
      <div class="proj-grid">${g.items.map(card).join('')}</div>
    </section>`).join('') : emptyState(rows('projects').length ? 'לא נמצאו פרויקטים שמתאימים לסינון.' : 'עדיין אין פרויקטים.', canManageProjects() && !rows('projects').length ? `<button class="btn btn-primary" data-action="new">${icon('plus')} פרויקט ראשון</button>` : '')}`;

  const qi = el.querySelector('#pq');
  qi.oninput = () => { filters.q = qi.value; const pos = qi.selectionStart; renderProjects(el); const n = el.querySelector('#pq'); n.focus(); n.setSelectionRange(pos, pos); };
  el.querySelector('#pstatus').onchange = (e) => { filters.status = e.target.value; renderProjects(el); };
  el.querySelector('#pcat').onchange = (e) => { filters.cat = e.target.value; renderProjects(el); };
  el.querySelector('#papv').onchange = (e) => { filters.apv = e.target.value; renderProjects(el); };
  el.onclick = (e) => {
    const a = e.target.closest('[data-action]');
    if (a?.dataset.action === 'new') newProjectForm();
  };
}

function card(p) {
  const s = projectSummary(p);
  const codes = rows('budget_codes').filter((b) => b.project_id === p.id).map((b) => b.code);
  return `<a class="proj-card h-border-${p.health}" href="#/project/${p.id}">
    <div class="pc-top"><b>${esc(p.name)}</b><span class="pill ${p.status === 'active' ? 'st-blue' : 'st-gray'}">${PROJECT_STATUS[p.status]}</span></div>
    ${catsOf(p).length > 1 ? `<div class="pc-cats">${catsOf(p).map((c) => `<span class="cat-tag" style="--c:${esc(c.color)}">${esc(c.name)}</span>`).join('')}</div>` : ''}
    <div class="pc-meta">${esc(contactName(p.manager_contact_id) || 'ללא מנהל')}${codes.length ? ` · תב״ר ${esc(codes.join(', '))}` : ''}</div>
    <div class="pc-prog"><div class="mini-prog"><i style="width:${s.progress || 0}%"></i></div><span>${s.progress == null ? 'אין אבני דרך' : s.progress + '%'}</span></div>
    <div class="pc-stats">
      <span title="סכום הרשאות מאושרות">${icon('money', 14)} ${fmtMoneyShort(s.budget.approved)}</span>
      <span title="משימות פתוחות">${icon('tasks', 14)} ${s.openTasks}</span>
      ${s.lateTasks + s.lateMilestones ? `<span class="late-txt" title="משימות ואבני דרך באיחור">${icon('alert', 14)} ${s.lateTasks + s.lateMilestones} באיחור</span>` : ''}
      ${s.expiring ? `<span class="warn-txt" title="הרשאות שפג או עומד לפוג תוקפן">${icon('alert', 14)} תוקף הרשאה</span>` : ''}
    </div>
    <div class="pc-apv">${approvalBadges(p)}</div>
    <div class="pc-health"><span class="dot h-${p.health}"></span>${HEALTH[p.health]}${s.nextMs ? ` · הבא: ${esc(s.nextMs.name)} (${fmtDate(s.nextMs.due_date)})` : ''}</div>
  </a>`;
}

export function newProjectForm(defaults = {}) {
  formModal({
    title: 'פרויקט חדש',
    wide: true,
    fields: [
      { name: 'name', label: 'שם הפרויקט', required: true, full: true },
      { name: 'category_ids', label: 'קטגוריות (אפשר לבחור כמה)', type: 'multiselect', options: opts(sortedCategories()), value: defaults.category_ids || [] },
      { name: 'status', label: 'סטטוס', type: 'select', options: mapOpts(PROJECT_STATUS), value: 'active', allowEmpty: false },
      { name: 'manager_contact_id', label: 'מנהל הפרויקט', type: 'select', options: opts(sortedContacts()) },
      ...(canEditContacts() ? [{ name: 'new_manager', label: 'או: שם מנהל חדש', placeholder: 'יתווסף לאנשי הקשר', help: 'אם המנהל לא ברשימה' }] : []),
      { name: 'open_date', label: 'תאריך פתיחה', type: 'date', value: todayISO() },
      { name: 'budget_code', label: 'מספר תב״ר / סעיף תקציבי', placeholder: 'אפשר להוסיף עוד אחר כך' },
      { name: 'description', label: 'תיאור', type: 'textarea', full: true },
    ],
    submitLabel: 'יצירת פרויקט',
    onSubmit: async (v) => {
      let manager = v.manager_contact_id;
      if (v.new_manager) manager = (await insert('contacts', { name: v.new_manager })).id;
      const p = await insert('projects', {
        name: v.name, category_ids: v.category_ids, status: v.status, manager_contact_id: manager,
        open_date: v.open_date, description: v.description || null,
      });
      if (v.budget_code) await insert('budget_codes', { project_id: p.id, code: v.budget_code });
      toast('הפרויקט נוצר');
      location.hash = `#/project/${p.id}`;
    },
  });
}
