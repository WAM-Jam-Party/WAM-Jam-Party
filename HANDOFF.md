# Relais Aya — WAM officiel

## Priorité — publication autonome sur Aya

Aya a explicitement demandé d’intégrer le code Stage Kit dans WAM, puis d’arrêter le test multijoueur et de publier immédiatement. **Le mandat précédent de dépendance npm `file:` vers l’atelier est remplacé.** Les sources sont dans `src/stage-kit`, les imports sont relatifs, la dépendance et le lien externe sont retirés des manifestes/verrous. L’ancien atelier reste conservé et ne sert plus au chargement de WAM. Provenance : révision auteur ea5f7ae ; voir le README du module.

Les 39 tests passent après cette migration, avec TypeScript. Les scripts de test utilisent Playwright déclaré dans WAM et la capture des miniatures utilise le lecteur interne. Les verrous npm et pnpm sont cohérents ; aucune installation fraîche complète n’a été validée sur un autre PC. La tentative de recette instrumentée a atteint le plafond mémoire Node à 2 Go et ne valide pas le multijoueur. Le test multijoueur est **annulé à la demande d’Aya** ; ne pas le présenter comme réussi. La compilation normale autonome était en cours lors de la préparation de publication ; consulter son résultat effectif dans le journal de clôture.

Le README commence par les commandes pour un autre ordinateur : npm ci, npm --prefix server-config ci, npm run all_local. Les corrections de navigation précédentes sont déjà dans e85ccd6 (présent sur origin/Aya avant cette publication). Ne pas confondre code publié sur une branche et site Web déployé.

## Priorité actuelle — déplacement à taille humaine (18 décembre)

Aya a signalé de mauvaises proportions et demandé de se déplacer, tourner et monter les escaliers à taille humaine. Défaut trouvé : sol à -1.50 m et yeux PC à +1.60 absolu (3.10 m du sol). Corrigé à sol + 1.60 m. Les modèles restent en mètres, musiciens ~1.82 m.

`src/navigation/WorldNavigation.ts` lit la géométrie transformée marquée par Stage Kit, sans copier les modèles ni recréer les contrôleurs. `PCPlatform` garde les touches natives, ajoute support/obstacles et une vitesse temporelle ; `TeleportTool` garde arc/gâchette mais accepte les marches/plateaux libres et refuse les volumes occupés ; `XRPlatform` conserve la feature de mouvement et la hauteur réelle du casque, sans gravité artificielle sur la tête. Voir `NAVIGATION_SUR_PLATEAUX_A_FAIRE.md` pour détails et limites. Pas de casque réel validé.

Les **37/37** tests (`tests/stages/*.test.mjs`) et `tsc -p tsconfig.build.json` ont passé. La sonde test `tests/stages/browserObserver.ts` reconnaît désormais les boutons empilés `Button` de `BlocksMenu`. Les compilations de recette (`.stage-test-dist`) et de production (`dist/`) ont réussi après le correctif `A`/`E` (aperçu local actif sur `http://127.0.0.1:5180`). Le parcours Chrome `tests/stages/navigation.e2e.mjs` a passé intégralement (`ok: true`, 0 erreur JS) : départ à 1,60 m du sol, descente/montée des 4 marches, marche `A` sans ouverture du menu, ouverture du menu par `E`, sélection réelle de `Teleport` et atterrissage sur une marche haute. Aucun essai Quest réel, aucun test multijoueur et aucune publication GitHub confirmée à ce stade.

## État prioritaire au 18 décembre 2026 — catalogue et plusieurs assemblages

La recette PC du jour est terminée. Les paragraphes datés du 17 ci-dessous sont historiques. Production normale : http://localhost:5180/. Les commits de clôture sont à lire avec `git log` ; aucune publication distante n’est confirmée.

- **Clarification explicite d’Aya : plusieurs modèles au catalogue ET plusieurs assemblages côte à côte dans le même monde.** Le premier Concert 1 et son JSON restent inchangés. Aucun choix de catalogue ne supprime un assemblage existant ; le remplacement automatique envisagé a été retiré.
- Catalogue préparé : six plateaux dont Orbit circulaire, quatre concerts complets, vingt éléments (les seize types actuels de l’atelier, trois autres types de lumière et le public). JSON séparés et miniatures réellement rendues par Stage Kit, génération reproductible dans `scripts/generate-decor-catalog.mjs` et `capture-catalog-thumbnails.mjs`.
- Nouveau `src/decors/` : adaptateur des objets individuels avec boîte native, état `decor`, restauration de géométrie et contrainte verticale. `src/stages/constrainFrame.ts` et `bindFrameConstraint.ts` appliquent les contraintes aux frames existantes : les plateaux restent horizontaux/au sol, les décors peuvent tourner autour de Y. Aucune locomotion recréée.
- `ConcertDisplayRegistry` relie les écrans ajoutés (et ceux des stages simples) aux trois sorties de **l’assemblage le plus proche dans le plan XZ**. Les surfaces contenues dans un concert complet restent reliées à sa propre régie. Pas de nouveau flux pour chaque écran. Les assemblages secondaires démarrent sur C1 partagé entre leurs trois sorties ; la console permet d’autres affectations.
- Les sols décoratifs superposés ont des biais de profondeur distincts. Le WaveGround natif est masqué et sa simulation suspendue tant qu’un concert complet est présent ; le sol de navigation reste celui de WAM.
- `wam-concert-project` peut conserver plusieurs assemblages, plateaux et objets individuels connus, ou un projet d’objets sans concert complet. Whitelist des kinds, poses/données validées, aucun nœud musical supprimé. Charger un fichier restaure le projet de décors ; choisir un modèle dans le catalogue ajoute un objet.
- **Écrans blancs corrigés sur PC** : couleur émissive noire pour les matériaux texturés, labels console dessinés dans la texture, aspect des RTT indépendant du canvas. Recette `concert.e2e.mjs` passée le 18 avec vérification des pixels des écrans DANS la vue finale et lecture des captures. Les anciennes affirmations « blanc non résolu » du 17 sont remplacées par ce résultat.
- 30 tests WAM et 859 tests/103 fichiers atelier passent. TypeScript des deux projets, lint atelier, builds atelier/récepteur et builds WAM de recette/production réussis. Les trois parcours navigateur (stage, concert, catalogue multi-assemblages) passent. Production normale vérifiée sur localhost:5180 : 30 JSON et PNG, session invitée et images réelles sur les écrans, zéro exception de page. GPU Intel HD Graphics 520 via ANGLE/D3D11. Preuves suivies : `validation/catalogue-aya`.
- Préserver les modifications trouvées à la reprise : `ThumbnailRenderer.detachControl`, correction émissive/sondes et `package-lock.json` atelier. Ce dernier contient un changement de métadonnées libc générées, non nécessaire au catalogue ; ne pas le réinitialiser ni l’ajouter aveuglément au commit fonctionnel.
- La recherche distante du 18 ne trouve toujours aucune branche Aya dans le dépôt officiel. Aucun push validé. La recette Quest, les performances multi-assemblages, l’audio des enceintes et la régie distante restent ouverts.

## État prioritaire au 17 décembre 2026 — reprise W2

Lire **`RELAIS_IA_2026-12-17.md`** avant de continuer (copie à remettre : `../../outputs/RELAIS_IA_AYA_17_DECEMBRE_2026.md`) : ce relais détaillé décrit les deux dépôts, les contrats, fichiers, commandes, preuves et blocages. Les paragraphes W1 ci-dessous restent historiques.

- W1 est committé localement : `4c9b8fb748617cad8b6b5f88d41202cad5919399`, branche **Aya**. Aucun push n’est confirmé.
- W2 ajoute un concert complet, son export auteur, ses caméras, sa console native et Save/Load par graphe WAM ; voir `CONCERTS_AYA.md`. La bibliothèque unique reste dans le dépôt voisin.
- Tests exécutés : atelier 859/103 ; WAM 20/20 ; TypeScript et lint ont passé avant les dernières modifications précisées dans le relais. Parcours Chrome complet export/import/routes/save/reloads/NoteBox/refus invalide réussi sans exception de page.
- **Défaut visuel ouvert** : malgré des RTT non noirs et un routage correct, les surfaces d’écran et certains labels de console sont encore blancs sur les captures. Le test RTT ne valide pas leur affichage final. Corriger avant livraison et test XR.
- Dernier ajout : pause à bail du WaveGround pendant la vie des concerts (`createGroundPause`, SceneManager et factory). Un test du bail passe ; branchement réel pas encore compilé ni testé en navigateur. Ne pas supprimer le sol de navigation natif.
- Dernière demande : **scène circulaire**, pas caméra orbitale ; reprendre dans le shop WAM les six stages, les décors isolés et plusieurs assemblages de l’atelier. **Ce catalogue élargi n’est pas encore ajouté**. Le snapshot actuel n’accepte qu’un nœud concert ; prévoir explicitement la sauvegarde des futurs ajouts.
- Production `dist/` encore W1 ; le build de recette W2 n’inclut pas le dernier bail de sol. Ports 3000/5173/5184 répondent lors du relais, à revérifier.
- scrcpy portable installé hors dépôt, version vérifiée. ADB bloqué sur `\\.android` dans l’environnement de l’assistant ; aucun essai casque/casting/vidéo. Voir `QUEST_DEMO.md`.
- Publication bloquée : connecteur GitHub **403 Resource not accessible by integration** ; Git Credential Manager sans authentification utilisable. Ne pas répéter les mêmes essais ni contourner la connexion. Aya autorise déjà un push normal lorsque le code marche et les droits sont rétablis.
- Enregistrer ce travail comme **WIP local** pour la passation ; ne pas le présenter comme intégré à main, publié ou validé en VR. Aucun contrôle distant sans avatar implémenté.

## Mandat actuel

Le 16 décembre 2026, Aya a explicitement demandé d'ajouter sa première stage au catalogue officiel sur la branche **Aya**, en réutilisant les outils de placement existants. Cette demande autorise W1 après l'analyse et le lancement intact W0 ; elle remplace l'ancienne attente « ne pas modifier WAM » des documents de l'atelier. Ne pas étendre cette autorisation à une réécriture des manipulations VR ou à la régie distante.

## Dépôts

- Ici : `WAM-Jam-Party/WAM-Jam-Party`, branche locale `Aya`, base `e99117c`.
- Voisin `../hyppolite-publication-aya`, branche `aya-scene-et-decore`, bibliothèque unique `packages/stage-kit` : WIP sauvegardé en `05d4d50` depuis la base `36b1ae5`.
- Ancien `../musical-multiverse-vr` de Dorian : conserver, ne pas utiliser comme cible actuelle.

## Implémentation W1

Voir `STAGES_AYA.md`. JSON et PNG compact dans `public/assets/stages`, adaptateur dans `src/stages`, factory context-only dans `src/node3d/subs/stages`. Un kind stable est enregistré dans Node3DBuilder ; catégorie Décors / Stages dans ShopMenu. Instanciation, synchronisation et placement restent ceux de WAM. Facteur de taille natif compensé pour conserver les mètres. Bibliothèque locale liée par `file:`, Babylon dédupliqué vers le moteur hôte 8.56.2 ; TypeScript utilise ses déclarations.

## Vérifications et état

- Cinq tests Node passent sous Babylon 8.56.2 (données, erreurs, échelle, cycle de vie, boîte native).
- TypeScript et build de production réussis.
- Recette navigateur du 16 décembre réussie, résultat relu le 17 : session invitée, catégorie Décors / Stages, imagette, instanciation native, saisie/déplacement souris et molette, relâchement. Déplacement mesuré : 1,055 m ; dimensions locales conservées ; zéro erreur JavaScript non interceptée. Captures inspectées : le plateau, le fond et les structures sont visibles. `test-results/stages/result.json` contient la preuve locale.
- Les services externes de signalisation et certains plugins sont refusés par le réseau de l'environnement (erreurs console et requêtes échouées) : cette recette valide le placement local, pas une session multiutilisateur ni tous les plugins.
- Le 17 décembre : cinq tests ciblés réussis, TypeScript réussi, build de production final réussi (5 min 48), compilation séparée de recette réussie. La correction de boîte proxy est incluse dans les deux compilations.
- Recette Chrome finale : scène choisie dans Décors / Stages, déplacement natif mesuré de 1,064 m, dimensions conservées, relâchement, puis NoteBox créé par la commande WAM existante **P** (`notesbox`) sans remplacement ni déplacement de la stage. L'ajout du NoteBox par un deuxième passage dans le magasin n'a pas été concluant en automatisation ; la commande P vérifie séparément la coexistence des objets, pas ce deuxième clic de catalogue. Aucune restitution sonore n'est validée par ce test de générateur MIDI.
- Aucun essai physique Quest ni validation réseau multiutilisateur de W1 à ce stade.
- Branche non publiée : ne pas annoncer un push ou un déploiement sans vérification distante.

L'API :3000 a été relancée le 17 décembre. Après la recette, remettre la prévisualisation de production normale sur :5173. Vérifier les ports à chaque reprise ; les identifiants de sessions outils ne sont pas un contrat de persistance. Le script externe `../../outputs/Lancer_WAM_Aya.ps1` sert au lancement PC. Préserver les anciennes copies et onglets utilisateur.

W1 est prêt à enregistrer sur Aya après cette recette PC. La publication doit être vérifiée par son SHA distant avant d'être annoncée. Voir `validation/stages-aya/README.md` pour les preuves conservées dans Git.

## Suite

Après W1 vérifié, travailler par étapes avec Michel : sol/horizontalité, environnement complet, lumières, caméras statiques, tests locaux d'écrans, puis régie distante. Ne pas annoncer de restitution audio pour les enceintes. Distinguer une recette PC d'un essai casque.

Le retour transmis le 17 décembre précise le prochain mandat : **charger/sauvegarder un concert entier dans WAM**, avec ses caméras et une console locale caméra/écran, puis préparer seulement ensuite un réalisateur extérieur sans avatar. Voir `INTEGRATION_CONCERT_COMPLET_SPEC.md`. Ce périmètre est autorisé par Aya ; la régie distante et le mirroring physique ne sont pas encore implémentés.
