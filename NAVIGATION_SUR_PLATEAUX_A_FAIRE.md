# Navigation sur les plateaux — point ouvert

Constat du 18 décembre 2026 : le catalogue, les contraintes d’objets et les images caméra fonctionnent sur PC. Cela ne valide pas la montée sur une stage dans le casque.

Le téléporteur natif `src/tool/subs/teleport/TeleportTool.ts` sélectionne actuellement seulement le maillage nommé `ground` (`#isGround`), dessine l’anneau à `GROUND_HEIGHT` et déplace le joueur latéralement (`#leap`). Son commentaire précise ce périmètre volontairement plat. Il n’a pas été modifié dans cette intégration. Les collisions avec les décors importés n’ont pas non plus de recette physique validée.

Les modèles partagés marquent déjà leurs surfaces avec `mesh.metadata.navigation` : `walkable` pour les plateaux/marches et `obstacle` pour les volumes. Ces sémantiques sont définies dans l’atelier, `packages/stage-kit/src/infrastructure/babylon/models/navigation.ts` ; elles sont construites au rendu et ne nécessitent pas de dupliquer les modèles.

Suite à convenir avec Michel/Adam :

1. Raccorder ces surfaces et volumes à la sélection d’atterrissage de **l’outil existant**, en préservant son arc, ses contrôles, ses ancres et son haptique. Ne pas créer un second système de locomotion.
2. Autoriser les surfaces hautes accessibles, rejeter une destination dans un volume ou sous un plafond insuffisant ; poser l’anneau sur la hauteur réellement détectée.
3. Appliquer le décalage vertical via le repère XR existant, avec la hauteur réelle du casque. Préserver le confort lors d’une montée/descente, des rotations et de la manipulation d’un objet.
4. Tester plateaux rectangulaire/circulaire/en croix, chaque marche, bord, cylindre non traversable, objet déplacé/redimensionné, plusieurs assemblages, sortie vers le sol et disparition d’un modèle.

Vérifier sur PC émulé puis **sur un Quest réel**. Le test doit démontrer qu’on se retrouve au-dessus du plateau et non sous la géométrie, sans changer l’échelle de l’utilisateur. La préparation USB/mirroring est décrite dans `QUEST_DEMO.md`.
