// ייבוא דוח הנהלת חשבונות (תב"רים): ניתוח, שאלות על מקרים לא ברורים, והחלת העדכונים
import { rows, backend, loadAll, isAdmin, store } from '../api.js';
import { esc, fmtMoney, fmtDate, todayISO } from '../util.js';
import { icon, toast, toastErr } from '../ui.js';
import { sortedCategories, projLabel } from '../model.js';

export const canImportNhs = () => isAdmin() || !!store.me?.can_import_nhs;

const ST = { 'בעודף': 'surplus', 'בגרעון': 'deficit', 'ביתרה אפס': 'zero', 'סגורים': 'closed', 'סגור': 'closed' };
const ST_LABEL = { surplus: 'בעודף', deficit: 'בגרעון', zero: 'ביתרה אפס', closed: 'סגור', missing: 'לא בדוח' };
const NEW_CATS = ['קהילה, תרבות ורווחה', 'ניהול ותפעול'];

// מקור המימון לפי שם כרטיס ההכנסה
const SRC = [['חלף היטל', 'קרן חלף היטל השבחה (מועצה)'], ['רשת המים', 'הקרן לשיקום רשת המים'], ['עבודות פיתוח', 'הקרן לעבודות פיתוח'], ['ע.פיתוח', 'הקרן לעבודות פיתוח'],
  ['בעלים', 'מועצה (השתתפות בעלים)'], ['מתקציב רגיל', 'מועצה (הקצבה מתקציב רגיל)'], ['פיס', 'מפעל הפיס'], ['החינך', 'משרד החינוך'], ['פנים', 'משרד הפנים'], ['חינוך', 'משרד החינוך'],
  ['שיכון', 'משרד השיכון'], ['תחבורה', 'משרד התחבורה'], ['ביטוח לאומי', 'ביטוח לאומי'], ['קק"ל', 'קק"ל'], ["קק'ל", 'קק"ל'], ['התיישבות', 'היחידה להתיישבות'],
  ['פקע', 'פקע"ר'], ['נגב', 'המשרד לפיתוח הנגב והגליל'], ['גליל', 'המשרד לפיתוח הנגב והגליל'], ['מקרקעי', 'רשות מקרקעי ישראל'], ['תרבות', 'משרד התרבות והספורט'],
  ['ספורט', 'משרד התרבות והספורט'], ['חקלאות', 'משרד החקלאות'], ['תפוצות', 'משרד התפוצות'], ['אוצר', 'משרד האוצר'], ['הלוואה', 'הלוואה'], ['בטחון לאומי', 'המשרד לביטחון לאומי'],
  ['ביטחון לאומי', 'המשרד לביטחון לאומי'], ['הגנת הסביבה', 'המשרד להגנת הסביבה'], ['רשות המים', 'רשות המים'], ['רווחה', 'משרד הרווחה'], ['עזבונות', 'עזבונות'], ['תרומ', 'תרומות']];
const sourceOf = (n) => (SRC.find(([k]) => n.includes(k)) || [])[1] || (n.split('-')[0].replace('השתתפות', '').trim() || 'לא צוין');

// הצעת קטגוריה לפי מילות מפתח בשם התב"ר
// מילות מפתח: מתאימות לתחילת מילה (כולל אותיות שימוש ב/ה/ו/ל/מ/ש/כ), כדי ש"מים" לא יתפוס את "קיימים"
const CAT_WORDS = [
  ['חינוך', 'חינוך כית כתות גן גני ביה"ס בי"ס בית"ס אולפנ ממ"ד ממ\'\'ד ת"ת תלמוד יביל אקוסט ראיה'],
  ['מרכיבי ביטחון', 'בטחון ביטחון התיישבות פקע גדר מוקד נשק סיור גנרטור חירום קב"ט'],
  ['אנרגיה וסולארי', 'סולאר אנרגי טעינה'],
  ['תשתיות - דרכים ותנועה', 'כביש כבישים דרך מעגלי צומת כיכר תחבורה תח"צ תחנות מדרכ אספלט'],
  ['תשתיות - חשמל, מים, ביוב', 'מים ביוב ניקוז תשתיות תאורה מט"ש חשמל'],
  ['שכונות חדשות', 'שיכון תב"ע תב\'\'ע רמ"י מקרקעי יח"ד שכונ'],
  ['שצ"פים ושיפור פני העיר', 'שצ"פ פארק חזות משחקים'],
  ['מבני ציבור', 'מבנה מבני בינוי שיפוץ מועדון היכל אולם קהילתי מקוו'],
  ['קהילה, תרבות ורווחה', 'תרבות פסטיבל מלגות נוער קהילה רווחה חברתי ספורט'],
  ['ניהול ותפעול', 'ארגוני נכסים משאית אשפה כלבים מחשוב דיגיטל רישוי'],
];
const escRe = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CAT_RULES = CAT_WORDS.map(([cat, ws]) => [new RegExp(`(^|[^א-ת])[בהולמשכ]{0,2}(${ws.split(' ').map(escRe).join('|')})`), cat]);
function suggestCats(name) {
  const out = [];
  for (const [re, c] of CAT_RULES) if (re.test(name) && !out.includes(c)) out.push(c);
  return out.slice(0, 2);
}
const cleanName = (n) => n.replace(/^\d+\s*-\s*/, '').replace(/^(פנים|פיס|חינוך|שיכון|תחבורה)\s*-\s*/, '').replace(/''/g, '"').replace(/\s+/g, ' ').trim();

// דמיון בין שמות: מילים משותפות באורך 3 ומעלה
const words = (s) => new Set(String(s || '').replace(/["'״׳,.()\-–]/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !['השתתפות', 'משרד', 'קרית', 'ארבע', 'ממשלה', 'פרויקט'].includes(w)));
function similarity(a, b) {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let n = 0; A.forEach((w) => { if (B.has(w)) n++; });
  return n / Math.min(A.size, B.size);
}

// ===== קריאת הקובץ =====
async function loadXlsx() {
  if (window.XLSX) return window.XLSX;
  await new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'assets/vendor/xlsx.js';
    s.onload = res; s.onerror = () => rej(new Error('טעינת רכיב האקסל נכשלה'));
    document.head.appendChild(s);
  });
  return window.XLSX;
}

const N = (v) => { const x = Number(String(v ?? '').replace(/[,₪\s]/g, '')); return isNaN(x) ? 0 : x; };
const r2 = (x) => Math.round(x * 100) / 100;

export function parseReport(table) {
  const hi = table.findIndex((r) => r.some((c) => String(c).trim() === 'תבר') && r.some((c) => String(c).includes('ביצוע הכנסות')));
  if (hi < 0) throw new Error('לא נמצאה שורת כותרות מתאימה. הקובץ צריך להיות דוח תב"רים מהנהלת החשבונות (עמודות: תבר, שם תבר, כרטיס, תקציב הכנסות, ביצוע הכנסות...)');
  const h = table[hi].map((c) => String(c).trim());
  const col = (name) => { const i = h.indexOf(name); if (i < 0) throw new Error(`חסרה עמודה "${name}" בקובץ`); return i; };
  const C = { type: col('שם סוג התבר'), code: col('תבר'), name: col('שם תבר'), card: col('כרטיס'), cardName: col('שם כרטיס'),
    incB: col('תקציב הכנסות'), expB: col('תקציב הוצאות'), incX: col('ביצוע הכנסות'), expX: col('ביצוע הוצאות'), res: col('שריון'), bal: col('יתרה') };
  const T = new Map();
  for (const r of table.slice(hi + 1)) {
    const code = String(r[C.code] ?? '').trim().replace(/\.0+$/, '');
    if (!/^\d+$/.test(code)) continue; // שורות סיכום
    let t = T.get(code);
    if (!t) {
      t = { code, typeLabel: String(r[C.type]).trim(), status: ST[String(r[C.type]).trim()] || 'zero', name: String(r[C.name]).trim(), inc_b: 0, exp_b: 0, inc_x: 0, exp_x: 0, res: 0, bal: 0, lines: [] };
      T.set(code, t);
    }
    t.inc_b += N(r[C.incB]); t.exp_b += N(r[C.expB]); t.inc_x += N(r[C.incX]); t.exp_x += N(r[C.expX]); t.res += N(r[C.res]); t.bal += N(r[C.bal]);
    if (N(r[C.incB]) || N(r[C.incX])) t.lines.push({ card: String(r[C.card]).replace(/\.0+$/, ''), name: String(r[C.cardName]).trim(), budget: r2(N(r[C.incB])), actual: r2(N(r[C.incX])) });
  }
  if (!T.size) throw new Error('לא נמצאו תב"רים בקובץ');
  return [...T.values()];
}
const nhsData = (t) => ({
  nhs_name: t.name, nhs_status: t.status, income_budget: r2(t.inc_b), income_actual: r2(t.inc_x), expense_budget: r2(-t.exp_b), expense_actual: r2(-t.exp_x),
  reserved: r2(-t.res), balance: r2(t.bal), income_lines: t.lines,
});
const authsFrom = (t) => t.lines.map((l) => ({ source: sourceOf(l.name), description: `תב"ר ${t.code} · ${l.name}`, amount: l.budget, amount_received: l.actual }));
const codeRe = (code) => new RegExp(`(^|[^0-9])${code}([^0-9]|$)`);

// ===== ניתוח מול המערכת =====
export function analyze(report) {
  const codes = rows('budget_codes'), projects = rows('projects'), auths = rows('authorizations');
  const byCode = new Map(); codes.forEach((c) => byCode.set(String(c.code).trim(), c));
  const projById = new Map(projects.map((p) => [p.id, p]));
  const R = new Map(report.map((t) => [t.code, t]));
  const out = { updates: [], unmatched: [], recv: [], amounts: [], closedProjects: [], missing: [], report };

  for (const t of report) {
    const c = byCode.get(t.code);
    if (c) out.updates.push({ t, c, project: projById.get(c.project_id), changed: c.nhs_status !== t.status || Number(c.income_actual || 0) !== r2(t.inc_x) });
    else if (t.status !== 'closed') {
      const cands = projects.map((p) => ({ p, s: Math.max(similarity(t.name, p.name), similarity(t.name, p.description) * 0.8) }))
        .filter((x) => x.s >= 0.5).sort((a, b) => b.s - a.s).slice(0, 4);
      out.unmatched.push({ t, cands, cats: suggestCats(t.name) });
    }
  }
  codes.forEach((c) => { if (!R.has(String(c.code).trim())) out.missing.push({ c, project: projById.get(c.project_id) }); });

  // ביצוע הכנסות -> "התקבל" בהרשאות קיימות (לא אלה שנוצרו מדוח קודם)
  const isAuto = (a) => /^תב"ר \d+ · /.test(a.description || '');
  for (const a of auths) {
    if (isAuto(a)) {
      const m = /^תב"ר (\d+) · (.*)$/.exec(a.description); const t = m && R.get(m[1]);
      const l = t && t.lines.find((x) => x.name === m[2]);
      if (l && Number(a.amount_received || 0) !== l.actual) out.recv.push({ a, code: t.code, from: Number(a.amount_received || 0), to: l.actual, why: 'כרטיס בדוח' });
      continue;
    }
    const pCodes = codes.filter((c) => c.project_id === a.project_id).map((c) => R.get(String(c.code).trim())).filter(Boolean);
    let hit = null;
    const tagged = pCodes.find((t) => /תב"ר/.test(a.description || '') && codeRe(t.code).test(a.description || ''));
    if (tagged) {
      const sameCode = auths.filter((x) => x.project_id === a.project_id && !isAuto(x) && codeRe(tagged.code).test(x.description || '')).length;
      const l = tagged.lines.find((x) => Math.abs(x.budget - Number(a.amount)) < 1);
      if (l) hit = { t: tagged, to: l.actual, why: 'סכום זהה לכרטיס' };
      else if (sameCode === 1 && tagged.lines.length === 1) {
        hit = { t: tagged, to: r2(tagged.inc_x), why: 'תב"ר עם מקור אחד' };
        if (Math.abs(tagged.inc_b - Number(a.amount)) >= 1) out.amounts.push({ a, t: tagged, from: Number(a.amount), to: r2(tagged.inc_b), project: projById.get(a.project_id) });
      } else if (sameCode === 1 && Math.abs(tagged.inc_b - Number(a.amount)) <= Math.max(1, tagged.inc_b * 0.02)) hit = { t: tagged, to: r2(tagged.inc_x), why: 'סכום התב"ר' };
    } else {
      const ls = pCodes.flatMap((t) => t.lines.filter((x) => Math.abs(x.budget - Number(a.amount)) < 1).map((l) => ({ t, l })));
      if (ls.length === 1) hit = { t: ls[0].t, to: ls[0].l.actual, why: 'סכום זהה לכרטיס' };
    }
    if (hit && Number(a.amount_received || 0) !== hit.to) out.recv.push({ a, code: hit.t.code, from: Number(a.amount_received || 0), to: hit.to, why: hit.why, project: projById.get(a.project_id) });
  }

  // פרויקטים פעילים שכל התב"רים שלהם סגורים בדוח
  for (const p of projects) {
    if (['done', 'cancelled'].includes(p.status)) continue;
    const pc = codes.filter((c) => c.project_id === p.id).map((c) => R.get(String(c.code).trim()));
    if (pc.length && pc.every((t) => t && t.status === 'closed')) out.closedProjects.push({ p, codes: pc.map((t) => t.code) });
  }
  return out;
}

// ===== מסך =====
let state = null; // { fileName, reportDate, A, decisions }

export function renderNhsImport(el) {
  if (!canImportNhs()) { el.innerHTML = '<div class="empty">אין לך הרשאה לייבא דוחות הנהלת חשבונות. אפשר לבקש הרשאה ממנהל המערכת.</div>'; return; }
  const last = [...rows('nhs_imports')].filter((x) => (x.kind || 'nhs') === 'nhs').sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
  el.innerHTML = `<div class="page-head"><h1>ייבוא דוח הנהלת חשבונות</h1></div>
    ${!state ? uploadBox(last) : reviewHtml()}`;
  wire(el);
}

function uploadBox(last) {
  return `<div class="card nhs-upload">
    <p>מעלים את דוח התב"רים מהנהלת החשבונות (קובץ Excel, באותו מבנה כמו הדוח של 14.12.2026). המערכת תנתח אותו, תעדכן את נתוני הביצוע, תציע שיוכים ותשאל על מה שלא ברור. שום דבר לא נשמר לפני שמאשרים.</p>
    <label class="drop" id="drop">${icon('download', 28)}<b>בחירת קובץ או גרירה לכאן</b><span class="muted small">.xls / .xlsx</span><input type="file" id="nhsFile" accept=".xls,.xlsx,.csv" hidden></label>
    <label class="fld-inline">תאריך הדוח <input type="date" id="nhsDate" value="${todayISO()}"></label>
    ${last ? `<p class="muted small">ייבוא אחרון: ${fmtDate(String(last.created_at).slice(0, 10))} · ${esc(last.file_name || '')} · ${esc(rows('profiles').find((u) => u.id === last.user_id)?.full_name || '')}</p>` : ''}
  </div>`;
}

const money = (v) => `<span class="num">${fmtMoney(v)}</span>`;
function reviewHtml() {
  const { A, d } = state;
  const projOpts = [...rows('projects')].sort((a, b) => a.name.localeCompare(b.name, 'he'));
  const cats = sortedCategories();
  const catNames = [...new Set([...cats.map((c) => c.name), ...NEW_CATS])];
  const open = A.report.filter((t) => t.status !== 'closed').length;
  return `<div class="nhs-review">
    <div class="card nhs-head"><div><b>${esc(state.fileName)}</b> · דוח מ-${fmtDate(state.reportDate)}</div>
      <div class="nhs-stats">
        <span><b>${A.report.length}</b> תב"רים בדוח (${open} פתוחים)</span>
        <span><b>${A.updates.length}</b> קיימים במערכת – יתעדכנו</span>
        <span class="${A.unmatched.length ? 'warn' : ''}"><b>${A.unmatched.length}</b> פתוחים בלי פרויקט</span>
        <span><b>${A.recv.length}</b> עדכוני "התקבל"</span>
        <span><b>${A.missing.length}</b> במערכת ולא בדוח</span>
      </div>
      <button class="btn btn-sm" data-act="nhs-reset">${icon('close', 14)} קובץ אחר</button>
    </div>

    ${A.unmatched.length ? `<section class="card"><h2>${icon('alert', 18)} שאלה 1: תב"רים פתוחים שאין להם פרויקט (${A.unmatched.length})</h2>
      <p class="muted small">לכל תב"ר: לפתוח פרויקט חדש, לשייך לפרויקט קיים או לדלג. כשיש פרויקט עם שם דומה, הוא מוצע ראשון.</p>
      ${A.unmatched.map((u, i) => {
        const x = d.unmatched[i];
        return `<div class="nhs-q" data-i="${i}">
          <div class="nhs-q-head"><b class="ltr-cell">${esc(u.t.code)}</b> ${esc(u.t.name)} <span class="pill">${ST_LABEL[u.t.status]}</span>
            <span class="muted small">תקציב ${fmtMoney(u.t.inc_b)} · התקבל ${fmtMoney(u.t.inc_x)}</span></div>
          <div class="nhs-q-opts">
            <label><input type="radio" name="u${i}" value="new" ${x.mode === 'new' ? 'checked' : ''}> פרויקט חדש</label>
            <label><input type="radio" name="u${i}" value="attach" ${x.mode === 'attach' ? 'checked' : ''}> שיוך לפרויקט קיים</label>
            <label><input type="radio" name="u${i}" value="skip" ${x.mode === 'skip' ? 'checked' : ''}> לדלג</label>
          </div>
          ${x.mode === 'new' ? `<div class="nhs-q-body"><label>שם הפרויקט <input class="inl" data-f="name" value="${esc(x.name)}"></label>
            <div class="cat-pick">${catNames.map((c) => `<label class="chip ${x.cats.includes(c) ? 'on' : ''}"><input type="checkbox" data-cat="${esc(c)}" ${x.cats.includes(c) ? 'checked' : ''}>${esc(c)}</label>`).join('')}</div></div>` : ''}
          ${x.mode === 'attach' ? `<div class="nhs-q-body"><select data-f="project" data-projsel>
              <option value="">— בחירת פרויקט —</option>
              ${u.cands.length ? `<optgroup label="מוצעים (שם דומה)">${u.cands.map((c) => `<option value="${c.p.id}" ${x.project === c.p.id ? 'selected' : ''}>${esc(projLabel(c.p))}</option>`).join('')}</optgroup>` : ''}
              <optgroup label="כל הפרויקטים">${projOpts.map((p) => `<option value="${p.id}" ${x.project === p.id && !u.cands.some((c) => c.p.id === p.id) ? 'selected' : ''}>${esc(projLabel(p))}</option>`).join('')}</optgroup>
            </select></div>` : ''}
        </div>`;
      }).join('')}
    </section>` : ''}

    ${A.amounts.length ? `<section class="card"><h2>${icon('alert', 18)} שאלה 2: סכום ההרשאה שונה מהתקציב בדוח (${A.amounts.length})</h2>
      <p class="muted small">מסומן = לעדכן את סכום ההרשאה לפי הדוח (הסכום הקודם יישמר בהערות).</p>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th></th><th>תב"ר</th><th>פרויקט</th><th>במערכת</th><th>בדוח</th></tr></thead><tbody>
      ${A.amounts.map((m, i) => `<tr><td><input type="checkbox" data-amt="${i}" ${d.amounts[i] ? 'checked' : ''}></td><td class="ltr-cell">${esc(m.t.code)}</td><td>${esc(m.project?.name || '')}</td><td>${money(m.from)}</td><td>${money(m.to)}</td></tr>`).join('')}
      </tbody></table></div></section>` : ''}

    ${A.closedProjects.length ? `<section class="card"><h2>${icon('alert', 18)} שאלה 3: פרויקטים פעילים שכל התב"רים שלהם סגורים (${A.closedProjects.length})</h2>
      <p class="muted small">מסומן = לסמן את הפרויקט כ"הסתיים".</p>
      ${A.closedProjects.map((c, i) => `<label class="nhs-row"><input type="checkbox" data-done="${i}" ${d.done[i] ? 'checked' : ''}> ${esc(c.p.name)} <span class="muted small">(תב"ר ${c.codes.join(', ')})</span></label>`).join('')}
    </section>` : ''}

    <section class="card"><h2>עדכונים אוטומטיים</h2>
      <details><summary>נתוני ביצוע ל-${A.updates.length} תב"רים קיימים</summary>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>תב"ר</th><th>פרויקט</th><th>מצב</th><th>תקציב</th><th>הכנסות בפועל</th><th>הוצאות בפועל</th></tr></thead><tbody>
        ${A.updates.map((u) => `<tr class="${u.changed ? '' : 'muted'}"><td class="ltr-cell">${esc(u.t.code)}</td><td>${esc(u.project?.name || '')}</td><td>${ST_LABEL[u.t.status]}</td><td>${money(u.t.inc_b)}</td><td>${money(u.t.inc_x)}</td><td>${money(-u.t.exp_x)}</td></tr>`).join('')}
        </tbody></table></div></details>
      <details><summary>"התקבל" בהרשאות: ${A.recv.length} עדכונים</summary>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>תב"ר</th><th>הרשאה</th><th>היה</th><th>יהיה</th><th>לפי</th></tr></thead><tbody>
        ${A.recv.map((r) => `<tr><td class="ltr-cell">${esc(r.code)}</td><td>${esc(r.a.source)} · ${esc(r.a.description || '')}</td><td>${money(r.from)}</td><td>${money(r.to)}</td><td class="muted small">${esc(r.why)}</td></tr>`).join('')}
        </tbody></table></div></details>
      ${A.missing.length ? `<details><summary>${A.missing.length} תב"רים במערכת שלא מופיעים בדוח (יסומנו "לא בדוח")</summary>
        <p>${A.missing.map((m) => `<span class="pill">${esc(m.c.code)}</span> ${esc(m.project?.name || '')}`).join('<br>')}</p></details>` : ''}
    </section>

    <div class="nhs-actions"><button class="btn btn-primary btn-lg" data-act="nhs-apply">${icon('check', 18)} אישור והחלת העדכונים</button></div>
  </div>`;
}

function wire(el) {
  const file = el.querySelector('#nhsFile'), drop = el.querySelector('#drop');
  if (file) {
    file.onchange = () => file.files[0] && handleFile(el, file.files[0]);
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) handleFile(el, f); });
  }
  el.querySelectorAll('.nhs-q').forEach((q) => {
    const i = Number(q.dataset.i), x = state.d.unmatched[i];
    q.querySelectorAll('input[type=radio]').forEach((r) => { r.onchange = () => { x.mode = r.value; renderNhsImport(el); }; });
    const nm = q.querySelector('[data-f=name]'); if (nm) nm.oninput = () => { x.name = nm.value; };
    q.querySelectorAll('[data-cat]').forEach((cb) => { cb.onchange = () => { x.cats = cb.checked ? [...x.cats, cb.dataset.cat] : x.cats.filter((c) => c !== cb.dataset.cat); cb.closest('.chip').classList.toggle('on', cb.checked); }; });
    const sel = q.querySelector('[data-f=project]'); if (sel) sel.onchange = () => { x.project = sel.value; };
  });
  el.querySelectorAll('[data-amt]').forEach((cb) => { cb.onchange = () => { state.d.amounts[cb.dataset.amt] = cb.checked; }; });
  el.querySelectorAll('[data-done]').forEach((cb) => { cb.onchange = () => { state.d.done[cb.dataset.done] = cb.checked; }; });
  el.querySelector('[data-act=nhs-reset]')?.addEventListener('click', () => { state = null; renderNhsImport(el); });
  el.querySelector('[data-act=nhs-apply]')?.addEventListener('click', (e) => apply(el, e.currentTarget));
}

async function handleFile(el, f) {
  try {
    const X = await loadXlsx();
    const wb = X.read(await f.arrayBuffer(), { type: 'array' });
    const table = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
    const report = parseReport(table);
    const A = analyze(report);
    const d = {
      unmatched: A.unmatched.map((u) => ({ mode: u.cands[0]?.s >= 0.75 ? 'attach' : 'new', project: u.cands[0]?.s >= 0.75 ? u.cands[0].p.id : '', name: cleanName(u.t.name), cats: u.cats })),
      amounts: A.amounts.map(() => true),
      done: A.closedProjects.map(() => false),
    };
    state = { fileName: f.name, reportDate: el.querySelector('#nhsDate')?.value || todayISO(), A, d };
    renderNhsImport(el);
  } catch (err) { toastErr(err); }
}

function buildPlan() {
  const { A, d } = state, cats = sortedCategories();
  const plan = { file_name: state.fileName, report_date: state.reportDate, report_codes: A.report.map((t) => t.code),
    codes_update: A.updates.map((u) => ({ code: u.t.code, data: nhsData(u.t) })), codes_attach: [], projects_create: [], auths_update: [], projects_done: [] };
  A.unmatched.forEach((u, i) => {
    const x = d.unmatched[i];
    if (x.mode === 'attach') {
      if (!x.project) throw new Error(`תב"ר ${u.t.code}: לא נבחר פרויקט לשיוך`);
      const hasAuths = rows('authorizations').some((a) => a.project_id === x.project);
      plan.codes_attach.push({ project_id: x.project, code: u.t.code, description: u.t.name, data: nhsData(u.t), auths: hasAuths ? [] : authsFrom(u.t) });
    } else if (x.mode === 'new') {
      if (!x.name.trim()) throw new Error(`תב"ר ${u.t.code}: חסר שם לפרויקט החדש`);
      plan.projects_create.push({
        name: x.name.trim(), category_ids: cats.filter((c) => x.cats.includes(c.name)).map((c) => c.id), new_categories: x.cats.filter((n) => !cats.some((c) => c.name === n)),
        description: `נפתח מדוח הנהלת החשבונות (${fmtDate(state.reportDate)}).\nתב"ר ${u.t.code}: ${u.t.name}`,
        codes: [{ code: u.t.code, description: u.t.name, data: nhsData(u.t) }], auths: authsFrom(u.t),
      });
    }
  });
  const upd = new Map();
  A.recv.forEach((r) => upd.set(r.a.id, { id: r.a.id, amount_received: r.to }));
  A.amounts.forEach((m, i) => {
    if (!d.amounts[i]) return;
    const x = upd.get(m.a.id) || { id: m.a.id };
    Object.assign(x, { amount: m.to, note: `סכום עודכן לפי דוח הנה"ח ${fmtDate(state.reportDate)} (קודם: ${fmtMoney(m.from)})` });
    upd.set(m.a.id, x);
  });
  plan.auths_update = [...upd.values()];
  plan.projects_done = A.closedProjects.filter((_, i) => d.done[i]).map((c) => c.p.id);
  plan.summary = { report_tbrs: A.report.length, skipped: d.unmatched.filter((x) => x.mode === 'skip').length };
  return plan;
}

async function apply(el, btn) {
  let plan;
  try { plan = buildPlan(); } catch (err) { toastErr(err); return; }
  btn.disabled = true; btn.textContent = 'מעדכן…';
  try {
    const r = await backend.fn('nhs_apply', { plan });
    await loadAll();
    const x = r.result || {};
    state = null;
    el.innerHTML = `<div class="page-head"><h1>ייבוא דוח הנהלת חשבונות</h1></div>
      <div class="card nhs-done"><h2>${icon('check', 20)} העדכון הושלם</h2><ul>
        <li>${x.codes_updated || 0} תב"רים עודכנו בנתוני ביצוע</li>
        <li>${x.projects_created || 0} פרויקטים חדשים נפתחו, ${x.codes_attached || 0} תב"רים שויכו לפרויקטים קיימים</li>
        <li>${x.auths_created || 0} הרשאות נוצרו, ${x.auths_updated || 0} הרשאות עודכנו</li>
        ${x.projects_done ? `<li>${x.projects_done} פרויקטים סומנו כ"הסתיים"</li>` : ''}
        ${x.missing ? `<li>${x.missing} תב"רים סומנו "לא בדוח"</li>` : ''}
      </ul><a class="btn" href="#/projects">לרשימת הפרויקטים</a> <button class="btn" data-act="nhs-again">ייבוא נוסף</button></div>`;
    el.querySelector('[data-act=nhs-again]').onclick = () => renderNhsImport(el);
    toast('הדוח נקלט');
  } catch (err) { toastErr(err); btn.disabled = false; btn.textContent = 'אישור והחלת העדכונים'; }
}
