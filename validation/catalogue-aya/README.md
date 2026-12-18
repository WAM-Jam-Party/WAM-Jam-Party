# Recette PC du 18 décembre 2026

Six modèles de plateaux, quatre concerts complets, vingt éléments ajoutables. Le premier Concert 1 reste inchangé. Le catalogue ajoute des instances ; il ne remplace aucun assemblage existant.

La recette `tests/stages/catalogue.e2e.mjs` ajoute Concert 1, Orbit et Prisme dans le même monde, puis un écran, un écran cylindrique et de la végétation. Elle vérifie la conservation du premier, le déplacement natif, le raccord vidéo à la régie voisine, la sauvegarde/recharge des six objets et la conservation du NoteBox musical. Horizon est testé séparément. `catalogue-result.json` et les captures conservent les observations ; `trois-assemblages.wam-concert.json` permet de recharger la configuration dans WAM.

Les régressions `catalog.e2e.mjs` et `concert.e2e.mjs` passent également : export auteur réel, miniature, changements C1/C2 sur E2 visibles dans la vue finale, deux rechargements stables, FOV conservé, refus de fichier invalide. Les écrans blancs sont corrigés.

30 tests ciblés WAM passent, avec TypeScript et builds de recette/production. Atelier : 859 tests / 103 fichiers, TypeScript, ESLint, build principal et récepteur réussis. La production normale sur http://localhost:5180 a été vérifiée : 30 JSON et leurs PNG conformes, session invitée, catalogue et concert avec vidéo visibles, aucune exception de page. GPU : Intel HD Graphics 520, ANGLE/D3D11. Voir `production-result.json` et `concert-production.png`.

Ces preuves ne valident pas un casque physique, les performances multi-assemblages en VR, le réseau musical, les enceintes audio ni la régie distante. Le téléporteur natif ne cible encore que le sol plat ; la montée sur les stages et escaliers reste ouverte (`NAVIGATION_SUR_PLATEAUX_A_FAIRE.md`). Les trois flux maximum sont par assemblage, pas par monde.

Bibliothèque unique dans le dépôt voisin `hyppolite-publication-aya/packages/stage-kit`. Les deux dossiers restent nécessaires pour compiler cette intégration locale. Aucun déploiement GitHub Pages ou push distant n’est prouvé par cette recette.
