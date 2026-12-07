#!/usr/bin/env bash
# Builds docs/SOFTWARE_GUIDE.md and docs/SOFTWARE_GUIDE.pdf from docs/guide/part1.md (hand-written) and part2.md (appendices
# generated from electron/imageModels.json, src/editor/toolRegistry.ts and the live menu tree).
# Needs: pandoc, and Chromium through Playwright (python3 -m playwright).
set -euo pipefail
cd "$(dirname "$0")/.."
cat guide/part1.md guide/part2.md | sed 's/^\\newpage$/<div class="newpage"><\/div>/' > SOFTWARE_GUIDE.md
pandoc SOFTWARE_GUIDE.md -f markdown+pipe_tables -t html5 -s --toc --toc-depth=2 --metadata pagetitle="Local AI Image Studio — User Guide" -c guide/guide.css --embed-resources -o guide/guide.html 2>/dev/null || pandoc SOFTWARE_GUIDE.md -f markdown+pipe_tables -t html5 -s --toc --toc-depth=2 --metadata pagetitle="Local AI Image Studio — User Guide" -c guide/guide.css --self-contained -o guide/guide.html
python3 - <<'PY'
from playwright.sync_api import sync_playwright
import pathlib
html = pathlib.Path('guide/guide.html').resolve()
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(); pg.goto(html.as_uri()); pg.wait_for_timeout(500)
    pg.pdf(path='SOFTWARE_GUIDE.pdf', format='A4', print_background=True, display_header_footer=True,
           header_template='<div></div>',
           footer_template='<div style="font-size:8px;width:100%;text-align:center;color:#667">Local AI Image Studio — User Guide · Developed by Moni Visual Pro · page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
           margin={'top': '18mm', 'bottom': '20mm', 'left': '16mm', 'right': '16mm'})
    b.close()
PY
rm -f guide/guide.html
echo built
