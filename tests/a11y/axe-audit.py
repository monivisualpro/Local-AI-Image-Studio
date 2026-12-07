"""Manual accessibility audit: runs axe-core on every page, the editor menus and dialogs.
Needs: `npm i`, a running dev server (`npx vite --port 4174`), and Python Playwright (`pip install playwright && playwright install chromium`).
Run:  python3 tests/a11y/axe-audit.py      Exit code 1 if any violation is found.
The studio bridge is mocked (tests/a11y/mock.js), so no models or engine are needed."""
import os, re, sys
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
MOCK = open(os.path.join(HERE, 'mock.js')).read()
AXE = open(os.path.join(ROOT, 'node_modules', 'axe-core', 'axe.min.js')).read()
URL = os.environ.get('URL', 'http://localhost:4174/')
RUN = "async()=>{const r=await axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa','best-practice']});return r.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,help:v.help,ex:v.nodes.slice(0,2).map(n=>n.target.join(' '))}))}"
SETUP = """()=>{const e=window.__editor;const D=e.doc.constructor;const d=new D(400,300,'t');
const c=document.createElement('canvas');c.width=400;c.height=300;const x=c.getContext('2d');x.fillStyle='#456';x.fillRect(0,0,400,300);
d.addImage(c,'Pic','image',false);d.commit('setup');e.setDoc(d);e.emit();}"""
bad = 0
def audit(pg, label):
    global bad
    pg.evaluate(AXE); r = pg.evaluate(RUN)
    print(('FAIL ' if r else 'ok   ') + label)
    for v in r:
        bad += 1; print('   ', v['impact'], v['id'], v['n'], v['help'], v['ex'])
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1600, 'height': 1000})
    pg.add_init_script(MOCK); pg.goto(URL); pg.wait_for_timeout(2500)
    for t in ['Create', 'Thumbnail Creator', 'AI Editor', 'Gallery', 'Models']:
        pg.get_by_role('tab', name=t).first.click(); pg.wait_for_timeout(1200); audit(pg, t)
    pg.get_by_role('tab', name='Create').first.click()
    for t in ['Image to Image', 'Batch Prompt']:
        pg.get_by_role('tab', name=t).first.click(); pg.wait_for_timeout(1000); audit(pg, 'Create / ' + t)
    pg.get_by_role('tab', name='Models').first.click(); pg.get_by_role('tab', name='Environment').first.click(); pg.wait_for_timeout(800); audit(pg, 'Environment')
    pg.get_by_role('tab', name='Thumbnail Creator').click(); pg.wait_for_timeout(800)
    for st in ['1 · Design', '2 · Text']:
        pg.get_by_role('button', name=st).first.click(); pg.wait_for_timeout(400); audit(pg, 'Thumbnail ' + st)
    pg.get_by_role('tab', name='AI Editor').click(); pg.wait_for_timeout(1200); pg.evaluate(SETUP); pg.wait_for_timeout(600); audit(pg, 'Editor with a picture')
    pg.evaluate("()=>window.__registry.run('window-float-layers')"); pg.wait_for_timeout(500); audit(pg, 'Editor with a floating panel')
    pg.locator('[data-testid=panel-menu-layers]').click(); pg.wait_for_timeout(300); audit(pg, 'Floating panel menu open'); pg.keyboard.press('Escape'); pg.mouse.click(300, 600); pg.wait_for_timeout(300)
    pg.evaluate("()=>window.__registry.run('window-dock-all-floating')"); pg.evaluate("()=>window.__registry.run('window-panels-to-icons')"); pg.wait_for_timeout(500); audit(pg, 'Icon-only docks')
    pg.locator('[data-testid=icon-layers]').click(); pg.wait_for_timeout(400); audit(pg, 'Icon dock fly-out open'); pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    pg.evaluate("()=>window.__registry.run('window-panels-to-icons')"); pg.wait_for_timeout(400)
    pg.evaluate("()=>window.__registry.run('prefs-pen-tablet')"); pg.wait_for_timeout(700); audit(pg, 'Pen settings and test pad'); pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    bar = pg.locator('[data-testid=menu-bar] button[aria-haspopup=menu]'); n = bar.count()
    for k in range(n - 1):
        nm = bar.nth(k).inner_text().strip(); bar.nth(k).click(); pg.wait_for_timeout(250); audit(pg, 'Editor menu ' + nm); pg.keyboard.press('Escape'); pg.mouse.click(5, 500)
    for dlg in ['Keyboard Shortcuts', 'About', 'Image Size', 'Canvas Size', 'Preferences']:
        for k in range(n - 1):
            bar.nth(k).click(); pg.wait_for_timeout(150)
            it = pg.get_by_role('menuitem', name=re.compile(dlg))
            if it.count():
                it.first.click(); pg.wait_for_timeout(600); audit(pg, 'Editor dialog ' + dlg); pg.keyboard.press('Escape'); pg.wait_for_timeout(300); break
            pg.mouse.click(5, 500)
    b.close()
print('violations:', bad); sys.exit(1 if bad else 0)
