# G1715: Conduit Bimetallic — Phase 1

**Conduit Bimetallic** is a 2D Action-Puzzle game built with pure **HTML5 Canvas**, **CSS3**, and **Vanilla JavaScript** (zero external libraries).  
Phase 1 introduces the core substation environment, player movement, bimetallic thermal strip physics, plasma conduit flow, and circuit latch activation.

## Project Structure

- `index.html` — Semantic HUD, responsive Canvas stage, tutorial box, controls legend, and menu overlays.
- `style.css` — Industrial neon dark theme (neon blue, orange, yellow, and green accents) and responsive breakpoints.
- `game.js` — Modular 2D Canvas engine structured around `PHASE_REGISTRY` to support 5 levels / 20 phases without breaking Phase 1.
- `README.md` — Documentation and Phase 1 guide.

## How to Run

Open `index.html` directly in any modern web browser (Chrome, Edge, Firefox) or serve the folder via a local static server.

## Controls

| Key | Action |
| --- | --- |
| `LEFT` / `RIGHT` Arrow | Move technician left and right |
| `A` / `D` | Bend the bimetallic thermal strip (cool / heat) |
| `SPACE` | Activate circuit latch |
| `E` | Interact / scan nearby substation equipment |
| `ESC` | Pause / resume game |

## Phase 1 Gameplay & Mechanics

1. **Bimetallic Thermal Strip**: Bending the strip with `D` curves the dual-metal blade toward the plasma induction coil, raising the temperature. Pressing `A` retracts and cools it.
2. **Temperature Simulation**: Temperature approaches equilibrium smoothly with thermal inertia.
3. **Circuit Latch (`75°C` Target / `73°C–77°C` Safe Window)**:
   - When the temperature enters `73°C–77°C`, the circuit indicator turns green and displays **`TEMPERATURE MATCHED`**.
   - Pressing `SPACE` outside the window triggers **`INCORRECT TEMPERATURE`**.
   - Pressing `SPACE` inside the window plays the electrical activation surge animation, displays **`PHASE 1 COMPLETED`** with your score breakdown, and unlocks the **`CONTINUE`** button leading to the **`Phase 2 Coming Next`** screen.
