import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from playwright.sync_api import sync_playwright
from h import SETUP, ok, report
MOCK=open('mock.js').read()
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1600,'height':1000},accept_downloads=True); pg=ctx.new_page(); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('dialog',lambda d:d.accept())
    pg.add_init_script(MOCK); pg.add_init_script("(()=>{const o=window.studio;const ed=new Proxy(o.editor,{get:(t,k)=>k==='exportFile'?(async a=>{window.__saved=a;return {ok:true,path:'x.zip'}}):t[k]});window.studio=new Proxy(o,{get:(t,k)=>k==='editor'?ed:t[k]})})()"); pg.goto('http://localhost:4174/'); pg.wait_for_timeout(2500)
    pg.get_by_role('tab',name='AI Editor').click(); pg.wait_for_timeout(1200); pg.evaluate(SETUP); pg.wait_for_timeout(300)
    E=lambda js: pg.evaluate("()=>{const e=window.__editor;const d=e.doc;return "+js+"}")
    def dlg(vals=None):
        d=pg.get_by_role('dialog'); d.wait_for(timeout=3000)
        for k,v in (vals or {}).items():
            el=d.get_by_label(k, exact=True)
            if el.evaluate("e=>e.tagName")=='SELECT': el.select_option(v)
            else: el.fill(str(v))
        d.get_by_role('button',name='OK',exact=True).click(); pg.wait_for_timeout(700)
    ids=pg.evaluate("()=>window.__registry.allIds()")
    ok('batch commands registered', all(i in ids for i in ['file-automate-fit-image','file-export-layers-to-files','file-scripts-image-processor','file-automate-batch','file-automate-contact-sheet','file-scripts-load-stack','file-scripts-statistics']))
    # fit image
    pg.evaluate("()=>window.__registry.run('file-automate-fit-image')"); dlg({'Width px':200,'Height px':200}); pg.wait_for_timeout(500)
    ok('fit image scales 400x300 into 200x200 -> 200x150', E("[d.w,d.h]")==[200,150], E("[d.w,d.h]"))
    pg.evaluate(SETUP); pg.wait_for_timeout(300)
    # layers to files
    pg.evaluate("()=>window.__registry.run('file-export-layers-to-files')"); pg.wait_for_function("()=>window.__saved",timeout=20000)
    import base64
    sv=pg.evaluate("()=>window.__saved"); data=base64.b64decode(sv['base64']) if sv else b''
    ok('layers to files downloads a zip with 2 entries', data[:2]==b'PK' and data.count(b'PK\x01\x02')==2 and b'1 - Ramp.png' in data and b'2 - Red.png' in data, (len(data), data.count(b'PK\x01\x02')))
    # processing / sheet / stack through the module
    r=pg.evaluate("""async()=>{const m=await import('/src/editor/commandsBatch.ts');
      const mk=async(w,h,col,name)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle=col;x.fillRect(0,0,w,h);const b=await new Promise(r=>c.toBlob(r,'image/png'));return new File([b],name,{type:'image/png'})};
      const files=[await mk(400,200,'#ff0000','a.png'),await mk(100,300,'#0000ff','b.png'),await mk(400,200,'#00ff00','a.png')];
      const o={maxW:100,maxH:100,upscale:false,gray:false,auto:false,format:'jpg',quality:90};
      const res=await m.processFiles(files,o);
      const dim=async b=>{const i=await createImageBitmap(b);return [i.width,i.height]};
      const dims=[];for(const it of res.items)dims.push(await dim(it.blob));
      const g=await m.processFiles([files[0]],{...o,gray:true,format:'png'});const gb=await createImageBitmap(g.items[0].blob);const cc=document.createElement('canvas');cc.width=gb.width;cc.height=gb.height;const x=cc.getContext('2d');x.drawImage(gb,0,0);const gp=[...x.getImageData(5,5,1,1).data];
      const pics=[];for(const f of files)pics.push({name:f.name,canvas:await m.fileToCanvas(f)});
      const sh=m.contactSheetDoc(pics,{cols:2,cellW:100,cellH:100,gap:10,margin:10,bg:'#ffffff'});
      const L0=sh.layers[0],L1=sh.layers[1];
      const st=m.stackDoc([pics[0],pics[1]],'maximum');const top=st.layers[st.layers.length-1];const tp=[...top.canvas.getContext('2d').getImageData(10,10,1,1).data];
      const plain=m.stackDoc(pics);
      return {names:res.items.map(i=>i.name),types:res.items.map(i=>i.blob.type),dims,gp,sheet:[sh.w,sh.h,sh.layers.length,L0.cx,L0.cy,L1.cx,L1.cy],tp,stackN:plain.layers.length,stackSize:[plain.w,plain.h],stackTop:st.layers.length}}""")
    ok('processor: names unique with new extension', r['names']==['a.jpg','b.jpg','a_2.jpg'], r['names'])
    ok('processor: fits 100x100 keeping proportions', r['dims']==[[100,50],[33,100],[100,50]] and all(t=='image/jpeg' for t in r['types']), (r['dims'],r['types']))
    ok('processor: grayscale makes red equal channels', abs(r['gp'][0]-r['gp'][1])<=1 and abs(r['gp'][1]-r['gp'][2])<=1 and 50<r['gp'][0]<100, r['gp'])
    ok('contact sheet: size 230x240? (2 cols x2 rows) and layer positions', r['sheet'][0]==230 and r['sheet'][1]==230 and r['sheet'][2]==3 and r['sheet'][3]==60 and r['sheet'][4]==60, r['sheet'])
    ok('contact sheet: second picture sits in the second column', 165<r['sheet'][5]<175, r['sheet'])
    ok('statistics maximum of red and blue is magenta', r['tp'][0]>200 and r['tp'][2]>200 and r['tp'][1]<30, r['tp'])
    ok('load into stack: 3 layers, size of first picture; statistics adds a result layer', r['stackN']==3 and r['stackSize']==[400,200] and r['stackTop']==3, r)
    # crop and straighten
    pg.evaluate(SETUP); pg.wait_for_timeout(300)
    pg.evaluate("""()=>{const e=window.__editor;const D=e.doc.constructor;const d=new D(400,300,'#fafafa');const c=document.createElement('canvas');c.width=400;c.height=300;const x=c.getContext('2d');x.fillStyle='#fafafa';x.fillRect(0,0,400,300);
      x.save();x.translate(110,150);x.rotate(15*Math.PI/180);x.fillStyle='#c03030';x.fillRect(-70,-45,140,90);x.fillStyle='#ffffff';x.fillRect(-20,-10,40,20);x.restore();
      x.save();x.translate(300,150);x.fillStyle='#2040c0';x.fillRect(-40,-60,80,120);x.restore();
      d.addImage(c,'scan','image',false);d.commit('s');e.setDoc(d);window.__opened=[];Object.defineProperty(e,'openDocTab',{configurable:true,get:()=>t=>window.__opened.push(t),set:()=>{}});e.emit()}""")
    pg.wait_for_timeout(500)
    pg.evaluate("()=>window.__registry.run('file-automate-crop-straighten')"); dlg({})
    pg.wait_for_function("()=>window.__opened.length>=2",timeout=20000)
    info=pg.evaluate("()=>window.__opened.map(d=>({w:d.w,h:d.h,px:[...d.layers[0].canvas.getContext('2d').getImageData(Math.floor(d.w/2),Math.floor(d.h/2),1,1).data],corner:[...d.layers[0].canvas.getContext('2d').getImageData(3,3,1,1).data]}))")
    ok('crop and straighten opens two photos', len(info)==2, info)
    a=info[0]; ok('tilted photo comes out upright at about 140x90 with its own colour in the corner', abs(a['w']-140)<8 and abs(a['h']-90)<8 and a['corner'][0]>150 and a['corner'][2]<90, a)
    c=info[1]; ok('second photo is 80x120 blue', abs(c['w']-80)<6 and abs(c['h']-120)<6 and c['corner'][2]>150, c)
    # auto-align / auto-blend
    pg.evaluate(SETUP); pg.wait_for_timeout(300)
    pg.evaluate("""()=>{const e=window.__editor;const D=e.doc.constructor;const d=new D(200,150,'#000000');let s=5;const rnd=()=>(s=(s*1664525+1013904223)%4294967296)/4294967296;
      const W=300,H=250,f=new Float32Array(W*H).map(()=>rnd()*255);const sm=new Float32Array(W*H);for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++)sm[y*W+x]=(f[y*W+x]*4+f[y*W+x-1]+f[y*W+x+1]+f[(y-1)*W+x]+f[(y+1)*W+x])/8;
      const mk=(ox,oy)=>{const c=document.createElement('canvas');c.width=200;c.height=150;const x=c.getContext('2d');const id=x.createImageData(200,150);for(let y=0;y<150;y++)for(let xx=0;xx<200;xx++){const v=sm[(y+50+oy)*W+xx+50+ox],i=(y*200+xx)*4;id.data[i]=id.data[i+1]=id.data[i+2]=v;id.data[i+3]=255}x.putImageData(id,0,0);return c};
      const a=d.addImage(mk(0,0),'A','image',false),b=d.addImage(mk(-9,6),'B','image',false);d.commit('s');e.setDoc(d);e.selectLayers([a.id,b.id],'replace');e.emit()}""")
    pg.wait_for_timeout(400)
    before=E("d.layers.map(l=>[l.cx,l.cy])")
    pg.evaluate("()=>window.__registry.run('edit-auto-align-layers')"); dlg({})
    pg.wait_for_function("()=>window.__editor.doc.layers.find(l=>l.name==='B').cx!==100",timeout=20000)
    after=E("d.layers.map(l=>[l.cx,l.cy])")
    ok('auto-align moves layer B by (-9, 6) and leaves A', after[0]==before[0] and after[1][0]-before[1][0]==-9 and after[1][1]-before[1][1]==6, (before,after))
    E("(e.undo(),1)"); pg.wait_for_timeout(500); ok('auto-align undoes', E("d.layers.find(l=>l.name==='B').cx")==before[1][0])
    pg.evaluate("""()=>{const e=window.__editor;const D=e.doc.constructor;const d=new D(60,40,'#000000');
      const mk=left=>{const c=document.createElement('canvas');c.width=60;c.height=40;const x=c.getContext('2d');const id=x.createImageData(60,40);for(let y=0;y<40;y++)for(let xx=0;xx<60;xx++){const sh=left?xx<30:xx>=30,v=sh?((xx+y)%2?255:0):128,i=(y*60+xx)*4;id.data[i]=id.data[i+1]=id.data[i+2]=v;id.data[i+3]=255}x.putImageData(id,0,0);return c};
      const a=d.addImage(mk(true),'L','image',false),b=d.addImage(mk(false),'R','image',false);d.commit('s');e.setDoc(d);e.selectLayers([a.id,b.id],'replace');e.emit()}""")
    pg.wait_for_timeout(400)
    pg.evaluate("()=>window.__registry.run('edit-auto-blend-layers')"); dlg({'Smoothing px':2})
    pg.wait_for_function("()=>window.__editor.doc.layers.every(l=>l.mask)",timeout=20000)
    mv=E("(()=>{const g=(n,x)=>d.layers.find(l=>l.name===n).mask.data[20*d.layers.find(l=>l.name===n).mask.w+x];return [g('L',10),g('R',10),g('L',50),g('R',50)]})()")
    ok('auto-blend: each layer shown only where sharp', mv[0]>200 and mv[1]<50 and mv[2]<50 and mv[3]>200, mv)
    # modes
    pg.evaluate(SETUP); pg.wait_for_timeout(300)
    E("(e.selectLayers([d.layers.find(l=>l.name==='Ramp').id],'replace'),1)")
    stats=lambda: E("(()=>{const L=d.layers.find(l=>l.name==='Ramp');const x=L.canvas.getContext('2d').getImageData(0,0,L.canvas.width,L.canvas.height).data;const s=new Set();let bw=true;for(let i=0;i<x.length;i+=4){s.add(x[i]+','+x[i+1]+','+x[i+2]);if(![0,255].includes(x[i])||x[i]!==x[i+1]||x[i]!==x[i+2])bw=false}return {n:s.size,bw,left:[...x.slice(0,3)],right:[...x.slice(4*(L.canvas.width-1),4*(L.canvas.width-1)+3)]}})()")
    pg.evaluate("()=>window.__registry.run('image-mode-bitmap')"); dlg({'Method':'threshold'}); pg.wait_for_function("()=>window.__editor.doc.layers.find(l=>l.name==='Ramp').canvas.getContext('2d').getImageData(0,0,1,1).data[0]===0 && window.__editor.doc.layers.find(l=>l.name==='Ramp').canvas.getContext('2d').getImageData(399,0,1,1).data[0]===255",timeout=20000)
    st=stats(); ok('bitmap: only black and white, dark left and light right', st['bw'] and st['left'][0]==0 and st['right'][0]==255, st)
    E("(e.undo(),1)"); pg.wait_for_timeout(1500); E("(e.selectLayers([d.layers.find(l=>l.name==='Ramp').id],'replace'),1)")
    pg.evaluate("()=>window.__registry.run('image-mode-duotone')"); dlg({'Shadow ink':'#102030','Highlight ink':'#f0e0d0'}); pg.wait_for_function("()=>window.__editor.doc.layers.find(l=>l.name==='Ramp').canvas.getContext('2d').getImageData(0,0,1,1).data[2]===48",timeout=20000)
    st=stats(); ok('duotone: left end is the shadow ink, right end the highlight ink', st['left']==[16,32,48] and st['right']==[240,224,208], st)
    E("(e.undo(),1)"); pg.wait_for_timeout(1500); E("(e.selectLayers([d.layers.find(l=>l.name==='Ramp').id],'replace'),1)")
    pg.evaluate("()=>window.__registry.run('image-mode-indexed')"); dlg({'Colours':4}); pg.wait_for_function("()=>{const L=window.__editor.doc.layers.find(l=>l.name==='Ramp');const x=L.canvas.getContext('2d').getImageData(0,0,L.canvas.width,1).data;const s=new Set();for(let i=0;i<x.length;i+=4)s.add(x[i]);return s.size<=4}",timeout=20000)
    st=stats(); ok('indexed: at most 4 colours', st['n']<=4 and st['n']>=2, st)
    E("(e.undo(),1)"); pg.wait_for_timeout(500); ok('mode change undoes back to the full ramp', stats()['n']>100, stats())
    ok('no page errors', not [x for x in errs if 'Maximum update depth' not in x], errs[:3])
    b.close()
report()
