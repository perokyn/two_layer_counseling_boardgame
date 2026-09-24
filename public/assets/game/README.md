# Game artwork

The board currently draws placeholder terrain, tiles, and pawns on Canvas. No generated artwork is required.

Add `baseboard.jpg` (16:9), `steptype1.jpg` (standard), `steptype2.jpg` (question), `steptype3.jpg` (action), `steptype4.jpg` (trap), and `figures.jpg` to this directory. The renderer loads them automatically and keeps placeholders for missing assets.

The figures crop assumes the amendment's 512×256 sheet: counselor at (0,0,128,128), client at (128,0,128,128). Confirm crops when artwork is produced. JPEG lacks transparency; use a background designed for the board or update the loader to transparent PNG/WebP.

Dice controls currently use accessible HTML buttons and Unicode dice faces. `controls.jpg` can be integrated after its actual artwork/crops are available. The normalized route is in `src/lib/geometry.ts`.
