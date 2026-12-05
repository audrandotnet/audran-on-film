# Audran Films

Page d'accueil du portfolio de photographies argentiques d'Audran.

Le site est volontairement léger : HTML, CSS et JavaScript sans dépendances. Les photographies disposées sur la droite peuvent être déplacées à la souris, au toucher ou au clavier.

## Aperçu

## Publier une galerie depuis Cloudflare R2

1. Dans `galleries/<slug>/`, dépose `stamp.png` et les photos dans `photos/` :
   `01.jpg`, `02.jpg`, etc. Les noms sans zéro initial sont aussi acceptés.
2. Ajoute `gallery.json` dans le même dossier :

   ```json
   {
     "schemaVersion": 1,
     "slug": "ma-galerie",
     "title": "Ma galerie",
     "subtitle": "August 2026",
     "published": true,
     "stamp": "stamp.png",
     "photoCount": 8
   }
   ```

3. En dernier, ajoute le slug au tableau `galleries` du fichier **`index.json` à la racine** du bucket. L'ordre de ce tableau donne l'ordre des timbres. Voici l'index de départ complet :

   ```json
   {
     "schemaVersion": 1,
     "galleries": ["coree", "egypte", "espagne", "hongkong", "bangkok", "summer", "parisbw"]
   }
   ```

GitHub Actions vérifie R2 toutes les cinq minutes environ. Tu peux également lancer
**Actions → Publish site to GitHub Pages → Run workflow**. Aucun déploiement n'est
effectué si rien n'a changé ou si une photo manque. Un JPG remplacé sous le même nom
reçoit une nouvelle URL de cache. Pour ajouter des photos à une galerie existante,
dépose-les puis augmente `photoCount`.

Pendant la migration uniquement, l'ancien index à trois entrées conserve les sept
galeries historiques. Remplace-le par l'index complet avant ta prochaine publication.
