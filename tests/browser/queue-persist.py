"""Queue with pictures survives a restart (IndexedDB), thumbnails show, clearing clears the stored copy. Needs the dev server on :4174."""
import json
from playwright.sync_api import sync_playwright
import os
MOCK=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','a11y','mock.js')).read()
JS_SAVE="""async()=>{const Q=await import('/src/services/queueStore.ts'),G=await import('/src/services/genQueue.ts');
const c=document.createElement('canvas');c.width=300;c.height=200;const x=c.getContext('2d');x.fillStyle='#c33';x.fillRect(0,0,300,200);const d=c.toDataURL('image/png');
const th=await Q.makeThumb(d,48);const kv=Q.idbKV();
let q=G.enqueue(G.emptyQueue,{modelId:'m',modelName:'M',label:'with picture',params:{prompt:'p',negative:'',width:512,height:512,steps:20,cfg:5,sampler:'euler',seed:1,count:1,initImage:d},thumbs:[th]},3);
await Q.saveQueueTo(kv,q);return {thumbLen:th.length,thumbIsJpeg:th.startsWith('data:image/jpeg')}}"""
JS_LOAD="""async()=>{const Q=await import('/src/services/queueStore.ts');const q=await Q.loadQueueFrom(Q.idbKV());return {n:q.jobs.length,paused:q.paused,pic:q.jobs[0]?.params.initImage?.length,thumbs:q.jobs[0]?.thumbs?.length,note:q.note}}"""
res=[]
def ok(n,c,x=''): res.append((n,bool(c),x)); print('PASS' if c else 'FAIL',n,'' if c else x)
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1400,'height':900}); pg=ctx.new_page()
    pg.add_init_script(MOCK); pg.goto('http://localhost:4174/'); pg.wait_for_timeout(2000)
    r=pg.evaluate(JS_SAVE); ok('thumbnail is a small JPEG',r['thumbIsJpeg'] and r['thumbLen']<4000,r)
    pg.reload(); pg.wait_for_timeout(2500)   # a new page load = what a restart looks like to the store
    r=pg.evaluate(JS_LOAD); ok('queue with picture survives reload in IndexedDB',r['n']==1 and r['pic']>1000 and r['thumbs']==1 and r['paused'],r)
    pg.get_by_role('tab',name='Create').first.click(); pg.wait_for_timeout(1500)
    ok('Create page shows the restored job and its thumbnail',pg.get_by_test_id('queue-row').count()==1 and pg.get_by_test_id('queue-thumb').count()==1, pg.get_by_test_id('queue-row').count())
    ok('restored paused, with note', 'Nothing runs until you press Resume' in pg.get_by_test_id('queue-paused').inner_text())
    pg.get_by_test_id('queue-clear').click(); pg.wait_for_timeout(800); pg.reload(); pg.wait_for_timeout(2500)
    r=pg.evaluate(JS_LOAD); ok('clearing the queue clears the stored copy',r['n']==0,r)
raise SystemExit(0 if all(c for _,c,_ in res) else 1)
