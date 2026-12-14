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
  const { h1, h2, label, table, para, run, spacer } = helpers(d);
  const children = [
    h1('מצע לדיון'),
    para(run(data.subject, { bold: true, size: 28 }), { center: true, after: 240 }),
    label('מועד הדיון', data.date),
    label('שעות', `${data.from || ''}${data.to ? ' – ' + data.to : ''}`),
    ...(data.location ? [label('מקום', data.location)] : []),
    ...(data.core?.length ? [h2('צוות קבוע (בכל הנושאים)'), para(data.core.join(', '))] : []),
    h2('משתתפים'),
    ...(data.participants.length ? data.participants.map((p) => para(`• ${p.name}${p.title ? ` – ${p.title}` : ''}`)) : [para('—')]),
    h2('סדר היום'),
    table(['#', 'פרויקט', 'משתתפים בנושא', 'סטטוס', 'התקדמות', 'משימות פתוחות', 'זמן'],
      (() => { let n = 0; return data.items.map((it) => (it.isBreak
        ? [{ text: '', fill: 'F1F5F9' }, { text: it.name, fill: 'F1F5F9' }, { text: '', fill: 'F1F5F9' }, { text: '', fill: 'F1F5F9' }, { text: '', fill: 'F1F5F9' }, { text: '', fill: 'F1F5F9' }, { text: it.slot || '', fill: 'F1F5F9' }]
        : [String(++n), it.name, it.team || 'צוות קבוע', `${it.status} · ${it.health}`, it.progress == null ? '—' : it.progress + '%', `${it.openTasks}${it.lateTasks ? ` (${it.lateTasks} באיחור)` : ''}`, it.slot || ''])); })(),
      [5, 26, 20, 14, 9, 12, 14]),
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
    label('מועד', `${data.date}${data.from ? `, ${data.from}${data.to ? ' – ' + data.to : ''}` : ''}`),
    ...(data.location ? [label('מקום', data.location)] : []),
    label('משתתפים', data.participants.map((p) => p.name).join(', ') || '—'),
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
