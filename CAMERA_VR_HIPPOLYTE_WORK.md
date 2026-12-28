# Caméras virtuelles et réalisateur dans WAM Jam Party

Ce document décrit, point par point, ce que la branche `Hippolyte_VC_test` ajoute à WAM Jam Party. Il part de
ce que l'application faisait déjà sur `main`.

L'idée : une session de WAM Jam Party devient un concert filmé. Un **réalisateur**, désigné par le propriétaire
de la session, pose des caméras virtuelles autour de la scène et des musiciens. Il choisit ce que montrent les
écrans géants et ce que voient les **spectateurs**. Les outils du réalisateur viennent de la régie VirtualCam
(dépôt `micbuffa/DS4H_Stage_Hyppolite_VirtualCam`, branche `integration-regie-decors`), intégrée dans WAM.

Pour construire et tester la branche, voir la section « Caméras virtuelles et réalisateur » à la fin du
[README](README.md).

---

## 1. Ce qui existait déjà dans WAM Jam Party et qui ne change pas

- **Les sessions.** Un propriétaire crée un projet, puis des sessions. Une session est publique ou privée. Il
  invite des collaborateurs, qui doivent accepter l'invitation.
- **Le jeu musical.** Instruments, Node3D, connexions audio et MIDI, transport, outils des mains, menus (main,
  barre, boutique, contexte), sur ordinateur, en casque (XR), en AR ou sur téléphone. Tout cela est inchangé.
- **Le réseau.** Un document Yjs partagé (y-webrtc) et l'awareness (qui est là, où, en train de faire quoi).
  Le serveur `server-config/` gère les comptes, les sessions et la sauvegarde.
- **Les modes de collaboration d'Adam** (`aa6f2ae`, branche `user-roles`, repris ici) :
  - **Open** : tout le monde modifie ;
  - **Regulated** : seuls le propriétaire et les invités modifient, les autres regardent ;
  - **Closed** : tout le monde regarde.

  Une session privée est créée en Regulated.
- **Une session en mode Open se comporte exactement comme avant**, tant que personne n'est désigné réalisateur.

## 2. Les trois rôles

Le rôle est décidé par le serveur quand on rejoint la session (`server-config/roles.js`). Il n'est **pas** choisi
par la personne, et il ne dépend pas de l'appareil : un casque VR est une plateforme, pas un rôle.

| Rôle | Qui | Ce qu'il voit |
| --- | --- | --- |
| **Musicien** | En Open : tout le monde. En Regulated : le propriétaire et les invités qui ont accepté. | L'interface normale de WAM, et rien de la régie. Il joue, et il voit les 3 écrans géants. |
| **Réalisateur** | Le compte désigné par le propriétaire. | Tout ce que voit un musicien, plus toute la régie. |
| **Spectateur** | Ceux qui ne peuvent pas modifier : les non-invités en Regulated, tout le monde en Closed. | Aucune interface WAM, ni avatar dans le monde. Un écran d'attente, puis plein écran ce que le réalisateur projette. |

Règles ajoutées :

- **Un spectateur ne monte jamais sur scène tout seul.** Pour jouer, il faut que le propriétaire l'invite.
- **Le rôle est fixé à l'entrée.** Quelqu'un qui accepte une invitation pendant qu'il est dans la session doit
  ressortir puis revenir pour devenir musicien.
- **Le réalisateur garde tous les droits d'un musicien.**
- **Il n'y a jamais deux réalisateurs à la fois**, même si le compte désigné est ouvert dans deux onglets, ou si
  l'ancien réalisateur est encore connecté. C'est le « siège du réalisateur » :
  - un seul participant connecté le tient (`server-config/directorSeat.js`) ;
  - il est vérifié à l'entrée et à chaque battement de cœur (heartbeat) ;
  - il est libéré après 30 s de silence.
- **Le menu de la main affiche le rôle** : 🎬 Director, 🎵 Musician ou 👁 Spectator.

## 3. Désigner le réalisateur

- Dans **Mes projets** et dans le **navigateur de sessions**, le propriétaire a un bouton **Director** sur
  chaque session.
- Il choisit le réalisateur **dans une liste déroulante**, et non en tapant un nom. La liste contient le
  propriétaire, ses collaborateurs et les comptes connectés à la session en ce moment.
- Le propriétaire peut aussi retirer le réalisateur.
- Si le réalisateur change pendant la session, la régie passe au nouveau réalisateur **sans recharger la
  page**.
- Côté serveur : `GET`, `PUT` et `DELETE /api/sessions/:id/director`, plus la colonne `director_user_id` des
  sessions.

## 4. Ce que fait le réalisateur

### 4.1 L'interface de la régie

- Un groupe **RÉGIE** en haut à droite, déplaçable à la souris, avec les boutons suivants :
  - Décor ;
  - Effets de transition ;
  - Pupitre de régie ;
  - Aperçu caméra ;
  - Ajouter une caméra ;
  - Supprimer la caméra ;
  - Vue régie.
- Le guide « ? » de WAM reste en haut à gauche, comme dans WAM.
- Le **panneau d'état** en bas (sélection, Projeter, Profil, Aide) et l'**aide** sont déplaçables. Leur position
  est retenue d'une visite à l'autre.
- La régie ne laisse pas passer les clics vers WAM. Cliquer sur un bouton de la régie ne déclenche donc rien
  dans le monde.

### 4.2 Les caméras

- **Une session commence sans aucune caméra.** Le réalisateur les ajoute autour du décor et des musiciens :
  - avec **Ajouter une caméra**, la caméra se pose devant lui ;
  - en vue régie, avec un **clic droit** dans la scène.
- Il peut ensuite :
  - les **déplacer**, les **orienter** et régler leur **FOV** ;
  - utiliser **VISER LA SCÈNE** et **RÉINITIALISER** ;
  - les **supprimer**, jusqu'à la dernière. Les écrans qui la montraient passent au noir. La dernière caméra
    ne peut pas être supprimée pendant une projection.
- Il peut y avoir jusqu'à 18 caméras, nommées C1, C2…
- **Seul le réalisateur voit les caméras** dans le monde : leur modèle, leur numéro et leurs poignées de
  déplacement. Les musiciens et les spectateurs ne les voient pas.
- **Aperçu caméra** montre l'image de n'importe quelle caméra, qu'elle soit à l'antenne ou non. On cadre la
  caméra en glissant dans l'image : orbite, Maj pour un panoramique, Ctrl pour un travelling, molette pour
  avancer ou reculer.
- **Ajout WAM : brouillon pour la caméra projetée** (`director/previewDraft.ts`). Dans la régie d'origine, glisser
  dans l'aperçu déplace la vraie caméra : si elle est projetée, les spectateurs voient le mouvement en direct.
  Dans WAM, pour la caméra **projetée** seulement :
  - le cadrage fait dans l'aperçu est un **brouillon** : l'aperçu le montre, mais la projection ne change pas ;
  - **Appliquer** envoie le brouillon à la caméra, donc aux spectateurs ;
  - **Annuler** l'oublie et l'aperçu revient au cadrage projeté ;
  - si la caméra cesse d'être projetée avant qu'on applique, le brouillon lui est appliqué.

  Les autres caméras, même à l'antenne sur un écran, bougent directement, comme dans la régie d'origine.
- **Mouvements enregistrés** : le réalisateur enregistre un mouvement de caméra et le rejoue.

### 4.3 La vue régie

- **Vue régie** (touche **R**) fait passer le réalisateur de sa vue de musicien à une vue d'ensemble de la
  scène. On y circule ainsi :
  - ZQSD ou flèches pour se déplacer ;
  - glisser pour tourner autour ;
  - molette pour zoomer ;
  - clic droit pour le menu de la scène.
- Pendant ce temps, le clavier et la souris ne pilotent plus l'avatar (`src/app/platform/desktopControls.ts`).
- **Quitter la vue régie** ramène à la vue de musicien.

### 4.4 Le pupitre de régie

C'est le pupitre de VirtualCam : les touches des caméras, les écrans cibles, **DIFFUSER**, les pages ÉDITION
et PROJECTION, le profil d'image (720p…) et le message d'état.

### 4.5 « Diffuser » : les écrans géants

- Les **3 écrans géants** (1 GAUCHE, 2 DROITE, 3 CENTRE) font partie du décor du concert. **Tout le monde les
  voit** : réalisateur et musiciens.
- **DIFFUSER** choisit la caméra que montre chaque écran. Ce choix est partagé avec toute la session, et
  chaque participant voit le même passage au même moment.
- **Effets de transition** : 13 effets (coupe, fondu, volet, mosaïque, glitch, trajet virtuel…) avec leur
  durée et leurs réglages. Chaque caméra peut avoir son effet.

### 4.6 « Projeter » : ce que voient les spectateurs

- **Projeter** est le **seul accès des spectateurs**. Le réalisateur projette soit la **vue générale**, une
  caméra qu'il cadre lui-même, soit **une caméra**. Il choisit une caméra par un **clic droit** sur elle, puis
  lance ou arrête la projection avec le bouton **Projeter** du panneau d'état.
- Pour la vue générale, il dispose de :
  - VUE GÉNÉRALE, VITESSE et les quatre touches CIBLE ;
  - **ZOOM** ;
  - le cercle **ORBITE / HAUTEUR**, déplaçable.
- **Ajout WAM : le cercle et le zoom marchent aussi quand une caméra est projetée.**
  - Le cercle fait tourner cette caméra autour de la scène et la monte ou la descend, toujours tournée vers
    les musiciens (`director/projectedFraming.ts`).
  - Le curseur prend alors le nom « FOV 72° », comme à la page ÉDITION, et règle le FOV de cette caméra
    (`director/ProjectedZoomPanel.ts`).
  - Les spectateurs voient l'image bouger avec elle.
- **C1 n'est jamais projetable.** C'est une règle de la régie VirtualCam, gardée telle quelle. Il faut donc au
  moins deux caméras pour projeter une caméra.
- **La sortie** décide seulement d'un écran physique en plus. Les spectateurs de WAM reçoivent la projection
  quelle que soit la sortie choisie. Les trois sorties possibles :
  - fenêtre locale ;
  - écran externe ;
  - appareil réseau, appairé par QR code grâce au service récepteur (`npm run receiver`).

### 4.7 Le décor

- **Décor** ouvre une galerie de 11 décors de l'atelier de VirtualCam (Festival, Runway, Horizon…). Les décors
  sont rangés dans `public/regie-stages/`.
- Le réalisateur peut aussi **importer un fichier** exporté par l'atelier.
- Il y a deux sortes de fichiers :
  - une **scène** remplace le décor ;
  - un décor, un ensemble, un public ou un projet complet s'ajoute au décor en place.
- **Tout le monde voit le décor.** Il est sauvegardé avec la session.
- **Les écrans du décor se branchent sur les sorties de la régie.** Les écrans 1 à 3 du décor montrent ce que
  montreraient les écrans géants 1 à 3, et ceux de WAM sont alors cachés.
- **RETIRER LE DÉCOR** rend la scène et les écrans géants de WAM.

## 5. Ce que vivent les spectateurs

### 5.1 Sur un ordinateur ou un téléphone

- **Aucune interface WAM.** Pas de menu, pas d'outil, pas d'avatar dans le monde : le spectateur n'a aucune
  présence visible pour les autres.
- **Un écran d'attente** tant que rien n'est projeté. Une ligne d'état y dit ce qui se passe :
  - « Le réalisateur est connecté. La projection n'est pas encore lancée. »
  - « Aucun réalisateur parmi les N autres participants visibles. » : c'est un problème de rôle.
  - « Personne d'autre n'est visible… » : la connexion ne passe pas (réseau ou serveur de signalisation).
- **Dès que le réalisateur projette**, la page montre la session **plein écran, à travers la caméra
  projetée**. L'image suit doucement chaque mouvement du réalisateur, et le son vient de la caméra.
- Un spectateur qui arrive pendant la projection la voit tout de suite.
- **Quand la projection s'arrête, ou quand le réalisateur part**, le spectateur revient à l'écran d'attente.

### 5.2 En casque VR

- Le bouton **Entrer en VR** emmène le spectateur dans un **cinéma virtuel** : une salle sombre et un grand
  écran qui montre la projection, ou l'écran d'attente.
- Le spectateur tourne seulement la tête. Ce n'est **jamais la caméra du réalisateur qui le déplace**, pour
  éviter le mal des transports.
- Le code est dans `SpectatorCinema.ts`. Il n'a pas encore été essayé dans un vrai casque.

## 6. Ce qui est partagé et sauvegardé

Tout passe par le document Yjs de la session, dans une carte `direction` (`src/direction/DirectionNetwork.ts`) :

- les caméras et leurs réglages ;
- le routage des écrans (quelle caméra sur quel écran) et les passages en cours ;
- le profil d'image ;
- le décor.

Seul le réalisateur peut y écrire. Ce qu'un autre participant y écrirait est ignoré. Le tout est sauvegardé avec
la session et revient quand on la rouvre.

Le cadrage projeté ne passe **pas** par le document : il change plusieurs fois par seconde et ne se sauvegarde
pas. Il voyage dans l'awareness, dans le champ `projection` du réalisateur (`projectionBroadcast.ts`). Il
disparaît tout seul quand le réalisateur part.

## 7. Où est le code

| Emplacement | Contenu |
| --- | --- |
| `src/direction/regie/` | La régie VirtualCam **copiée sans modification** (domaine, application, rendu, récepteur, atelier de décor). Ne pas la modifier ici : la changer dans son dépôt, puis la recopier. Voir son `README.md`. |
| `src/direction/DirectionSystem.ts` | Le point d'entrée : crée la régie pour le réalisateur, la vue spectateur pour les spectateurs, et rien de plus pour les musiciens. |
| `src/direction/DirectionView.ts`, `DirectionScreens.ts`, `DirectionFollower.ts` | La scène du concert dans le monde de WAM, les 3 écrans géants, et le suivi du routage chez chaque participant. |
| `src/direction/DirectionNetwork.ts`, `domain/directionState.ts` | L'état partagé (caméras, routage, décor) et ses règles. |
| `src/direction/director/` | La régie du réalisateur côté WAM : console, pupitre, vue régie, menu du clic droit, aperçu, poignées des caméras, mise en page et styles, et les ajouts WAM : le cercle, le zoom et le brouillon de l'aperçu. |
| `src/direction/decor/` | La galerie de décors, et le rendu du décor (copie WAM de `renderStageAsset`, changée là où c'est marqué `// WAM`). |
| `src/direction/SpectatorView.ts`, `SpectatorCinema.ts`, `projectionBroadcast.ts` | La vue des spectateurs, le cinéma VR, et la diffusion du cadrage. |
| `src/app/role/SessionRole.ts`, `server-config/roles.js`, `server-config/directorSeat.js` | Les rôles et le siège du réalisateur. |
| `src/ui/pages/SessionDialogs.ts` | La fenêtre de désignation du réalisateur. |
| `public/regie-stages/` | Les décors prêts à l'emploi. |
| `tests/direction/`, `server-config/*.test.js` | Les tests : partage et sauvegarde de l'état, rôles, siège du réalisateur. |

Changements dans le code existant de WAM, tous petits et sans effet en mode Open :

- `canEdit` est passé aux menus, aux outils, aux entrées et à la synchronisation, pour qu'un participant en
  lecture seule ne publie rien ;
- l'avatar n'est pas ajouté pour un spectateur ;
- le libellé du rôle s'affiche dans le menu de la main ;
- `desktopControls` laisse la vue régie prendre le clavier et la souris.

## 8. Limites connues

- **C1 n'est jamais projetable** (règle de la régie, voir 4.6).
- **Le serveur de signalisation public** `wamjamparty.i3s.univ-cotedazur.fr/rtc` a un certificat HTTPS expiré
  depuis le 18 décembre 2026. Tant qu'il n'est pas renouvelé, les participants ne se trouvent pas entre eux. Il
  faut une signalisation locale (voir le README).
- **Le cinéma VR** n'a pas encore été essayé dans un vrai casque.
- **Le décor** utilise les 3 sorties de l'atelier (écrans 1 à 3), pas encore les 6 écrans indépendants de la
  régie.
- **Les touches CIBLE** ne cadrent que la vue générale. Le cercle et le zoom, eux, marchent aussi pour une
  caméra projetée.
