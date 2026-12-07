import os, sys, json
sys.path.insert(0, os.path.dirname(__file__))
from playwright.sync_api import sync_playwright
from h import ok, report
MOCK=open('mock.js').read()
PNG=bytes.fromhex('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5f645400000000049454e44ae426082')
rows=[{'id':f'r{i}','prompt':f'Prompt number {i}','status':s,**({'itemId':f'g{i}'} if s=='done' else {}),**({'error':'Out of memory'} if s=='error' else {})} for i,s in enumerate(['done','done','error','done','pending','done'])]
GAL=[{'id':f'g{i}','createdAt':'2026-12-06T00:00:00Z','favorite':False,'bytes':1,'prompt':f'Prompt number {i}','negative':'','modelId':'m1','modelName':'Mock Model','mode':'txt2img','width':512,'height':512,'seed':100+i,'steps':4,'cfg':1,'sampler':'euler','strength':None,'refCount':0,'seconds':1} for i in [0,1,3,5]]
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1500,'height':950}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.route('**/__img/**', lambda r: r.fulfill(status=200, content_type='image/png', body=PNG))
    pg.add_init_script(MOCK)
    pg.add_init_script("window.__studioBase=location.origin+'/__img/';(()=>{const o=window.studio;const g={list:async()=>({total:4,items:"+json.dumps(GAL)+"}),favorite:async()=>true,remove:async()=>true,reveal:async()=>true,export:async()=>null,count:async()=>4};window.studio=new Proxy(o,{get:(t,k)=>k==='gallery'?g:t[k]});window.studio.isDesktop=true})()")
    pg.add_init_script("localStorage.setItem('studio.batch.v1',"+json.dumps(json.dumps({'kind':'images','rows':rows,'runName':'t'}))+")")
    pg.goto('http://localhost:4174/'); pg.wait_for_timeout(2500)
    pg.get_by_role('tab',name='Batch Prompt').first.click(); pg.wait_for_timeout(1500)
    T=lambda t: pg.locator(f'[data-testid="{t}"]')
    ok('results grid is shown with one cell per prompt', T('batch-grid').is_visible() and T('batch-cell').count()==6, T('batch-cell').count())
    ok('finished cells show a picture, failed shows the reason', T('batch-cell').nth(0).locator('img').count()==1 and 'Out of memory' in T('batch-cell').nth(2).inner_text() and T('batch-cell').nth(4).locator('img').count()==0)
    ok('the old one-row-per-prompt list is gone (prompts are edited inside the grid cells)', pg.get_by_text('Prompts (6)').count()==1 and pg.locator('input[placeholder="Prompt"]').count()==0 and T('batch-cell').nth(0).locator('textarea').count()==1)
    T('batch-cell').nth(4).locator('textarea').fill('edited prompt'); pg.wait_for_timeout(200)
    ok('a prompt can be edited in its cell', T('batch-cell').nth(4).locator('textarea').input_value()=='edited prompt')
    T('batch-cell').nth(4).get_by_role('button',name='Remove prompt 5').click(); pg.wait_for_timeout(200)
    ok('a cell can be removed with its X', T('batch-cell').count()==5)
    # real grid: several cells on the same row
    ys=[T('batch-cell').nth(i).bounding_box()['y'] for i in range(4)]
    ok('cells sit in a multi-column grid', ys[0]==ys[1]==ys[2]==ys[3], ys)
    w0=T('batch-cell').nth(0).bounding_box()['width']
    T('batch-grid-size').fill('4'); pg.wait_for_timeout(300); w4=T('batch-cell').nth(0).bounding_box()['width']
    T('batch-grid-size').fill('0'); pg.wait_for_timeout(300); w0b=T('batch-cell').nth(0).bounding_box()['width']
    ok('size slider changes cell width (bigger step -> wider)', w4>w0*1.2 and w0b<w0, (w0b,w0,w4))
    ok('size is remembered', pg.evaluate("()=>localStorage.getItem('studio.batch.grid')")=='0')
    T('batch-filter-failed').click(); pg.wait_for_timeout(200); ok('Failed filter shows only the failed one', T('batch-cell').count()==1 and T('batch-cell').first.get_attribute('data-status')=='error')
    T('batch-filter-done').click(); pg.wait_for_timeout(200); ok('Made filter shows 4', T('batch-cell').count()==4)
    T('batch-filter-all').click(); pg.wait_for_timeout(200)
    # preview
    T('batch-cell').nth(3).locator('button[title="Click to preview"]').click(); pg.wait_for_timeout(500)
    v=pg.get_by_role('dialog',name='Image viewer'); ok('clicking a picture opens the viewer', v.is_visible())
    ok('viewer shows that picture (prompt 3 = third finished one)', 'Prompt number 3' in v.inner_text() or v.locator('img[alt="Prompt number 3"]').count()==1, v.inner_text()[:200])
    pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(300); ok('arrow key moves to the next finished picture (skipping failed/pending)', v.locator('img[alt="Prompt number 5"]').count()==1)
    pg.keyboard.press('ArrowLeft'); pg.keyboard.press('ArrowLeft'); pg.wait_for_timeout(300); ok('arrow left steps back in batch order', v.locator('img[alt="Prompt number 1"]').count()==1)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300); ok('Escape closes the viewer', pg.get_by_role('dialog',name='Image viewer').count()==0)
    # keyboard access
    T('batch-cell').nth(0).locator('button[title="Click to preview"]').focus(); pg.keyboard.press('Enter'); pg.wait_for_timeout(400); ok('a cell can be opened with the keyboard', pg.get_by_role('dialog',name='Image viewer').count()==1); pg.keyboard.press('Escape')
    AXE=open(os.path.join(os.path.dirname(__file__),'..','..','node_modules','axe-core','axe.min.js')).read(); pg.evaluate(AXE)
    v=pg.evaluate("async()=>{const r=await axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa','best-practice']});return r.violations.map(x=>x.id+': '+x.nodes.length)}")
    ok('axe: no accessibility violations on the Batch page with the grid', not v, v)
    ok('no page errors', not errs, errs)
    pg.screenshot(path='/tmp/batchgrid.png'); b.close()
report()
