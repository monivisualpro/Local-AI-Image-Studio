"""Keyboard behaviour of the welcome dialog: focus moves in, Tab/Shift+Tab stay inside, and the first Tab stop shows a focus ring. Needs the dev server on :4174."""
import os,sys
from playwright.sync_api import sync_playwright
res=[]
def ok(n,c,x=''): res.append((n,bool(c),x))
def report():
    for n,c,x in res: print('PASS' if c else 'FAIL',n,'' if c else x)
    sys.exit(0 if all(c for _,c,_ in res) else 1)
MOCK=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'mock.js')).read().replace("acknowledgedNotice:true","acknowledgedNotice:false")
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1400,'height':900})
    pg.add_init_script(MOCK); pg.goto('http://localhost:4174/'); pg.wait_for_timeout(2500)
    d=pg.get_by_role('dialog')
    ok('welcome dialog is modal',d.count()==1 and d.get_attribute('aria-modal')=='true')
    ok('focus moved into dialog', pg.evaluate("document.querySelector('[role=dialog]').contains(document.activeElement)"))
    for i in range(6): pg.keyboard.press('Tab')
    ok('Tab stays inside', pg.evaluate("document.querySelector('[role=dialog]').contains(document.activeElement)"))
    for i in range(6): pg.keyboard.press('Shift+Tab')
    ok('Shift+Tab stays inside', pg.evaluate("document.querySelector('[role=dialog]').contains(document.activeElement)"))
    # keyboard-only tab reach
    pg.keyboard.press('Tab'); ring=pg.evaluate("(()=>{const e=document.activeElement;const c=getComputedStyle(e);return c.outlineStyle+' '+c.outlineWidth})()")
    ok('visible focus ring on first Tab stop', 'solid' in ring and not ring.endswith(' 0px'), ring)
report()
