// מצב ניהול ישיבה: שני שקפים לכל פרויקט, עריכה בזמן אמת
import { rows, get, insert, update, canEditAll, canEditProject } from '../api.js';
import { esc, fmtDate, fmtTime, HEALTH } from '../util.js';
import { contactName, categoryOf, projMilestones, projectSummary, openTasksByResponsible } from '../model.js';
import { icon, inlineInput as ii, confirmBox, toast, toastErr, emptyState } from '../ui.js';
import { detailsSection, budgetSection, milestonesSection, tasksSection, handleSectionAction } from './sections.js';
import { downloadProtocol } from './meetings.js';
import { isTaskOverdue } from '../util.js';

const pos = {};
const ensured = new Set();
let keyHandler = null;

export function renderMeetingRun(el, [id]) {
  const m = get('meetings', id);
  if (!m) { el.innerHTML = emptyState('הישיבה לא נמצאה.'); return; }
  document.body.classList.add('presenting');
  const projects = m.project_ids.map((pid) => get('projects', pid)).filter(Boolean);
  const live = m.status !== 'closed';
  const canNotes = canEditAll() && live;
  ensureNotes(m, projects, canNotes);

  const slides = [{ kind: 'cover', title: 'פתיחה' }];
  projects.forEach((p) => {
    slides.push({ kind: 'info', p, title: `${p.name} – פרטים ותקציב` });
    slides.push({ kind: 'plan', p, title: `${p.name} – גאנט ומשימות` });
  });
  slides.push({ kind: 'summary', title: 'סיכום ומשימות לפי אחראי' });
  let i = Math.min(pos[id] ?? 0, slides.length - 1);
  const s = slides[i];

  let body = '';
  if (s.kind === 'cover') {
    body = `<div class="slide-cover">
      <h1>${esc(m.subject)}</h1>
      <p class="big">${fmtDate(m.meeting_date)}${m.start_time ? ` · ${fmtTime(m.start_time)}–${fmtTime(m.end_time)}` : ''}${m.location ? ` · ${esc(m.location)}` : ''}</p>
      <div class="grid-2">
        <div class="card"><h2>משתתפים</h2><ul class="plain">${m.participant_ids.map((c) => get('contacts', c)).filter(Boolean).map((c) => `<li>${esc(c.name)}</li>`).join('') || '<li class="muted">—</li>'}</ul></div>
        <div class="card"><h2>סדר היום</h2><ol class="agenda-list">${projects.map((p, k) => `<li><a href="#" data-goto="${1 + k * 2}">${esc(p.name)}</a> <span class="dot h-${p.health}"></span></li>`).join('')}</ol></div>
      </div>
      <div class="card"><h2>הערות כלליות לישיבה</h2>${ii('meetings', m, 'general_notes', { kind: 'textarea', editable: canNotes, rows: 3, placeholder: 'הערות שאינן קשורות לפרויקט מסוים' })}</div>
    </div>`;
  } else if (s.kind === 'info') {
    const p = s.p; const cat = categoryOf(p);
    body = `${projHeader(p, cat, 1)}
      <div class="slide-cols info">
        <div class="card"><h2>פרטי הפרויקט</h2>${detailsSection(p)}</div>
        <div class="card"><h2>הרשאות תקציביות</h2>${budgetSection(p, { compact: true })}</div>
      </div>`;
  } else if (s.kind === 'plan') {
    const p = s.p; const cat = categoryOf(p);
    const n = rows('meeting_notes').find((x) => x.meeting_id === m.id && x.project_id === p.id);
    const ms = projMilestones(p.id);
    const ed = canEditProject(p);
    body = `${projHeader(p, cat, 2)}
      <div class="slide-cols">
        <div class="card"><h2>גאנט</h2>${milestonesSection(p, { showTable: false })}
          ${ms.length ? `<table class="tbl tbl-edit ms-mini"><thead><tr><th>אבן דרך</th><th>יעד</th><th>%</th></tr></thead><tbody>${ms.map((x) => `<tr><td>${esc(x.name)}</td><td>${ii('milestones', x, 'due_date', { kind: 'date', editable: ed })}</td><td>${ii('milestones', x, 'progress', { kind: 'progress', editable: ed, cls: 'num-sm' })}</td></tr>`).join('')}</tbody></table>` : ''}
          ${ed ? `<button class="btn btn-sm" data-act="add-ms">${icon('plus', 14)} אבן דרך</button>` : ''}
        </div>
        <div>
          <div class="card"><h2>משימות פתוחות</h2>${tasksSection(p, { openOnly: true, hideMilestone: true })}</div>
          <div class="card notes-card"><h2>סיכום הדיון</h2>
            ${n ? `<label>עיקרי הדיון</label>${ii('meeting_notes', n, 'notes', { kind: 'textarea', editable: canNotes, rows: 3 })}
            <label>החלטות</label>${ii('meeting_notes', n, 'decisions', { kind: 'textarea', editable: canNotes, rows: 3 })}` : '<p class="muted">טוען…</p>'}
          </div>
        </div>
      </div>`;
  } else {
    const groups = openTasksByResponsible(m.project_ids);
    body = `<div class="slide-head"><h1>סיכום: משימות פתוחות לפי גורם אחראי</h1><span class="muted">בפרויקטים שנדונו. בפרוטוקול יופיעו המשימות של כל אחראי מכלל הפרויקטים.</span></div>
      <div class="sum-grid">${groups.map((g) => `<div class="card"><h2>${esc(g.name)} <span class="muted">(${g.tasks.length})</span></h2><ul class="plain task-mini">${g.tasks.map((t) => `<li class="${isTaskOverdue(t) ? 'late-txt' : ''}">${esc(t.title)} <span class="muted">· ${esc(get('projects', t.project_id)?.name || '')}${t.due_date ? ' · ' + fmtDate(t.due_date) : ''}</span></li>`).join('')}</ul></div>`).join('') || '<p class="muted">אין משימות פתוחות.</p>'}</div>
      ${canEditAll() && live ? `<div class="end-box"><button class="btn btn-primary btn-lg" data-act="end">${icon('check')} סיום הישיבה והפקת פרוטוקול</button></div>` : ''}
      ${!live ? `<div class="end-box"><button class="btn btn-primary" data-act="protocol">${icon('download')} הורדת הפרוטוקול</button></div>` : ''}`;
  }

  el.innerHTML = `<div class="run">
    <div class="run-bar">
      <a class="btn btn-sm" href="#/meeting/${m.id}">${icon('close', 14)} יציאה</a>
      <b class="run-title">${esc(m.subject)}</b>
      <select id="slideSel" class="slide-sel">${slides.map((x, k) => `<option value="${k}" ${k === i ? 'selected' : ''}>${k + 1}. ${esc(x.title)}</option>`).join('')}</select>
      <span class="run-nav">
        <button class="icon-btn" data-nav="-1" title="הקודם" ${i === 0 ? 'disabled' : ''}>${icon('right')}</button>
        <span>${i + 1} / ${slides.length}</span>
        <button class="icon-btn" data-nav="1" title="הבא" ${i === slides.length - 1 ? 'disabled' : ''}>${icon('left')}</button>
      </span>
      <button class="icon-btn" data-act="fullscreen" title="מסך מלא">${icon('full')}</button>
      ${live ? '<span class="live-dot" title="שינויים נשמרים ומתעדכנים אצל כולם">שידור חי</span>' : '<span class="pill st-gray">ישיבה שהסתיימה</span>'}
    </div>
    <div class="slide">${body}</div>
  </div>`;

  const go = (k) => { pos[id] = Math.max(0, Math.min(slides.length - 1, k)); renderMeetingRun(el, [id]); el.querySelector('.slide').scrollTop = 0; window.scrollTo(0, 0); };
  el.querySelector('#slideSel').onchange = (e) => go(Number(e.target.value));
  el.onclick = async (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) { go(i + Number(nav.dataset.nav)); return; }
    const g = e.target.closest('[data-goto]');
    if (g) { e.preventDefault(); go(Number(g.dataset.goto)); return; }
    const a = e.target.closest('[data-act]');
    if (a?.dataset.act === 'fullscreen') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); return; }
    if (a?.dataset.act === 'end') {
      if (!(await confirmBox('לסיים את הישיבה ולהפיק פרוטוקול?', { okLabel: 'סיום והפקה', danger: false }))) return;
      try {
        await update('meetings', m.id, { status: 'closed', closed_at: new Date().toISOString() });
        await downloadProtocol(get('meetings', m.id));
        toast('הישיבה הסתיימה והפרוטוקול הורד');
        location.hash = `#/meeting/${m.id}`;
      } catch (err) { toastErr(err); }
      return;
    }
    if (a?.dataset.act === 'protocol') { try { await downloadProtocol(m); } catch (err) { toastErr(err); } return; }
    if (s.p) await handleSectionAction(e, s.p);
  };
  if (keyHandler) document.removeEventListener('keydown', keyHandler);
  keyHandler = (e) => {
    if (!location.hash.startsWith(`#/meeting/${id}/run`)) { document.removeEventListener('keydown', keyHandler); keyHandler = null; return; }
    if (e.target.closest('input,textarea,select') || document.querySelector('.modal-back')) return;
    if (['ArrowLeft', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); go(i + 1); }
    if (['ArrowRight', 'PageUp'].includes(e.key)) { e.preventDefault(); go(i - 1); }
  };
  document.addEventListener('keydown', keyHandler);
}

function projHeader(p, cat, part) {
  const s = projectSummary(p);
  return `<div class="slide-head">
    <h1><span class="dot h-${p.health}"></span>${esc(p.name)} <span class="part">(${part}/2)</span></h1>
    <span class="muted">${cat ? esc(cat.name) + ' · ' : ''}${esc(contactName(p.manager_contact_id) || 'ללא מנהל')} · ${HEALTH[p.health]} · התקדמות ${s.progress == null ? '—' : s.progress + '%'} · ${s.openTasks} משימות פתוחות</span>
  </div>`;
}

async function ensureNotes(m, projects, can) {
  if (!can) return;
  for (const p of projects) {
    const key = m.id + p.id;
    if (ensured.has(key) || rows('meeting_notes').some((x) => x.meeting_id === m.id && x.project_id === p.id)) continue;
    ensured.add(key);
    try { await insert('meeting_notes', { meeting_id: m.id, project_id: p.id, notes: '', decisions: '' }); } catch { /* נוצר כבר ע"י משתמש אחר */ }
  }
}

export function leaveRun() { document.body.classList.remove('presenting'); }
