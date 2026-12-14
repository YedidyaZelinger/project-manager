import { inviteParagraphs, protocolIntroParagraphs, SIGNATURE } from './texts.js';
// הפקת מסמכי וורד: מצע לדיון ופרוטוקול. פונקציות טהורות שמקבלות את ספריית docx ונתונים מוכנים.

const FONT = 'Arial';

function helpers(d) {
  const run = (text, o = {}) => new d.TextRun({
    text: String(text ?? ''), rightToLeft: true, font: FONT,
    bold: !!o.bold, boldComplexScript: !!o.bold,
    size: o.size || 22, sizeComplexScript: o.size || 22, color: o.color,
  });
  const para = (parts, o = {}) => new d.Paragraph({
    bidirectional: true,
    alignment: o.center ? d.AlignmentType.CENTER : undefined,
    spacing: { after: o.after ?? 80, before: o.before ?? 0 },
    children: (Array.isArray(parts) ? parts : [parts]).map((p) => (typeof p === 'string' ? run(p, o) : p)),
    keepNext: !!o.keepNext,
  });
  const lines = (text, o = {}) => String(text || '').split('\n').map((l) => para(l, o));
  const h1 = (t) => para(run(t, { bold: true, size: 36, color: '1E3A8A' }), { center: true, after: 120 });
  const h2 = (t) => para(run(t, { bold: true, size: 28, color: '1E3A8A' }), { before: 240, after: 100, keepNext: true });
  const h3 = (t) => para(run(t, { bold: true, size: 24 }), { before: 160, after: 60, keepNext: true });
  const label = (l, v) => para([run(l + ': ', { bold: true }), run(v)]);
  const cell = (t, o = {}) => new d.TableCell({
    children: lines(t, { size: 20, bold: o.head, after: 0 }),
    shading: o.head ? { fill: 'DBEAFE', type: d.ShadingType.CLEAR, color: 'auto' } : o.fill ? { fill: o.fill, type: d.ShadingType.CLEAR, color: 'auto' } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    width: o.w ? { size: o.w, type: d.WidthType.PERCENTAGE } : undefined,
  });
  const table = (head, rowsArr, widths = []) => new d.Table({
    visuallyRightToLeft: true,
    width: { size: 100, type: d.WidthType.PERCENTAGE },
    rows: [
      new d.TableRow({ tableHeader: true, children: head.map((h, i) => cell(h, { head: true, w: widths[i] })) }),
      ...rowsArr.map((r) => new d.TableRow({ cantSplit: true, children: r.map((c, i) => cell(c?.text ?? c, { w: widths[i], fill: c?.fill })) })),
    ],
  });
  const spacer = () => para('', { after: 60 });
  return { run, para, lines, h1, h2, h3, label, table, spacer };
}

function makeDoc(d, children) {
  return new d.Document({
    creator: 'מערכת ניהול פרויקטים',
    styles: { default: { document: { run: { font: FONT, size: 22 } } } },
    sections: [{
      properties: { page: { margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 } } },
      children,
    }],
  });
}

/* data = { subject, date, from, to, location, participants:[{name,title,email}],
   items:[{name, manager, status, health, progress, openTasks, lateTasks, slot}] } */
export function buildAgenda(d, data) {
  const { h1, label, para, run, spacer } = helpers(d);
  const W = [17, 4, 30, 13, 10, 10, 16]; // משתתפים, #, פרויקט, סטטוס, התקדמות, משימות, זמן
  const border = { style: d.BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };
  const borders = { top: border, bottom: border, left: border, right: border };
  const P = (runs, o = {}) => new d.Paragraph({ bidirectional: true, alignment: o.center ? d.AlignmentType.CENTER : undefined, spacing: { after: 0 }, children: runs });
  const R = (text, o = {}) => run(text, { size: o.size || 20, bold: o.bold, color: o.color });
  const cell = (paras, o = {}) => new d.TableCell({
    children: paras, borders, rowSpan: o.rowSpan, columnSpan: o.columnSpan,
    verticalAlign: o.vcenter ? d.VerticalAlign.CENTER : undefined,
    shading: o.fill ? { fill: o.fill, type: d.ShadingType.CLEAR, color: 'auto' } : undefined,
    margins: { top: 70, bottom: 70, left: 100, right: 100 },
    width: o.w ? { size: o.w, type: d.WidthType.PERCENTAGE } : undefined,
  });
  const head = new d.TableRow({ tableHeader: true, children: ['משתתפים', '#', 'נושא / פרויקט', 'סטטוס', 'ביצוע', 'משימות פתוחות', 'שעה'].map((h, i) => cell([P([R(h, { bold: true })], { center: i !== 2 })], { fill: 'DBEAFE', w: W[i] })) });

  // קבוצות רצופות של פרויקטים עם אותם משתתפים (בין הפסקות) – עמודת המשתתפים ממוזגת לאורכן
  const rowsOut = [head];
  let n = 0;
  const items = data.items;
  for (let k = 0; k < items.length; k++) {
    const it = items[k];
    if (it.isBreak) {
      rowsOut.push(new d.TableRow({ cantSplit: true, children: [cell([
        P([R(`☕  ${it.label || 'הפסקה'}`, { bold: true, size: 22, color: '9A3412' }), R(it.slot ? `   ${it.slot}` : '', { bold: true, color: '9A3412' })]),
        ...(it.note ? [P([R(it.note, { color: '9A3412' })])] : []),
      ], { columnSpan: 7, fill: 'FFEDD5' })] }));
      continue;
    }
    const key = (it.teamList || []).join('|');
    let span = 1;
    if (k === 0 || items[k - 1].isBreak || (items[k - 1].teamList || []).join('|') !== key) {
      while (k + span < items.length && !items[k + span].isBreak && (items[k + span].teamList || []).join('|') === key) span++;
    } else span = 0; // התא כבר ממוזג מהשורה הקודמת
    const cells = [];
    if (span) {
      cells.push(cell([
        P([R('צוות קבוע', { color: '475569' })]),
        ...(it.teamList?.length ? [P([R('+ ', { bold: true }), R(it.teamList.join(', '), { bold: true })])] : []),
      ], { rowSpan: span > 1 ? span : undefined, w: W[0], fill: it.teamList?.length ? 'EEF2FF' : 'F8FAFC', vcenter: true }));
    }
    cells.push(
      cell([P([R(String(++n))], { center: true })], { w: W[1] }),
      cell([P([R(it.name, { bold: true })]), ...(it.manager ? [P([R(`מנהל: ${it.manager}`, { size: 18, color: '64748B' })])] : [])], { w: W[2] }),
      cell([P([R(`${it.status} · ${it.health}`)], { center: true })], { w: W[3] }),
      cell([P([R(it.progress == null ? '—' : it.progress + '%')], { center: true })], { w: W[4] }),
      cell([P([R(`${it.openTasks}${it.lateTasks ? ` (${it.lateTasks} באיחור)` : ''}`)], { center: true })], { w: W[5] }),
      cell([P([R(it.slot || '')], { center: true })], { w: W[6] }),
    );
    rowsOut.push(new d.TableRow({ cantSplit: true, children: cells }));
  }

  const children = [
    h1('מצע לדיון'),
    para(run(data.subject, { bold: true, size: 28 }), { center: true, after: 200 }),
    ...inviteParagraphs(data).map((t, k) => para(run(t, { size: 22 }), { after: k === 0 ? 120 : 80 })),
    ...SIGNATURE.map((t, k) => para(run(t, { size: 22, bold: k > 0 }), { before: k === 0 ? 120 : 0, after: 0 })),
    para([run('איך לקרוא את הטבלה: ', { bold: true, size: 20 }), run(`עמודת "משתתפים" מציינת מי נדרש לכל חלק בישיבה. הצוות הקבוע${data.core?.length ? ` (${data.core.join(', ')})` : ''} משתתף בכל הנושאים, ובהדגשה מופיעים האנשים שמצטרפים לאותם נושאים בלבד. שורות ההפסקה המודגשות מסמנות החלפת משתתפים.`, { size: 20 })], { before: 120, after: 160 }),
    new d.Table({ visuallyRightToLeft: true, width: { size: 100, type: d.WidthType.PERCENTAGE }, rows: rowsOut }),
    spacer(),
    para(run('המצע הופק ממערכת ניהול הפרויקטים.', { size: 18, color: '6B7280' }), { before: 200 }),
  ];
  return makeDoc(d, children);
}

/* data = { subject, date, from, to, location, participants, generalNotes,
   projects:[{name, manager, status, health, progress, budget:{approved,reported,received}, notes, decisions, projectNotes, lateMilestones}],
   byResponsible:[{name, tasks:[{title, project, due, late, status}]}] } */
export function buildProtocol(d, data) {
  const { h1, h2, h3, label, table, para, run, lines, spacer } = helpers(d);
  const children = [
    h1('פרוטוקול ישיבת סטטוס פרויקטים'),
    para(run(data.subject, { bold: true, size: 28 }), { center: true, after: 240 }),
    ...protocolIntroParagraphs(data).map((t, k) => para(run(t, { size: 22, bold: k === 0 }), { after: 80 })),
    ...(data.location ? [label('מקום', data.location)] : []),
    ...(data.generalNotes ? [h2('הערות כלליות'), ...lines(data.generalNotes)] : []),
    h2('הפרויקטים שנדונו'),
  ];
  data.projects.forEach((p, i) => {
    children.push(h3(`${i + 1}. ${p.name}`));
    children.push(para([run('מנהל: ', { bold: true }), run(p.manager || '—'), run('   סטטוס: ', { bold: true }), run(`${p.status} · ${p.health}`), run('   התקדמות: ', { bold: true }), run(p.progress == null ? '—' : p.progress + '%')]));
    children.push(para([run('תקציב: ', { bold: true }), run(`מאושר ${p.budget.approved} · דווח ${p.budget.reported} · התקבל ${p.budget.received}`)]));
    if (p.lateMilestones) children.push(para(run(`אבני דרך באיחור: ${p.lateMilestones}`, { color: 'B91C1C' })));
    if (p.skipped) children.push(para(run('הפרויקט לא נדון בישיבה זו (דילוג).', { bold: true, color: 'B45309' })));
    if (p.notes) { children.push(para(run('עיקרי הדיון:', { bold: true }))); children.push(...lines(p.notes)); }
    if (p.decisions) { children.push(para(run('החלטות:', { bold: true }))); children.push(...lines(p.decisions)); }
    if (!p.notes && !p.decisions && !p.skipped) children.push(para(run('לא נרשמו הערות.', { color: '6B7280' })));
  });
  children.push(h2('רשימת משימות לפי גורם אחראי'));
  children.push(para(run('משימות פתוחות מכלל הפרויקטים, נכון למועד סיום הישיבה.', { size: 20, color: '6B7280' })));
  if (!data.byResponsible.length) children.push(para('אין משימות פתוחות.'));
  for (const g of data.byResponsible) {
    children.push(h3(`${g.name} (${g.tasks.length})`));
    if (g.tasks.length) {
      children.push(table(['משימה', 'פרויקט', 'תאריך יעד', 'סטטוס'],
        g.tasks.map((t) => [t.title, t.project, t.late ? { text: `${t.due} – באיחור`, fill: 'FEE2E2' } : (t.due || '—'), t.status]), [44, 26, 16, 14]));
    } else children.push(para(run('אין משימות פתוחות.', { color: '6B7280' })));
    children.push(spacer());
  }
  return makeDoc(d, children);
}

// טעינת הספרייה בדפדפן רק כשצריך
export async function loadDocx() {
  if (window.docx) return window.docx;
  await new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'assets/vendor/docx.js';
    s.onload = res; s.onerror = () => rej(new Error('טעינת רכיב המסמכים נכשלה'));
    document.head.appendChild(s);
  });
  return window.docx;
}
