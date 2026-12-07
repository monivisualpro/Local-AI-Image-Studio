# Next phases plan after v27 (2026-12-07)

Status: PLAN ONLY. Nothing here is built. Waiting for the owner's "start" and decisions.

## Phase A: Real-machine verification (first; no new features)
Everything so far was tested in a sandbox with simulated input. Goal: turn "unverified" into "verified" or a bug list.
- Build the three installers with the GitHub Actions workflow (`.github/workflows/build.yml`, first real run may need small fixes).
- Packaged Electron: install on Windows; check panel detach to a real window, quit with detached windows, OCR in the packaged app, model download, one real generation per model.
- Pen tablet: owner tells brand, model and OS; run the Pen settings test pad; add driver notes (Windows Ink) to the guide.
- Engine claims never run: LoRA applied by the pinned engine, style / structure reference on a real model, live painting speed.
- Output: a checklist the owner ticks, with a "what I saw" column; I fix what fails.
Risk: needs the owner's hardware; I cannot do this alone.

## Phase B: Workspace polish (small to medium)
- Tab groups inside floating windows, window snapping to docks.
- Pen pressure for Healing, Spot Healing, Patch, Liquify.
- Panel menus (≡) for every panel, contextual task bar, saving floating positions of real windows in workspaces.
- Multi-monitor placement for detached windows (needs a real second screen to verify).

## Phase C: Items still marked "not planned" (owner decides each)
- Select > Sky: needs a sky-segmentation model with a verified licence first (check, then decide).
- Artboards: changes the document model (largest); owner must confirm.
- Reduced versions only if wanted: Split Warp, Perspective Warp, Content-Aware Fill (patch based), Bitmap / Indexed documents.
- Stay not planned: video, 16/32-bit, true CMYK / Lab documents, RAW, scripting, plug-ins.

## Phase D: Poster and thumbnail quality (the Project's main goal)
- Run the OCR checker across all models with Hindi, Urdu and English prompts; publish a measured table (what works, what the app's text engine must draw).
- More template packs (YouTube, Instagram, print sizes) and a brand-kit check in Batch.
- Face restore only if a runnable model with a commercial-OK licence is verified.

## Phase E: Quality gates
- Real screen-reader pass (NVDA), 200% zoom, forced colours.
- macOS and Linux builds tested on real machines.
- After every phase: tsc, build, all unit and browser tests, axe 0; guide rebuilt with `docs/guide/build.sh`.

## Suggested order and rule
A, then B and D together, then C by decision, then E. Per phase: tests run for real, honest report, docs and Project docs updated. Standing rule: no zip until the phase set is complete, unless the owner says otherwise.

## Decisions needed
1. Tablet brand, model and OS.
2. Artboards: yes or no.
3. Select > Sky: check licences, yes or no.
4. Which of B, C, D first.
