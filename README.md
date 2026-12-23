# Mushroom

Petit jeu HTML 3D avec un champignon en troisième personne, deux adversaires, des collisions et des hitboxes.

## Lancer

Three.js r128 et les loaders sont inclus localement dans `vendor/` : aucune connexion Internet n’est nécessaire pour le jeu.

```bash
python3 -m http.server 8000
```

Ouvrir ensuite `http://localhost:8000`. Il faut passer par un serveur local pour que le FBX, le GLB et les textures se chargent sans erreur de CORS.

## Commandes

- `WASD` ou flèches : déplacement
- Souris en glissant, `Q` ou `E` : orientation de la caméra
- Clic ou `Espace` : attaque
- `H` : affichage des hitboxes du joueur, des ennemis, des projectiles, des obstacles et du secteur d’attaque
- `R` : recommencer

Le Truffle Man attaque au corps à corps. Le Sea Keep Lonely Watcher vole, garde ses distances et tire des projectiles.

## Assets

Les modèles proviennent du dépôt [macraggeprint-eldoria](https://github.com/macraggeprint/macraggeprint-eldoria) :

- `truffle-man.zip` : `Shroom.fbx` et ses textures, extraits dans `assets/truffle-man/`.
- `sea_keep_lonely_watcher.glb` : Sea Keep “Lonely Watcher” d’Artjoms Horosilovs, sous licence [CC-BY-NC-SA-4.0](http://creativecommons.org/licenses/by-nc-sa/4.0/). Source : [Sketchfab](https://sketchfab.com/3d-models/sea-keep-lonely-watcher-09a15a0c14cb4accaf060a92bc70413d).
- Three.js r128, les loaders examples et fflate : fichiers locaux dans `vendor/`, licences MIT.
