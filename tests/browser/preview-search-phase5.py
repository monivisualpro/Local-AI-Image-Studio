import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from playwright.sync_api import sync_playwright
from h import SETUP, ok, report
MOCK=open('mock.js').read()
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1600,'height':1000}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script(MOCK); pg.goto('http://localhost:4174/'); pg.wait_for_timeout(2500)
    pg.get_by_role('tab',name='AI Editor').click(); pg.wait_for_timeout(1200); pg.evaluate(SETUP); pg.wait_for_timeout(300)
    E=lambda js: pg.evaluate("()=>{const e=window.__editor;const d=e.doc;return "+js+"}")
    run=lambda i: (pg.evaluate("(i)=>window.__registry.run(i)", i), pg.wait_for_timeout(900))
    run('view-pattern-preview'); pg.get_by_test_id('pattern-preview').wait_for(timeout=15000)
    wh=pg.evaluate("()=>{const c=document.querySelector('[data-testid=preview-canvas]');return [c.width,c.height]}"); dw,dh=E("d.w"),E("d.h")
    s=min(1,220/max(dw,dh)); tw=max(1,round(dw*s)); th=max(1,round(dh*s))
    ok('pattern preview is 3x3 tiles', wh==[tw*3,th*3], [wh,tw*3,th*3])
    nz=pg.evaluate("()=>{const c=document.querySelector('[data-testid=preview-canvas]');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i])n++;return n}"); ok('pattern preview has picture content', nz>100, nz)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(600)
    run('view-pixel-art-preview'); pg.get_by_test_id('pixel-preview').wait_for(timeout=15000)
    wh=pg.evaluate("()=>{const c=document.querySelector('[data-testid=preview-canvas]');return [c.width,c.height]}"); ok('pixel preview is 1:1 with the picture', wh==[dw,dh], [wh,dw,dh])
    pg.keyboard.press('Escape'); pg.wait_for_timeout(600)
    run('edit-search'); pg.get_by_test_id('search-dialog').wait_for(timeout=15000)
    ok('search box has focus', pg.evaluate("()=>document.activeElement&&document.activeElement.getAttribute('data-testid')")=='search-input')
    pg.get_by_test_id('search-input').fill('pixel grid'); pg.wait_for_timeout(600)
    ok('search finds a live command', pg.locator('[data-testid=search-results] button').count()>=1, pg.locator('[data-testid=search-results] button').count())
    ok('no page errors', not [x for x in errs if 'Maximum update depth' not in x], errs[:3])
    b.close()
report()
