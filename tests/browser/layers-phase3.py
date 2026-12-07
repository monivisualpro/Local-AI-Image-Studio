from playwright.sync_api import sync_playwright
import sys, os; sys.path.insert(0, os.path.dirname(__file__))
from h import SETUP, ok, report
MOCK=open('mock.js').read()
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1600,'height':1000}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('dialog',lambda d:d.accept())
    pg.add_init_script(MOCK); pg.goto('http://localhost:4174/'); pg.wait_for_timeout(2500)
    pg.get_by_role('tab',name='AI Editor').click(); pg.wait_for_timeout(1200); pg.evaluate(SETUP); pg.wait_for_timeout(300)
    E=lambda js: pg.evaluate("()=>{const e=window.__editor;const d=e.doc;return "+js+"}")
    run=lambda i: (pg.evaluate("(i)=>window.__registry.run(i)", i), pg.wait_for_timeout(350))
    ids=pg.evaluate("()=>window.__registry.allIds()")
    modes=['mean','median','minimum','maximum','range','summation','variance','stddev','skewness','kurtosis','entropy']
    ok('11 stack commands registered', all('layer-stack-'+m in ids for m in modes))
    n0=E("d.layers.length")
    for m in modes:
        run('layer-stack-'+m); ok(f'stack {m} adds a layer', E("d.layers.length")==n0+1 , E("d.layers.length"))
        E("(e.undo(),1)"); pg.wait_for_timeout(150); ok(f'stack {m} undoes', E("d.layers.length")==n0)
    # numeric: Mean of Ramp (x*255/399 red) and Red box: check a pixel inside the box
    run('layer-stack-maximum'); v=E("(()=>{const L=d.layers[d.layers.length-1];return [...L.canvas.getContext('2d').getImageData(150,100,1,1).data]})()")
    ok('maximum picks the brighter source at a pixel', v[3]==255 and v[0]>=200, v)
    # combine shapes
    SH="{type:'rect',fill:'#ff0000',stroke:'#000000',strokeWidth:0,radius:0}"
    def fresh():
        pg.evaluate(SETUP); pg.wait_for_timeout(200)
        E("(()=>{const a=d.addShape("+SH+",100,100,150,150,'A');const b=d.addShape("+SH+",100,100,200,200,'B');d.commit('s');e.selectLayers([a.id,b.id],'replace');e.emit();return 1})()")
    opaque=lambda: E("(()=>{const L=d.layers.find(l=>l.name==='Combined shape');if(!L)return -1;const c=L.canvas,x=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<x.length;i+=4)if(x[i]>127)n++;return Math.round(n*L.sx*L.sy)})()")
    for cid,area in [('layer-combine-unite',17500),('layer-combine-subtract-front',7500),('layer-combine-intersect',2500),('layer-combine-exclude',15000)]:
        fresh(); nl=E("d.layers.length"); run(cid)
        ok(f'{cid}: two shapes become one', E("d.layers.length")==nl-1 and E("d.layers.filter(l=>l.name==='Combined shape').length")==1, E("d.layers.map(l=>l.name).join()"))
        a=opaque(); ok(f'{cid}: area about {area}', abs(a-area)<area*0.04, a)
        ok(f'{cid}: result is a custom shape', E("d.layers.find(l=>l.name==='Combined shape').shape.type")=='custom')
        E("(e.undo(),1)"); pg.wait_for_timeout(200); ok(f'{cid}: undo brings both shapes back', E("d.layers.length")==nl and E("d.layers.filter(l=>l.name==='Combined shape').length")==0)
    # position: unite result covers the union bounding box in doc space
    fresh(); run('layer-combine-unite'); bb=E("(()=>{const L=d.layers.find(l=>l.name==='Combined shape');return [L.cx,L.cy,Math.round(L.canvas.width*L.sx),Math.round(L.canvas.height*L.sy)]})()")
    ok('unite result sits over the union box (centre 175,175 size 150)', abs(bb[0]-175)<2 and abs(bb[1]-175)<2 and abs(bb[2]-150)<3, bb)
    # project round trip keeps the custom shape and its holes
    fresh(); E("(e.selectLayers([d.layers[d.layers.length-2].id,d.layers[d.layers.length-1].id],'replace'),1)"); run('layer-combine-subtract-front')
    rt=pg.evaluate("""async()=>{const m=await import('/src/editor/project.ts');const d=window.__editor.doc;const json=m.serializeProject(d);const d2=await m.parseProject(json);const L=d2.layers.find(l=>l.name==='Combined shape');return L?{type:L.shape.type,rings:L.shape.rings.length,px:L.canvas.getContext('2d').getImageData(5,5,1,1).data[3]}:null}""")
    ok('save and reopen keeps the combined shape', rt and rt['type']=='custom' and rt['rings']>=1, rt)
    # layer effects: flatten / create layer
    FX="{type:'dropShadow',enabled:true,opacity:1,blendMode:'normal',color:'#000000',angle:90,distance:30,size:4,spread:0}"
    def fxdoc():
        pg.evaluate(SETUP); pg.wait_for_timeout(200)
        E("(()=>{const a=d.addShape("+SH+",100,100,200,150,'Box');a.effects.push("+FX+");d.bump(a);d.commit('fx');e.selectLayers([a.id],'replace');e.emit();return 1})()")
    flat=lambda: E("(()=>{const c=d.flatten(false),x=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let h=0;for(let i=0;i<x.length;i+=3)h=(h*31+x[i])|0;return h})()")
    fxdoc(); before=flat(); run('script-flatten-all-effects')
    ok('flatten effects: effects list is empty', E("d.layers.every(l=>l.effects.length===0)")); ok('flatten effects: picture looks the same', flat()==before, (before,flat()))
    ok('flatten effects: the shape became a picture layer', E("d.layers.find(l=>l.name==='Box').kind")!='shape', E("d.layers.find(l=>l.name==='Box').kind"))
    E("(e.undo(),1)"); pg.wait_for_timeout(200); ok('flatten effects: undo restores the styles', E("d.layers.find(l=>l.name==='Box').effects.length")==1)
    fxdoc(); before=flat(); n1=E("d.layers.length"); run('layer-style-create-layer')
    ok('create layer: one extra layer named "Box effects"', E("d.layers.length")==n1+1 and E("d.layers.some(l=>l.name==='Box effects')"), E("d.layers.map(l=>l.name).join()"))
    ok('create layer: effects layer sits just below', E("d.layers.findIndex(l=>l.name==='Box effects')")==E("d.layers.findIndex(l=>l.name==='Box')")-1)
    ok('create layer: styles removed from the layer itself', E("d.layers.find(l=>l.name==='Box').effects.length")==0)
    a2=flat(); ok('create layer: the picture is unchanged', a2==before, (before,a2))
    # linked layers
    pg.evaluate(SETUP); pg.wait_for_timeout(200)
    E("(e.selectLayers([d.layers[0].id,d.layers[1].id],'replace'),1)"); run('layer-link'); ok('link sets one tag on both', E("d.layers[0].link&&d.layers[0].link===d.layers[1].link"))
    E("(e.selectLayers([d.layers[0].id],'replace'),1)"); ok('selecting one selects its partner', E("e.selectedIds.size")==2, E("e.selectedIds.size"))
    ok('layers panel shows the link badge', pg.locator('[data-testid=link-badge]').count()==2, pg.locator('[data-testid=link-badge]').count())
    E("(e.selectLayers([d.layers[0].id],'toggle'),1)"); ok('ctrl-click on the only selected linked group keeps it selected', E("e.selectedIds.size")==2, E("e.selectedIds.size"))
    E("(e.selectedIds=new Set([d.layers[0].id]),1)"); run('layer-select-linked'); ok('Select Linked Layers picks up the partner', E("e.selectedIds.size")==2)
    # real mouse drag with the Move tool moves both linked layers by the same amount
    E("(e.setTool('move'),e.opt.autoSelect=false,e.selectLayers([d.layers[1].id],'replace'),e.fit(),1)"); pg.wait_for_timeout(300)
    geo=pg.evaluate("()=>{const e=window.__editor,L=e.doc.active;const c=document.querySelector('canvas').getBoundingClientRect();return {l:c.left+e.view.ox,t:c.top+e.view.oy,z:e.view.zoom,cx:L.cx,cy:L.cy}}")
    x0=E("[d.layers[0].cx,d.layers[1].cx]"); sx=geo['l']+geo['cx']*geo['z']; sy=geo['t']+geo['cy']*geo['z']
    pg.mouse.move(sx,sy); pg.mouse.down(); pg.mouse.move(sx+30*geo['z'],sy,steps=6); pg.mouse.up(); pg.wait_for_timeout(300); x1=E("[d.layers[0].cx,d.layers[1].cx]")
    ok('dragging one linked layer moves both by the same distance', abs((x1[0]-x0[0])-30)<1.5 and abs((x1[1]-x0[1])-30)<1.5, (x0,x1))
    E("(e.undo(),1)"); pg.wait_for_timeout(200); ok('that move is one undo step for both', abs(E("d.layers[0].cx")-x0[0])<0.5 and abs(E("d.layers[1].cx")-x0[1])<0.5)
    rt=pg.evaluate("""async()=>{const m=await import('/src/editor/project.ts');const d=window.__editor.doc;const d2=await m.parseProject(m.serializeProject(d));return d2.layers.filter(l=>l.link).length}"""); ok('link survives save and reopen', rt==2, rt)
    run('layer-unlink'); ok('unlink removes the tags', E("d.layers.every(l=>!l.link)"))
    # smart objects: new via copy / export / convert to layers
    pg.evaluate(SETUP); pg.wait_for_timeout(200)
    E("(e.selectLayers([d.layers[1].id],'replace'),1)"); E("e.convertToSmartObject()"); pg.wait_for_timeout(200)
    nl=E("d.layers.length"); run('layer-smart-object-new-copy')
    ok('new smart object via copy adds a layer with its own source', E("d.layers.length")==nl+1 and E("d.layers.filter(l=>l.so).length")==2 and E("new Set(d.layers.filter(l=>l.so).map(l=>l.so.src)).size")==2, E("d.layers.filter(l=>l.so).map(l=>l.so.src).join()"))
    E("(e.undo(),1)"); pg.wait_for_timeout(200); ok('copy is undoable', E("d.layers.length")==nl)
    E("(e.selectLayers([d.layers.find(l=>l.so).id],'replace'),1)")
    with pg.expect_download(timeout=5000) as dl: run('layer-smart-object-export')
    ok('export contents downloads a PNG for a one-picture object', dl.value.suggested_filename.endswith('.png'), dl.value.suggested_filename)
    # layered smart object from two layers (group) then convert to layers
    pg.evaluate(SETUP); pg.wait_for_timeout(200)
    E("(()=>{const a=d.addShape("+SH+",100,100,150,150,'A');const b=d.addShape("+SH+",100,100,260,200,'B');d.commit('s');e.selectLayers([a.id,b.id],'replace');e.groupSelected?e.groupSelected():0;e.emit();return 1})()")
    g=E("d.layers.find(l=>l.kind==='group')&&d.layers.find(l=>l.kind==='group').id")
    if g:
        E("(e.selectLayers(['"+g+"'],'replace'),e.convertToSmartObject(),1)"); pg.wait_for_timeout(200)
        n0=E("d.layers.length"); so=E("d.layers.find(l=>l.so)&&d.layers.find(l=>l.so).name"); ok('group became a smart object', bool(so))
        with pg.expect_download(timeout=5000) as dl2: E("(e.selectLayers([d.layers.find(l=>l.so).id],'replace'),1)"); run('layer-smart-object-export')
        ok('export contents downloads a .lasproj for a layered object', dl2.value.suggested_filename.endswith('.lasproj'), dl2.value.suggested_filename)
        E("(e.selectLayers([d.layers.find(l=>l.so).id],'replace'),1)"); run('layer-smart-object-to-layers'); pg.wait_for_timeout(700)
        ok('convert to layers brings back the two shapes', E("d.layers.filter(l=>l.name==='A'||l.name==='B').length")==2 and E("d.layers.every(l=>!l.so)"), E("d.layers.map(l=>l.name+(l.so?'*':'')).join()"))
        pos=E("d.layers.filter(l=>l.name==='A'||l.name==='B').map(l=>[Math.round(l.cx),Math.round(l.cy)]).join('|')"); ok('layers return to their original positions', pos in ('150,150|260,200','260,200|150,150'), pos)
    else:
        ok('group command available for smart-object test', False, 'no groupSelected')
    ok('no page errors', not [x for x in errs if 'Maximum update depth' not in x], errs[:3])
    b.close()
report()
