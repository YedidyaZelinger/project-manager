// מסך פרויקט בודד
import { rows, get, remove, update, isAdmin, canEditAll, canEditProject, canMeet, canManageProjects } from '../api.js';
import { esc, fmtDate, HEALTH } from '../util.js';
import { projectSummary, catNames } from '../model.js';
import { icon, confirmBox, toast, toastErr, emptyState } from '../ui.js';
import { detailsSection, budgetSection, nhsSection, milestonesSection, tasksSection, handleSectionAction } from './sections.js';

const TABS = [
  { key: 'details', label: 'פרטים' },
  { key: 'budget', label: 'הרשאות תקציביות' },
  { key: 'gantt', label: 'אבני דרך וגאנט' },
  { key: 'tasks', label: 'משימות' },
  { key: 'history', label: 'סיכומי ישיבות' },
];
let showDone = false;

export function renderProject(el, [id, tab = 'details']) {
  const p = get('projects', id);
  if (!p) { el.innerHTML = emptyState('הפרויקט לא נמצא או נמחק.', '<a class="btn" href="#/projects">חזרה לרשימה</a>'); return; }
  const s = projectSummary(p);
  const cat = catNames(p);
  const ed = canEditProject(p);
  let content = '';
  if (tab === 'details') content = detailsSection(p);
  else if (tab === 'budget') content = budgetSection(p) + nhsSection(p);
  else if (tab === 'gantt') content = milestonesSection(p);
  else if (tab === 'tasks') content = `<label class="chk toggle-done"><input type="checkbox" id="showDone" ${showDone ? 'checked' : ''}> הצגת משימות שבוצעו</label>` + tasksSection(p, { openOnly: !showDone });
  else if (tab === 'history') content = historySection(p);

  el.innerHTML = `
  <div class="crumbs"><a href="#/projects">פרויקטים</a> / ${cat ? esc(cat) : 'ללא קטגוריה'}</div>
  <div class="page-head proj-head">
    <h1 class="${p.name.length > 120 ? 'name-xl' : p.name.length > 60 ? 'name-l' : ''}"><span class="dot h-${p.health}" title="${HEALTH[p.health]}"></span>${esc(p.name)}</h1>
    <div class="head-actions">
      ${isAdmin() ? `<button class="btn strat-btn ${p.is_strategic ? 'on' : ''}" data-act="strategic" title="${p.is_strategic ? 'לחיצה מסירה את הסימון' : 'סימון הפרויקט כאסטרטגי (רק מנהל המערכת)'}">${p.is_strategic ? '★ פרויקט אסטרטגי' : '☆ סימון כאסטרטגי'}</button>` : p.is_strategic ? '<span class="pill st-strat">★ פרויקט אסטרטגי</span>' : ''}
      ${!ed ? '<span class="pill st-gray">צפייה בלבד</span>' : ''}
      ${canManageProjects() ? `<button class="btn btn-ghost-danger" data-act="del-project">${icon('trash', 16)} מחיקת פרויקט</button>` : ''}
    </div>
  </div>
  <div class="proj-kpis">
    <span>התקדמות: <b>${s.progress == null ? '—' : s.progress + '%'}</b></span>
    <span>משימות פתוחות: <b>${s.openTasks}</b>${s.lateTasks ? ` <em class="late-txt">(${s.lateTasks} באיחור)</em>` : ''}</span>
    <span>אבני דרך: <b>${s.milestones}</b>${s.lateMilestones ? ` <em class="late-txt">(${s.lateMilestones} באיחור)</em>` : ''}</span>
    ${s.expiring ? `<span class="warn-txt">${icon('alert', 14)} ${s.expiring} הרשאות שפג או עומד לפוג תוקפן</span>` : ''}
  </div>
  <nav class="tabs">${TABS.map((t) => `<a href="#/project/${p.id}/${t.key}" class="${t.key === tab ? 'on' : ''}">${t.label}</a>`).join('')}</nav>
  <div class="card tab-body">${content}</div>`;

  const sd = el.querySelector('#showDone');
  if (sd) sd.onchange = () => { showDone = sd.checked; renderProject(el, [id, tab]); };
  el.onclick = async (e) => {
    if (e.target.closest('[data-act="strategic"]')) {
      const on = !p.is_strategic; try { await update('projects', p.id, { is_strategic: on }); toast(on ? '★ הפרויקט סומן כאסטרטגי' : 'הסימון כאסטרטגי הוסר'); renderProject(el, [id, tab]); } catch (err) { toastErr(err); }
      return;
    }
    if (e.target.closest('[data-act="del-project"]')) {
      if (await confirmBox(`למחוק את הפרויקט "${p.name}" כולל כל ההרשאות, אבני הדרך והמשימות שלו? לא ניתן לבטל פעולה זו.`, { okLabel: 'מחיקה' })) {
        try { await remove('projects', p.id); toast('הפרויקט נמחק'); location.hash = '#/projects'; } catch (err) { toastErr(err); }
      }
      return;
    }
    await handleSectionAction(e, p);
  };
}

function historySection(p) {
  const notes = rows('meeting_notes').filter((n) => n.project_id === p.id && (n.notes || n.decisions))
    .map((n) => ({ n, m: get('meetings', n.meeting_id) })).filter((x) => x.m)
    .sort((a, b) => String(b.m.meeting_date).localeCompare(String(a.m.meeting_date)));
  if (!notes.length) return '<p class="muted">עדיין לא נרשמו סיכומים לפרויקט זה בישיבות סטטוס.</p>';
  return notes.map(({ n, m }) => `<div class="hist-item">
    <div class="hist-head">${canMeet() ? `<a href="#/meeting/${m.id}"><b>${esc(m.subject)}</b></a>` : `<b>${esc(m.subject)}</b>`} · ${fmtDate(m.meeting_date)}</div>
    ${n.notes ? `<div><span class="muted">דיון:</span> ${esc(n.notes).replace(/\n/g, '<br>')}</div>` : ''}
    ${n.decisions ? `<div><span class="muted">החלטות:</span> ${esc(n.decisions).replace(/\n/g, '<br>')}</div>` : ''}
  </div>`).join('');
}
