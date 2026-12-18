# Recette casque et retour vidéo

Préparation mise à jour le 18 décembre 2026. **Cette intégration n’a pas encore été testée sur un casque physique.** La production locale utilise le port **5180** ; le script accepte `-Port` si cette configuration change.

scrcpy 5.1 portable et son ADB sont installés hors des deux dépôts dans `../../tools/scrcpy/scrcpy-win64-v5.1`. Archive officielle vérifiée : SHA-256 `c605b06a5875f54dcceecc499dcee0eca0e3102ecfacf738660c12dbcbdc78d4`. Le binaire répond à `--version`. Aucun enregistrement n’a été lancé. Le démarrage ADB dans l’environnement de l’assistant échoue sur l’accès à `\.android` ; ne pas assimiler cette erreur à une absence de casque détectée.

1. Laisser WAM et son API lancés sur le PC (5180 et 3000).
2. Activer le mode développeur du Quest, connecter un câble USB de données et accepter la demande de débogage dans le casque. Cette autorisation se fait manuellement.
3. Depuis le terminal Windows habituel, lancer `./scripts/mirror-quest.ps1`. Le script vérifie le casque, configure `adb reverse tcp:5180 tcp:5180`, puis ouvre le retour vidéo sans contrôle de l’appareil ni capture audio. Si plusieurs appareils sont branchés, préciser `-Serial`.
4. Dans le navigateur du Quest, ouvrir **http://localhost:5180**. Le transfert USB fait correspondre ce port à celui du PC. Choisir l’invité, une session temporaire, **XR** si le choix de plateforme apparaît, puis le bouton VR natif de WAM. La plateforme XR peut être sélectionnée automatiquement lorsqu’elle est la seule disponible.
5. Charger **Décors → Concerts → Concert 1 · complet**. Vérifier la taille humaine, le sol, le plateau horizontal, la navigation native, la sélection C2 → ÉCRAN 2 et la lisibilité des boutons.
6. Essayer Sauver/Charger depuis le navigateur du casque et vérifier son accès aux fichiers téléchargés : ce parcours fichier mobile reste à valider.
7. Pour filmer volontairement une démonstration, relancer le script avec `-Record`. Les vidéos sont écrites dans `../../outputs/VR-captures`. Fermer la fenêtre scrcpy termine le fichier. Le script ne modifie pas le volume système.

Un vrai test doit relever le casque/navigateur utilisés, les FPS et le nombre de flux, vérifier les instruments existants et l’absence de gêne. Les tests Chrome/NullEngine ne couvrent pas ces points.

Le téléporteur natif et la translation virtuelle ont été adaptés aux surfaces hautes et aux obstacles. La marche et la hauteur d’yeux ont une recette PC ; l’arrivée sur les marches, la hauteur réelle et les réentrées XR doivent encore être vérifiées sur un Quest physique. Voir `NAVIGATION_SUR_PLATEAUX_A_FAIRE.md`. Tester chaque marche, le plateau, le retour au sol, la rotation, l’absence d’arrivée dans un musicien/écran cylindrique et la conservation de la hauteur en s’accroupissant. Ne pas modifier le worldScalingFactor pour corriger une hauteur : une unité de modèle reste un mètre.

Sources : [scrcpy officiel et installation Windows](https://github.com/Genymobile/scrcpy/blob/master/doc/windows.md), [configuration USB et ports locaux dans Meta Browser](https://developers.meta.com/vr/documentation/web/browser-remote-debugging/).
