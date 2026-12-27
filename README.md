# Carnet de Garage

Carnet d'entretien numérique pour tes véhicules — installable comme une app sur ton téléphone, utilisable sans compte et hors ligne, avec une **synchronisation PC / téléphone facultative**.

## Fonctionnalités

- Un "garage" avec tes véhicules (voiture, moto) : photo, marque, modèle, plaque, année (repères de la carte grise)
- Historique des entretiens par véhicule, avec recherche et filtre par type
- Pour chaque entretien : date, kilométrage, coût, description, pièces/références (avec lien), photos de factures ou captures d'écran
- **Cases à cocher** pour la vidange et la révision (huile, filtres, liquides, points contrôlés), adaptées à la voiture ou à la moto
- **Mode opératoire** étape par étape, avec photos, réutilisable pour le même type d'entretien
- **Lecture d'étiquettes** (OCR) pour saisir les pièces depuis une photo, sur l'appareil (connexion requise au premier usage)
- **Échéances** : prochaine date ou prochain kilométrage, signalées "À faire" / "Bientôt"
- Dépenses par année et bilan imprimable (PDF)
- Thème clair, sombre ou selon le téléphone
- **Synchronisation** facultative entre appareils (connexion Google, Firebase)
- Export/import d'une sauvegarde `.json` complète (photos incluses)
- Fonctionne hors-ligne une fois installée (service worker)

## Déploiement sur GitHub Pages

1. Crée un nouveau repo GitHub (ex : `carnet-garage`), public ou privé (Pages fonctionne avec les deux si tu as GitHub Pro, sinon public).
2. Mets tous les fichiers de ce dossier à la racine du repo (`index.html` doit être à la racine).
3. Va dans **Settings → Pages**, choisis la branche `main` et le dossier `/ (root)`.
4. Attends 1-2 minutes, ton app sera dispo sur `https://<ton-user>.github.io/carnet-garage/`.

## Installer sur ton téléphone

- **Android (Chrome)** : ouvre le lien, menu ⋮ → "Ajouter à l'écran d'accueil" / "Installer l'application".
- **iPhone (Safari)** : ouvre le lien, bouton Partager → "Sur l'écran d'accueil".

L'icône apparaîtra comme une vraie app, en plein écran, sans barre d'adresse.

## Important — sauvegardes

Sans la synchronisation, les données vivent uniquement dans le navigateur de l'appareil (IndexedDB). Si tu :
- vides les données/cache du navigateur,
- désinstalles l'app,
- changes de téléphone,

...tu perds tout **sauf** si tu as exporté une sauvegarde depuis Réglages → Exporter. Le fichier `.json` généré contient tout (véhicules, entretiens, photos encodées) : garde-le quelque part (Drive, mail à toi-même, etc.) et réimporte-le sur le nouvel appareil via Réglages → Restaurer.

## Structure du projet

```
index.html          Page principale
manifest.json        Manifeste PWA (icône, nom, couleurs)
sw.js                 Service worker (cache hors-ligne)
css/style.css        Feuille de style (thème "atelier")
js/db.js              Accès IndexedDB (véhicules, entretiens, export/import)
js/sync.js            Synchronisation avec Firestore
js/app.js             Logique de l'application (routage, rendu, formulaires)
icons/                Icônes de l'app (192, 512, apple-touch)
```

Aucun build : c'est du HTML/CSS/JS pur, éditable directement. Seule la synchronisation charge le SDK Firebase depuis `gstatic.com`.

## Synchronisation

Projet Firebase partagé avec l'application « Notes de frais » (règles : chaque compte ne lit que `users/<son uid>/…`). Les données sont sous `users/<uid>/garage_vehicles`, `garage_entretiens` et `garage_photos` (une photo par document, nommée par son empreinte). Pour chaque fiche, la modification la plus récente l'emporte ; les suppressions sont propagées. À la première connexion d'un appareil qui a déjà des données, l'application demande quoi garder.

## Mettre à jour l'application

Après un `git push` sur `main`, GitHub Pages publie en une à deux minutes. Augmente `APP_VERSION` dans `js/app.js` à chaque publication ; le bouton « Mettre à jour » des Réglages recharge la dernière version. Avec une connexion, l'app charge la dernière version. Si tu ajoutes un fichier, ajoute-le à `ASSETS` dans `sw.js` et change `CACHE_NAME`.
