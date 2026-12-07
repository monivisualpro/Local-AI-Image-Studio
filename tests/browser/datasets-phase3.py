import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from playwright.sync_api import sync_playwright
from h import SETUP, ok, report
MOCK=open('mock.js').read()
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1600,'height':1000}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('dialog',lambda d:d.accept())
    pg.add_init_script(MOCK); pg.goto('http://localhost:4174/'); pg.wait_for_timeout(2500)
    pg.get_by_role('tab',name='AI Editor').click(); pg.wait_for_timeout(1200); pg.evaluate(SETUP); pg.wait_for_timeout(300)
    E=lambda js: pg.evaluate("()=>{const e=window.__editor;const d=e.doc;return "+js+"}")
    run=lambda i: (pg.evaluate("(i)=>window.__registry.run(i)", i), pg.wait_for_timeout(500))
    def dlg(vals=None):
        d=pg.get_by_role('dialog'); d.wait_for(timeout=3000)
        for k,v in (vals or {}).items():
            el=d.get_by_label(k, exact=True)
            if el.evaluate("e=>e.tagName")=='SELECT': el.select_option(v)
            else: el.fill(str(v))
        d.get_by_role('button',name='OK',exact=True).click(); pg.wait_for_timeout(700)
    ids=pg.evaluate("()=>window.__registry.allIds()")
    ok('data set commands registered', all(i in ids for i in ['image-variables-define','image-data-sets','image-apply-data-set','file-export-data-sets']))
    pg.evaluate("async()=>{const e=window.__editor;await e.doc.addText('Hello');e.doc.commit('t');e.emit()}"); pg.wait_for_timeout(500)
    sel=lambda n: E("(e.selectLayers([d.layers.find(l=>l.name==='"+n+"').id],'replace'),1)")
    sel('Red'); run('image-variables-define'); dlg({'Variable type':'visibility','Variable name':'Badge'})
    ok('Red becomes visibility variable Badge', E("d.layers.find(l=>l.name==='Red').variable?.name")=='Badge')
    tn=E("d.layers.find(l=>l.kind==='text').name"); sel(tn); run('image-variables-define'); dlg({'Variable type':'text','Variable name':'Title'})
    ok('text layer becomes text variable', E("d.layers.find(l=>l.kind==='text').variable?.kind")=='text')
    sel('Ramp'); run('image-variables-define'); d=pg.get_by_role('dialog'); opts=d.get_by_label('Variable type',exact=True).evaluate("e=>[...e.options].map(o=>o.value)"); d.get_by_role('button',name='Cancel').click() if d.get_by_role('button',name='Cancel').count() else pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    ok('picture option offered for image layers, text option not', 'pixel' in opts and 'text' not in opts, opts)
    run('image-data-sets'); dlg({'Action':'capture','Name':'Original'})
    ok('capture saves a data set', E("d.dataSets.length")==1 and E("d.dataSets[0].values.Title")=='Hello' and E("d.dataSets[0].values.Badge")=='true', E("JSON.stringify(d.dataSets.map(s=>[s.name,Object.keys(s.values)]))"))
    E("(d.dataSets.push({name:'Sale',values:{Badge:'false',Title:'Big Sale'}}),1)")
    run('image-apply-data-set'); dlg({'Data set':'Sale'})
    ok('apply: badge hidden and text replaced', E("d.layers.find(l=>l.name==='Red').visible")==False and E("d.layers.find(l=>l.kind==='text').text.text")=='Big Sale', E("[d.layers.find(l=>l.name==='Red').visible,d.layers.find(l=>l.kind==='text').text.text]"))
    E("(e.undo(),1)"); pg.wait_for_timeout(600)
    ok('undo restores badge and text', E("d.layers.find(l=>l.name==='Red').visible")==True and E("d.layers.find(l=>l.kind==='text').text.text")=='Hello', E("[d.layers.find(l=>l.name==='Red').visible,d.layers.find(l=>l.kind==='text').text.text]"))
    # pixel apply + restore via module
    r=pg.evaluate("""async()=>{const m=await import('/src/editor/commandsData.ts');const e=window.__editor,d=e.doc;const L=d.layers.find(l=>l.name==='Ramp');L.variable={name:'Photo',kind:'pixel'};
      const c=document.createElement('canvas');c.width=10;c.height=10;const x=c.getContext('2d');x.fillStyle='#00ff00';x.fillRect(0,0,10,10);
      const px=()=>[...L.canvas.getContext('2d').getImageData(200,150,1,1).data];const before=px();
      const res=await m.applyDataSet(e,{name:'p',values:{Photo:c.toDataURL()}});const mid=px();await res.restore();return {before,mid,after:px(),applied:res.applied}}""")
    ok('pixel replacement fills the layer and restore brings it back', r['mid'][1]>200 and r['mid'][0]<30 and r['after']==r['before'] and r['applied']==['Photo'], r)
    # save/reopen
    rt=pg.evaluate("""async()=>{const m=await import('/src/editor/project.ts');const d=window.__editor.doc;const d2=await m.parseProject(m.serializeProject(d));return {sets:d2.dataSets.map(s=>s.name),v:d2.layers.filter(l=>l.variable).map(l=>l.variable.name)}}""")
    ok('save and reopen keeps sets and variables', 'Sale' in rt['sets'] and 'Badge' in rt['v'] and 'Title' in rt['v'], rt)
    # duplicate name refused
    sel('Ramp'); run('image-variables-define'); dlg({'Variable type':'visibility','Variable name':'Badge'}); ok('duplicate variable name refused', E("d.layers.find(l=>l.name==='Ramp').variable.name")=='Photo')
    ok('no page errors', not [x for x in errs if 'Maximum update depth' not in x], errs[:3])
    b.close()
report()
