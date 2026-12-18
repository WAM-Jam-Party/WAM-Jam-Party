# Concert complet Aya dans WAM

**État du 18 décembre 2026 :** les écrans blancs sont corrigés et les images vérifiées dans la vue finale sur PC. Le catalogue et la sauvegarde de plusieurs assemblages passent la recette Chrome. Voir `HANDOFF.md` pour les builds, la publication et les points VR encore ouverts.

Branche locale `Aya`, basée sur le dépôt officiel. Les deux applications restent séparées : l’atelier prépare les assets, WAM les charge avec **une seule bibliothèque liée** `@aya/stage-kit`. Le code de l’éditeur n’est pas embarqué dans WAM.

## Démonstration PC

1. Sur cette machine, ouvrir **http://localhost:5180**, **Continue as Guest**, puis **Temporary Session**. Le port 5173 reste occupé par une ancienne preview de recette ; 5180 sert la compilation de production.
2. Ouvrir le magasin avec **Y** sur ce socle PC, puis **Décors**. Les rubriques proposent **Concerts**, **Stages**, **Écrans**, **Structures**, **Lumières** et **Ambiance**. En casque, utiliser le menu natif de WAM.
3. **Concerts** contient le premier **Concert 1 · complet**, puis **Orbit · assemblage sunset**, **Prisme · nuit néon** et **Horizon · grand concert**. Chaque choix ajoute un ensemble : les assemblages présents gardent leur place. Le plateau, les escaliers, trois écrans, le public, les musiciens figuratifs, les spots et neuf caméras arrivent ensemble. Les plateaux restent horizontaux, posés au sol, avec les mètres conservés. Placer les ensembles à distance avec les outils natifs.
   Reculer avec **S** permet de voir le décor entier et les écrans après son ajout.
4. Se déplacer avec **WASD** (positions ZQSD sur clavier AZERTY) et regarder avec **Maj + souris**. Les yeux sont à 1,60 m au-dessus du sol ou de la marche : avancer face aux escaliers pour monter et redescendre, sans traverser le côté du plateau. **E** ouvre le choix d’outil de la main droite ; **Teleport** conserve son arc et sa gâchette et reconnaît les surfaces hautes libres. A est réservé à la marche gauche sur PC. Chaque ensemble possède sa console dans la cabine de régie. Cliquer **C2**, puis **ÉCRAN 2** : le deuxième écran physique de cet ensemble montre sa deuxième caméra. Plusieurs écrans peuvent partager un flux. **NOIR**, puis un écran, coupe cette sortie. Un écran individuel ajouté se raccorde aux sorties de l’assemblage le plus proche dans le plan du sol ; il utilise la sortie 1 par défaut.
5. Le menu natif de la main propose **💾 Sauver concert** et **📂 Charger concert**. Au besoin faire défiler avec le joystick droit, ou les flèches du clavier en visant le menu. Le fichier sauvegardé se trouve dans les téléchargements du navigateur.
6. La sauvegarde contient tous les assemblages, plateaux et objets ajoutés avec leurs poses et réglages. Recharger ce fichier restaure cette disposition ; les instruments déjà dans la session restent en place. Un projet composé de stages simples et de décors peut aussi être sauvegardé.

**Stages** reprend les six formes de l’atelier : Club, Festival, Horizon en croix, Orbit circulaire, Luna en éventail et Prisme en losange. Les vingt éléments des autres rubriques couvrent les seize types du catalogue auteur, les quatre types de lumière réels et un public réutilisable. Les JSON et PNG sont séparés dans `public/assets/stages`, `concerts` et `decors`. La première scène compacte et le premier concert sont conservés.

## Exporter son concert depuis l’atelier

Dans la régie de l’atelier voisin (`http://127.0.0.1:5184/index.html`), appliquer/importer son décor, régler les caméras et les affectations, puis **Exporter le concert complet vers WAM**. Le fichier `.concert.json` contient l’état réel des caméras et une capture miniature. Le charger dans WAM avec **📂 Charger concert**.

Deux contrats distincts :

- `aya-concert-environment`, version 1 : asset portable, contenant une stage v2, les caméras (ID, pose quaternion, FOV, plans de coupe) et les trois affectations. Il inclut les objets, textures embarquées, public et lumières du décor.
- `wam-concert-project`, version 1 : sauvegarde locale WAM, enveloppant son graphe natif avec les assemblages, stages et décors connus, leurs transformations et leurs données. Cela ne remplace pas la sauvegarde serveur d’une session musicale.

Les anciens fichiers `aya-concert-project`/`aya-decors` sont acceptés avec les neuf caméras par défaut, car ces anciens formats ne contiennent pas leurs poses. Le nouvel export conserve les poses effectivement réglées.

## Architecture et ressources

`packages/stage-kit` du dépôt voisin possède la validation, les caméras portables, leurs repères et le rendu. WAM conserve ses factories, `Node3DInstance`, les boutons, le placement, la sérialisation et sa locomotion. Les caméras et objets suivent la transformation commune du concert. Le sol décoratif et l’éclairage restent locaux ; le ciel et les déplacements WAM sont conservés.

La console emploie les boutons natifs `Node3DButton`. Maximum **trois flux uniques actifs par concert**, en 512 × 288 ; un flux est partagé lorsqu’il alimente plusieurs écrans. Les nouveaux assemblages démarrent avec C1 partagé pour limiter la charge initiale. Les surfaces vidéo, les repères caméra et les consoles sont exclus des captations pour éviter la récursion. Pendant une restauration, ancien et nouveau projet peuvent coexister brièvement avant validation ; les anciennes ressources sont ensuite libérées.

Le sol animé WAM et sa simulation sont suspendus tant qu’un concert complet est présent. Les sols décoratifs superposés utilisent des biais de profondeur distincts. La navigation native est conservée.

Le chargement valide le fichier avant de modifier le monde, refuse les kinds exécutables externes, et annule uniquement les objets créés par l’import en cas d’erreur. Le rafraîchissement natif des bornes détache désormais la géométrie avant de détruire son ancienne boîte et préserve son repère : une restauration ne détruit plus les descendants.

## Limites

La régie distante sans avatar et son protocole restent à définir avec l’équipe. Les enceintes ne sont pas raccordées à la chaîne audio. La console est un test local avant le réseau. Le téléporteur et la marche natives sont adaptés aux surfaces importées : voir `NAVIGATION_SUR_PLATEAUX_A_FAIRE.md` pour les vérifications PC et les limites encore ouvertes en XR. Les essais PC ne valident ni le confort ni les performances du Quest ; suivre `QUEST_DEMO.md` pour la recette matérielle et le mirroring.

La dépendance locale exige les deux dépôts voisins. Ne pas copier la bibliothèque pour publier WAM : une distribution commune versionnée sera à convenir avec l’équipe pour une installation autonome et la CI.
