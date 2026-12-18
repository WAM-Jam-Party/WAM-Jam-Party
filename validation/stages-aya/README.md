# Recette W1 — 17 décembre 2026

Base officielle `main` : `e99117c`, développement sur la branche **Aya**. Modèles lus depuis la bibliothèque Stage Kit du dépôt atelier voisin, sans copie du renderer ni de ses interactions VR.

## Résultats

- **5/5 tests ciblés** sous Node 24 et BabylonJS hôte 8.56.2 : données, erreurs de chargement, dimensions, identité moteur, ressources indépendantes et boîte native.
- **TypeScript réussi**, puis build de production final réussi ; build distinct de recette réussi.
- **1 parcours Chrome complet réussi** avec ANGLE/D3D11 : session invitée temporaire, Décors / Stages, imagette, instanciation, saisie/déplacement souris et molette, relâchement. Déplacement mesuré : **1,064 m**, dimensions locales conservées.
- NoteBox créé ensuite avec la **commande P native** et le kind `notesbox`, avec conservation de l'ID et de la pose de la stage. Le passage par un deuxième clic du catalogue NoteBox n'a pas été concluant en automatisation ; il n'est pas annoncé validé.
- Aucune erreur JavaScript non interceptée pendant le parcours réussi. Des erreurs de ressources externes et de signalisation proviennent des accès réseau refusés dans cet environnement ; le test valide la session locale, pas le réseau multiutilisateur ni tous les plugins audio.

Le test reproductible est `tests/stages/catalog.e2e.mjs` ; son observateur est en lecture seule et compilé uniquement dans `.stage-test-dist`. Le site de production ne l'importe pas. Les résultats bruts et quatre captures se trouvent localement dans `test-results/stages/` (ignorés par Git). Deux captures sont conservées ici.

![Catalogue Décors / Stages](catalogue.png)

![Stage importée dans WAM](stage.png)

## Limites

Pas de recette physique Quest. La stage conserve les manipulations natives : la pose au sol et l'horizontalité ne sont pas encore contraintes. Les écrans du modèle restent statiques, les enceintes sans raccord audio. L'import d'un concert complet, le Save/Load de ce concert dans WAM, les caméras portables et la console locale restent le jalon suivant.
