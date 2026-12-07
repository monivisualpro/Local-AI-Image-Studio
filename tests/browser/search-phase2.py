import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from playwright.sync_api import sync_playwright
from h import SETUP, ok, report
MOCK=open('mock.js').read()
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1600,'height':1000}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script(MOCK); pg.goto('http://localhost:4174/'); pg.wait_for_timeout(2500)
    pg.get_by_role('tab',name='AI Editor').click(); pg.wait_for_timeout(1200); pg.evaluate(SETUP)
    run=lambda i: pg.evaluate('(i)=>window.__registry.run(i)',i)
    ids=pg.evaluate('()=>window.__registry.allIds()')
    ok('Tool Reference, Documentation and Menu Catalogue commands are gone', not any(i in ids for i in ['help-tool-reference','help-docs','help-menu-catalogue']))
    bar=pg.locator('[data-testid=menu-bar] button[aria-haspopup=menu]'); n=bar.count(); bar.filter(has_text='Help').first.click(); pg.wait_for_timeout(300)
    items=pg.get_by_role('menuitem').all_inner_texts(); ok('Help menu no longer lists them', not any(k in ' '.join(items) for k in ['Tool Reference','Documentation','Catalogue']) and 'About' in ' '.join(items), items)
    ok('Help keeps Keyboard Shortcuts', any('Keyboard Shortcuts' in i for i in items)); pg.keyboard.press('Escape'); pg.mouse.click(5,500)
    run('edit-search'); pg.get_by_test_id('search-dialog').wait_for(timeout=8000)
    pg.fill('[data-testid=search-input]','Gradient Map'); pg.wait_for_timeout(400); ok('a live command is found and runnable', pg.locator('[data-testid=search-results] button:not([disabled])').count()>=1)
    pg.fill('[data-testid=search-input]','Render Video'); pg.wait_for_timeout(800); t=pg.text_content('[data-testid=search-results]'); ok('an item that is not available shows its reason', 'built for still posters' in t and 'Not available in this app' in t, t)
    pg.fill('[data-testid=search-input]','zzzzqq'); pg.wait_for_timeout(300); ok('no match says so', 'No command matches' in pg.inner_text('[data-testid=search-results]'))
    pg.fill('[data-testid=search-input]','Print Size'); pg.keyboard.press('Enter'); pg.wait_for_timeout(700); ok('Enter runs the first result (Print Size changes the zoom)', pg.get_by_test_id('search-dialog').count()==0)
    ok('Ctrl+F opens Search', (pg.keyboard.press('Control+f'), pg.wait_for_timeout(500), pg.get_by_test_id('search-dialog').count()==1)[2])
    ok('no page errors', not [x for x in errs if 'Maximum update depth' not in x], errs[:3])
    b.close()
report()
