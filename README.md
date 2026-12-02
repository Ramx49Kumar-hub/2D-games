# G1715: Conduit Bimetallic — Phases 1 & 2

**Conduit Bimetallic** is a 2D Action-Puzzle game built with pure **HTML5 Canvas**, **CSS3**, and **Vanilla JavaScript** (zero external libraries), architected around `PHASE_REGISTRY` to support 5 levels and 20 phases.

## Project Structure

- `index.html` — Responsive industrial HUD, Canvas viewport, phase-aware tutorial panel, dynamic controls bar, and menu overlays.
- `style.css` — Industrial neon dark theme (neon blue, orange, yellow, green, and red accents) and responsive breakpoints.
- `game.js` — Shared Canvas 2D engine, Web Audio API synthesizer (`AudioEngine`), Phase 1 substation room, Phase 2 bimetallic bending calibration bay, and Phase 3 unlock progression.
- `README.md` — Documentation for Phase 1 and Phase 2.

## How to Run

Open `index.html` directly in any modern web browser (Chrome, Edge, Firefox) or serve the directory over a local static web server.

---

## Phase 1: Introduction & Game Foundation

### Controls (Phase 1)
| Key | Action |
| --- | --- |
| `LEFT` / `RIGHT` Arrow | Move technician left and right |
| `A` / `D` | Bend the bimetallic thermal strip (cool / heat) |
| `SPACE` | Activate circuit latch |
| `E` | Interact / inspect nearby substation equipment |
| `ESC` | Pause / resume game |

### Mechanics (Phase 1)
1. Adjust the bimetallic thermal strip (`A` / `D`) to regulate plasma conduit temperature.
2. Reach the `73°C–77°C` window around `75°C` until the circuit indicator turns green (`TEMPERATURE MATCHED`).
3. Press `SPACE` to engage the circuit latch, view your score, and click **CONTINUE TO PHASE 2**.

---

## Phase 2: Basic Bimetallic Bending

### Objective
Learn how temperature controls the bending direction and curvature of a dual-metal bimetallic strip inside **Calibration Bay 02**.

### Controls (Phase 2)
| Key | Action |
| --- | --- |
| `UP` Arrow | Increase temperature (bends strip right toward positive angles) |
| `DOWN` Arrow | Decrease temperature (bends strip left toward negative angles) |
| `SPACE` | Check the strip's position against the target marker |
| `ESC` | Pause / resume game |

### Mechanics (Phase 2)
1. **Thermal Expansion Physics**: Heating above `25°C` expands the copper layer faster than invar/steel, smoothly bending the central strip to the right (`+°`). Cooling below `25°C` bends the strip in the opposite direction (`-°`).
2. **Smooth Calibration**: Both temperature and strip curvature update gradually without sudden jumps.
3. **Target Alignment**: Align the central bimetallic strip with the `30.0°` visual target marker (`27.5°–32.5°` safe zone) while tracking the HUD progress indicator.
4. **Verification & Phase 3 Unlock**: Press `SPACE` when aligned to trigger **`SUCCESS`**, view the **PHASE 2 COMPLETED** screen, and click **CONTINUE TO PHASE 3** to unlock the Phase 3 placeholder (`Phase 3 Coming Next`).
