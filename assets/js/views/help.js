// מדריכים ועדכונים: מדריך מפורט לכל מסך (לפי ההרשאות של המשתמש) ורשימת "מה חדש"
import { store, isAdmin, canMeet, canViewMerkava, canManageProjects, canEditAll } from '../api.js';
import { esc, fmtDate } from '../util.js';
import { icon } from '../ui.js';
import { canImportNhs } from './nhs-import.js';
import { GUIDES, WHATSNEW, needOk, fmtHelp } from '../content/help.js';

const perms = () => ({ isAdmin: isAdmin(), canMeet: canMeet(), canViewMerkava: canViewMerkava(), canImportNhs: canImportNhs(), canManageProjects: canManageProjects(), canEditAll: canEditAll() });
export const myGuides = () => { const p = perms(); return GUIDES.filter((g) => needOk(g.need, p)); };
export const myNews = () => { const p = perms(); return WHATSNEW.filter((n) => needOk(n.need, p)); };
const newsKey = (n) => n.date + '|' + n.title;

// מעקב "ראיתי" – לכל משתמש בדפדפן שלו
const seenStore = () => `pm:newsSeen:${store.userId || ''}`;
function lastSeen() { try { return localStorage.getItem(seenStore()); } catch { return null; } }
function markSeen() { const top = myNews()[0]; if (!top) return; try { localStorage.setItem(seenStore(), newsKey(top)); } catch { /* */ } paintNewsDot(); }
export function unseenCount() {
  const list = myNews(); const seen = lastSeen();
  if (!seen) return Math.min(1, list.length);
  const i = list.findIndex((n) => newsKey(n) === seen);
  return i < 0 ? list.length : i;
}
export function paintNewsDot() {
  const n = unseenCount();
  document.querySelectorAll('.news-dot').forEach((d) => { d.hidden = !n; });
}

let query = '';

export function renderHelp(el, [tab = '', anchor = ''] = []) {
  const isNews = tab === 'new';
  const head = `<div class="page-head"><h1>${icon('book', 26)} מדריכים ועדכונים</h1></div>
    <nav class="tabs"><a href="#/help" class="${isNews ? '' : 'on'}">${icon('book', 15)} מדריכי שימוש</a><a href="#/help/new" class="${isNews ? 'on' : ''}">${icon('star', 15)} מה חדש ${unseenCount() ? '<i class="tab-badge">חדש</i>' : ''}</a></nav>`;
  if (isNews) { el.innerHTML = head + newsHtml(); markSeen(); return; }

  const guides = myGuides();
  const p = perms();
  const q = query.trim();
  const match = (g) => !q || JSON.stringify([g.title, g.intro, g.blocks]).includes(q);
  const list = guides.filter(match);
  el.innerHTML = head + `<div class="help">
    <aside class="help-toc card">
      <div class="filters help-q"><label class="search">${icon('search', 16)}<input type="search" id="helpQ" placeholder="חיפוש במדריכים..." value="${esc(query)}"></label></div>
      <ul>${guides.map((g) => `<li class="${match(g) ? '' : 'dim'}"><a href="#/help/g/${g.id}" data-goto="${g.id}">${icon(g.icon, 15)} ${esc(g.title)}</a></li>`).join('')}</ul>
      <a class="btn btn-block" href="#/help/new">${icon('star', 15)} מה חדש במערכת</a>
    </aside>
    <div class="help-main">
      ${list.length ? list.map((g) => `<section class="card help-guide" id="guide-${g.id}">
        <h2>${icon(g.icon, 20)} ${esc(g.title)}</h2>${g.intro ? `<p class="help-intro">${fmtHelp(g.intro)}</p>` : ''}
        ${g.blocks.filter((b) => !b.need || needOk(b.need, p)).map((b) => b.tip
          ? `<div class="help-tip">${icon('alert', 16)}<span>${fmtHelp(b.tip)}</span></div>`
          : `<h3>${esc(b.h)}</h3>${b.steps.length > 1 ? `<ol>${b.steps.map((s) => `<li>${fmtHelp(s)}</li>`).join('')}</ol>` : `<p>${fmtHelp(b.steps[0])}</p>`}`).join('')}
      </section>`).join('') : `<div class="card"><p class="muted">לא נמצא מדריך עבור "${esc(q)}".</p></div>`}
    </div></div>`;

  const inp = el.querySelector('#helpQ');
  inp.oninput = () => { query = inp.value; const pos = inp.selectionStart; renderHelp(el, [tab, anchor]); const n = el.querySelector('#helpQ'); n.focus(); n.setSelectionRange(pos, pos); };
  el.querySelectorAll('[data-goto]').forEach((a) => { a.onclick = (e) => { e.preventDefault(); scrollToGuide(a.dataset.goto); }; });
  if (tab === 'g' && anchor) requestAnimationFrame(() => scrollToGuide(anchor));
}

function scrollToGuide(id) {
  const t = document.getElementById('guide-' + id);
  if (!t) { query = ''; return; }
  window.scrollTo({ top: t.getBoundingClientRect().top + window.scrollY - 70, behavior: 'smooth' });
  t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash');
}

function newsHtml() {
  const list = myNews(); const fresh = unseenCount();
  return `<div class="news">${list.map((n, i) => `<section class="card news-item ${i < fresh ? 'fresh' : ''}">
    <div class="news-date">${fmtDate(n.date)}${i < fresh ? ' <i class="tab-badge">חדש</i>' : ''}</div>
    <h2>${esc(n.title)}</h2><ul>${n.items.map((x) => `<li>${fmtHelp(x)}</li>`).join('')}</ul></section>`).join('')}</div>`;
}

// כרטיסים לדף שלי
export function helpCards() {
  const news = myNews().slice(0, 3); const fresh = unseenCount();
  const pick = ['start', 'my', 'project', 'tasks', 'meetings', 'merkava', 'faq'];
  const gl = myGuides().filter((g) => pick.includes(g.id));
  return `<section class="card my-news"><h2>${icon('star', 16)} מה חדש</h2>
      <ul class="my-news-list">${news.map((n, i) => `<li><a href="#/help/new"><b>${esc(n.title)}</b>${i < fresh ? ' <i class="tab-badge">חדש</i>' : ''}</a><span class="muted small">${fmtDate(n.date)} · ${fmtHelp(n.items[0])}</span></li>`).join('')}</ul>
      <a class="small" href="#/help/new">כל העדכונים ←</a></section>
    <section class="card"><h2>${icon('book', 16)} מדריכים</h2>
      <div class="help-chips">${gl.map((g) => `<a class="help-chip" href="#/help/g/${g.id}">${icon(g.icon, 14)} ${esc(g.title)}</a>`).join('')}</div>
      <a class="small" href="#/help">כל המדריכים ←</a></section>`;
}
