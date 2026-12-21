// רשימת הפרויקטים לפי קטגוריות
import { rows, get, insert, update, isAdmin, store, canEditAll, canEditContacts, canManageProjects } from '../api.js';
import { esc, fmtMoneyShort, fmtDate, PROJECT_STATUS, HEALTH, todayISO, approvalBadges } from '../util.js';
import { projectSummary, contactName, sortedCategories, sortedContacts, catsOf, hasCat } from '../model.js';
import { icon, formModal, opts, mapOpts, emptyState, toast, toastErr } from '../ui.js';

const filters = { q: '', status: 'live', cat: '', apv: '', quick: '' };
// העדפות תצוגה – נשמרות לכל משתמש בדפדפן שלו
const PREF_KEY = () => `pm:projView:${store.userId || ''}`;
const prefs = { sort: 'name', group: 'cat', view: 'cards' };
let prefsLoaded = false;
function loadPrefs() { if (prefsLoaded) return; prefsLoaded = true; try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREF_KEY()) || '{}')); } catch { /* */ } }
function savePrefs() { try { localStorage.setItem(PREF_KEY(), JSON.stringify(prefs)); } catch { /* */ } }

const SORTS = {
  name: { label: 'לפי שם (א-ת)' },
  newest: { label: 'מהחדש לישן' },
  oldest: { label: 'מהישן לחדש' },
  updated: { label: 'עודכנו לאחרונה' },
  urgent: { label: 'דורשים טיפול קודם' },
  deadline: { label: 'אבן הדרך הבאה – הקרובה ביותר' },
  budget: { label: 'תקציב מאושר – מהגבוה לנמוך' },
  progress_low: { label: 'התקדמות – מהנמוכה לגבוהה' },
  progress_high: { label: 'התקדמות – מהגבוהה לנמוכה' },
};
const GROUPS = { cat: 'קיבוץ לפי קטגוריה', none: 'בלי קיבוץ', manager: 'קיבוץ לפי מנהל', health: 'קיבוץ לפי מצב', status: 'קיבוץ לפי סטטוס' };
const QUICK = [
  ['strategic', '★ אסטרטגיים'], ['mine', 'הפרויקטים שלי'], ['late', 'עם איחורים'], ['expiring', 'תוקף הרשאה קרוב'],
  ['nomgr', 'ללא מנהל'], ['nocode', 'ללא תב״ר'], ['stale', 'לא עודכנו 30 יום'],
];
const openDate = (p) => p.open_date || String(p.created_at || '').slice(0, 10) || '';
const lastUpd = (p) => String(p.updated_at || p.created_at || '');
const myContactIds = () => rows('contacts').filter((c) => c.user_id === store.userId).map((c) => c.id);
const urgency = (p, s) => (s.lateTasks + s.lateMilestones) * 10 + s.expiring * 6 + ({ red: 8, yellow: 3, green: 0 }[p.health] || 0);

export function renderProjects(el) {
  loadPrefs();
  const cats = sortedCategories();
  const q = filters.q.trim().toLowerCase();
  const mine = myContactIds();
  const staleBefore = new Date(Date.now() - 30 * 864e5).toISOString();
  const sumCache = new Map();
  const sum = (p) => { if (!sumCache.has(p.id)) sumCache.set(p.id, projectSummary(p)); return sumCache.get(p.id); };
  let list = rows('projects').filter((p) => {
    if (filters.status === 'live' && ['done', 'cancelled'].includes(p.status)) return false;
    if (filters.status && filters.status !== 'live' && filters.status !== 'all' && p.status !== filters.status) return false;
    if (filters.apv === 'no-ple' && p.plenary_status !== 'pending') return false;
    if (filters.apv === 'no-sup' && p.supervisor_status !== 'pending') return false;
    if (filters.apv === 'both' && !(p.plenary_status !== 'pending' && p.supervisor_status !== 'pending')) return false;
    if (filters.cat && (filters.cat === 'none' ? catsOf(p).length : !hasCat(p, filters.cat))) return false;
    switch (filters.quick) {
      case 'strategic': if (!p.is_strategic) return false; break;
      case 'mine': if (!(mine.includes(p.manager_contact_id) || (p.team_ids || []).some((t) => mine.includes(t)))) return false; break;
      case 'late': { const s = sum(p); if (!(s.lateTasks + s.lateMilestones)) return false; break; }
      case 'expiring': if (!sum(p).expiring) return false; break;
      case 'nomgr': if (p.manager_contact_id) return false; break;
      case 'nocode': if (rows('budget_codes').some((b) => b.project_id === p.id)) return false; break;
      case 'stale': if (lastUpd(p) > staleBefore) return false; break;
      default: break;
    }
    if (q) {
      const codes = rows('budget_codes').filter((b) => b.project_id === p.id).map((b) => b.code).join(' ')
        + ' ' + rows('authorizations').filter((a) => a.project_id === p.id).map((a) => `${a.merkava_number || ''} ${a.source}`).join(' ');
      const hay = `${p.name} ${p.description || ''} ${contactName(p.manager_contact_id)} ${codes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const byName = (a, b) => a.name.localeCompare(b.name, 'he');
  const cmp = {
    name: byName,
    newest: (a, b) => openDate(b).localeCompare(openDate(a)) || byName(a, b),
    oldest: (a, b) => (openDate(a) || '9999').localeCompare(openDate(b) || '9999') || byName(a, b),
    updated: (a, b) => lastUpd(b).localeCompare(lastUpd(a)),
    urgent: (a, b) => urgency(b, sum(b)) - urgency(a, sum(a)) || byName(a, b),
    deadline: (a, b) => (sum(a).nextMs?.due_date || '9999').localeCompare(sum(b).nextMs?.due_date || '9999') || byName(a, b),
    budget: (a, b) => (sum(b).budget.approved || 0) - (sum(a).budget.approved || 0) || byName(a, b),
    progress_low: (a, b) => (sum(a).progress ?? -1) - (sum(b).progress ?? -1) || byName(a, b),
    progress_high: (a, b) => (sum(b).progress ?? -1) - (sum(a).progress ?? -1) || byName(a, b),
  }[prefs.sort] || byName;
  list.sort(cmp);

  let groups;
  if (prefs.group === 'none') groups = [{ title: 'כל הפרויקטים', color: '#2563eb', items: list }];
  else if (prefs.group === 'manager') {
    const m = new Map(); list.forEach((p) => { const k = p.manager_contact_id || ''; if (!m.has(k)) m.set(k, []); m.get(k).push(p); });
    groups = [...m.entries()].map(([k, items]) => ({ title: k ? contactName(k) : 'ללא מנהל', color: '#64748b', items }))
      .sort((a, b) => (a.title === 'ללא מנהל') - (b.title === 'ללא מנהל') || a.title.localeCompare(b.title, 'he'));
  } else if (prefs.group === 'health') {
    groups = [['red', '#dc2626'], ['yellow', '#eab308'], ['green', '#16a34a']].map(([h, color]) => ({ title: HEALTH[h], color, items: list.filter((p) => p.health === h) }));
  } else if (prefs.group === 'status') {
    groups = Object.entries(PROJECT_STATUS).map(([k, v]) => ({ title: v, color: '#2563eb', items: list.filter((p) => p.status === k) }));
  } else {
    groups = [...cats.map((c) => ({ title: c.name, color: c.color, items: list.filter((p) => hasCat(p, c.id)) })),
      { title: 'ללא קטגוריה', color: '#94a3b8', items: list.filter((p) => !catsOf(p).length) }];
  }
  groups = groups.filter((g) => g.items.length);
  const anyFilter = filters.q || filters.status !== 'live' || filters.cat || filters.apv || filters.quick;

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
    <select id="papv"><option value="">כל מצבי האישור</option><option value="no-ple" ${filters.apv === 'no-ple' ? 'selected' : ''}>חסר אישור מליאה (1)</option><option value="no-sup" ${filters.apv === 'no-sup' ? 'selected' : ''}>חסר אישור ממונה (2)</option><option value="both" ${filters.apv === 'both' ? 'selected' : ''}>עברו את שני האישורים</option></select>
  </div>
  <div class="pv-bar">
    <div class="pv-chips">${QUICK.map(([k, l]) => `<button class="pv-chip ${filters.quick === k ? 'on' : ''}" data-quick="${k}">${l}</button>`).join('')}
      ${anyFilter ? `<button class="linkish small" data-action="reset">ניקוי סינון</button>` : ''}</div>
    <div class="pv-ctl">
      <label>${icon('sort', 15)}<select id="psort" title="מיון">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}" ${prefs.sort === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
      <select id="pgroup" title="קיבוץ">${Object.entries(GROUPS).map(([k, v]) => `<option value="${k}" ${prefs.group === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <div class="seg" role="group" aria-label="תצוגה"><button data-view="cards" class="${prefs.view === 'cards' ? 'on' : ''}" title="כרטיסים">${icon('grid', 15)}</button><button data-view="table" class="${prefs.view === 'table' ? 'on' : ''}" title="טבלה">${icon('list', 15)}</button></div>
      <span class="muted">${list.length} פרויקטים</span>
    </div>
  </div>
  ${groups.length ? groups.map((g) => `
    <section class="cat-group">
      ${prefs.group === 'none' ? '' : `<h2 class="cat-title"><span class="cat-dot" style="background:${esc(g.color)}"></span>${esc(g.title)} <span class="muted">(${g.items.length})</span></h2>`}
      ${prefs.view === 'table' ? tableHtml(g.items, sum) : `<div class="proj-grid">${g.items.map((p) => card(p, sum(p))).join('')}</div>`}
    </section>`).join('') : emptyState(rows('projects').length ? 'לא נמצאו פרויקטים שמתאימים לסינון.' : 'עדיין אין פרויקטים.', canManageProjects() && !rows('projects').length ? `<button class="btn btn-primary" data-action="new">${icon('plus')} פרויקט ראשון</button>` : '')}`;

  const qi = el.querySelector('#pq');
  qi.oninput = () => { filters.q = qi.value; const pos = qi.selectionStart; renderProjects(el); const n = el.querySelector('#pq'); n.focus(); n.setSelectionRange(pos, pos); };
  el.querySelector('#pstatus').onchange = (e) => { filters.status = e.target.value; renderProjects(el); };
  el.querySelector('#pcat').onchange = (e) => { filters.cat = e.target.value; renderProjects(el); };
  el.querySelector('#papv').onchange = (e) => { filters.apv = e.target.value; renderProjects(el); };
  el.querySelector('#psort').onchange = (e) => { prefs.sort = e.target.value; savePrefs(); renderProjects(el); };
  el.querySelector('#pgroup').onchange = (e) => { prefs.group = e.target.value; savePrefs(); renderProjects(el); };
  el.onclick = async (e) => {
    const st = e.target.closest('[data-star]');
    if (st) {
      e.preventDefault(); e.stopPropagation();
      const p = rows('projects').find((x) => x.id === st.dataset.star); if (!p) return;
      const on = !p.is_strategic; try { await update('projects', p.id, { is_strategic: on }); toast(on ? '★ סומן כפרויקט אסטרטגי' : 'הסימון כאסטרטגי הוסר'); renderProjects(el); } catch (err) { toastErr(err); }
      return;
    }
    const v = e.target.closest('[data-view]'); if (v) { prefs.view = v.dataset.view; savePrefs(); renderProjects(el); return; }
    const qk = e.target.closest('[data-quick]'); if (qk) { filters.quick = filters.quick === qk.dataset.quick ? '' : qk.dataset.quick; renderProjects(el); return; }
    const a = e.target.closest('[data-action]');
    if (a?.dataset.action === 'new') newProjectForm();
    if (a?.dataset.action === 'reset') { Object.assign(filters, { q: '', status: 'live', cat: '', apv: '', quick: '' }); renderProjects(el); }
    const tr = e.target.closest('tr[data-href]'); if (tr && !e.target.closest('a')) location.hash = tr.dataset.href;
  };
}

function tableHtml(items, sum) {
  return `<div class="tbl-wrap"><table class="tbl proj-tbl"><thead><tr><th>פרויקט</th><th>תב״ר</th><th>מנהל</th><th>סטטוס</th><th>נפתח</th><th>התקדמות</th><th>מאושר</th><th>התקבל</th><th>משימות</th><th>אבן הדרך הבאה</th><th>אישורים</th></tr></thead><tbody>
  ${items.map((p) => { const s = sum(p); const codes = rows('budget_codes').filter((b) => b.project_id === p.id).map((b) => b.code);
    return `<tr data-href="#/project/${p.id}"><td><span class="dot h-${p.health}" title="${HEALTH[p.health]}"></span>${starHtml(p)}<a href="#/project/${p.id}">${esc(p.name)}</a></td>
      <td>${esc(codes.join(', ') || '—')}</td><td>${esc(contactName(p.manager_contact_id) || '—')}</td><td>${PROJECT_STATUS[p.status] || ''}</td>
      <td>${openDate(p) ? fmtDate(openDate(p)) : '—'}</td>
      <td>${s.progress == null ? '—' : `<div class="mini-prog"><i style="width:${s.progress}%"></i></div> ${s.progress}%`}</td>
      <td>${fmtMoneyShort(s.budget.approved)}</td><td>${fmtMoneyShort(s.budget.received)}</td>
      <td>${s.openTasks}${s.lateTasks ? ` <span class="late-txt">(${s.lateTasks} באיחור)</span>` : ''}</td>
      <td>${s.nextMs ? `${esc(s.nextMs.name)} · ${fmtDate(s.nextMs.due_date)}` : '—'}</td><td class="nowrap">${approvalBadges(p)}</td></tr>`; }).join('')}
  </tbody></table></div>`;
}

// כוכב "אסטרטגי": למנהל המערכת – כפתור לסימון/ביטול בלחיצה; לשאר – תגית בלבד
function starHtml(p) {
  if (isAdmin()) return `<button type="button" class="star-tgl ${p.is_strategic ? 'on' : ''}" data-star="${p.id}" title="${p.is_strategic ? 'פרויקט אסטרטגי – לחיצה מסירה את הסימון' : 'סימון כפרויקט אסטרטגי'}" aria-pressed="${p.is_strategic ? 'true' : 'false'}">${p.is_strategic ? '★' : '☆'}</button>`;
  return p.is_strategic ? '<span class="strat-star" title="פרויקט אסטרטגי">★</span> ' : '';
}

function card(p, s = projectSummary(p)) {
  const codes = rows('budget_codes').filter((b) => b.project_id === p.id).map((b) => b.code);
  return `<a class="proj-card h-border-${p.health}" href="#/project/${p.id}">
    <div class="pc-top"><b>${starHtml(p)}${esc(p.name)}</b><span class="pill ${p.status === 'active' ? 'st-blue' : 'st-gray'}">${PROJECT_STATUS[p.status]}</span></div>
    ${catsOf(p).length > 1 ? `<div class="pc-cats">${catsOf(p).map((c) => `<span class="cat-tag" style="--c:${esc(c.color)}">${esc(c.name)}</span>`).join('')}</div>` : ''}
    <div class="pc-meta">${esc(contactName(p.manager_contact_id) || 'ללא מנהל')}${codes.length ? ` · תב״ר ${esc(codes.join(', '))}` : ''}${openDate(p) ? ` · נפתח ${fmtDate(openDate(p))}` : ''}</div>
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
      { name: 'manager_contact_id', label: 'מנהל הפרויקט', type: 'select', options: opts(sortedContacts()), help: 'לא ברשימה? רק מנהל המערכת מוסיף אנשי קשר (הגדרות ← אנשי קשר ואחראים)' },
      { name: 'open_date', label: 'תאריך פתיחה', type: 'date', value: todayISO() },
      { name: 'budget_code', label: 'מספר תב״ר / סעיף תקציבי', placeholder: 'אפשר להוסיף עוד אחר כך' },
      { name: 'description', label: 'תיאור', type: 'textarea', full: true },
    ],
    submitLabel: 'יצירת פרויקט',
    onSubmit: async (v) => {
      const manager = v.manager_contact_id;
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
