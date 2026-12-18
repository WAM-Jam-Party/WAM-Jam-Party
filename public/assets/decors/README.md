# Provenance du catalogue

Les objets sont créés par les primitives procédurales de la bibliothèque commune `@aya/stage-kit`, maintenue dans le projet de l’atelier Aya. Aucun modèle ou photographie externe n’est ajouté ici.

Les fichiers JSON sont générés par `scripts/generate-decor-catalog.mjs`. Les PNG sont des rendus réels des mêmes données, produits avec BabylonJS par `scripts/capture-catalog-thumbnails.mjs` dans un navigateur de test isolé. Le premier concert et la première stage compacte ne sont pas remplacés par ces scripts.

Les modèles de concert complets sont dans `../concerts`, les six plateaux dans `../stages`. Cette séparation des fichiers de données ne duplique pas leur code de rendu.
