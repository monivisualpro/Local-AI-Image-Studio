from playwright.sync_api import sync_playwright
out='/tmp/claude-0/-home-claude/700b6a58-5e8d-54f3-8541-f2abb2ccb317/scratchpad/shots/'
res=[]
def ok(n,c,x=''): res.append((n,bool(c),x))
def start(p,w=1700,h=1000):
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':w,'height':h}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://localhost:4173/'); pg.wait_for_timeout(1200)
    return b,pg,errs
def editor(pg):
    pg.get_by_role('tab',name='AI Editor').click(); pg.wait_for_timeout(1200)
# builds a doc: gradient background image + a red square image layer; returns nothing
SETUP="""()=>{const e=window.__editor;const D=e.doc.constructor;const d=new D(400,300,'t');
const mk=(w,h,f)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');f(x,w,h);return c};
d.addImage(mk(400,300,(x,w,h)=>{const g=x.createLinearGradient(0,0,w,0);g.addColorStop(0,'#000');g.addColorStop(1,'#fff');x.fillStyle=g;x.fillRect(0,0,w,h)}),'Ramp','image',false);
d.addImage(mk(200,150,(x,w,h)=>{x.fillStyle='#d03030';x.fillRect(0,0,w,h)}),'Red','image',false);
d.commit('setup');e.setDoc(d);e.emit();return d.layers.length}"""
def report():
    for n,c,x in res: print('PASS' if c else 'FAIL',n,'' if c else x)
    print(sum(c for _,c,_ in res),'/',len(res))
