# pista

Prototype privé. Fichiers servis tels quels (GitHub Pages, racine de `main`).

- `engine.js` : physique, règles du padel (service en diagonale, double rebond, vitres, grillage, por 3 / por 4), IA des 2 paires, poses.
- `main.js` : interface et commandes (toucher = frappe au bon moment, glissé vers le haut = globo, glissé latéral = direction).
- `render3d.min.js` : rendu Three.js, construit depuis `src/render3d.js` avec `node tools/build.mjs`. `?r=2d` : ancien rendu Canvas.
- `assets/` : personnages Quaternius (CC0, voir `LICENCE.txt`) peints par `tools/bake_player.py` et `tools/build_glb.mjs`.

Tests (sur une copie) : `python3 tests/match3d.py [3d|2d]`, puis `python3 tests/poses3d.py`.
Tournoi : `python3 tests/capt_tour.py [dossier]` (tableau, 4 adversaires, défaite, titre) ; équilibrage par tour : `OPP=0..3 STICK=1 node tests/sim.js 400`.
