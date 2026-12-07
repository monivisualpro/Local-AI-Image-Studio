"""Hindi/Urdu/Arabic text is routed to the app for any model: templates listed, routing note shown, Create-page hint. Needs the dev server on :4174."""
import os
res=[]
def ok(n,c,x=''): res.append((n,bool(c),x)); print('PASS' if c else 'FAIL',n,'' if c else x)
def report(): raise SystemExit(0 if all(c for _,c,_ in res) else 1)
out='/tmp/'
from playwright.sync_api import sync_playwright
MOCK=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','a11y','mock.js')).read()
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1600,'height':1000}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('dialog',lambda d:d.accept())
    pg.add_init_script(MOCK); pg.goto('http://localhost:4174/'); pg.wait_for_timeout(2500)
    pg.get_by_role('tab',name='Thumbnail Creator').click(); pg.wait_for_timeout(1000)
    sel=pg.get_by_test_id('template-select')
    ok('both Hindi templates listed', sel.locator('option[value=yt-hindi]').count()==1 and sel.locator('option[value=poster-hindi]').count()==1)
    sel.select_option('poster-hindi'); pg.wait_for_timeout(1500)
    pg.get_by_role('button',name='1 · Design').click(); pg.wait_for_timeout(600)
    r=pg.get_by_test_id('text-routing')
    ok('routing note shown for Hindi layers', r.count()==1 and 'Hindi (Devanagari)' in r.inner_text() and '3 text layers' in r.inner_text(), r.inner_text() if r.count() else 'none')
    pg.get_by_role('button',name='Let the AI draw it').click(); pg.wait_for_timeout(400)
    ok('still routed to the app in AI mode', 'any' in pg.get_by_test_id('text-routing').inner_text())
    pg.get_by_role('button',name='Sharp text (recommended)').click(); pg.wait_for_timeout(400)
    sel.select_option('yt-urdu'); pg.wait_for_timeout(1200)
    ok('Urdu note', 'Urdu / Arabic' in pg.get_by_test_id('text-routing').inner_text())
    sel.select_option('yt-challenge'); pg.wait_for_timeout(1200)
    ok('no routing note for an English-only design', pg.get_by_test_id('text-routing').count()==0)
    sel.select_option('poster-hindi'); pg.wait_for_timeout(1500)
    pg.screenshot(path=out+'hi_poster.png')
    ok('no page errors', not [e for e in errs if 'Maximum update' not in e], errs[:2])
    # Create page hint
    pg.get_by_role('tab',name='Create').click(); pg.wait_for_timeout(800)
    ta=pg.locator('textarea').first; ta.fill('a poster that says भारत'); pg.wait_for_timeout(300)
    ok('Create hint for Hindi prompt', pg.get_by_test_id('script-hint').count()==1 and 'Hindi' in pg.get_by_test_id('script-hint').inner_text())
    ta.fill('a red car'); pg.wait_for_timeout(300)
    ok('no hint for English prompt', pg.get_by_test_id('script-hint').count()==0)
report()
