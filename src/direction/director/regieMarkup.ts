/**
 * The interface of the VirtualCam director around its panel: the markup of its page (index.html, commit in
 * regie/VERSION.txt), kept as it is so that its own scripts find what they look for. Left out: the page itself,
 * its title and the decor workshop. Changed for WAM: the RÉGIE group also adds and removes a camera (the director
 * does it with a right click in the scene, which WAM keeps for its own use), chooses the decor of the stage (the
 * workshop's own decors, or one exported from it), and the help says so.
 */
export const regieMarkup = `
      <header>
        <div class="header-actions">
          <div class="header-group regie-group" role="group" aria-labelledby="regie-group-title">
            <span id="regie-group-title" class="group-title">RÉGIE</span>
            <button id="decor-open" class="gallery-open" type="button" aria-controls="decor-gallery" aria-expanded="false" title="Choisir le décor de la scène, pour toute la session"><span>Décor</span><span class="gallery-open-current" data-decor="current">Aucun</span></button>
            <button id="transition-gallery-open" class="gallery-open" type="button" aria-controls="transition-gallery" aria-expanded="false" hidden><span class="gallery-open-icon" aria-hidden="true"></span><span>Effets de transition</span><span class="gallery-open-current" data-gallery="current">Aucun</span></button>
            <button id="director-panel-open" class="panel-open" type="button" aria-controls="renderCanvas" aria-expanded="false"><span class="panel-open-icon" aria-hidden="true"></span><span>Pupitre de régie</span></button>
            <button id="camera-preview-open" class="panel-open preview-open" type="button" aria-controls="camera-preview" aria-expanded="false"><span class="preview-open-icon" aria-hidden="true"></span><span>Aperçu caméra</span></button>
            <button id="camera-add" class="panel-open" type="button" title="Pose une caméra devant vous, comme le clic droit de la régie dans la scène"><span>Ajouter une caméra</span></button>
            <button id="camera-remove" class="panel-open" type="button" title="Supprime la caméra choisie au pupitre"><span>Supprimer la caméra</span></button>
            <button id="movement-gallery-open" class="gallery-open movements-open" type="button" aria-controls="movement-gallery" aria-expanded="false" hidden><span class="movements-open-icon" aria-hidden="true"></span><span>Mouvements enregistrés</span><span class="movements-count" data-movements="count">0</span></button>
            <button id="regie-view" class="panel-open" type="button" aria-pressed="false" title="Regarder la scène depuis la régie, ou revenir à la vue du musicien"><span>Vue régie</span></button>
          </div>
        </div>
      </header>
      <dialog id="movement-gallery" class="transition-gallery movement-gallery" aria-labelledby="movement-gallery-title">
        <div class="gallery-head" title="Glisser pour déplacer · double-clic pour remettre en place">
          <div>
            <h2 id="movement-gallery-title">Mouvements enregistrés</h2>
            <p class="gallery-status" data-movements="status" aria-live="polite"></p>
          </div>
          <button type="button" class="gallery-close" data-movements="close" aria-label="Fermer les mouvements enregistrés">×</button>
        </div>
        <button type="button" class="gallery-command" data-movements="stop" hidden>Arrêter l’enregistrement</button>
        <ul class="movement-grid" data-movements="rows"></ul>
      </dialog>
      <section id="movement-prompt" class="movement-prompt" role="alertdialog" aria-labelledby="movement-question" hidden>
        <strong id="movement-question">Enregistrer le mouvement ?</strong>
        <p>Tous les déplacements, rotations et changements de FOV seront gardés.</p>
        <button type="button" data-movement="accept">Enregistrer</button>
        <button type="button" data-movement="refuse">Ne pas enregistrer</button>
      </section>
      <section id="camera-preview" class="camera-preview" aria-labelledby="camera-preview-title" title="Glisser la barre pour déplacer · double-clic pour remettre en place" hidden>
        <div class="camera-preview-head">
          <span class="recorder-grip" aria-hidden="true">⋮⋮</span>
          <h2 id="camera-preview-title" data-preview="title">Aperçu</h2>
          <select data-preview="camera" aria-label="Caméra prévisualisée"></select>
          <span class="camera-preview-status" data-preview="status">Hors antenne</span>
          <button type="button" class="gallery-close" data-preview="close" aria-label="Fermer l’aperçu">×</button>
        </div>
        <div class="camera-preview-view" data-preview="view" role="img" aria-label="Image de la caméra prévisualisée"></div>
        <div class="camera-preview-actions">
          <button type="button" data-preview="broadcast">Diffuser</button>
          <button type="button" data-preview="project">Projeter</button>
          <button type="button" data-preview-draft="apply" title="Envoyer ce cadrage à la caméra projetée, donc aux spectateurs" hidden>Appliquer</button>
          <button type="button" data-preview-draft="discard" title="Oublier ce cadrage et revenir à celui de la projection" hidden>Annuler</button>
          <p data-preview-draft="note" class="wj-preview-draft-note" hidden></p>
          <p data-preview="message" aria-live="polite"></p>
        </div>
      </section>
      <div id="projection-recorder" class="projection-recorder" title="Glisser pour déplacer · double-clic pour remettre en place" hidden>
        <span class="recorder-grip" aria-hidden="true">⋮⋮</span>
        <button type="button" data-recorder="toggle" aria-pressed="false">● Enregistrer</button>
        <button type="button" data-recorder="replay" hidden>Rejouer</button>
        <p data-recorder="status" aria-live="polite"></p>
      </div>
      <div id="projection-framing" class="projection-framing" role="group" aria-label="Cadrage de la projection" title="Glisser le cercle pour le déplacer · double-clic pour le remettre en place" hidden>
        <input type="range" data-framing="orbit" min="-180" max="180" step="1" value="0" aria-label="Orbite">
        <input type="range" data-framing="height" min="10" max="80" step="1" value="20" aria-label="Hauteur">
        <span class="framing-hub" data-framing="hub" title="Glisser : horizontal = orbite, vertical = hauteur"></span>
        <span class="framing-name framing-orbit-name" aria-hidden="true">ORBITE<b data-framing="orbit-value">0°</b></span>
        <span class="framing-name framing-height-name" aria-hidden="true">HAUTEUR<b data-framing="height-value">20°</b></span>
      </div>
      <dialog id="recording-player" class="recording-player" aria-labelledby="recording-player-title">
        <div class="player-head"><h2 id="recording-player-title">Projection enregistrée</h2><button type="button" class="gallery-close" data-player="close" aria-label="Fermer le lecteur">×</button></div>
        <p class="muted" data-player="name"></p>
        <video controls playsinline></video>
        <label class="player-open">Ouvrir un fichier…<input type="file" accept="video/*" data-player="file"></label>
      </dialog>
      <dialog id="decor-gallery" class="transition-gallery decor-gallery" aria-labelledby="decor-gallery-title">
        <div class="gallery-head">
          <div>
            <h2 id="decor-gallery-title">Décor de la scène</h2>
            <p class="gallery-status" data-decor="status"></p>
          </div>
          <button type="button" class="gallery-close" data-decor="close" aria-label="Fermer les décors">×</button>
        </div>
        <p class="muted">Une scène remplace le décor ; un ensemble ou un public s’y ajoute. Toute la session le voit. Les écrans vidéo du décor montrent les écrans 1 à 3.</p>
        <div class="wj-decor-grid" data-decor="grid"></div>
        <div class="wj-decor-actions">
          <label class="player-open">Importer un fichier…<input type="file" accept=".json,application/json" data-decor="file"></label>
          <button type="button" class="gallery-command" data-decor="remove">Retirer le décor</button>
        </div>
        <p class="gallery-message" data-decor="message" aria-live="polite"></p>
      </dialog>
      <dialog id="transition-gallery" class="transition-gallery" aria-labelledby="transition-gallery-title">
        <div class="gallery-head">
          <div>
            <h2 id="transition-gallery-title">Effets de transition</h2>
            <p class="gallery-status" data-gallery="status"></p>
          </div>
          <button type="button" class="gallery-close" data-gallery="close" aria-label="Fermer les effets de transition">×</button>
        </div>
        <p class="gallery-camera" data-gallery="camera"></p>
        <p class="gallery-attached muted" data-gallery="attached"></p>
        <p class="gallery-message" data-gallery="message" aria-live="polite"></p>
        <div class="gallery-settings" data-gallery="settings"></div>
        <div data-gallery="families"></div>
      </dialog>
      <aside id="state-panel" aria-label="État de la régie" title="Glisser pour déplacer · double-clic pour remettre en place">
        <details id="state-details">
          <summary title="Cliquer pour plier ou déplier · glisser pour déplacer"><strong id="selected-camera">Sélection : C1</strong></summary>
        <div class="visually-hidden" aria-live="polite"><p id="route-1"></p><p id="route-2"></p><p id="route-3"></p></div><p class="muted" id="feed-status">Préparation des écrans…</p>
        <p id="panel-message" aria-live="polite">Préparation…</p>
        <p id="transition-status" class="muted">Aucun effet choisi</p>
        <p id="projection-status" class="muted">Local uniquement</p>
        <div class="projection-output" role="group" aria-label="Sortie de projection">
          <button type="button" data-projection-output="next">Sortie : fenêtre locale</button>
          <button type="button" data-projection-output="toggle" aria-pressed="false">Projeter</button>
          <button type="button" data-projection-profile aria-pressed="false" aria-label="Profil de projection : standard 1280 × 720" hidden>Profil : 720p</button>
          <p id="projection-output-status" class="muted" aria-live="polite">Écrans externes non détectés : choisir « Sortie » pour lancer la détection.</p>
        </div>
        </details>
        <section id="receiver-pairing" class="receiver-pairing" aria-label="Connexion d’un appareil récepteur" hidden>
          <div data-receiver="qr" class="receiver-qr"></div>
          <div>
            <p>Sur le téléphone ou l’ordinateur (même réseau Wi-Fi ou Ethernet), ouvrir :</p>
            <p data-receiver="address" class="receiver-address"></p>
            <p>Code : <strong data-receiver="code" class="receiver-code"></strong></p>
            <p data-receiver="status" aria-live="polite"></p>
            <div class="receiver-actions">
              <button type="button" data-receiver="approve" hidden>Autoriser l’appareil</button>
              <button type="button" data-receiver="reject" hidden>Refuser</button>
              <button type="button" data-receiver="new-code" hidden>Nouveau code</button>
            </div>
          </div>
        </section>
        <nav aria-label="Navigation et aide"><button id="home-view" type="button">Vue régie (R)</button><button id="show-help" type="button">Aide</button></nav>
      </aside>
      <section id="help-text" class="help-text" aria-label="Aide du laboratoire" hidden>
        <h2>Réaliser le concert</h2>
        <p>PUPITRE DE RÉGIE (sous le titre) affiche ou masque le pupitre ; le glisser par son boîtier pour le déplacer, double-clic pour le remettre en place.</p>
        <p>Choisir une caméra par son boîtier ou le panneau. La sélection seule conserve le direct.</p>
        <p>Cocher les écrans cibles puis DIFFUSER. ✓ = cible ; SÉLECTION = caméra choisie ; EN DIFFUSION = source à l’antenne.</p>
        <p>EFFETS DE TRANSITION (sous le titre) ouvre la galerie des effets, en haut à droite, sans bloquer le pupitre : une vignette animée par effet. Galerie ouverte, cliquer une caméra : chaque vignette rejoue l’effet avec les images fixes réelles de la source de l’écran (A) et de cette caméra (B). Cliquer un effet le choisit pour la caméra sélectionnée, cliquer de nouveau l’enlève ; aucun n’est choisi par défaut. Chaque caméra garde son effet, joué par DIFFUSER ; sans effet, elle passe à l’écran par une coupe directe. La galerie réunit aussi la durée, les réglages, la séquence, les points du trajet et ANNULER TRANSITION ; Échap ou × la ferme.</p>
        <p>La galerie propose treize effets, classés en Essentiels, Grilles, Graphiques et Trajet. Régler la durée (de 100 à 3 000 ms, hors Trajet) et la direction du volet. RÉGLAGES GRILLE ou RÉGLAGES EFFET ouvre les paramètres disponibles ; RETOUR EFFETS en revient. Le zoom transforme les images ; l’écran partagé conserve les deux cadrages complets avec des bandes. DIFFUSER lance l’effet ; ANNULER TRANSITION rétablit les sources précédentes.</p>
        <p>SPIRALE AÉRIENNE part d’une vue aérienne, fait un tour complet autour du chanteur en descendant, tient un plan large puis avance jusqu’à la caméra choisie. Durée de 4 000 à 10 000 ms, par pas de 500 ms. Tous les écrans cibles montrent la même vue. Un mouvement bloqué est refusé avec l’obstacle concerné.</p>
        <p>TRAJET VIRTUEL déplace un point de vue temporaire entre les deux cadrages, sans déplacer les caméras. Durée de 500 à 10 000 ms, par pas de 500 ms ; les écrans sont parcourus successivement. POINTS DU TRAJET propose jusqu’à trois points : AJOUTER, POINT SUIVANT, AXE X/Y/Z, −/+ 0,5 m et SUPPRIMER. Sans point, le trajet est direct. Un chemin bloqué est refusé : déplacer les points ou choisir un effet 2D. Le contrôle des structures ne garantit pas la visibilité du sujet.</p>
        <p>SÉQUENCE ouvre le mode SIMULTANÉ/DÉCALÉ, les six ordres possibles et le DÉLAI −/+ de 0 à 1 000 ms par pas de 100 ms. En décalé, chaque écran attend la fin du précédent et le délai ; les écrans déjà sur la destination sont ignorés. Le résumé indique l’ordre effectif et le total avant DIFFUSER. Le trajet impose le décalé ; une coupe avec délai nul reste instantanée. ANNULER TRANSITION restaure tous les écrans, même ceux déjà passés. EFFETS revient à la durée et aux réglages.</p>
        <p>PROJETER ouvre une fenêtre publique propre sur la SORTIE choisie, sans régie ni aides ; ARRÊTER LA PROJECTION la ferme. SORTIE lance d’abord la détection des écrans (le navigateur peut demander une autorisation), puis passe d’un écran externe à la FENÊTRE LOCALE, que l’on déplace soi-même sur l’écran voulu. Dans la fenêtre publique, « Afficher en plein écran » peut être nécessaire. Les commandes restent sur cet ordinateur. <span id="projection-connection-help"></span></p>
        <p>CLIC DROIT sur une caméra (sauf C1) : la projeter.</p>
        <p>● ENREGISTRER (en haut, pendant la projection, déplaçable) : filme ce que voient les spectateurs ; un second clic sauvegarde la vidéo sur l’ordinateur. REJOUER la revoit.</p>
        <p>DÉCOR (sous le titre) : choisir le décor de la scène parmi ceux de l’atelier, ou IMPORTER UN FICHIER exporté par l’atelier (scène, décor, ensemble, public ou projet complet). Une scène remplace le décor, le reste s’y ajoute ; RETIRER LE DÉCOR rend la scène de WAM. Toute la session voit le décor. Ses écrans vidéo montrent les écrans 1 à 3, à la place des écrans géants.</p>
        <p>Une session commence sans caméra : AJOUTER UNE CAMÉRA pose la première là où vous regardez et ouvre le pupitre. Supprimer la dernière caméra laisse ses écrans au noir ; impossible pendant une projection.</p>
        <p>CLIC DROIT dans la scène : ajouter une caméra ; sur une caméra : la supprimer. AJOUTER UNE CAMÉRA (sous le titre) la pose devant soi ; SUPPRIMER LA CAMÉRA supprime la caméra choisie au pupitre.</p>
        <p>APPAREIL RÉSEAU (choisi par SORTIE) projette vers un téléphone ou un autre ordinateur du même réseau Wi-Fi ou Ethernet. Démarrer d’abord le service local avec <code>npm run receiver</code>. PROJETER affiche un QR code, l’adresse à saisir et un code valable 120 s ; sur l’appareil, saisir le code puis attendre l’autorisation. AUTORISER (ou REFUSER) l’appareil depuis le panneau latéral ; aucune image n’est envoyée avant. NOUVEAU CODE permet de remplacer l’appareil : l’ancien perd l’accès dès l’autorisation du nouveau. Sur l’appareil, « Afficher », « Plein écran » et « Reconnecter » restent locaux. Pas de son ; le Bluetooth seul ne transporte pas la vidéo.</p>
        <p>PROFIL (720p ou 360p) choisit l’image de projection : standard 1280 × 720 ou réduit 640 × 360 (30 images/s au plus), sans changer la « Qualité vidéo » des écrans du concert. Pendant le changement, la sortie indique « Projection interrompue », et l’ancien profil est conservé en cas d’échec. La projection est muette et reste sur le réseau local, sans service Internet. Garder l’onglet de régie visible : un onglet masqué ou réduit suspend le rendu ; la sortie affiche alors « Projection interrompue » et reprend au retour, sans rattrapage ni nouvel appairage. Une perte du contexte graphique produit la même interruption jusqu’à sa restauration ; sans nouvelle image valide en 10 s, la projection s’arrête avec une explication.</p>
        <p>Le bouton en haut du pupitre indique la page affichée dessous : ÉDITION (commandes des caméras) ou PROJECTION (cadrage de la caméra générale) ; un clic passe à l’autre page. Les boutons CIBLE déplacent le cadrage par pas ; le curseur ZOOM se glisse (quand une caméra est projetée, il devient FOV, comme à la page ÉDITION, et règle le FOV de cette caméra : les spectateurs zooment avec elle) ; VITESSE passe en mode lent. Pendant la projection, le cercle ORBITE / HAUTEUR (à droite, déplaçable) fait tourner la caméra autour de la scène et la monte ou la descend. Il marche aussi quand une caméra est projetée : c’est alors cette caméra qui tourne autour de la scène et monte ou descend, toujours tournée vers les musiciens, et les spectateurs voient l’image bouger avec elle (refusé si elle est en passage ou joue un mouvement). Les mouvements sont progressifs, l’horizon reste droit et un obstacle arrête le mouvement avec une explication. Perdre le focus arrête le mouvement. Projeter vers une fenêtre locale permet de voir le cadrage. VUE GÉNÉRALE revient au cadrage initial par un chemin vérifié. Ces commandes ne changent ni l’observateur, ni C1…C9, ni les écrans du concert.</p>
        <p>Les caméras participantes sont verrouillées pendant le passage ; les autres restent éditables. La pause du concert n'arrête pas une transition. Masquer l'onglet la suspend, sans saut au retour. Échap conserve son rôle d'édition des caméras.</p>
        <p>MOUVEMENTS : appuyer sur DÉPLACER ou ORIENTER propose d’enregistrer la caméra choisie. L’enregistrement garde ses déplacements, rotations et FOV et se termine seul 1,5 s après la fin des gestes (aussi par Échap, un changement de caméra ou « Arrêter l’enregistrement » ; 120 s au plus ; les attentes sont raccourcies à 0,5 s). Il devient movement_1, movement_2… dans la galerie « Mouvements enregistrés » (bouton sous « Aperçu caméra », déplaçable par sa barre de titre), avec un aperçu animé de ce que la caméra a filmé. ▶ refait toujours le même mouvement : sur la caméra d’origine, depuis le point de départ enregistré ; sur une autre caméra, depuis sa propre position et dans sa direction ; « Diffuser » l’envoie d’abord sur les écrans cibles. La caméra reste à sa pose finale ; RÉINITIALISER la ramène. La liste est gardée dans ce navigateur.</p>
        <p>DÉPLACER : axes/plans monde. ORIENTER : anneaux locaux. Relâcher valide, Échap annule le geste ou quitte l’outil ; un second clic sur le bouton le désactive aussi. Le curseur FOV se glisse de 20° à 90°.</p>
        <p>APERÇU CAMÉRA : voir une caméra avant de la diffuser ou de la projeter. Dans l’image : glisser = orbite, Maj = panoramique, Ctrl = travelling, molette = avancer/reculer, Échap = annuler. Pour la caméra projetée, ce cadrage est un brouillon : la projection ne change pas, APPLIQUER l’envoie aux spectateurs, ANNULER l’oublie. Les autres caméras bougent directement, même à l’antenne.</p>
        <p>ZQSD / flèches : déplacement · Glisser : orbite · Molette / deux doigts : zoom · Clic droit : déplacer la vue.</p>
        <p>VUE RÉGIE (sous le titre) : regarder la scène depuis la régie, où la souris et le clavier travaillent les caméras ; QUITTER LA VUE RÉGIE rend la vue du musicien. PUPITRE DE RÉGIE et R y entrent aussi.</p>
        <p>R : retrouver la régie · H : afficher/masquer le frustum (ou cliquer une seconde fois sur la caméra). Une caméra peut traverser le décor. PAUSE fige le concert. Les caméras et les écrans restent utilisables.</p>
        <label for="feed-quality">Qualité vidéo</label>
        <select id="feed-quality"><option value="standard">Standard · 1024 × 576</option><option value="reduced">Réduite · 512 × 288</option></select>
        <p id="quality-status" aria-live="polite"></p>
      </section>
`
