# HDD Bore Planner Pro

A professional Horizontal Directional Drilling (HDD) bore planning application that designs optimal bore paths to cross obstacles (roads, rivers, railways, pipelines, etc.) and provides detailed rod-by-rod drilling data.

## Architecture

**Single-file application** — All CSS and JavaScript are inlined directly into `index.html` to ensure reliable rendering on all hosting platforms including Genspark Publish. External CDN dependencies (FontAwesome icons, Google Fonts) are loaded via `<link>` tags in the `<head>`.

## Features

### ✅ Completed Features

- **Bore Design Engine (v3 — inside-out algorithm)**
  - Calculates optimal bore path from obstacle outward
  - 5 bore zones: Entry (rod 1), Descend, Level, Ascend, Exit (last rod)
  - Respects max pitch change per rod and minimum bend radius
  - Automatically adjusts entry/exit offsets if insufficient space
  - Level (0% pitch) section for long obstacles

- **Obstacle Configuration**
  - Positive depth (below ground: river bed, trench)
  - Negative depth (above ground: bridge, overpass)
  - Zero depth (at ground level: pipeline)
  - Auto-center checkbox (centers obstacle between entry/exit)
  - Manual obstacle offset when auto-center is off
  - Multiple obstacle types: Road, River, Railway, Pipeline, Building, Custom

- **Ground Profile with Elevation**
  - Linear slope from entry to exit elevation
  - Obstacle integrated into terrain (dips/rises)
  - Smooth ramp transitions at obstacle edges

- **Interactive Bore Profile Chart** (HTML5 Canvas)
  - Cross-section view: bore path, ground profile, obstacle zone, min cover line
  - Entry/exit markers, deepest point annotation
  - Pitch chart view: bar chart of pitch % per rod (color-coded by zone)
  - Bulletproof rendering with retry chain (0/16/50/100/200/500ms delays)
  - ResizeObserver for responsive re-rendering

- **Rod-by-Rod Data Table**
  - Columns: Rod #, Pitch (°), Pitch (%), Rod Length, Horiz Advance, Vert Change, Cum Horizontal, Depth, Cum Bore Length, Zone
  - Color-coded zone badges and row borders
  - CSV export with summary

- **Summary Dashboard**
  - Total bore length, horizontal span, max depth
  - Total rods, min cover under obstacle, entry/exit angles

- **Design Notes & Warnings**
  - Cover compliance check (pass/fail)
  - Auto-offset warnings
  - Obstacle depth info, pitch transitions, product/rod specs

- **Export & Print**
  - CSV export (rod data + bore summary)
  - Print/PDF via browser print

## File Structure

```
index.html              Self-contained app (CSS + JS inlined)
css/style.css           Standalone CSS (for development reference)
js/bore-engine.js       Standalone engine (for development reference)
js/chart-renderer.js    Standalone chart renderer (for development reference)
js/app.js               Standalone app logic (for development reference)
README.md               This file
```

> **Note:** The `css/` and `js/` files are kept for development reference. The published `index.html` contains all code inlined.

## Entry URI

- **Main App**: `index.html`
  - Click "Design Bore Plan" button to compute and display results
  - Toggle between Profile and Pitch Chart views
  - Export CSV or Print from the results section

## Technical Notes

- **Pitch convention**: Positive pitch = downward (drilling into ground), Negative = upward (exiting)
- **Zone labeling**: First rod = Entry, last rod = Exit; intermediate rods follow Descend → Level → Ascend
- **Chart rendering**: Uses `getBoundingClientRect()` + `devicePixelRatio` for HiDPI; retry chain ensures rendering even when section transitions from `display:none`
- **Self-contained**: All CSS and JS are inlined in `index.html` to avoid file path issues on published platforms

## Known Limitations / Future Development

- Soil type is informational only (doesn't affect calculations yet)
- No multi-obstacle support (single obstacle per bore)
- No 3D or plan-view visualization
- No saved bore plan history
- Elevation only affects ground profile linearly (no custom terrain import)

## Recommended Next Steps

1. Add soil-type-based adjustments to max pitch change and bend radius
2. Save/load bore plans using local storage
3. Add comparison mode for multiple bore design scenarios
4. Implement custom terrain profile import (CSV/JSON)
5. Add cost estimation based on rod count and soil type
