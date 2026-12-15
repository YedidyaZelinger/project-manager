// מצב ניהול ישיבה: סדר יום עם זמנים והפסקות, שני שקפים לכל פרויקט, שעון לכל נושא, דילוג, עריכה בזמן אמת
import { rows, get, insert, update, remove, canEditAll, canEditProject, canManageProjects } from '../api.js';
import { esc, fmtDate, fmtTime, HEALTH, isTaskOverdue, approvalBadges } from '../util.js';
import { contactName, catNames, catsOf, projMilestones, projectSummary, openTasksByResponsible } from '../model.js';
import { icon, inlineInput as ii, confirmBox, toast, toastErr, emptyState } from '../ui.js';
import { detailsSection, budgetSection, nhsSection, milestonesSection, tasksSection, handleSectionAction } from './sections.js';
import { downloadProtocol, schedule, peopleNames } from './meetings.js';

const pos = {};
const ensured = new Set();
let keyHandler = null;

// ===== שעון לכל נושא בסדר היום (נשמר בדפדפן של מנהל הישיבה) =====
const tKey = (id) => 'mtimer:' + id;
const blank = () => ({ cur: null, since: null, acc: {} });
const tLoad = (id) => { try { return JSON.parse(sessionStorage.getItem(tKey(id))) || blank(); } catch { return blank(); } };
const tSave = (id, st) => { try { sessionStorage.setItem(tKey(id), JSON.stringify(st)); } catch { /* */ } };
const elapsed = (st, idx) => (st.acc[idx] || 0) + (st.cur === idx && st.since ? Date.now() - st.since : 0);
function tFocus(id, idx) {
  const st = tLoad(id);
  if (st.cur === idx) return st;
  if (st.cur != null && st.since) st.acc[st.cur] = (st.acc[st.cur] || 0) + Date.now() - st.since;
  st.cur = idx; st.since = idx == null ? null : Date.now();
  tSave(id, st); return st;
}
const mmss = (ms) => { const t = Math.floor(Math.abs(ms) / 1000); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
let tick = null;
function startTicker() {
  if (tick) return;
  tick = setInterval(() => {
    const el = document.getElementById('runTimer');
    const big = document.getElementById('breakClock');
    if (!el && !big) { clearInterval(tick); tick = null; return; }
    if (el) paintTimer(el);
    if (big) paintBreak(big);
  }, 1000);
}
function paintTimer(el) {
  const { mid, idx, plan } = el.dataset;
  const st = tLoad(mid);
  const ms = elapsed(st, Number(idx));
  const planMs = Number(plan) * 60000;
  const over = planMs && ms > planMs;
  el.querySelector('.t-val').textContent = over ? '+' + mmss(ms - planMs) : mmss(ms);
  el.querySelector('.t-plan').textContent = planMs ? ` / ${mmss(planMs)}` : '';
  el.classList.toggle('warn', !!planMs && !over && ms >= planMs * 0.8);
  el.classList.toggle('over', !!over);
  const running = st.cur === Number(idx) && !!st.since;
  el.classList.toggle('paused', !running);
  const bar = el.querySelector('.t-bar i');
  if (bar) bar.style.width = planMs ? Math.min(100, (ms / planMs) * 100) + '%' : '0';
  const pb = el.querySelector('[data-timer="toggle"]');
  if (pb) pb.innerHTML = running ? icon('pause', 14) : icon('play', 14);
}
function paintBreak(el) {
  const { mid, idx, plan } = el.dataset;
  const left = Number(plan) * 60000 - elapsed(tLoad(mid), Number(idx));
  el.textContent = (left < 0 ? '+' : '') + mmss(left);
  el.classList.toggle('over', left < 0);
}

export function renderMeetingRun(el, [id]) {
  const m = get('meetings', id);
  if (!m) { el.innerHTML = emptyState('הישיבה לא נמצאה.'); return; }
  document.body.classList.add('presenting');
  const items = schedule(m);
  const projects = items.filter((x) => x.type === 'project').map((x) => x.project);
  const live = m.status !== 'closed';
  const canNotes = canEditAll() && live;
  ensureNotes(m, projects, canNotes);
  const noteOf = (pid) => rows('meeting_notes').find((x) => x.meeting_id === m.id && x.project_id === pid);

  // בניית השקפים
  const slides = [{ kind: 'cover', title: 'פתיחה וסדר היום' }];
  const firstSlideOf = {};
  let pnum = 0;
  for (const it of items) {
    firstSlideOf[it.idx] = slides.length;
    if (it.type === 'break') slides.push({ kind: 'break', it, title: `☕ ${it.label || 'הפסקה'}` });
    else {
      it.num = ++pnum;
      slides.push({ kind: 'plan', it, p: it.project, part: 1, title: `${it.num}. ${it.project.name} – משימות וגאנט` });
      slides.push({ kind: 'info', it, p: it.project, part: 2, title: `${it.num}. ${it.project.name} – פרטים ותקציב` });
    }
  }
  slides.push({ kind: 'summary', title: 'סיכום ומשימות לפי אחראי' });
  const i = Math.min(pos[id] ?? 0, slides.length - 1);
  const s = slides[i];
  const curIdx = s.it ? s.it.idx : null;
  if (live) tFocus(id, curIdx);

  // ===== תוכן השקף =====
  let body = '';
  if (s.kind === 'cover') {
    body = `<div class="slide-cover">
      <h1>${esc(m.subject)}</h1>
      <p class="big">${fmtDate(m.meeting_date)}${m.start_time ? ` · ${fmtTime(m.start_time)}–${fmtTime(m.end_time)}` : ''}${m.location ? ` · ${esc(m.location)}` : ''}</p>
      <div class="grid-2">
        <div class="card"><h2>משתתפים</h2><ul class="plain">${m.participant_ids.map((c) => get('contacts', c)).filter(Boolean).map((c) => `<li>${esc(c.name)}</li>`).join('') || '<li class="muted">—</li>'}</ul></div>
        <div class="card"><h2>סדר היום</h2><ol class="agenda-list run-agenda">${items.map((it) => (it.type === 'break'
          ? `<li class="agenda-break"><a href="#" data-goto="${firstSlideOf[it.idx]}">☕ ${esc(it.label || 'הפסקה')}</a> <span class="muted">${it.from ? `${it.from}–${it.to}` : `${it.minutes} דק׳`}</span></li>`
          : `<li value="${it.num}"><a href="#" data-goto="${firstSlideOf[it.idx]}">${esc(it.project.name)}</a> <span class="dot h-${it.project.health}"></span> <span class="muted">${it.from ? `${it.from}–${it.to}` : it.minutes ? `${it.minutes} דק׳` : ''}</span>${noteOf(it.id)?.skipped ? ' <span class="pill st-gray">לא נדון</span>' : ''}</li>`)).join('')}</ol></div>
      </div>
      <div class="card"><h2>הערות כלליות לישיבה</h2>${ii('meetings', m, 'general_notes', { kind: 'textarea', editable: canNotes, rows: 3, placeholder: 'הערות שאינן קשורות לפרויקט מסוים' })}</div>
    </div>`;
  } else if (s.kind === 'break') {
    const next = items.find((x) => x.idx > s.it.idx && x.type === 'project');
    body = `<div class="break-slide">
      <div class="break-icon">☕</div>
      <h1>${esc(s.it.label || 'הפסקה')}</h1>
      <p class="big muted">${s.it.minutes} דקות${s.it.from ? ` · ${s.it.from}–${s.it.to}` : ''}</p>
      ${s.it.note ? `<p class="break-note">${esc(s.it.note)}</p>` : ''}
      ${live ? `<div class="break-clock" id="breakClock" data-mid="${m.id}" data-idx="${s.it.idx}" data-plan="${Number(s.it.minutes) || 0}"></div><p class="muted">זמן שנותר להפסקה</p>` : ''}
      ${next ? `<p class="break-next">הבא בסדר היום: <b>${esc(next.project.name)}</b></p>` : ''}
    </div>`;
  } else if (s.kind === 'info' || s.kind === 'plan') {
    const p = s.p;
    const n = noteOf(p.id);
    const banner = projBanner(s, n, i, canNotes, projects.length, live);
    if (s.kind === 'info') {
      body = `${banner}
      <div class="slide-cols info">
        <div class="card"><h2>פרטי הפרויקט</h2>${detailsSection(p)}</div>
        <div class="card"><h2>הרשאות תקציביות</h2>${budgetSection(p, { compact: true })}${nhsSection(p, { compact: true })}</div>
      </div>`;
    } else {
      const ms = projMilestones(p.id);
      const ed = canEditProject(p);
      body = `${banner}
      <div class="slide-cols">
        <div>
          <div class="card"><h2>משימות פתוחות</h2>${tasksSection(p, { openOnly: true, hideMilestone: true })}</div>
          <div class="card notes-card"><h2>סיכום הדיון</h2>
            ${n ? `<label>עיקרי הדיון</label>${ii('meeting_notes', n, 'notes', { kind: 'textarea', editable: canNotes, rows: 3 })}
            <label>החלטות</label>${ii('meeting_notes', n, 'decisions', { kind: 'textarea', editable: canNotes, rows: 3 })}` : '<p class="muted">טוען…</p>'}
          </div>
        </div>
        <div class="card"><h2>גאנט</h2>${milestonesSection(p, { showTable: false })}
          ${ms.length ? `<table class="tbl tbl-edit ms-mini"><thead><tr><th>אבן דרך</th><th>יעד</th><th>%</th></tr></thead><tbody>${ms.map((x) => `<tr><td>${esc(x.name)}</td><td>${ii('milestones', x, 'due_date', { kind: 'date', editable: ed })}</td><td>${ii('milestones', x, 'progress', { kind: 'progress', editable: ed, cls: 'num-sm' })}</td></tr>`).join('')}</tbody></table>` : ''}
          ${ed ? `<button class="btn btn-sm" data-act="add-ms">${icon('plus', 14)} אבן דרך</button>` : ''}
        </div>
      </div>`;
    }
  } else {
    const groups = openTasksByResponsible(m.project_ids);
    const skipped = projects.filter((p) => noteOf(p.id)?.skipped);
    body = `<div class="slide-head"><h1>סיכום: משימות פתוחות לפי גורם אחראי</h1><span class="muted">בפרויקטים שנדונו. בפרוטוקול יופיעו המשימות של כל אחראי מכלל הפרויקטים.</span></div>
      ${skipped.length ? `<div class="card skip-summary"><b>פרויקטים שלא נדונו (${skipped.length}):</b> ${skipped.map((p) => esc(p.name)).join(' · ')}</div>` : ''}
      <div class="sum-grid">${groups.map((g) => `<div class="card"><h2>${esc(g.name)} <span class="muted">(${g.tasks.length})</span></h2><ul class="plain task-mini">${g.tasks.map((t) => `<li class="${isTaskOverdue(t) ? 'late-txt' : ''}">${esc(t.title)} <span class="muted">· ${esc(get('projects', t.project_id)?.name || '')}${t.due_date ? ' · ' + fmtDate(t.due_date) : ''}</span></li>`).join('')}</ul></div>`).join('') || '<p class="muted">אין משימות פתוחות.</p>'}</div>
      ${canEditAll() && live ? `<div class="end-box"><button class="btn btn-primary btn-lg" data-act="end">${icon('check')} סיום הישיבה והפקת פרוטוקול</button></div>` : ''}
      ${!live ? `<div class="end-box"><button class="btn btn-primary" data-act="protocol">${icon('download')} הורדת הפרוטוקול</button></div>` : ''}`;
  }

  // ===== פס סדר היום: כל נושא כמקטע, ברוחב יחסי לזמן שהוקצה לו =====
  const strip = `<div class="agenda-strip" role="navigation" aria-label="סדר היום">
    <button class="as-seg as-edge ${s.kind === 'cover' ? 'on' : ''}" data-goto="0" title="פתיחה">פתיחה</button>
    ${items.map((it) => {
      const on = curIdx === it.idx;
      const past = curIdx != null ? it.idx < curIdx : s.kind === 'summary';
      const sk = it.type === 'project' && noteOf(it.id)?.skipped;
      const label = it.type === 'break' ? '☕' : `${it.num}. ${it.project.name}`;
      return `<button class="as-seg ${it.type === 'break' ? 'is-break' : ''} ${on ? 'on' : ''} ${past ? 'past' : ''} ${sk ? 'skipped' : ''}" style="flex-grow:${Math.max(1, Number(it.minutes) || 1)}" data-goto="${firstSlideOf[it.idx]}" title="${esc(it.type === 'break' ? (it.label || 'הפסקה') : it.project.name)}${it.from ? ` · ${it.from}–${it.to}` : ''}${sk ? ' · לא נדון' : ''}"><span>${esc(label)}</span></button>`;
    }).join('')}
    <button class="as-seg as-edge ${s.kind === 'summary' ? 'on' : ''}" data-goto="${slides.length - 1}" title="סיכום">סיכום</button>
  </div>`;

  const timer = live && s.it ? `<div class="run-timer" id="runTimer" data-mid="${m.id}" data-idx="${s.it.idx}" data-plan="${Number(s.it.minutes) || 0}" title="הזמן שעבר מתוך הזמן שהוקצה לנושא">
      ${icon('clock', 16)}<span class="t-val">00:00</span><span class="t-plan"></span>
      <span class="t-bar"><i></i></span>
      <button class="icon-btn sm" data-timer="toggle" title="עצירה / המשך"></button>
      <button class="icon-btn sm" data-timer="reset" title="איפוס השעון">${icon('reset', 14)}</button>
    </div>` : '';

  // ===== פס "עכשיו בדיון": שם הנושא הנוכחי, גדול וקבוע בראש המסך =====
  let nowBar = '';
  if (s.p) {
    const color = catsOf(s.p)[0]?.color || '#2563eb';
    nowBar = `<div class="now-bar" style="--c:${esc(color)}"><span class="now-num">${s.it.num}</span>
      <div class="now-txt"><small>עכשיו בדיון · נושא ${s.it.num} מתוך ${projects.length}${s.it.from ? ` · ${s.it.from}–${s.it.to}` : ''}${noteOf(s.p.id)?.skipped ? ' · סומן "לא נדון"' : ''}</small>
      <b><span class="dot h-${s.p.health}"></span>${esc(s.p.name)}</b></div>
      <span class="now-part">${s.part}/2 · ${s.part === 1 ? 'משימות וגאנט' : 'פרטים ותקציב'}</span>${timer}</div>`;
  } else if (s.kind === 'break') {
    nowBar = `<div class="now-bar is-break"><span class="now-num">☕</span><div class="now-txt"><small>הפסקה${s.it.from ? ` · ${s.it.from}–${s.it.to}` : ''}</small><b>${esc(s.it.label || 'הפסקה')}</b></div>${timer}</div>`;
  } else {
    nowBar = `<div class="now-bar is-neutral"><div class="now-txt"><small>${fmtDate(m.meeting_date)}${m.start_time ? ` · ${fmtTime(m.start_time)}–${fmtTime(m.end_time)}` : ''}</small><b>${s.kind === 'cover' ? esc(m.subject) : 'סיכום הישיבה'}</b></div></div>`;
  }

  // ===== חלון צד: המשך המצע =====
  const upcoming = items.filter((x) => curIdx == null ? s.kind === 'cover' : x.idx >= curIdx);
  const aside = s.kind === 'summary' ? '' : `<aside class="run-aside">
    <h3>${s.kind === 'cover' ? 'סדר היום' : 'המשך המצע'}</h3>
    <ol class="aside-list">${upcoming.slice(0, 7).map((x) => `<li class="${x.idx === curIdx ? 'on' : ''} ${x.type === 'break' ? 'is-break' : ''} ${x.type === 'project' && noteOf(x.id)?.skipped ? 'skipped' : ''}" data-goto="${firstSlideOf[x.idx]}">
      <span class="al-time">${x.from || (x.minutes ? x.minutes + "′" : '')}</span>
      <span class="al-name">${x.type === 'break' ? '☕ ' + esc(x.label || 'הפסקה') : `${x.num}. ${esc(x.project.name)}`}${x.type === 'project' && peopleNames(x.project) ? `<small>+ ${esc(peopleNames(x.project))}</small>` : ''}</span></li>`).join('')}</ol>
    ${upcoming.length > 7 ? `<div class="muted small">ועוד ${upcoming.length - 7} נושאים</div>` : ''}
    ${!upcoming.length ? '<div class="muted small">אין נושאים נוספים</div>' : ''}
    ${m.end_time ? `<div class="aside-end">סיום מתוכנן: <b>${fmtTime(m.end_time)}</b></div>` : ''}
  </aside>`;

  el.innerHTML = `<div class="run">
    <div class="run-top">
    <div class="run-bar">
      <a class="btn btn-sm" href="#/meeting/${m.id}">${icon('close', 14)} יציאה</a>
      <b class="run-title">${esc(m.subject)}</b>
      <select id="slideSel" class="slide-sel">${slides.map((x, k) => `<option value="${k}" ${k === i ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select>
      <span class="run-nav">
        <button class="icon-btn" data-nav="-1" title="הקודם" ${i === 0 ? 'disabled' : ''}>${icon('right')}</button>
        <span>${i + 1} / ${slides.length}</span>
        <button class="icon-btn" data-nav="1" title="הבא" ${i === slides.length - 1 ? 'disabled' : ''}>${icon('left')}</button>
      </span>
      <button class="icon-btn" data-act="fullscreen" title="מסך מלא">${icon('full')}</button>
      ${live ? '<span class="live-dot" title="שינויים נשמרים ומתעדכנים אצל כולם">שידור חי</span>' : '<span class="pill st-gray">ישיבה שהסתיימה</span>'}
    </div>
    ${strip}
    ${nowBar}
    </div>
    <div class="slide-wrap ${aside ? 'has-aside' : ''}">
      <div class="slide ${s.kind === 'info' || s.kind === 'plan' ? 'proj-slide part-' + s.part : ''}">${body}</div>
      ${aside}
    </div>
  </div>`;

  const rt = el.querySelector('.run-top'); if (rt) el.querySelector('.run').style.setProperty('--runtop', rt.offsetHeight + 'px');
  const t = document.getElementById('runTimer'); if (t) paintTimer(t);
  const bc = document.getElementById('breakClock'); if (bc) paintBreak(bc);
  if (t || bc) startTicker();
  const onSeg = el.querySelector('.agenda-strip .on');
  if (onSeg) onSeg.parentElement.scrollLeft = onSeg.offsetLeft - onSeg.parentElement.clientWidth / 2;

  const go = (k) => { pos[id] = Math.max(0, Math.min(slides.length - 1, k)); renderMeetingRun(el, [id]); window.scrollTo(0, 0); };
  const nextItemSlide = () => { const nx = items.find((x) => x.idx > s.it.idx); return nx ? firstSlideOf[nx.idx] : slides.length - 1; };
  el.querySelector('#slideSel').onchange = (e) => go(Number(e.target.value));
  el.onclick = async (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) { go(i + Number(nav.dataset.nav)); return; }
    const g = e.target.closest('[data-goto]');
    if (g) { e.preventDefault(); go(Number(g.dataset.goto)); return; }
    const tb = e.target.closest('[data-timer]');
    if (tb) {
      const st = tLoad(id);
      if (tb.dataset.timer === 'toggle') {
        if (st.cur === s.it.idx && st.since) { st.acc[st.cur] = (st.acc[st.cur] || 0) + Date.now() - st.since; st.since = null; } else { st.cur = s.it.idx; st.since = Date.now(); }
      } else { st.acc[s.it.idx] = 0; if (st.cur === s.it.idx && st.since) st.since = Date.now(); }
      tSave(id, st); paintTimer(document.getElementById('runTimer'));
      return;
    }
    const a = e.target.closest('[data-act]');
    if (a?.dataset.act === 'fullscreen') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); return; }
    if (a?.dataset.act === 'skip' || a?.dataset.act === 'unskip') {
      const skip = a.dataset.act === 'skip';
      try {
        const n = noteOf(s.p.id);
        if (!n) await insert('meeting_notes', { meeting_id: m.id, project_id: s.p.id, notes: '', decisions: '', skipped: skip });
        else await update('meeting_notes', n.id, { skipped: skip });
        if (skip) { toast('הפרויקט סומן "לא נדון"'); go(nextItemSlide()); }
      } catch (err) { toastErr(err); }
      return;
    }
    if (a?.dataset.act === 'done-proj' || a?.dataset.act === 'reopen-proj') {
      const done = a.dataset.act === 'done-proj';
      try {
        await update('projects', s.p.id, done ? { status: 'done', health: 'green' } : { status: 'active' });
        toast(done ? 'הפרויקט סומן כהושלם' : 'הפרויקט הוחזר לסטטוס פעיל');
      } catch (err) { toastErr(err); }
      return;
    }
    if (a?.dataset.act === 'del-proj') {
      if (!(await confirmBox(`למחוק את הפרויקט "${s.p.name}" מהמערכת, כולל ההרשאות, אבני הדרך והמשימות שלו? לא ניתן לבטל פעולה זו.`, { okLabel: 'מחיקה' }))) return;
      const target = firstSlideOf[s.it.idx]; // אחרי המחיקה הנושא הבא יתפוס את המקום של הפרויקט
      try {
        await remove('projects', s.p.id);
        toast('הפרויקט נמחק');
        pos[id] = target;
        renderMeetingRun(el, [id]);
      } catch (err) { toastErr(err); }
      return;
    }
    if (a?.dataset.act === 'end') {
      if (!(await confirmBox('לסיים את הישיבה ולהפיק פרוטוקול?', { okLabel: 'סיום והפקה', danger: false }))) return;
      try {
        tFocus(id, null);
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

// כותרת פרויקט: פרטים קצרים ושני שלבים (1 משימות וגאנט · 2 פרטים ותקציב)
function projBanner(s, n, i, canNotes, total, live) {
  const p = s.p;
  const sum = projectSummary(p);
  const color = catsOf(p)[0]?.color || '#2563eb';
  const cat = catNames(p);
  const first = s.part === 1 ? i : i - 1;
  return `<div class="proj-banner" style="--c:${esc(color)}">
    <div class="pb-main">
      <div class="pb-meta">${cat ? esc(cat) + ' · ' : ''}מנהל: ${esc(contactName(p.manager_contact_id) || '—')}${peopleNames(p) ? ` · משתתפים: ${esc(peopleNames(p))}` : ''} · ${HEALTH[p.health]} · התקדמות ${sum.progress == null ? '—' : sum.progress + '%'} · ${sum.openTasks} משימות פתוחות${s.it.from ? ` · ${s.it.from}–${s.it.to}` : ''} ${approvalBadges(p)}</div>
    </div>
    <div class="pb-side">
      <div class="pb-steps" role="tablist">
        <button class="pb-step ${s.part === 1 ? 'on' : ''}" data-goto="${first}" role="tab"><i>1</i>משימות וגאנט</button>
        <button class="pb-step ${s.part === 2 ? 'on' : ''}" data-goto="${first + 1}" role="tab"><i>2</i>פרטים ותקציב</button>
      </div>
      ${live && (canEditProject(p) || canEditAll()) ? `<div class="pb-actions">
        ${canEditProject(p) ? (p.status === 'done'
          ? `<span class="pill st-green">${icon('check', 12)} הושלם</span><button class="btn btn-sm" data-act="reopen-proj">החזרה לפעיל</button>`
          : `<button class="btn btn-sm btn-ok" data-act="done-proj" title="העברת הפרויקט לסטטוס הושלם">${icon('check', 14)} סימון כהושלם</button>`) : ''}
        ${canManageProjects() ? `<button class="btn btn-sm btn-ghost-danger" data-act="del-proj" title="מחיקת הפרויקט מהמערכת">${icon('trash', 14)} מחיקה</button>` : ''}
      </div>` : ''}
      ${canNotes ? (n?.skipped
        ? `<div class="pb-skip">${icon('alert', 14)} סומן "לא נדון" <button class="btn btn-sm" data-act="unskip">החזרה לדיון</button></div>`
        : `<button class="btn btn-sm pb-skip-btn" data-act="skip" title="סימון הפרויקט כ'לא נדון' ומעבר לנושא הבא">דילוג על הפרויקט ${icon('left', 14)}</button>`)
        : (n?.skipped ? '<span class="pill st-gray">לא נדון</span>' : '')}
    </div>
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
