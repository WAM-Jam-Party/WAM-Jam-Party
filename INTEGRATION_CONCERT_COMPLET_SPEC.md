# Suite demandée par Michel — concert complet

Retour transmis par Aya le 17 décembre 2026. W1 est enregistré et testé sur PC ; W2 est implémenté en partie et ses tests de données/Save/Load/routage passent, mais **l’affichage des écrans reste blanc sur les captures**. La recette matérielle et la publication restent ouvertes. Lire l’état actualisé dans `HANDOFF.md` et `../../outputs/RELAIS_IA_AYA_17_DECEMBRE_2026.md` ; la liste ci-dessous conserve l’ordre et les critères de travail, pas une déclaration de validation complète.

## Cible

L'atelier prépare et sauvegarde un **projet de concert entier** : plateau, escaliers, écrans, accessoires, public, lumières et caméras positionnées. WAM charge ce projet d'un seul bloc, par exemple « Concert 1 ». Le musicien rejoint un environnement préparé ; il n'a pas à assembler chaque élément ou gérer la réalisation pendant qu'il joue.

Les deux dépôts restent séparés. Une seule bibliothèque commune lit les données. Réutiliser les menus, le placement, les interactions et la persistance de WAM ; ne pas recopier l'éditeur ni reconstruire sa locomotion.

## Ordre des tâches

1. **Terminer W1 sur Aya** : première stage au catalogue, tests, compilation, instrument existant conservé, lancement PC. Ce jalon prouve le raccord à WAM ; le catalogue d'objets individuels n'est pas le produit final demandé.
2. **Compléter le contrat portable** : `aya-concert-project` existe déjà dans Stage Kit pour les décors. Définir/versionner ses métadonnées caméra (ID stable, pose relative, FOV) et les affectations écran/sortie. Conserver les textures, le public, les lumières et les transformations. Une sauvegarde de l'atelier ne doit pas être présentée comme une sauvegarde de session WAM.
3. **Charger un concert entier dans WAM** avec une transformation commune, en conservant les positions relatives. Vérifier visuellement les échelles et les unités ; ajouter la pose au sol et l'horizontalité du plateau. Les caméras sont d'abord statiques, même sans flux.
4. **Tester Save/Load dans WAM sur Aya** : réutiliser sa sérialisation pour conserver la configuration du concert et sa pose. Le rechargement doit restituer tous les éléments, sans doublons de ressources. Tests : aller-retour du projet complet, données invalides, caméra/écran manquant, offsets et dimensions conservés, instrument existant intact.
5. **Petite console locale de test** : choisir une caméra et une sortie, par exemple caméra 2 → écran 2, puis constater l'image réelle. Garder trois sorties au départ. La cabine de régie du décor sert à ce test avant le réseau. Réutiliser le code local de régie déjà disponible, avec les exclusions vidéo des captations pour éviter la récursion.
6. **Recette casque et capture** : vérifier le chargement, l'échelle, les déplacements et la console sur le casque réel. Préparer le mirroring avec le casque disponible pour enregistrer une démonstration ; la compilation PC ne valide pas cette partie matérielle.
7. **Régie extérieure, ultérieurement** : spécifier avec l'équipe comment un réalisateur rejoint une session, sans avatar, retrouve le concert et contrôle les caméras, écrans et lumières. Le choix du protocole et de la méthode de vue partagée reste ouvert dans le retour de Michel. Ne pas inventer un nouveau transport réseau. Vues subjectives des utilisateurs et écran de diffusion externe sont des évolutions distinctes.

## Limites du jalon W1

Une stage compacte, éclairage emprunté à WAM, écrans visuels statiques, outils de saisie natifs. Ni le projet complet, ni Save/Load WAM, ni la console caméra/écran, ni le réalisateur distant ne sont validés par ce premier import. Les enceintes audio restent en suspens.
