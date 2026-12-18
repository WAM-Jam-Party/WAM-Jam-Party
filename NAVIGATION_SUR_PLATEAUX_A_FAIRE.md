# Navigation sur les plateaux — point ouvert

## Correction demandée par Aya le 18 décembre — recette PC

Le constat historique ci-dessous est remplacé côté implémentation par `src/navigation/WorldNavigation.ts`, adaptateur géométrique des contrôles existants. Aucun second contrôleur ni modèle de décor n’est créé.

- **Cause de la mauvaise échelle perçue :** `GROUND_HEIGHT = -1.5`, mais la caméra PC était placée à Y=1.6 absolu, soit 3.10 m au-dessus du sol. Le départ est maintenant Y=0.1 : yeux à 1.60 m du sol. Les musiciens ont déjà des volumes de 1.824 m, vérifiés sous les transformations natives WAM ; ils ne sont pas redimensionnés arbitrairement.
- **PC :** mouvement natif WASD/ZQSD à 2 m/s, diagonales normalisées, pas temporel plafonné et arrêt sur perte de focus. La hauteur suit les surfaces `walkable`, chaque marche et le plateau. Les côtés hauts et destinations occupées bloquent la translation ; les grands déplacements sont subdivisés pour éviter de traverser un volume. La touche A ne déclenche plus simultanément le menu d’outils ; E reste le bouton A de la main droite simulée. Maj + souris conserve le regard natif, avec inclinaison bornée.
- **Téléporteur WAM :** même outil, même arc/gâchette/haptique. L’arc rencontre désormais le premier solide ; seuls les dessus accessibles et libres acceptent l’arrivée. L’anneau suit la hauteur détectée. Les ancres des modules musicaux restent disponibles au sol, les boîtes de concert ne détournent plus une destination. L’arrivée ajoute la hauteur d’yeux PC ou `WebXRCamera.realWorldHeight` sans modifier l’échelle du monde.
- **XR :** la feature native de mouvement remplit toujours `cameraDirection` et gère la rotation. Un adaptateur contraint cette translation virtuelle aux surfaces ; il ne remplace ni les entrées ni le suivi physique. Suppression de la gravité artificielle sur la tête, départ relatif au sol avec la hauteur mesurée. Cette adaptation doit encore être validée sur Quest réel, notamment l’entrée/sortie XR, la posture assise/accroupie et les déplacements physiques.
- **Validation :** **37/37** tests (`tests/stages/*.test.mjs`) et TypeScript ont passé. Tests des six modèles réels, obstacles/cylindre/plafond, normales, transformations et destruction. Recette Chrome complète (`tests/stages/navigation.e2e.mjs`, `ok: true`, 0 erreur JS) réussie sur Concert 1 tourné à 90° : montée/descente des quatre marches, plateau, regard, touche `A` réservée à la marche, menu outils ouvert via `E` et téléportation sur une marche haute. Les builds recette et production sont à jour (voir `HANDOFF.md`).

Les quatre marches existantes ont des contremarches de 0.375 m ; le seuil de franchissement est 0.40 m. Il ne s’agit pas d’une simulation biomécanique ni d’un audit architectural. Les chutes depuis un bord haut sont refusées : redescendre par les marches ou utiliser la téléportation. Les collisions de déplacement virtuel ne constituent pas une protection contre les déplacements physiques dans la pièce réelle. Pas de mesure de FPS Quest ni de validation de confort à ce stade.

API vérifiée : [hauteur réelle WebXRCamera](https://doc.babylonjs.com/typedoc/classes/_babylonjs_core.WebXRCamera), implémentation Babylon hôte 8.56.2 de WebXRControllerMovement/WebXRControllerTeleportation consultée localement. Les recettes restent distinctes des preuves de catalogue antérieures.

## Constat historique avant correction

Constat du 18 décembre 2026 : le catalogue, les contraintes d’objets et les images caméra fonctionnent sur PC. Cela ne valide pas la montée sur une stage dans le casque.

Le téléporteur natif `src/tool/subs/teleport/TeleportTool.ts` sélectionne actuellement seulement le maillage nommé `ground` (`#isGround`), dessine l’anneau à `GROUND_HEIGHT` et déplace le joueur latéralement (`#leap`). Son commentaire précise ce périmètre volontairement plat. Il n’a pas été modifié dans cette intégration. Les collisions avec les décors importés n’ont pas non plus de recette physique validée.

Les modèles partagés marquent déjà leurs surfaces avec `mesh.metadata.navigation` : `walkable` pour les plateaux/marches et `obstacle` pour les volumes. Ces sémantiques sont définies dans l’atelier, `packages/stage-kit/src/infrastructure/babylon/models/navigation.ts` ; elles sont construites au rendu et ne nécessitent pas de dupliquer les modèles.

Suite à convenir avec Michel/Adam :

1. Raccorder ces surfaces et volumes à la sélection d’atterrissage de **l’outil existant**, en préservant son arc, ses contrôles, ses ancres et son haptique. Ne pas créer un second système de locomotion.
2. Autoriser les surfaces hautes accessibles, rejeter une destination dans un volume ou sous un plafond insuffisant ; poser l’anneau sur la hauteur réellement détectée.
3. Appliquer le décalage vertical via le repère XR existant, avec la hauteur réelle du casque. Préserver le confort lors d’une montée/descente, des rotations et de la manipulation d’un objet.
4. Tester plateaux rectangulaire/circulaire/en croix, chaque marche, bord, cylindre non traversable, objet déplacé/redimensionné, plusieurs assemblages, sortie vers le sol et disparition d’un modèle.

Vérifier sur PC émulé puis **sur un Quest réel**. Le test doit démontrer qu’on se retrouve au-dessus du plateau et non sous la géométrie, sans changer l’échelle de l’utilisateur. La préparation USB/mirroring est décrite dans `QUEST_DEMO.md`.
