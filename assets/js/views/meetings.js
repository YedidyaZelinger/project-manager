// ישיבות סטטוס: רשימה, הגדרה, מצע לדיון ופרוטוקול
import { rows, get, insert, update, remove, canEditAll } from '../api.js';
import { esc, fmtDate, fmtTime, fmtMoney, PROJECT_STATUS, HEALTH, TASK_STATUS, isTaskOverdue, todayISO, isMilestoneOverdue } from '../util.js';
import { projLabel, projectSummary, contactName, sortedContacts, sortedProjects, openTasksByResponsible, catNames, sortedCategories, projectPeople, coreContacts } from '../model.js';
import { icon, formModal, confirmBox, toast, toastErr, emptyState, downloadBlob } from '../ui.js';
import { buildAgenda, buildProtocol, loadDocx } from '../docs.js';
import { inviteParagraphs, SIGNATURE } from '../texts.js';

const STATUS = { planned: 'מתוכננת', in_progress: 'מתקיימת עכשיו', closed: 'הסתיימה' };

export function renderMeetings(el) {
  const list = [...rows('meetings')].sort((a, b) => String(b.meeting_date).localeCompare(String(a.meeting_date)) || String(b.start_time || '').localeCompare(String(a.start_time || '')));
  const upcoming = list.filter((m) => m.status !== 'closed');
  const past = list.filter((m) => m.status === 'closed');
  const item = (m) => `<a class="meet-item" href="#/meeting/${m.id}">
    <div><b>${esc(m.subject)}</b><div class="muted">${fmtDate(m.meeting_date)}${m.start_time ? ` · ${fmtTime(m.start_time)}–${fmtTime(m.end_time)}` : ''}${m.location ? ` · ${esc(m.location)}` : ''}</div></div>
    <div class="meet-meta"><span>${m.project_ids.length} פרויקטים${(m.agenda || []).some((x) => x.type === 'break') ? ' · כולל הפסקות' : ''}</span><span class="pill ${m.status === 'in_progress' ? 'st-orange' : m.status === 'closed' ? 'st-gray' : 'st-blue'}">${STATUS[m.status]}</span></div></a>`;
  el.innerHTML = `<div class="page-head"><h1>ישיבות סטטוס</h1>
    <div class="head-actions">${canEditAll() ? `<button class="btn btn-primary" data-act="new">${icon('plus')} ישיבה חדשה</button>` : ''}</div></div>
    <div class="card"><h2>ישיבות קרובות</h2>${upcoming.length ? upcoming.map(item).join('') : '<p class="muted">אין ישיבות מתוכננות.</p>'}</div>
    <div class="card"><h2>ישיבות שהתקיימו</h2>${past.length ? past.map(item).join('') : '<p class="muted">עדיין אין.</p>'}</div>`;
  el.onclick = (e) => { if (e.target.closest('[data-act="new"]')) meetingForm(); };
}

export function meetingForm(m = null) {
  formModal({
    title: m ? 'עריכת פרטי הישיבה' : 'ישיבת סטטוס חדשה', wide: true,
    fields: [
      { name: 'subject', label: 'נושא', required: true, full: true, value: m?.subject || 'ישיבת סטטוס פרויקטים' },
      { name: 'meeting_date', label: 'מועד הדיון', type: 'date', required: true, value: m?.meeting_date || todayISO() },
      { name: 'location', label: 'מקום', value: m?.location || '', placeholder: 'לדוגמה: חדר הישיבות במועצה', help: 'בהזמנה יופיע: "...ב" + המקום' },
      { name: 'start_time', label: 'משעה', type: 'time', value: fmtTime(m?.start_time) },
      { name: 'end_time', label: 'עד שעה', type: 'time', value: fmtTime(m?.end_time) },
      { name: 'participant_ids', label: 'משתתפים', type: 'multiselect', options: sortedContacts().map((c) => ({ value: c.id, label: c.name + (c.title ? ` (${c.title})` : '') + (c.is_core ? ' ★' : '') })), value: m?.participant_ids || coreContacts().map((c) => c.id), help: '★ = צוות קבוע. "סידור אוטומטי לפי צוותים" מסמן גם את אנשי הצוות של הפרויקטים' },
      { name: 'agenda', label: 'סדר היום: פרויקטים לדיון, זמנים והפסקות', type: 'order', agenda: true, options: sortedProjects().filter((p) => !['done', 'cancelled'].includes(p.status) || m?.project_ids?.includes(p.id)).map((p) => ({ value: p.id, label: (p.is_strategic ? '★ ' : '') + projLabel(p), sub: catNames(p), strategic: !!p.is_strategic, groups: p.category_ids || [], people: projectPeople(p) })), value: m ? getAgenda(m) : [], groups: sortedCategories().map((c) => ({ id: c.id, name: c.name, color: c.color })), names: Object.fromEntries(rows('contacts').map((c) => [c.id, c.name])), core: coreContacts().map((c) => c.id) },
    ],
    submitLabel: m ? 'שמירה' : 'יצירת ישיבה',
    onSubmit: async (v) => {
      if (v.start_time && v.end_time && v.start_time >= v.end_time) throw new Error('שעת הסיום חייבת להיות אחרי שעת ההתחלה');
      v.project_ids = v.agenda.filter((x) => x.type === 'project').map((x) => x.id);
      if (!v.project_ids.length) throw new Error('יש לבחור לפחות פרויקט אחד לדיון');
      if (m) { await update('meetings', m.id, v); toast('הישיבה עודכנה'); }
      else { const n = await insert('meetings', v); toast('הישיבה נוצרה'); location.hash = `#/meeting/${n.id}`; }
    },
  });
}

export function renderMeeting(el, [id]) {
  const m = get('meetings', id);
  if (!m) { el.innerHTML = emptyState('הישיבה לא נמצאה.', '<a class="btn" href="#/meetings">לרשימת הישיבות</a>'); return; }
  const ed = canEditAll();
  const participants = m.participant_ids.map((cid) => get('contacts', cid)).filter(Boolean);
  const sched = schedule(m);
  el.innerHTML = `<div class="crumbs"><a href="#/meetings">ישיבות סטטוס</a></div>
  <div class="page-head"><h1>${esc(m.subject)}</h1><span class="pill ${m.status === 'in_progress' ? 'st-orange' : m.status === 'closed' ? 'st-gray' : 'st-blue'}">${STATUS[m.status]}</span></div>
  <div class="meet-actions">
    ${ed && m.status !== 'closed' ? `<button class="btn btn-primary btn-lg" data-act="run">${icon('play')} ${m.status === 'in_progress' ? 'חזרה לישיבה' : 'התחלת הישיבה'}</button>` : ''}
    ${m.status === 'closed' ? `<button class="btn btn-primary" data-act="protocol">${icon('download')} הורדת הפרוטוקול</button>` : ''}
    <button class="btn" data-act="agenda">${icon('download')} הורדת מצע לדיון</button>
    <button class="btn" data-act="mail">${icon('mail')} מצע במייל</button>
    ${m.status === 'closed' ? `<a class="btn" href="#/meeting/${m.id}/run">${icon('meeting')} צפייה בשקפים</a>` : ''}
    ${ed ? `<button class="btn" data-act="edit">${icon('edit')} עריכה</button>` : ''}
    ${ed && m.status === 'closed' ? `<button class="btn" data-act="reopen">פתיחה מחדש</button>` : ''}
    ${ed ? `<button class="btn btn-ghost-danger" data-act="delete">${icon('trash')} מחיקה</button>` : ''}
  </div>
  <div class="grid-2">
    <div class="card"><h2>פרטי הישיבה</h2>
      <p><b>מועד:</b> ${fmtDate(m.meeting_date)}</p>
      <p><b>שעות:</b> ${m.start_time ? `${fmtTime(m.start_time)} – ${fmtTime(m.end_time)}` : '—'}</p>
      <p><b>מקום:</b> ${esc(m.location || '—')}</p>
      <h3 class="sub">משתתפים (${participants.length})</h3>
      ${participants.length ? `<ul class="plain">${participants.map((c) => `<li>${esc(c.name)}${c.title ? ` <span class="muted">– ${esc(c.title)}</span>` : ''}${c.email ? '' : ' <span class="muted">(אין מייל)</span>'}</li>`).join('')}</ul>` : '<p class="muted">לא נבחרו משתתפים.</p>'}
    </div>
    <div class="card"><h2>סדר היום</h2>
      <ol class="agenda-list">${(() => { let num = 0; return sched.map((it) => {
        if (it.type === 'break') return `<li class="agenda-break">☕ ${esc(it.label || 'הפסקה')} <span class="muted">· ${it.minutes} דק׳${it.from ? ` · ${it.from}–${it.to}` : ''}</span>${it.note ? `<div class="order-note">${esc(it.note)}</div>` : ''}</li>`;
        const p = it.project; const s = projectSummary(p);
        const n = rows('meeting_notes').find((x) => x.meeting_id === m.id && x.project_id === p.id);
        return `<li value="${++num}">${p.is_strategic ? '<span class="strat-star" title="פרויקט אסטרטגי">★</span> ' : ''}<a href="#/project/${p.id}">${esc(p.name)}</a> <span class="dot h-${p.health}"></span>${n?.skipped ? ' <span class="pill st-gray">לא נדון</span>' : ''}
          <div class="muted">${esc(peopleNames(p) || 'הצוות הקבוע בלבד')} · ${s.openTasks} משימות פתוחות${it.minutes ? ` · ${it.minutes} דק׳` : ''}${it.from ? ` · ${it.from}–${it.to}` : ''}</div>
          ${m.status === 'closed' && n && (n.notes || n.decisions) ? `<div class="agenda-notes">${n.notes ? `<div><b>דיון:</b> ${esc(n.notes)}</div>` : ''}${n.decisions ? `<div><b>החלטות:</b> ${esc(n.decisions)}</div>` : ''}</div>` : ''}
        </li>`;
      }).join(''); })()}</ol>
    </div>
  </div>`;

  el.onclick = async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    try {
      switch (b.dataset.act) {
        case 'run':
          if (m.status === 'planned') await update('meetings', m.id, { status: 'in_progress' });
          location.hash = `#/meeting/${m.id}/run`; break;
        case 'agenda': await downloadAgenda(m); break;
        case 'mail': mailAgenda(m); break;
        case 'protocol': await downloadProtocol(m); break;
        case 'edit': meetingForm(m); break;
        case 'reopen': await update('meetings', m.id, { status: 'in_progress', closed_at: null }); break;
        case 'delete':
          if (await confirmBox('למחוק את הישיבה וכל הסיכומים שנרשמו בה?')) { await remove('meetings', m.id); location.hash = '#/meetings'; }
          break;
      }
    } catch (err) { toastErr(err); }
  };
}

// ===== סדר היום: פרויקטים, דקות והפסקות =====
const toMin = (t) => { if (!t) return null; const [h, mm] = String(t).split(':').map(Number); return h * 60 + (mm || 0); };
const hhmm = (x) => `${String(Math.floor(x / 60) % 24).padStart(2, '0')}:${String(Math.round(x % 60)).padStart(2, '0')}`;

export function getAgenda(m) {
  let items = Array.isArray(m.agenda) && m.agenda.length ? m.agenda : null;
  if (!items) {
    // ישיבות ישנות: חלוקה שווה של זמן הישיבה
    const s = toMin(m.start_time), e = toMin(m.end_time), n = m.project_ids.length;
    const per = s != null && e != null && e > s && n ? Math.floor((e - s) / n) : 0;
    items = m.project_ids.map((id) => ({ type: 'project', id, minutes: per }));
  }
  return items.filter((x) => x.type === 'break' || get('projects', x.id));
}

export const peopleNames = (p) => projectPeople(p).map((id) => contactName(id)).filter(Boolean).join(', ');

// פריטי סדר היום עם שעות
export function schedule(m) {
  let cur = toMin(m.start_time);
  return getAgenda(m).map((it, idx) => {
    const out = { ...it, idx, project: it.type === 'project' ? get('projects', it.id) : null };
    if (cur != null) { out.from = hhmm(cur); cur += Number(it.minutes) || 0; out.to = hhmm(cur); }
    return out;
  });
}

function baseData(m) {
  return {
    subject: m.subject, isoDate: m.meeting_date, date: fmtDate(m.meeting_date), from: fmtTime(m.start_time), to: fmtTime(m.end_time), location: m.location || '',
    participants: m.participant_ids.map((cid) => get('contacts', cid)).filter(Boolean).map((c) => ({ name: c.name, title: c.title || '', email: c.email || '' })),
  };
}

const fileName = (prefix, m) => `${prefix} - ${m.subject} - ${m.meeting_date}.docx`.replace(/[\\/:*?"<>|]/g, '-');

export async function downloadAgenda(m) {
  const d = await loadDocx();
  const data = { ...baseData(m), core: coreContacts().map((c) => c.name), items: schedule(m).map((it) => {
    if (it.type === 'break') return { isBreak: true, label: it.label || 'הפסקה', note: it.note || '', slot: it.from ? `${it.from}–${it.to}` : `${it.minutes} דק׳` };
    const p = it.project; const s = projectSummary(p);
    return { name: p.name, manager: contactName(p.manager_contact_id), teamList: projectPeople(p).map((id) => contactName(id)).filter(Boolean).sort((a, b) => a.localeCompare(b, 'he')), status: PROJECT_STATUS[p.status], health: HEALTH[p.health], progress: s.progress, openTasks: s.openTasks, lateTasks: s.lateTasks, slot: it.from ? `${it.from}–${it.to}` : (it.minutes ? `${it.minutes} דק׳` : '') };
  }) };
  downloadBlob(await d.Packer.toBlob(buildAgenda(d, data)), fileName('מצע לדיון', m));
}

export function agendaText(m) {
  const b = baseData(m);
  let i = 0;
  const lines = schedule(m).map((it) => (it.type === 'break'
    ? `   ☕ ${it.label || 'הפסקה'}${it.from ? ` (${it.from}–${it.to})` : ` (${it.minutes} דק׳)`}${it.note ? ` – ${it.note}` : ''}`
    : `${++i}. ${it.project.name}${it.from ? ` (${it.from}–${it.to})` : ''}${peopleNames(it.project) ? ` – משתתפים: ${peopleNames(it.project)}` : ''}`));
  const inv = inviteParagraphs(b).map((t) => t.replace('המפורטים בטבלה', 'המפורטים בסדר היום').replace('כמפורט בעמודת "משתתפים"', 'כמפורט ליד כל נושא'));
  return `${inv[0]}\n\n${inv.slice(1).join('\n')}\n\nנושא: ${b.subject}\nצוות קבוע: ${coreContacts().map((c) => c.name).join(', ')}\n\nסדר היום (בכל נושא מצוינים המשתתפים הנוספים לצוות הקבוע):\n${lines.join('\n')}\n\n${SIGNATURE.join('\n')}`;
}

function mailAgenda(m) {
  const emails = m.participant_ids.map((cid) => get('contacts', cid)?.email).filter(Boolean);
  const href = `mailto:${emails.map(encodeURIComponent).join(',')}?subject=${encodeURIComponent('מצע לדיון: ' + m.subject + ' – ' + fmtDate(m.meeting_date))}&body=${encodeURIComponent(agendaText(m))}`;
  const missing = m.participant_ids.length - emails.length;
  if (missing > 0) toast(`ל-${missing} משתתפים אין כתובת מייל באנשי הקשר`, 'err');
  location.href = href;
}

export async function downloadProtocol(m) {
  const d = await loadDocx();
  const projects = m.project_ids.map((pid) => get('projects', pid)).filter(Boolean);
  const notesOf = (pid) => rows('meeting_notes').find((x) => x.meeting_id === m.id && x.project_id === pid) || {};
  // אחראים: המשתתפים + אחראי המשימות בפרויקטים שנדונו. המשימות: מכלל הפרויקטים.
  const responsibleIds = new Set(m.participant_ids);
  rows('tasks').filter((t) => t.status !== 'done' && m.project_ids.includes(t.project_id) && t.responsible_contact_id).forEach((t) => responsibleIds.add(t.responsible_contact_id));
  const groups = openTasksByResponsible().filter((g) => g.contactId && responsibleIds.has(g.contactId));
  for (const cid of m.participant_ids) if (!groups.some((g) => g.contactId === cid) && get('contacts', cid)) groups.push({ contactId: cid, name: contactName(cid), tasks: [] });
  const unassigned = openTasksByResponsible(m.project_ids).find((g) => !g.contactId);
  if (unassigned) groups.push({ ...unassigned, name: 'ללא אחראי (בפרויקטים שנדונו)' });
  const data = {
    ...baseData(m),
    generalNotes: m.general_notes || '',
    projects: projects.map((p) => {
      const s = projectSummary(p); const n = notesOf(p.id);
      return { name: p.name, manager: contactName(p.manager_contact_id), team: peopleNames(p), status: PROJECT_STATUS[p.status], health: HEALTH[p.health], progress: s.progress,
        budget: { approved: fmtMoney(s.budget.approved), reported: fmtMoney(s.budget.reported), received: fmtMoney(s.budget.received) },
        skipped: !!n.skipped, notes: n.notes || '', decisions: n.decisions || '', lateMilestones: rows('milestones').filter((x) => x.project_id === p.id && isMilestoneOverdue(x)).length };
    }),
    byResponsible: groups.map((g) => ({ name: g.name, tasks: g.tasks.map((t) => ({ title: t.title, project: get('projects', t.project_id)?.name || '', due: fmtDate(t.due_date), late: isTaskOverdue(t), status: TASK_STATUS[t.status] })) })),
  };
  downloadBlob(await d.Packer.toBlob(buildProtocol(d, data)), fileName('פרוטוקול', m));
}
