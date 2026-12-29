# Paddock Web — prototype télémétrie

Prototype React + TypeScript + Vite pour explorer un enregistrement JSONL de télémétrie F1 en local.

## Lancer

```bash
npm install
npm run dev
```

Ouvrez l’URL indiquée par Vite, puis sélectionnez un fichier `.jsonl` ou glissez-le dans la zone de dépôt. Aucun service Python n’est nécessaire pour ce prototype : le fichier reste dans le navigateur et est analysé dans un Web Worker.

## Données affichées

- `CAR_TELEMETRY` : vitesse, accélérateur, frein, direction, vitesse moteur et DRS.
- `MOTION` : efforts G longitudinal, latéral et vertical.
- `MOTION_EX` : moyenne des quatre valeurs brutes d’accélération de suspension de la voiture du joueur, sans conversion d’unité.
- `PARTICIPANTS` : noms, numéros et indices des voitures.

Les paquets sont regroupés par `frame_identifier` et par indice de voiture. Les efforts G sont convertis depuis les valeurs UDP en milli-g (`valeur / 1000`). Les graphiques de vitesse, pédales et G ont chacun une vue tableau, une infobulle et une exploration au clavier. Le bouton en haut à droite change de thème.

Sélectionnez un ou plusieurs pilotes avec les cases à cocher. Avec plusieurs pilotes, choisissez une métrique dans la vue comparaison : chaque pilote a son propre graphique et les échelles de temps et de valeurs sont partagées. Un tableau résume aussi les dernières valeurs.

## Performance

Le fichier peut atteindre plusieurs centaines de Mo. Le worker lit le fichier par morceaux, ignore les paquets inutiles avant de faire `JSON.parse`, et ne conserve que les samples normalisés. L’interface ne charge donc pas les 288 Mo du fichier dans une chaîne JavaScript unique.

## Vérifications

```bash
npm run build
npm run lint
```

Le service FastAPI/UDP prévu pour la suite n’est pas inclus dans ce prototype.
