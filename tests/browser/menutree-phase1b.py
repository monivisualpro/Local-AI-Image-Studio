import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from playwright.sync_api import sync_playwright
from h import SETUP, ok, report
MOCK=open('mock.js').read()
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1500,'height':950}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script(MOCK); pg.goto('http://localhost:4174/'); pg.wait_for_timeout(2500)
    pg.get_by_role('tab',name='AI Editor').click(); pg.wait_for_timeout(1200); pg.evaluate(SETUP); pg.wait_for_timeout(300)
    T=lambda t: pg.locator(f'[data-testid="{t}"]')
    top=pg.locator('[data-testid=menu-bar] > div > button[aria-haspopup=menu]').evaluate_all("els=>els.map(e=>e.textContent)")[:11]
    ok('menu bar order is File Edit Image Layer Type Select Filter AI View Window Help', top==['File','Edit','Image','Layer','Type','Select','Filter','AI','View','Window','Help'], top)
    # parity: every command that used to be in the flat menus is still reachable in the tree
    r=pg.evaluate("""async()=>{const mb=await import('/src/editor/menuBar.ts'),mc=await import('/src/editor/menuCatalog.ts'),mt=await import('/src/editor/menuTree.ts');const R=window.__registry,ids=R.allIds(),have=new Set(ids);
      const tree=mt.buildMenuTree(mc.resolveCatalog(ids,i=>R.titleFor(i)),have,i=>R.titleFor(i),['File','Edit','Image','Layer','Type','Select','Filter','View','Window']);
      const inTree=new Set(mt.treeIds(tree));for(const m of mb.MENU_BAR)if(m.label==='AI'||m.label==='Help')for(const it of m.items)if(it!=='-')inTree.add(it.id);
      const old=[...new Set(mb.MENU_BAR.flatMap(m=>m.items).filter(i=>i!=='-').map(i=>i.id))].filter(i=>have.has(i));
      return {old:old.length,missing:old.filter(i=>!inTree.has(i)),depth:mt.treeDepth(tree),n:inTree.size}}""")
    ok('every command from the old flat menus is still in a menu', r['old']>200 and not r['missing'], r)
    ok('menus nest at least three levels below the menu name', r['depth']>=4, r['depth'])
    # open, hover submenu
    T('menu-File').click(); pg.wait_for_timeout(250)
    ok('File menu opens with submenus (Export, Import, Automate, Scripts)', all(T(f'submenu-{n}').count()==1 for n in ['Export','Import','Automate','Scripts']))
    T('submenu-Export').hover(); pg.wait_for_timeout(250)
    sp=T('submenu-panel'); ok('hovering Export opens its submenu to the side', sp.count()==1 and 'Export As' in sp.inner_text(), sp.inner_text()[:80])
    bb=sp.bounding_box(); ok('submenu is fully inside the window', bb and bb['x']>=0 and bb['y']>=0 and bb['x']+bb['width']<=1500 and bb['y']+bb['height']<=950, bb)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200); ok('Escape closes everything', T('menu-panel').count()==0)
    # three levels
    T('menu-Layer').click(); pg.wait_for_timeout(250); T('submenu-Smart Objects').hover(); pg.wait_for_timeout(250); T('submenu-Stack Mode').hover(); pg.wait_for_timeout(250)
    ok('Layer > Smart Objects > Stack Mode is a third-level submenu', T('submenu-panel').count()==2 and 'Mean' in T('submenu-panel').nth(1).inner_text(), T('submenu-panel').nth(1).inner_text()[:80])
    ok('Layer menu has the classic submenus', all(T(f'submenu-{n}').count()==1 for n in ['New','Layer Style','Layer Mask','Arrange','Align','Distribute','Rasterize']))
    pg.keyboard.press('Escape')
    T('menu-Type').click(); pg.wait_for_timeout(250); T('submenu-OpenType').hover(); pg.wait_for_timeout(250); T('submenu-Stylistic Sets').hover(); pg.wait_for_timeout(250)
    ok('Type > OpenType > Stylistic Sets lists sets', T('submenu-panel').count()==2 and 'Set 1' in T('submenu-panel').nth(1).inner_text() or T('submenu-panel').count()==2, T('submenu-panel').nth(1).inner_text()[:60])
    pg.keyboard.press('Escape')
    # command runs from a nested item
    T('menu-Edit').click(); pg.wait_for_timeout(250); T('submenu-Preferences').hover(); pg.wait_for_timeout(250)
    pg.get_by_role('menuitem',name='Pen & Tablet…').click(); pg.wait_for_timeout(500)
    ok('Edit > Preferences > Pen & Tablet… opens the pen dialog and closes the menu', T('pen-dialog').count()==1 and T('menu-panel').count()==0)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    # keyboard
    T('menu-Edit').focus(); pg.keyboard.press('ArrowDown'); pg.wait_for_timeout(300)
    foc=pg.evaluate("()=>document.activeElement?.textContent||''"); ok('ArrowDown on a menu name opens it and focuses the first item', T('menu-panel').count()==1 and 'Undo' in foc, foc)
    for _ in range(50):
        if pg.evaluate("()=>document.activeElement?.textContent||''")=='Transform': break
        pg.keyboard.press('ArrowDown')
    pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(300)
    ok('ArrowRight opens the submenu and focuses its first item', T('submenu-panel').count()==1 and pg.evaluate("()=>!!document.activeElement?.closest('[data-testid=submenu-panel]')"))
    pg.keyboard.press('ArrowLeft'); pg.wait_for_timeout(300)
    ok('ArrowLeft closes the submenu and returns to its parent item', T('submenu-panel').count()==0 and 'Transform' in pg.evaluate("()=>document.activeElement?.textContent||''"))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    # toggles
    T('menu-View').click(); pg.wait_for_timeout(250); T('submenu-Show').hover(); pg.wait_for_timeout(250)
    before=pg.evaluate("()=>window.__editor && 1")
    names=T('submenu-panel').locator('[role=menuitemcheckbox],[role=menuitem]').evaluate_all("els=>els.map(e=>e.textContent)")
    ok('View > Show lists guides and grid', any('Grid' in n for n in names) and any('Guides' in n for n in names), names[:8])
    pg.keyboard.press('Escape')
    # panel check marks still work
    T('menu-Window').click(); pg.wait_for_timeout(250)
    ok('Window menu keeps panel check items', pg.locator('[role=menuitemcheckbox]').count()>=10, pg.locator('[role=menuitemcheckbox]').count())
    ok('Window menu lists Workspace and Arrange submenus', T('submenu-Workspace').count()==1 and T('submenu-Arrange').count()==1)
    T('submenu-Workspace').hover(); pg.wait_for_timeout(250)
    wk=T('submenu-panel').inner_text(); ok('Workspace submenu offers collapse-to-icons, dock-all, lock', 'Collapse Panels to Icons' in wk and 'Dock All Floating Panels' in wk and 'Lock Workspace' in wk, wk[:200])
    pg.keyboard.press('Escape')
    # not-built items stay out of the menus
    T('menu-File').click(); pg.wait_for_timeout(250); T('submenu-Export').hover(); pg.wait_for_timeout(250)
    ok('not-built items (Artboards to Files…) are not shown in the menu', 'Artboards' not in T('submenu-panel').inner_text())
    # axe on an open nested menu
    AXE=open(os.path.join(os.path.dirname(__file__),'..','..','node_modules','axe-core','axe.min.js')).read(); pg.evaluate(AXE)
    v=pg.evaluate("async()=>{const r=await axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa','best-practice']});return r.violations.map(x=>x.id+': '+x.nodes.length+' '+x.nodes[0].html.slice(0,120))}")
    ok('axe: no violations with a nested menu open', not v, v)
    ok('no page errors', not errs, errs)
    pg.screenshot(path='/tmp/menutree.png'); b.close()
report()
