# Première stage Aya dans WAM JAM Party

Travail du 16 décembre 2026 sur la branche locale **Aya**, créée depuis `main` (`e99117c`). L'atelier de décors reste un dépôt et une application séparés.

## Utilisation

Lancer l'API et WAM, choisir **Continue as Guest**, puis **Temporary Session**. Sur ordinateur, ouvrir le magasin avec **Y**, attendre son chargement initial, choisir **Décors → Stages**, puis l'imagette **Scène Aya · compacte**. Elle utilise le chemin normal `ShopMenu → Node3dManager.addNode3d → Node3DInstance`, avec la boîte de sélection et les outils natifs.

Le clic gauche maintenu correspond à la gâchette : viser la boîte de la scène, maintenir, déplacer la souris, ajuster la distance avec la molette, puis relâcher. Le clic droit est le squeeze utilisé notamment pour la rotation ; Alt tourne la main. Le bouton **?** affiche les commandes natives complètes. Reculer avec S pour voir la scène entière, qui conserve ses dimensions en mètres.

Cette étape autorise une pose en l'air et les rotations natives : les contraintes de sol et d'horizontalité viendront ensuite. Les commandes VR empruntent le même système WAM, mais un essai sur Quest réel reste nécessaire.

## Deux dépôts, une bibliothèque

Organisation locale attendue :

```text
work/
  WAM-Jam-Party/              # branche Aya, application hôte
  hyppolite-publication-aya/  # branche aya-scene-et-decore, atelier
    packages/stage-kit/       # bibliothèque unique @aya/stage-kit
```

`package.json` et `package-lock.json` référencent `file:../hyppolite-publication-aya/packages/stage-kit`. Installer les dépendances avec ce dossier voisin disponible. Aucun code de rendu de l'atelier n'est recopié dans WAM. La base du Stage Kit utilisée est le commit atelier `36b1ae5` ; pour partager cette branche, fournir également ce dépôt voisin. Une distribution versionnée de la bibliothèque reste une évolution possible.

Le JSON et l'imagette de `public/assets/stages/aya-stage-simple.*` sont un **export de données** de l'atelier, et non une deuxième bibliothèque. Le modèle compact comprend le plateau, le toit, les structures, l'escalier et les éléments fixes de concert ; pas de public ni de musiciens. La géométrie et la capture ont été produites dans le projet Aya à partir de primitives, sans nouvel asset tiers.

## Découpage

- `src/stages/catalog.ts` : modèle disponible, URLs sous le préfixe Vite et lecture JSON validée par Stage Kit.
- `src/stages/createStageFactory.ts` : raccord du catalogue à la factory native.
- `src/stages/createStageGui.ts` : rendu dans la scène WAM, normalisation de la GUI, compensation du facteur `Node3DInstance.SIZE_MULTIPLIER` et libération des ressources.
- `src/node3d/subs/stages/StageN3D.ts` : factory sans import moteur à l'exécution ; enregistre une boîte englobante invisible dans le système natif de saisie. Un seul enregistrement évite les recalculs par pièce qui réappliquent les transformations de la boîte WAM.
- `Node3DBuilder` : kind stable `aya-stage-simple`, imagette locale et instanciation habituelle.
- `ShopMenu` : catégorie Décors / Stages ; aucun nouveau menu de manipulation.

Vite déduplique `@babylonjs/core` et TypeScript pointe ses types vers le moteur hôte. Le Stage Kit utilise donc **BabylonJS 8.56.2 de WAM**, sans embarquer BabylonJS 9 de l'atelier. La scène emprunte l'éclairage existant de WAM. Elle ne crée ni moteur, ni caméra, ni sol, ni système de locomotion.

## Vérification

Avec Node 24 :

```sh
npm run test:stages
node node_modules/typescript/bin/tsc -p tsconfig.build.json
node node_modules/vite/bin/vite.js build --configLoader runner
```

Les cinq tests couvrent les données et erreurs de chargement, l'identité Babylon 8, les dimensions en mètres après le facteur natif, le déplacement de toute la hiérarchie, l'indépendance de deux exemplaires, le nettoyage et l'enregistrement unique de la boîte de saisie. NullEngine n'est pas une preuve de rendu visuel.

Le parcours navigateur utilise une compilation séparée et un observateur **en lecture seule**, exclu du site de production :

```sh
node node_modules/vite/bin/vite.js build --configLoader runner --config vite.stages-test.config.mjs
node node_modules/vite/bin/vite.js preview --configLoader runner --config vite.stages-test.config.mjs --host 127.0.0.1 --port 5173 --strictPort
# API :3000 disponible ; Playwright du dépôt atelier installé
node tests/stages/catalog.e2e.mjs
```

Les actions du parcours passent par les vraies touches et la souris. L'observateur ne crée ni ne déplace d'objet ; il lit le registre WAM, la position, la saisie et les positions des boutons. Captures et résultat : `test-results/stages/` (ignorés par Git). Sous le sandbox Windows de cette machine, utiliser le runtime Node fourni avec `--preserve-symlinks-main` et `--configLoader runner`, comme pour le lancement de référence W0.

## Périmètre suivant

Le retour de Michel transmis le 17 décembre précise la cible : charger et sauvegarder **un concert complet**, puis utiliser une console locale caméra/écran avant le réseau. Voir [le découpage de cette suite](INTEGRATION_CONCERT_COMPLET_SPEC.md). La première stage est le jalon de raccordement.

L'environnement complet, les éclairages exportés, la pose au sol, la persistance de session, les caméras et les flux des écrans restent des étapes distinctes. Les écrans intégrés au modèle sont encore des surfaces visuelles statiques, pas des entrées vidéo de la régie. Les enceintes ne sont pas raccordées à la chaîne audio. Aucun menu, déplacement ou système de sauvegarde WAM existant n'est remplacé.
