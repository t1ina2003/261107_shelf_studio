# Changelog

## 1.2.0 — 2026-12-06

- Flat-lay photos (e.g. stickers and a letter banner on kraft paper): colour-based separation finds the paper, crops to it, and splits stickers/letters into individual objects. Marker-based splitting separates touching objects.
- Per-scene aspect ratio (landscape and portrait scenes, 1:2 – 2:1).
- Re-do separation: choose another method (colour / RMBG-1.4), adjust sliders, or "重新分離" a saved scene (original photo is kept in the backup).
- SlimSAM tap-to-cut with accumulating objects for fixing missed or badly cut items.

## 1.1.0 — 2026-12-06

- Replaceable backgrounds: swap any scene's background for a photo or solid colour; objects stay in place.
- Create new scenes (up to 8) from a photo. On-device AI (RMBG-1.4 via transformers.js) separates foreground objects from the background; objects are split by connected region and the background is hole-filled.
- "AI 自動分離" cut-out in the object editor.
- Backup format v2 (custom scenes + backgrounds); v1 backups still import.

## 1.0.0 — 2026-11-04

- Two photo-based shelf scenes with 29 movable object/group cutouts.
- Mobile drag, pinch-to-scale, rotation, ordering and cross-scene transfer.
- On-device image upload, polygon crop, eraser and border-connected background removal.
- IndexedDB persistence, undo/redo, PNG export and validated JSON backup import/export.
- Git flow branches and tested GitHub Actions Pages deployment configuration.
