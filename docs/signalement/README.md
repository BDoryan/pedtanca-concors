# Problèmes et idées, sans compte

Le bouton « Un problème ? Une idée ? » ouvre la page https://www.pedtanca.fr/signaler/ dans le navigateur (un nouvel onglet
sur la version web), déjà rempli de ce qui aide à comprendre : `?version=…&appareil=…&concours=…`.

| Case | Exemple |
| --- | --- |
| Version | `3.7.0` |
| Appareil | `Ordinateur Windows, application, écran 1440 × 900` |
| Concours ouvert | `Doublette, En 4 parties, 12 équipes, Tour numéro 2` |

Ces cases sont visibles et peuvent être effacées : rien ne part avant que la personne envoie le formulaire. Aucun nom de
concours, de club, d'équipe ou de joueur n'y figure.

- L'adresse et le nom des appareils sont dans `src/shared/bugReport.ts`.
- La page est dans le dépôt du site (`src/pages/signaler.astro`). Elle envoie les messages à l'API PedTanca.

Jusqu'à la version 3.6, ce bouton ouvrait un formulaire Google. Les anciennes versions installées l'utilisent encore, et le
site le propose si l'API ne répond pas : ne pas le supprimer.
