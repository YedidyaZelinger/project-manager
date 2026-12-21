# הפקת מדריך PDF להרשמה ושימוש, מתוך תוכן המדריכים שבמערכת (assets/js/content/help.js)
# הרצה: python3 docs/guide/build_pdf.py  → docs/guide/out/מדריך הרשמה ושימוש.pdf
import json, subprocess, os, re, html, asyncio, datetime
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
data = json.loads(subprocess.check_output(['node', '--input-type=module', '-e',
    f"import('{ROOT}/assets/js/content/help.js').then(m=>console.log(JSON.stringify({{g:m.GUIDES,n:m.WHATSNEW}})))"]))
GUIDES = {g['id']: g for g in data['g']}
MARK = json.load(open(os.path.join(HERE, 'markers.json')))

def fmt(s):
    s = html.escape(s, quote=False)
    s = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', s)
    return re.sub(r'`(.+?)`', r'<span class="kb">\1</span>', s)

NEED = {'meet': 'למנהל המערכת ולעורכים שקיבלו גישה לישיבות', 'merkava': 'בהרשאה ייעודית: מיצוי תקציבים',
        'nhs': 'בהרשאה ייעודית: ייבוא הנה״ח', 'admin': 'למנהל המערכת', 'manage': 'בהרשאה ייעודית: הוספת/מחיקת פרויקטים',
        'edit': 'לעורכים ולמנהל המערכת'}

CROPS = {'join': (430, 0, 740, 900), 'login': (440, 90, 560, 720)}
def figure(img, caption='', w=1600, h=900):
    ms = MARK.get(img, [])
    if img in CROPS:
        from PIL import Image
        cx, cy, cw, ch = CROPS[img]
        src = Image.open(os.path.join(HERE, 'img', img + '.jpg')); k = src.width / (1440 if img == 'login' else 1600)
        src.crop((round(cx * k), round(cy * k), round((cx + cw) * k), round((cy + ch) * k))).save(os.path.join(HERE, 'img', img + '_c.jpg'), quality=85)
        ms = [{'r': [m['r'][0] - cx, m['r'][1] - cy, m['r'][2], m['r'][3]], 't': m['t']} for m in ms]
        img, w, h = img + '_c', cw, ch
    dots = ''.join(f'<i class="dot" style="right:{(1 - (m["r"][0] + m["r"][2]) / w) * 100:.2f}%;top:{m["r"][1] / h * 100:.2f}%">{i + 1}</i>'
                   f'<i class="box" style="left:{m["r"][0] / w * 100:.2f}%;top:{m["r"][1] / h * 100:.2f}%;width:{m["r"][2] / w * 100:.2f}%;height:{m["r"][3] / h * 100:.2f}%"></i>'
                   for i, m in enumerate(ms))
    legend = ''.join(f'<li><i>{i + 1}</i>{fmt(m["t"])}</li>' for i, m in enumerate(ms))
    narrow = ' narrow' if w < h * 1.2 else ''
    return f'''<figure class="{narrow}"><div class="shot"><img src="img/{img}.jpg">{dots}</div>
      {f'<ol class="legend">{legend}</ol>' if legend else ''}{f'<figcaption>{caption}</figcaption>' if caption else ''}</figure>'''

def guide(gid, img=None, extra=''):
    g = GUIDES[gid]
    out = f'<section class="guide"><div class="ghead"><h2>{html.escape(g["title"])}</h2>'
    if g['need'] != 'all': out += f'<div class="need">🔒 {NEED[g["need"]]}</div>'
    if g.get('intro'): out += f'<p class="intro">{fmt(g["intro"])}</p>'
    if img: out += figure(img)
    out += '</div>'
    for b in g['blocks']:
        if 'tip' in b: out += f'<div class="tip">💡 {fmt(b["tip"])}</div>'; continue
        badge = f' <span class="need-s">🔒 {NEED[b["need"]]}</span>' if b.get('need') else ''
        out += f'<h3>{html.escape(b["h"])}{badge}</h3>'
        out += (f'<ol>{"".join(f"<li>{fmt(s)}</li>" for s in b["steps"])}</ol>' if len(b['steps']) > 1 else f'<p>{fmt(b["steps"][0])}</p>')
    return out + extra + '</section>'

ROLES = [('מנהל מערכת', 'הכול: עריכה, ישיבות, משתמשים והרשאות, יומן פעולות'), ('עורך', 'עריכת כל הפרויקטים והקטגוריות; מסך ישיבות – בסימון "ישיבות"'),
         ('מנהל פרויקט', 'רואה ועורך רק פרויקטים שהוא מנהל או חבר בצוות שלהם'), ('צופה', 'צפייה בלבד')]
today = datetime.date.today()
MONTHS = ['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר']

phones = '<div class="phones">' + ''.join(f'<img src="img/{m}.jpg">' for m in ['m_my', 'm_dash', 'm_proj']) + '</div>'
body = f'''
<section class="cover">
  <div class="cv-top">מועצה מקומית קרית ארבע</div>
  <h1>מערכת ניהול פרויקטים</h1>
  <div class="cv-sub">מדריך הרשמה ושימוש</div>
  <div class="cv-shot"><img src="img/my.jpg"></div>
  <div class="cv-date">{MONTHS[today.month - 1]} {today.year}</div>
</section>

<section class="toc">
  <h2>תוכן העניינים</h2>
  <div class="part">חלק א׳ – הרשמה וכניסה</div>
  <ol><li>מה במערכת ומי רואה מה</li><li>הצטרפות וכניסה</li><li>עבודה מהטלפון</li></ol>
  <div class="part">חלק ב׳ – שימוש במערכת</div>
  <ol start="4"><li>הדף שלי</li><li>דשבורד</li><li>רשימת הפרויקטים</li><li>דף פרויקט</li><li>תקציב: הרשאות ותב״רים</li><li>אבני דרך וגאנט</li><li>משימות</li>
  <li>ישיבות סטטוס: הכנה</li><li>ישיבות סטטוס: ניהול ופרוטוקול</li><li>מיצוי תקציבים (מרכב״ה)</li><li>ייבוא דוח הנהלת חשבונות</li><li>הגדרות</li><li>משתמשים והרשאות</li><li>יומן פעולות וביטול פעולות</li><li>שאלות נפוצות</li></ol>
  <div class="tip">💡 המדריך המלא והמעודכן נמצא גם בתוך המערכת: בתפריט ← <span class="kb">מדריכים ועדכונים</span>. שם מופיע גם <b>מה חדש</b> בכל עדכון.</div>
  <p class="note">צילומי המסך במדריך מציגים נתוני דוגמה. מספרים בעיגול צהוב על צילום מסך מוסברים ברשימה שמתחתיו.</p>
</section>

<div class="part-title">חלק א׳ – הרשמה וכניסה</div>
<section class="guide"><h2>מה במערכת ומי רואה מה</h2>
  <p class="intro">מקום אחד לכל הפרויקטים של המועצה: פרויקטים וקטגוריות, הרשאות תקציביות ותב״רים, אבני דרך וגאנט, משימות ואחראים, ישיבות סטטוס, מיצוי תקציבים מול מרכב״ה ונתוני הנהלת החשבונות.</p>
  <h3>סוגי הרשאה</h3>
  <table class="roles"><tr><th>הרשאה</th><th>מה אפשר</th></tr>{''.join(f'<tr><td>{a}</td><td>{b}</td></tr>' for a, b in ROLES)}</table>
  <p>בנוסף, מנהל המערכת יכול לתת לכל משתמש הרשאות ייעודיות: <b>הוספת/מחיקת פרויקטים</b>, <b>מיצוי תקציבים</b>, <b>ייבוא הנה״ח</b> ו<b>ישיבות</b> (לעורכים בלבד). מסך שאין לכם הרשאה אליו פשוט לא יופיע בתפריט.</p>
</section>
{guide('start', 'join', figure('login', 'מסך הכניסה'))}
<section class="guide"><div class="ghead"><h2>עבודה מהטלפון</h2>{phones}</div>
  <p>המערכת מותאמת לטלפון. בתחתית המסך: הדף שלי, דשבורד, פרויקטים ומשימות; הכפתור <span class="kb">עוד</span> פותח את שאר המסכים, כולל מדריכים ועדכונים.</p></section>

<div class="part-title">חלק ב׳ – שימוש במערכת</div>
{guide('my', 'my')}{guide('dashboard', 'dashboard')}{guide('projects', 'projects')}{guide('project', 'project')}{guide('budget', 'budget')}
{guide('gantt', 'gantt')}{guide('tasks', 'tasks')}{guide('meetings', 'meeting')}{guide('run', 'run1')}{guide('merkava', 'merkava')}{guide('nhs', 'nhs')}
{guide('settings')}{guide('users', 'users')}{guide('audit')}{guide('faq')}
<section class="end"><h2>צריכים עזרה?</h2><p>פנו למנהל המערכת. את המדריכים המעודכנים תמצאו תמיד במערכת, בתפריט <span class="kb">מדריכים ועדכונים</span>.</p></section>
'''
CSS = open(os.path.join(HERE, 'guide.css')).read()
doc = f'<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8"><link rel="stylesheet" href="heebo.css"><style>{CSS}</style></head><body>{body}</body></html>'
open(os.path.join(HERE, 'guide.html'), 'w').write(doc)

async def pdf():
    from playwright.async_api import async_playwright
    os.makedirs(os.path.join(HERE, 'out'), exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page()
        await pg.goto('file://' + os.path.join(HERE, 'guide.html')); await pg.evaluate('document.fonts.ready'); await pg.wait_for_timeout(500)
        foot = '<div style="width:100%;font-size:8px;color:#64748b;text-align:center;font-family:sans-serif"><span class="pageNumber"></span></div>'
        await pg.pdf(path=os.path.join(HERE, 'out', 'מדריך הרשמה ושימוש - מערכת ניהול פרויקטים.pdf'), format='A4', print_background=True,
                     margin={'top': '14mm', 'bottom': '16mm', 'left': '14mm', 'right': '14mm'}, display_header_footer=True, header_template='<div></div>', footer_template=foot)
        await b.close()
asyncio.run(pdf())
print('ok')
