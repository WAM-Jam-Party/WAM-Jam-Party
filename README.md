# musical-multiverse-vr

Server Url: https://musical-multiverse-vr.onrender.com/
Client Url: https://musical-multiverse-vr-1.onrender.com/

### Installation
```
npm i
```

### Scripts
| Command | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server for the client, over HTTPS on port 5173, exposed on the local network. `/api`, `/voice-signaling` and `/social-events` are proxied to the API server on port 3000. |
| `npm run server` | API server (`server-config/`) in watch mode on port 3000: REST routes, accounts, database, and the voice and social WebSockets. |
| `npm run all` | Both of the above in one terminal, through `concurrently`. |
| `npm run all_headset` | Same as `all`, but authorizes `https://192.168.137.1:5173` as a CORS origin, to reach the client from a headset over a shared connection. |
| `npm run build` | Type-checks with `tsconfig.build.json`, then builds the client into `dist/`. |
| `npm run preview` | Serves the built client on port 5173. |
| `npm run docs` | Runs TypeDoc from `src/index.ts` and writes the HTML documentation to `docs/`. |
| `npm run nodeapi` | Generates the standalone `Node3D` declarations into `nodeapi/`: one `.d.ts` per module, plus `nodeapi/node3dapi.d.ts` bundling them into a single file. |

Both servers must run for the client to work: the client calls the API through the Vite proxy,
so `npm run all` is the usual way to start.


### Documentation
A contributor walkthrough of the codebase lives in [`docs/`](docs/README.md):
how the app boots, what every class does, the four wire protocols
(audio / MIDI / automation / sync), how multiplayer sync works, and
end-to-end recipes for adding new instruments, behaviors, and menus.



### Guide d'architecture
#### Low coupling
L'architecture limite le couplage entre les fonctionnalités afin de pouvoir facilement les activer, désactiver ou modifier indépendamment.

Chaque fonctionnalité possède son propre sous-dossier dans `src/` contenant ses classes et comportements. Sa gestion du cycle de vie et ses interactions avec les autres systèmes sont assurées par un système dédié dans `src/app/`.

Les systèmes évitent de se référencer directement et privilégient les observers ou événements pour communiquer.

#### Pas de couplage avec WebXR
Le code applicatif ne doit pas interagir directement avec WebXR. `InputManager` sert d'intermédiaire pour les entrées, de même que le système de caméra.

Cela permet notamment d'utiliser les fonctionnalités sans dépendre directement de WebXR.

#### Aucun import dans les Node3D
Les `Node3D` ne doivent importer ni le moteur ni BabylonJS. Ils accèdent à leurs fonctionnalités uniquement via le `Context` fourni en paramètre.

Cela permet de compiler un `Node3D` en JavaScript standalone, de l'héberger sur un serveur et de l'importer via son URL.

Si une fonctionnalité nécessaire n'est pas disponible dans le `Context`, elle peut être ajoutée comme dépendance, mais cela réduit l'indépendance du plugin. Dans l'idéal, les fonctionnalités génériques doivent être ajoutées à l'API du `Context`.

#### Injection de dépendances
On évite les `System.getInstance()` au profit de l'injection de dépendances.

Les dépendances sont fournies à l'objet lors de sa création plutôt que récupérées directement depuis des singletons. Cela réduit le couplage et facilite notamment les tests en permettant de remplacer facilement une dépendance par une autre implémentation.

### Caméras virtuelles et réalisateur (branche `Hippolyte_VC_test`)
Cette branche ajoute à WAM Jam Party un réalisateur, des caméras virtuelles, des décors et des spectateurs.
Le détail de ce qu'elle fait est dans [`CAMERA_VR_HIPPOLYTE_WORK.md`](CAMERA_VR_HIPPOLYTE_WORK.md).

#### Prérequis
- Node.js 23.6 ou plus récent (testé avec Node 26) : le serveur utilise `node:sqlite`, et les tests et le
  service récepteur lancent directement des fichiers TypeScript.
- Git.

#### Récupérer et installer
```
git clone --branch Hippolyte_VC_test git@github.com:WAM-Jam-Party/WAM-Jam-Party.git
cd WAM-Jam-Party
npm i
npm --prefix server-config i
```

#### Construire
```
npm run build
```
Cette commande vérifie d'abord les types de la régie copiée (`tsconfig.regie.json`), puis ceux de WAM
(`tsconfig.build.json`). Elle construit ensuite le client dans `dist/`. Sur une machine qui manque de mémoire,
donner plus de place à Node :
```
# PowerShell
$env:NODE_OPTIONS="--max-old-space-size=6144"; npm run build
# bash
NODE_OPTIONS=--max-old-space-size=6144 npm run build
```

#### Lancer les tests
```
npm test                          # partage, sauvegarde et règles de l'état du réalisateur (tests/direction)
npm --prefix server-config test   # rôles et siège du réalisateur, côté serveur
```

#### Lancer l'application pour la tester
Le serveur de signalisation public (`wamjamparty.i3s.univ-cotedazur.fr/rtc`) a un certificat expiré depuis le
18 décembre 2026. Tant qu'il n'est pas renouvelé, il faut une signalisation locale, sinon les participants ne
se trouvent pas entre eux. Il faut deux terminaux.

Terminal 1, la signalisation :
```
# PowerShell
$env:PORT=4444; node node_modules/y-webrtc/bin/server.js
# bash
PORT=4444 node node_modules/y-webrtc/bin/server.js
```

Terminal 2, le serveur et le client :
```
# PowerShell
$env:VITE_SIGNALING_SERVER="ws://localhost:4444"; npm run all_local
# bash
VITE_SIGNALING_SERVER=ws://localhost:4444 npm run all_local
```
Puis ouvrir `https://localhost:5173` et accepter le certificat local. Cette signalisation ne marche que sur
cette machine. Pour un casque ou un autre appareil, il faut que le serveur public soit réparé.

#### Scénario de test
Il faut trois comptes, chacun dans son propre navigateur ou sa propre fenêtre privée. Un même compte ouvert deux
fois ne donne qu'un seul réalisateur.

1. **Propriétaire.** Il crée un projet, puis une session en mode **Regulated**. Il clique sur **Director** sur
   la session et se choisit lui-même, ou choisit un collaborateur.
2. **Réalisateur.** Il entre dans la session : le groupe RÉGIE apparaît en haut à droite.
   - Il choisit un décor avec **Décor**.
   - Il ajoute au moins deux caméras avec **Ajouter une caméra** (C1 ne peut pas être projetée).
   - Il les place, en vue régie si besoin (touche **R**).
3. **Spectateur.** Un compte qui n'est pas invité entre dans la même session. Il voit l'écran d'attente, avec la
   ligne « Le réalisateur est connecté ».
4. **Diffuser.** Au pupitre, le réalisateur choisit une caméra et un écran cible, puis clique sur **DIFFUSER**.
   L'écran géant ou l'écran du décor la montre, pour tous les participants.
5. **Projeter.** Le réalisateur choisit la vue générale, ou C2 par un clic droit sur elle en vue régie. Il
   lance ensuite la projection avec **Projeter** dans le panneau d'état, par exemple en **fenêtre locale**.
   Le spectateur voit la session plein écran. Le cercle ORBITE / HAUTEUR et le curseur ZOOM (ou FOV) font
   bouger son image.
   Dans **Aperçu caméra**, un glisser dans l'image de la caméra projetée ne change pas la projection tant
   qu'on n'a pas cliqué sur **Appliquer** ; **Annuler** l'oublie.
6. **Arrêter la projection.** Le spectateur revient à l'écran d'attente.
7. **Musicien.** Un collaborateur invité, qui a accepté l'invitation avant d'entrer, a l'interface normale de
   WAM, sans rien de la régie, et voit les écrans géants.

#### Scripts ajoutés
| Commande | Rôle |
| --- | --- |
| `npm test` | Tests de l'état partagé du réalisateur. |
| `npm run receiver` | Construit la page récepteur et lance le service local de la sortie « appareil réseau » de la projection. |
| `npm run scope-regie-style` | Régénère `src/direction/director/regie.scoped.css` à partir de la feuille de style de la régie. |
