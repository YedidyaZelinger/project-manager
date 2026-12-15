// הדף שלי: המשימות הפתוחות של המשתמש המחובר, הפרויקטים שבאחריותו והישיבות הקרובות
import { rows, get, store, canEditProject, update, isAdmin, canMeet } from '../api.js';
import { esc, fmtDate, todayISO, TASK_STATUS, HEALTH, isTaskOverdue, daysFromToday } from '../util.js';
import { icon, inlineInput as ii, mapOpts, toast, toastErr } from '../ui.js';
import { taskForm } from './sections.js';
import { helpCards } from './help.js';

const myContactIds = () => rows('contacts').filter((c) => c.user_id === store.userId).map((c) => c.id);
// משימה שלי – מותר לי לעדכן אותה גם בלי הרשאת עריכה לפרויקט
export const canEditTask = (t) => canEditProject(get('projects', t.project_id)) || myContactIds().includes(t.responsible_contact_id);

const HE_DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

export function renderMy(el) {
  const me = store.me || {};
  const mine = myContactIds();
  const first = String(me.full_name || '').split(' ')[0];
  const now = new Date();
  const greet = now.getHours() < 12 ? 'בוקר טוב' : now.getHours() < 17 ? 'צהריים טובים' : 'ערב טוב';

  if (!mine.length) {
    el.innerHTML = `<div class="my-head"><h1>${greet}${first ? ', ' + esc(first) : ''}</h1><div class="muted">יום ${HE_DAYS[now.getDay()]}, ${fmtDate(todayISO())}</div></div>
      <div class="card"><p>${icon('alert', 16)} המשתמש שלך עדיין לא מקושר לאיש קשר ברשימת אנשי הקשר, ולכן אין משימות שמשויכות אליך.</p>
      <p class="muted">${isAdmin() ? 'אפשר לקשר בהגדרות ← אנשי קשר ואחראים: בעריכת איש הקשר בוחרים את המשתמש.' : 'מנהל המערכת יכול לקשר אותך בהגדרות ← אנשי קשר ואחראים.'}</p>
      <a class="btn" href="#/dashboard">לדשבורד</a></div><div class="my-help-row">${helpCards()}</div>`;
    return;
  }

  const open = rows('tasks').filter((t) => mine.includes(t.responsible_contact_id) && t.status !== 'done');
  const d = (t) => (t.due_date ? daysFromToday(t.due_date) : null);
  const late = open.filter((t) => isTaskOverdue(t));
  const week = open.filter((t) => !isTaskOverdue(t) && d(t) !== null && d(t) <= 7);
  const later = open.filter((t) => d(t) !== null && d(t) > 7);
  const nodate = open.filter((t) => !t.due_date);
  const inProg = open.filter((t) => t.status === 'in_progress').length;
  const doneRecent = rows('tasks').filter((t) => mine.includes(t.responsible_contact_id) && t.status === 'done' && t.completed_at && (Date.now() - new Date(t.completed_at)) < 7 * 864e5).length;

  const myProjects = rows('projects').filter((p) => !['done', 'cancelled'].includes(p.status) && (mine.includes(p.manager_contact_id) || (p.team_ids || []).some((id) => mine.includes(id))))
    .sort((a, b) => (mine.includes(b.manager_contact_id) ? 1 : 0) - (mine.includes(a.manager_contact_id) ? 1 : 0) || a.name.localeCompare(b.name, 'he'));
  const meetings = canMeet() ? rows('meetings').filter((m) => m.meeting_date >= todayISO() && (m.participant_ids || []).some((id) => mine.includes(id))).sort((a, b) => String(a.meeting_date).localeCompare(String(b.meeting_date))).slice(0, 5) : [];
  const pendingJoins = isAdmin() ? rows('profiles').filter((u) => u.pending).length : 0;

  const group = (title, list, cls) => (list.length ? `<section class="card my-group ${cls}"><h2>${title} <span class="muted">(${list.length})</span></h2>
    <div class="my-tasks">${list.sort((a, b) => String(a.due_date || '9999').localeCompare(String(b.due_date || '9999'))).map(taskRow).join('')}</div></section>` : '');

  el.innerHTML = `<div class="my">
    <div class="my-head"><div><h1>${greet}${first ? ', ' + esc(first) : ''}</h1><div class="muted">יום ${HE_DAYS[now.getDay()]}, ${fmtDate(todayISO())}</div></div>
      <button class="btn btn-primary" data-act="my-new">${icon('plus', 16)} משימה חדשה</button></div>
    <div class="my-stats">
      <div><b>${open.length}</b><span>משימות פתוחות</span></div>
      <div class="${late.length ? 'bad' : ''}"><b>${late.length}</b><span>באיחור</span></div>
      <div class="${week.length ? 'warn' : ''}"><b>${week.length}</b><span>לשבוע הקרוב</span></div>
      <div><b>${inProg}</b><span>בביצוע</span></div>
      <div class="ok"><b>${doneRecent}</b><span>בוצעו ב-7 ימים</span></div>
    </div>
    ${pendingJoins ? `<a class="card my-alert" href="#/settings/users">${icon('users', 16)} ${pendingJoins} בקשות הצטרפות ממתינות לאישורך</a>` : ''}
    <div class="my-cols">
      <div class="my-main">
        ${open.length ? group(`${icon('alert', 16)} באיחור`, late, 'late') + group('לשבוע הקרוב', week, 'week') + group('בהמשך', later, '') + group('ללא תאריך יעד', nodate, 'nodate')
          : `<div class="card my-empty">${icon('check', 28)}<b>אין לך משימות פתוחות</b><span class="muted">כל הכבוד!</span></div>`}
      </div>
      <aside class="my-side">
        <section class="card"><h2>הפרויקטים שלי <span class="muted">(${myProjects.length})</span></h2>
          ${myProjects.length ? `<ul class="my-projects">${myProjects.map((p) => {
            const n = rows('tasks').filter((t) => t.project_id === p.id && t.status !== 'done').length;
            const nl = rows('tasks').filter((t) => t.project_id === p.id && isTaskOverdue(t)).length;
            return `<li><a href="#/project/${p.id}"><span class="dot h-${p.health}" title="${esc(HEALTH[p.health] || '')}"></span>${esc(p.name)}</a>
              <span class="muted small">${mine.includes(p.manager_contact_id) ? 'מנהל/ת' : 'צוות'} · ${n} משימות${nl ? ` · <span class="late-txt">${nl} באיחור</span>` : ''}</span></li>`;
          }).join('')}</ul>` : '<p class="muted">אין פרויקטים פעילים בניהולך או שאתה בצוות שלהם.</p>'}
        </section>
        ${meetings.length ? `<section class="card"><h2>ישיבות קרובות</h2><ul class="my-projects">${meetings.map((m) => `<li><a href="#/meeting/${m.id}">${esc(m.subject)}</a><span class="muted small">${fmtDate(m.meeting_date)}${m.start_time ? ' · ' + String(m.start_time).slice(0, 5) : ''}</span></li>`).join('')}</ul></section>` : ''}
        <a class="btn btn-block" href="#/tasks">${icon('tasks', 16)} כל המשימות בארגון</a>
        ${helpCards()}
      </aside>
    </div>
  </div>`;

  el.onclick = async (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'my-new') taskForm(null, { responsible_contact_id: mine[0] });
    if (a.dataset.act === 'my-done') {
      try { await update('tasks', a.dataset.id, { status: 'done' }); toast('המשימה סומנה כבוצעה'); } catch (err) { toastErr(err); }
    }
  };
}

function taskRow(t) {
  const p = get('projects', t.project_id);
  const ms = t.milestone_id ? get('milestones', t.milestone_id) : null;
  const ed = canEditTask(t);
  const dd = t.due_date ? daysFromToday(t.due_date) : null;
  return `<div class="my-task ${isTaskOverdue(t) ? 'late' : ''}">
    ${ed ? `<button class="my-check" data-act="my-done" data-id="${t.id}" title="סימון כבוצעה">${icon('check', 14)}</button>` : '<span class="my-check off"></span>'}
    <div class="my-body">
      <div class="my-title">${ii('tasks', t, 'title', { editable: ed })}</div>
      <div class="my-meta"><a href="#/project/${t.project_id}/tasks">${esc(p?.name || '')}</a>${ms ? ` · ${esc(ms.name)}` : ''}
        ${dd !== null ? ` · <span class="${dd < 0 ? 'late-txt' : dd <= 7 ? 'soon-txt' : ''}">${dd < 0 ? `באיחור של ${-dd} ימים` : dd === 0 ? 'היום' : dd === 1 ? 'מחר' : `בעוד ${dd} ימים`}</span>` : ''}</div>
      ${t.notes ? `<div class="my-notes muted small">${esc(t.notes)}</div>` : ''}
    </div>
    <div class="my-ctl">${ii('tasks', t, 'due_date', { kind: 'date', editable: ed })}${ii('tasks', t, 'status', { options: mapOpts(TASK_STATUS), kind: 'enum', editable: ed, cls: 'st-sel st-' + t.status })}</div>
  </div>`;
}
