# Carnet de Garage

Carnet d'entretien numérique pour tes véhicules — installable comme une app sur ton téléphone, **100% local** (aucun serveur, aucun compte, aucune donnée envoyée où que ce soit).

## Fonctionnalités

- Un "garage" avec tes véhicules (voiture, moto), photo, marque/modèle, plaque, année
- Pour chaque véhicule : historique des entretiens façon carnet tamponné (vidange, pneus, freins, révision, batterie, distribution, contrôle technique, autre)
- Pour chaque entretien : date, kilométrage, coût, description, **photos de factures** (prises directement avec l'appareil photo), et une liste de **pièces/références** (avec lien vers la fiche produit si acheté en ligne)
- Statistiques rapides par véhicule (nombre d'entretiens, total dépensé, derniers km)
- Export/import d'une sauvegarde `.json` complète (photos incluses) — **à faire régulièrement**, vu que tout est stocké uniquement sur l'appareil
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

Comme il n'y a **aucune synchronisation**, les données vivent uniquement dans le navigateur de ton téléphone (IndexedDB). Si tu :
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
js/app.js             Logique de l'application (routage, rendu, formulaires)
icons/                Icônes de l'app (192, 512, apple-touch)
```

Aucune dépendance externe, aucun build : c'est du HTML/CSS/JS pur, éditable directement.

## Pistes d'évolution possibles

- Rappels d'entretien (ex : prochaine vidange dans X km)
- Graphique des dépenses par véhicule/an
- Filtre/recherche dans l'historique
- Génération d'un PDF récapitulatif pour la revente d'un véhicule
