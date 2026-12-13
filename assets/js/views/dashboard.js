// דשבורד: תמונת מצב כללית
import { rows, get } from '../api.js';
import { esc, fmtMoney, fmtMoneyShort, fmtDate, pct, authExpiry, isTaskOverdue, isMilestoneOverdue, HEALTH, PROJECT_STATUS, daysFromToday } from '../util.js';
import { budgetTotals, projectSummary, contactName, sortedCategories, openTasksByResponsible } from '../model.js';
import { icon, emptyState } from '../ui.js';

export function renderDashboard(el) {
  const projects = rows('projects');
  const live = projects.filter((p) => !['done', 'cancelled'].includes(p.status));
  const bt = budgetTotals(rows('authorizations'));
  const openTasks = rows('tasks').filter((t) => t.status !== 'done');
  const lateTasks = openTasks.filter(isTaskOverdue);
  const lateMs = rows('milestones').filter(isMilestoneOverdue);
  const expiring = rows('authorizations').map((a) => ({ a, x: authExpiry(a) })).filter((r) => r.x)
    .sort((r1, r2) => String(r1.a.expiry_date).localeCompare(String(r2.a.expiry_date)));
  const health = { green: 0, yellow: 0, red: 0 };
  live.forEach((p) => { health[p.health] = (health[p.health] || 0) + 1; });

  if (!projects.length) {
    el.innerHTML = `<div class="page-head"><h1>דשבורד</h1></div>${emptyState('עדיין אין פרויקטים במערכת. התחילו בהוספת קטגוריות ופרויקטים.', '<a class="btn btn-primary" href="#/projects">למסך הפרויקטים</a>')}`;
    return;
  }

  const cats = sortedCategories();
  const catRows = [...cats.map((c) => ({ name: c.name, color: c.color, n: live.filter((p) => p.category_id === c.id).length })),
    { name: 'ללא קטגוריה', color: '#94a3b8', n: live.filter((p) => !p.category_id || !get('categories', p.category_id)).length }].filter((r) => r.n);
  const maxCat = Math.max(1, ...catRows.map((r) => r.n));

  const byResp = openTasksByResponsible().slice(0, 8);
  const maxResp = Math.max(1, ...byResp.map((g) => g.tasks.length));

  el.innerHTML = `
  <div class="page-head"><h1>דשבורד</h1><span class="muted">מתעדכן אוטומטית</span></div>
  <div class="kpis">
    ${kpi('פרויקטים פעילים', live.length, `${projects.length} בסך הכול`)}
    ${kpi('הרשאות מאושרות', fmtMoneyShort(bt.approved), `${fmtMoneyShort(bt.pending)} ממתינות לאישור`)}
    ${kpi('דווח', fmtMoneyShort(bt.reported), `${pct(bt.reported, bt.approved)}% מהמאושר`)}
    ${kpi('התקבל', fmtMoneyShort(bt.received), `${pct(bt.received, bt.approved)}% מהמאושר`)}
    ${kpi('משימות פתוחות', openTasks.length, `${lateTasks.length} באיחור`, lateTasks.length ? 'warn' : '')}
    ${kpi('אבני דרך באיחור', lateMs.length, '', lateMs.length ? 'warn' : '')}
  </div>

  <div class="card">
    <h2>ביצוע תקציבי</h2>
    <div class="budget-bar big">
      <div class="bb-seg bb-received" style="width:${pct(bt.received, bt.approved)}%"></div>
      <div class="bb-seg bb-reported" style="width:${Math.max(0, pct(bt.reported, bt.approved) - pct(bt.received, bt.approved))}%"></div>
    </div>
    <div class="bb-legend"><span><i class="bb-received"></i>התקבל ${fmtMoney(bt.received)}</span><span><i class="bb-reported"></i>דווח ${fmtMoney(bt.reported)}</span><span><i class="bb-rest"></i>מאושר ${fmtMoney(bt.approved)}</span></div>
  </div>

  <div class="grid-2">
    <div class="card">
      <h2>${icon('alert')} הרשאות שפג תוקפן או עומד לפוג</h2>
      ${expiring.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>פרויקט</th><th>מקור</th><th>סכום</th><th>תוקף</th><th></th></tr></thead><tbody>
      ${expiring.slice(0, 10).map(({ a, x }) => `<tr><td><a href="#/project/${a.project_id}/budget">${esc(get('projects', a.project_id)?.name)}</a></td><td>${esc(a.source)}</td><td>${fmtMoney(a.amount)}</td><td>${fmtDate(a.expiry_date)}</td><td><span class="pill ${x.level === 'red' ? 'st-red' : 'st-yellow'}">${esc(x.label)}</span></td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted">אין הרשאות שפג תוקפן או שיפוג ב-90 הימים הקרובים.</p>'}
    </div>
    <div class="card">
      <h2>מצב הפרויקטים הפעילים</h2>
      <div class="health-row">
        ${['green', 'yellow', 'red'].map((h) => `<div class="health-box h-${h}"><b>${health[h] || 0}</b><span>${HEALTH[h]}</span></div>`).join('')}
      </div>
      <h3 class="sub">לפי קטגוריה</h3>
      ${catRows.map((r) => `<div class="hbar"><span class="hbar-l">${esc(r.name)}</span><span class="hbar-t"><i style="width:${(r.n / maxCat) * 100}%;background:${esc(r.color)}"></i></span><b>${r.n}</b></div>`).join('') || '<p class="muted">—</p>'}
    </div>
  </div>

  <div class="grid-2">
    <div class="card">
      <h2>משימות באיחור</h2>
      ${lateTasks.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>משימה</th><th>פרויקט</th><th>אחראי</th><th>יעד</th></tr></thead><tbody>
      ${lateTasks.sort((a, b) => a.due_date.localeCompare(b.due_date)).slice(0, 12).map((t) => `<tr><td>${esc(t.title)}</td><td><a href="#/project/${t.project_id}/tasks">${esc(get('projects', t.project_id)?.name)}</a></td><td>${esc(contactName(t.responsible_contact_id) || '—')}</td><td class="late-txt">${fmtDate(t.due_date)} (${-daysFromToday(t.due_date)} ימים)</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted">אין משימות באיחור.</p>'}
    </div>
    <div class="card">
      <h2>עומס משימות פתוחות לפי אחראי</h2>
      ${byResp.map((g) => `<div class="hbar"><span class="hbar-l">${esc(g.name)}</span><span class="hbar-t"><i style="width:${(g.tasks.length / maxResp) * 100}%"></i></span><b>${g.tasks.length}</b></div>`).join('') || '<p class="muted">אין משימות פתוחות.</p>'}
      <a class="link-more" href="#/tasks">לכל המשימות ←</a>
    </div>
  </div>

  <div class="card">
    <h2>כל הפרויקטים הפעילים</h2>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>פרויקט</th><th>קטגוריה</th><th>מנהל</th><th>סטטוס</th><th>התקדמות</th><th>מאושר</th><th>התקבל</th><th>משימות פתוחות</th><th>אבן הדרך הבאה</th></tr></thead><tbody>
    ${live.sort((a, b) => ({ red: 0, yellow: 1, green: 2 }[a.health] - { red: 0, yellow: 1, green: 2 }[b.health]) || a.name.localeCompare(b.name, 'he')).map((p) => {
      const s = projectSummary(p);
      const c = get('categories', p.category_id);
      return `<tr><td><span class="dot h-${p.health}" title="${HEALTH[p.health]}"></span><a href="#/project/${p.id}">${esc(p.name)}</a></td>
        <td>${c ? `<span class="cat-tag" style="--c:${esc(c.color)}">${esc(c.name)}</span>` : '—'}</td>
        <td>${esc(contactName(p.manager_contact_id) || '—')}</td><td>${PROJECT_STATUS[p.status]}</td>
        <td>${s.progress == null ? '—' : `<div class="mini-prog"><i style="width:${s.progress}%"></i></div> ${s.progress}%`}</td>
        <td>${fmtMoneyShort(s.budget.approved)}</td><td>${fmtMoneyShort(s.budget.received)}</td>
        <td>${s.openTasks}${s.lateTasks ? ` <span class="late-txt">(${s.lateTasks} באיחור)</span>` : ''}</td>
        <td>${s.nextMs ? `${esc(s.nextMs.name)} · ${fmtDate(s.nextMs.due_date)}` : '—'}</td></tr>`;
    }).join('')}
    </tbody></table></div>
  </div>`;
}

const kpi = (label, value, sub = '', cls = '') => `<div class="kpi ${cls}"><span class="kpi-l">${esc(label)}</span><b class="kpi-v">${esc(value)}</b>${sub ? `<span class="kpi-s">${esc(sub)}</span>` : ''}</div>`;
