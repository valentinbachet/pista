# pista

Prototype privé. Fichiers servis tels quels (GitHub Pages, racine de `main`).

- `engine.js` : physique, règles du padel (service en diagonale, double rebond, vitres, grillage, por 3 / por 4), IA des 2 paires, poses.
- `main.js` : interface et commandes (toucher = frappe au bon moment, glissé vers le haut = globo, glissé latéral = direction).
- `render3d.min.js` : rendu Three.js, construit depuis `src/render3d.js` avec `node tools/build.mjs`. `?r=2d` : ancien rendu Canvas.
- `assets/` : personnages Quaternius (CC0, voir `LICENCE.txt`) peints par `tools/bake_player.py` et `tools/build_glb.mjs`.

Tests (sur une copie) : `python3 tests/match3d.py [3d|2d]`, puis `python3 tests/poses3d.py`.
Tournoi : `python3 tests/capt_tour.py [dossier]` (tableau, 4 adversaires, défaite, titre) ; équilibrage par tour : `OPP=0..3 STICK=1 node tests/sim.js 400`.

## Deux téléphones (`net.js`)

Menu → « Jugar a dos ». L'hôte crée un code de 4 caractères (et un QR code vers `?duo=CODE`), l'invité le tape.
L'appairage passe par la base Firebase du site du mariage (`../mariage/soiree-config.js`), dans le dossier `pista/rooms`
(ou `live/pista/rooms` si les règles de la base n'ouvrent pas `pista`), effacé quand l'hôte quitte.
Ensuite les deux téléphones se parlent en direct (WebRTC, deux canaux : sûr pour les événements, rapide pour l'état) ;
si le lien direct ne s'établit pas en 9 s, les messages passent par Firebase (plan B, ~10 états/s).

- L'hôte fait tourner tout le jeu (`E.update` : balle, IA, règles, score) et envoie `E.snapshot()` 60 fois/s (30 en relais),
  plus les événements (`E.NET.emit` : rebonds, frappes, points, service, revancha).
- L'invité ne calcule jamais les règles (`S.mirror`) : `E.applySnapshot` / `E.mirrorEvent` / `E.mirrorUpdate` prolongent les
  trajectoires (même physique pour la balle), effacent les écarts en douceur, et son propre joueur répond tout de suite au joystick
  (prédiction recalée sur l'hôte). Ses frappes sont datées : l'hôte les rejoue au moment du toucher (`E.press(nx, p, ago)`).
- Rôles : `E.setRoles` — Juntos (les deux humains dans l'équipe 0, chacun choisit revés ou drive) ou Cara a cara
  (un humain par équipe, équipier IA ; `S.vs` règle les deux IA pareil). Prénom inconnu : apparence d'un autre joueur, maillot au prénom.
- Coupure : pause des deux côtés après 3 s, reconnexion automatique de l'invité ; après 30 s (ou départ), l'IA joue à sa place.

Tests : `python3 tests/capt_duo.py [dossier] [retard_ms] [juntos|cara] [secondes] [2d|3d|h3d|g3d] [relay]`
(deux onglets, `?net=local`, retard simulé ; `DEBUGQ=1` détaille le timing des frappes, `CUT=1` coupe le lien puis fait partir l'invité,
`SALA=1` revient à la salle et relance). Sur ce poste sans GPU, garder au plus un onglet en 3D.
