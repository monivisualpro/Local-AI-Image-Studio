# UI redesign v27 (2026-12-07): classic menus and panels, Help clean-up, pen pressure, Batch grid, User Guide

Delivered in v27 (details and test numbers: `claude/next-phases-plan.md`):
- **Menus:** real nested menus (up to three levels) built from the menu catalogue; keyboard: arrows, Home/End, Right opens, Left goes back, Esc closes. Order: File, Edit, Image, Layer, Type, Select, Filter, AI, View, Window, Help.
- **Panels:** float in the window and detach into real OS windows (Electron detach untested here).
- **Help:** Tool Reference, Documentation and Menu Catalogue dialogs removed; Edit > Search lists every command with the reason for unavailable ones. Catalogue: 534 live, 132 not planned = 666.
- **Pen pressure:** size and opacity, curve presets, tilt, eraser end, coalesced events, Pen settings and test pad. Not used by Healing, Spot Healing, Patch, Liquify. No physical tablet tested.
- **Batch Prompt:** results are a grid only (size slider, filter, click to preview in a lightbox).
- **User Guide:** `docs/SOFTWARE_GUIDE.md` and `.pdf` (39 pages).
Not tested: packaged Electron, macOS/Linux, real screen readers.
