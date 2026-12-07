"""Live-text SVG vs the canvas rendering: English, Hindi, Urdu (right-to-left) and rotated text must match pixel for pixel (under 2% of ink pixels differ). Needs the dev server on :4174."""
import sys, json
from playwright.sync_api import sync_playwright
JS="""async()=>{
const R=await import('/src/design/render.ts'), T=await import('/src/design/svgText.ts'), F=await import('/src/design/svgFonts.ts'), D=await import('/src/design/types.ts'), FN=await import('/src/design/fonts.ts');
const mk=(text,o={})=>({id:'a',role:'title',text,visible:true,fontId:'auto',customFont:'',bold:false,italic:false,size:9,x:0.06,y:0.1,w:0.88,align:'left',dir:'auto',lineHeight:null,letterSpacing:0,uppercase:false,rotation:0,opacity:1,fx:{fill:'solid',color:'#112233',color2:'#fff',angle:90,accent:'#cc2200',stroke:0,strokeColor:'#000',shadow:0,shadowColor:'#000',shadowBlur:0,shadowX:0,shadowY:0,glow:0,glowColor:'#000',plate:0,plateColor:'#000',platePad:0,plateRadius:0},...o});
const cases={en:mk('Summer *SALE* up to 50% off today only',{}),hi:mk('भारत की *सुंदरता* विद्यार्थी शिक्षा'),ur:mk('پاکستان کے *بہترین* مقامات کی سیر',{align:'right'}),rot:mk('Rotated text',{rotation:8,align:'center'})};
const W=1000,H=400,out={};
for(const [k,t] of Object.entries(cases)){
  await FN.ensureFonts([t]);
  const c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,W,H);
  R.drawLayer(x,R.layoutLayer(x,t,W,H));
  const lt=T.liveTextMarkup(x,t,W,H); if(!lt){out[k]='blocked';continue}
  const f=await F.embedFontCss(lt.fonts);
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs><style>${f.css}</style></defs><rect width="${W}" height="${H}" fill="#fff"/>${lt.markup}</svg>`;
  const img=new Image(); img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg); await img.decode();
  const c2=document.createElement('canvas');c2.width=W;c2.height=H;const y=c2.getContext('2d');y.drawImage(img,0,0);
  const a=x.getImageData(0,0,W,H).data,b=y.getImageData(0,0,W,H).data;let diff=0,ink=0;
  for(let i=0;i<a.length;i+=4){const da=a[i],db=b[i];if(da<200)ink++;diff+=Math.abs(da-db)>64?1:0}
  out[k]={ink,diffPx:diff,ratio:+(diff/Math.max(1,ink)).toFixed(3),fonts:lt.fonts,missing:f.missing,cssKB:Math.round(f.css.length/1024)};
  if(k==='ur'||k==='hi')window['__'+k]=[c.toDataURL(),c2.toDataURL()];
}
return out}"""
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1200, 'height': 600})
    pg.goto('http://localhost:4174/'); pg.wait_for_timeout(2500)
    res = pg.evaluate(JS); bad = 0
    for k, v in res.items():
        good = v != 'blocked' and v['ink'] > 1000 and v['ratio'] < 0.02
        print('PASS' if good else 'FAIL', k, v if not good else f"ink {v['ink']} px, differing {v['diffPx']} px, bundled fonts embedded {v['cssKB']} KB"); bad += 0 if good else 1
    sys.exit(1 if bad else 0)
