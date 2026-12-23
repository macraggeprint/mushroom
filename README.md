# Mushroom 3D

Jeu minimaliste en HTML 3D : modèles Shroom et Sea Keep Lonely Watcher, animations, caméra de troisième personne, déplacement, attaque et hitboxes.

## Lancer

Les bibliothèques sont incluses dans `vendor/` ; aucune connexion Internet n’est nécessaire.

```bash
python3 -m http.server 8000
```

Ouvrir `http://localhost:8000`. Utilise un serveur local plutôt que d’ouvrir `index.html` directement, pour éviter les erreurs de CORS avec le FBX, le GLB et les textures.

## Commandes

- `WASD` ou flèches : déplacement
- Souris en glissant, `Q` ou `E` : caméra
- Clic ou `Espace` : attaque
- `H` : hitboxes du joueur, des modèles, de la carte et de l’attaque
- `R` : recommencer

## Assets

Les modèles viennent du dépôt [macraggeprint-eldoria](https://github.com/macraggeprint/macraggeprint-eldoria). Voir `assets/ATTRIBUTION.md` pour les auteurs et licences.
