# Stage Kit intégré à WAM

Ce module TypeScript appartient désormais aux sources de WAM (`src/stage-kit`). Les adaptateurs `src/stages`, `src/concerts` et `src/decors` utilisent des imports relatifs. Aucune installation de `@aya/stage-kit`, aucun lien npm vers un dossier voisin et aucun alias vers la machine d’Aya ne sont requis.

Origine : module 0.1.0 développé par Aya dans [l’atelier DS4H](https://github.com/micbuffa/DS4H_Stage_Hyppolite_VirtualCam), révision `ea5f7ae`, intégré sur demande explicite de l’équipe le 18 décembre 2026. Le code et les attributions existantes sont conservés. Le helper `browser/captureThumbnail.ts` provient de la capture auteur du même projet et utilise ici les imports internes.

Organisation conservée : contrats/validation à la racine, calculs dans `domain`, modèles et adaptateurs Babylon dans `infrastructure`, outils navigateur dans `browser`. Ce module possède les modèles et leur rendu ; WAM possède le moteur, la caméra utilisateur, les contrôleurs, le placement, la sérialisation des sessions et la navigation. Babylon est celui de WAM, sans seconde instance de moteur ni dépendance à Babylon 9 de l’ancien atelier.

Les formats JSON restent identiques : `wam-stage`, `aya-concert-environment`, documents de décors/projets. Les concerts précédemment exportés restent lisibles. Les sources de l’ancien atelier sont conservées dans leur dépôt ; cette intégration WAM ne les charge plus. Les prochaines évolutions du lecteur WAM se font ici et se partagent par Git ; ne pas réintroduire de chemin `file:../...` vers un autre ordinateur.

Installation du projet : `npm ci`, puis les commandes WAM habituelles. Tests du module et des adaptateurs : `npm run test:stages` avec Node 24 pour le chargeur TypeScript natif. Playwright est une dépendance de développement du dépôt ; les parcours PC n’importent plus celui d’un autre projet. `concert.e2e.mjs` garde un scénario optionnel entre l’atelier auteur et WAM, qui nécessite explicitement les deux applications lancées.
