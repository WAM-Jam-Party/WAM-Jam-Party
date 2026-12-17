# Relais Aya — WAM officiel

## Mandat actuel

Le 16 décembre 2026, Aya a explicitement demandé d'ajouter sa première stage au catalogue officiel sur la branche **Aya**, en réutilisant les outils de placement existants. Cette demande autorise W1 après l'analyse et le lancement intact W0 ; elle remplace l'ancienne attente « ne pas modifier WAM » des documents de l'atelier. Ne pas étendre cette autorisation à une réécriture des manipulations VR ou à la régie distante.

## Dépôts

- Ici : `WAM-Jam-Party/WAM-Jam-Party`, branche locale `Aya`, base `e99117c`.
- Voisin `../hyppolite-publication-aya`, branche `aya-scene-et-decore`, bibliothèque unique `packages/stage-kit` au commit de base `36b1ae5`.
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
