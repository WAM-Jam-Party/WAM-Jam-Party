# Concert complet Aya dans WAM

**État WIP du 17 décembre 2026 :** les contrats, le routage, Save/Load et la conservation des instruments passent la recette PC. L’inspection visuelle montre encore des **écrans/bandeaux blancs** ; le buffer caméra correct ne suffit pas à valider l’image affichée. La pause du sol vient d’être branchée et doit être compilée/testée. Voir `HANDOFF.md` et le relais détaillé avant d’utiliser ce document comme guide de démonstration.

Branche locale `Aya`, basée sur le dépôt officiel. Les deux applications restent séparées : l’atelier prépare les assets, WAM les charge avec **une seule bibliothèque liée** `@aya/stage-kit`. Le code de l’éditeur n’est pas embarqué dans WAM.

## Démonstration PC

1. Ouvrir `http://127.0.0.1:5173`, **Continue as Guest**, puis **Temporary Session**.
2. Ouvrir le magasin avec **Y** sur ce socle PC. Choisir **Décors → Concerts → Concert 1 · complet**. En casque, utiliser le menu natif de WAM.
3. Le concert arrive d’un seul bloc : plateau, escaliers, trois écrans, public, musiciens figuratifs, spots et neuf caméras. L’ensemble reste horizontal, posé sur le sol WAM. Les mètres sont conservés.
4. Se déplacer avec **WASD** et regarder avec **Maj + souris**. La console se trouve dans la cabine de régie, à droite du public. Cliquer **C2**, puis **ÉCRAN 2** : le deuxième écran physique montre la deuxième caméra. Plusieurs écrans peuvent partager un flux. **NOIR**, puis un écran, coupe cette sortie.
5. Le menu natif de la main propose **💾 Sauver concert** et **📂 Charger concert**. Au besoin faire défiler avec le joystick droit, ou les flèches du clavier en visant le menu. Le fichier sauvegardé se trouve dans les téléchargements du navigateur.
6. Recharger ce fichier restaure le concert et ses réglages ; les instruments déjà dans la session restent en place. Garder un seul concert complet dans cette démonstration.

## Exporter son concert depuis l’atelier

Dans la régie de l’atelier voisin (`http://127.0.0.1:5184/index.html`), appliquer/importer son décor, régler les caméras et les affectations, puis **Exporter le concert complet vers WAM**. Le fichier `.concert.json` contient l’état réel des caméras et une capture miniature. Le charger dans WAM avec **📂 Charger concert**.

Deux contrats distincts :

- `aya-concert-environment`, version 1 : asset portable, contenant une stage v2, les caméras (ID, pose quaternion, FOV, plans de coupe) et les trois affectations. Il inclut les objets, textures embarquées, public et lumières du décor.
- `wam-concert-project`, version 1 : sauvegarde locale WAM, enveloppant son graphe natif avec un objet concert et sa transformation. Cela ne remplace pas la sauvegarde serveur d’une session musicale.

Les anciens fichiers `aya-concert-project`/`aya-decors` sont acceptés avec les neuf caméras par défaut, car ces anciens formats ne contiennent pas leurs poses. Le nouvel export conserve les poses effectivement réglées.

## Architecture et ressources

`packages/stage-kit` du dépôt voisin possède la validation, les caméras portables, leurs repères et le rendu. WAM conserve ses factories, `Node3DInstance`, les boutons, le placement, la sérialisation et sa locomotion. Les caméras et objets suivent la transformation commune du concert. Le sol décoratif et l’éclairage restent locaux ; le ciel et les déplacements WAM sont conservés.

La console emploie les boutons natifs `Node3DButton`. Maximum **trois flux uniques actifs par concert**, en 512 × 288 ; un flux est partagé lorsqu’il alimente plusieurs écrans. Les surfaces vidéo, les repères caméra et la console sont exclus des captations pour éviter la récursion. Lors d’un remplacement, ancien et nouveau concert peuvent coexister brièvement avant validation ; leurs ressources sont ensuite libérées.

Le chargement valide le fichier avant de modifier le monde, refuse les kinds exécutables externes, et annule uniquement les objets créés par l’import en cas d’erreur. Le rafraîchissement natif des bornes détache désormais la géométrie avant de détruire son ancienne boîte et préserve son repère : une restauration ne détruit plus les descendants.

## Limites

La régie distante sans avatar et son protocole restent à définir avec l’équipe. Les enceintes ne sont pas raccordées à la chaîne audio. La console est un test local avant le réseau. Les essais PC ne valident ni le confort ni les performances du Quest ; suivre `QUEST_DEMO.md` pour la recette matérielle et le mirroring.

La dépendance locale exige les deux dépôts voisins. Ne pas copier la bibliothèque pour publier WAM : une distribution commune versionnée sera à convenir avec l’équipe pour une installation autonome et la CI.
