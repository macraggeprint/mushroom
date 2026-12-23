# Mushroom 3D

Jeu minimaliste en HTML 3D : modèles Shroom et Sea Keep Lonely Watcher, animations, caméra de troisième personne, déplacement, attaque et hitboxes.

## Jouer directement

Ouvrir `index.html` ou `play.html` dans un navigateur. `play.html` est autonome : les modèles, textures et bibliothèques sont intégrés, donc aucun serveur ni connexion Internet n’est nécessaire.

## Commandes

- `WASD` ou flèches : déplacement
- Souris en glissant, `Q` ou `E` : caméra
- Clic ou `Espace` : attaque
- `H` : hitboxes du joueur, du Watcher, de la carte et de l’attaque
- `R` : recommencer

## Version serveur optionnelle

```bash
python3 -m http.server 8000
```

Ouvrir `http://localhost:8000` si tu préfères passer par un serveur local.

## Assets

Les modèles viennent du dépôt [macraggeprint-eldoria](https://github.com/macraggeprint/macraggeprint-eldoria). Voir `assets/ATTRIBUTION.md` pour les auteurs et licences.

`play.html` est généré par `python3 build_standalone.py` à partir de `game.html`, `game.js`, `vendor/` et `assets/`.
