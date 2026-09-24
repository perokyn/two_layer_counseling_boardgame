# Agent Instructions: Continuous Spline Route & Step Tile Canvas Engine

## 1. Specification Overview
Build an interactive HTML5 2D Canvas rendering engine for the counseling board game. The engine takes a baseboard image (`baseboard.jpg`), a predefined set of normalized geographic waypoints, and dynamically generates an unbroken, continuous track of $N$ square step tiles using individual image assets (`steptype1.jpg` through `steptype4.jpg`).

The system must:
1. Interpolate a smooth path across varied terrain (forest, river, bridge, mountain switchbacks, desert, sky temple).
2. Reparameterize the curve by arc length so tiles remain equidistant regardless of step count $N$.
3. Align each step square to the tangent vector of the path so squares rotate edge-to-edge.
4. Render step indices and support animated player pawn transitions between step coordinates.

---

## 2. Directory Structure & Assets

Place all visual assets inside `public/assets/game/`:
```text
public/assets/game/
├── controls.jpg         # background and aesthetics for dice rolling UI
├── baseboard.jpg        # Background terrain illustration
├── steptype1.jpg        # Default pathway square tile
├── steptype2.jpg        # Question prompt square tile
├── steptype3.jpg        # Action square tile (fallback / fall-forward)
├── steptype4.jpg        # Trap square tile (stuck / lose a turn)
└── figures.jpg          # Player pawn sprites/tokens