# Journal des modifications

Toutes les évolutions de Marca, version par version, de la plus récente à la plus ancienne.
Chaque version publiée correspond à une [Release GitHub](https://github.com/BDoryan/pedtanca-marca/releases),
dont les notes reprennent la section ci-dessous.

Les numéros suivent la règle `majeure.mineure.correctif` :

- **correctif** (2.1.**1**) : une correction, sans changement visible du fonctionnement ;
- **mineure** (2.**2**.0) : une nouveauté ou une amélioration ;
- **majeure** (**3**.0.0) : un changement qui oblige à reprendre ses habitudes ou ses fichiers.

Jusqu'à la 2.0.22, chaque envoi publiait automatiquement une version numérotée d'après la CI :
les numéros manquants (2.0.6, 2.0.7…) sont des publications interrompues, reprises dans la suivante.

## [3.9.1] — 27 décembre 2026

### Corrigé

- Marca s’ouvre sur marca.pedtanca.fr. Pour retrouver les concours enregistrés sur concors.pedtanca.fr, ouvrez d’abord
  cette ancienne adresse sur le même appareil et dans le même navigateur. Le transfert s’effectue avant l’ouverture de Marca.
- Les QR codes déjà distribués continuent de fonctionner. Les nouvelles affiches utilisent l’adresse de Marca.

## [3.9.0] — 27 décembre 2026

### Modifié

- Concors devient Marca. La nouvelle identité se retrouve dans le logiciel, sur le web et dans les installeurs.
  Vos concours, vos sauvegardes et vos liens de suivi restent accessibles.

- Suivi sur téléphone : à la première ouverture, la page explique en trois lignes à quoi elle sert, puis fait choisir son équipe.
- Elle demande ensuite « Voulez-vous être prévenu ? ». On peut répondre « Pas maintenant » et changer d'avis plus tard.
- Sur iPhone, la page ne montre plus comment l'ajouter à l'écran d'accueil, sauf si l'on répond « Oui » : Apple n'autorise
  les notifications que de cette façon.
- Les gagnants se voient d'un coup d'œil : fond doré, trophée et score en grand, comme sur le tableau. La carte de votre équipe
  rappelle ses victoires et tous ses résultats.
- Un bouton « Actualiser » relit le concours tout de suite. La page continue de le faire toute seule toutes les 20 secondes.
- « Propulsé par PedTanca » apparaît en haut de la page.
- La fenêtre « Suivi sur téléphone » est plus aérée, et le choix entre les numéros et les noms des joueurs se voit mieux.

## [3.8.0] — 27 décembre 2026

### Ajouté

- Suivi sur téléphone : le bouton « QR code » d'un concours affiche un code à scanner, ou une affiche à imprimer. Les joueurs
  suivent les parties, les terrains, les scores et le classement sur leur téléphone, sans compte ni installation. Ils choisissent
  leurs équipes et peuvent recevoir une notification pour chaque partie et chaque résultat.
- Rien n'est visible tant que vous n'activez pas le suivi, et vous décidez si les noms des joueurs sont affichés. Il faut être
  connecté à un compte PedTanca.
- Changement de compte : vos concours restent liés au premier compte. « Ajouter à ce compte », dans les Paramètres, les
  enregistre aussi dans le nouveau.
- Avec un compte, chaque concours du menu dit s'il est « Enregistré en ligne », en cours d'envoi, ou pas encore en ligne.
- Un bandeau rouge prévient quand l'enregistrement en ligne est arrêté : pas d'internet, compte qui ne répond pas ou reconnexion
  nécessaire. Vos concours restent toujours sur l'appareil.
- Un concours modifié sur deux appareils : Concors montre où en est chaque version, signale la plus avancée et vous laisse
  choisir. Vous pouvez aussi garder les deux.

## [3.7.1] — 27 décembre 2026

### Modifié

- Paramètres : la page occupe toute la largeur, sans vide à droite. La connexion tient sur une ligne, et « Créer un compte » n'est
  plus proposé quand vous êtes déjà connecté sur le site.

## [3.7.0] — 27 décembre 2026

### Ajouté

- À l'accueil, un rappel de temps en temps : « Saviez-vous que vos concours peuvent vous suivre ? » présente le compte, et
  « Concors vous plaît ? » propose d'en parler autour de vous, par Facebook, WhatsApp, e-mail ou en copiant le lien.
  « Pas maintenant » suffit pour fermer. Ces rappels ne s'affichent jamais pendant un concours, ni plus d'une fois par semaine,
  et trois fois au plus chacun.
- À la première ouverture, Concors propose de se connecter. Ce n'est jamais obligatoire.
- Paramètres : un bouton « Partager » pour faire connaître Concors quand vous voulez.

### Modifié

- Paramètres réorganisés : « Mon compte », « Confidentialité », puis « À propos de Concors ». Chaque réglage tient sur une ligne,
  avec son bouton à droite.
- « Un problème ? Une idée ? » ouvre maintenant le formulaire du site PedTanca, dans un nouvel onglet. La version, l'appareil et
  le type de concours y sont déjà remplis, sans aucun nom : vous pouvez les effacer avant d'envoyer.
- En bas du menu, « Se connecter » laisse la place à « Connecté en tant que… », avec l'état de l'enregistrement en ligne.

### Corrigé

- Statistiques : quand vous les refusez, le dernier morceau d'enregistrement encore en attente n'est plus envoyé.

## [3.6.0] — 27 décembre 2026

### Ajouté

- Compte PedTanca, facultatif : connectez-vous dans les Paramètres, et vos concours sont aussi enregistrés en ligne. Vous les
  retrouvez sur vos autres appareils, et rien n'est perdu si l'ordinateur tombe en panne. Sans compte, rien ne change et rien
  n'est envoyé.
- Sans internet, Concors continue comme avant. Les changements partent dès le retour de la connexion.
- Si un même concours a changé sur deux appareils, les deux versions sont gardées et Concors vous prévient.

### Modifié

- Concors en ligne a maintenant sa propre adresse : [concors.pedtanca.fr](https://concors.pedtanca.fr/). L'ancienne,
  www.pedtanca.fr/app/, y mène, et vos concours suivent. Si Concors était sur votre écran d'accueil, ajoutez-le de nouveau
  depuis la nouvelle adresse.
- Le choix sur les statistiques vaut maintenant pour Concors seul. Le site pose sa propre question.

### Technique

- Demande l'API PedTanca avec les adresses `/compte/concours`, et `https://concors.pedtanca.fr` parmi ses origines permises.

## [3.5.1] — 26 décembre 2026

### Modifié

- Le site de présentation a quitté ce projet : il est maintenant sur [www.pedtanca.fr](https://www.pedtanca.fr/).
  Le logiciel en ligne reste à l'adresse [www.pedtanca.fr/app/](https://www.pedtanca.fr/app/), avec vos concours.

### Technique

- Le dossier `landing-page` est supprimé. La version web se compile seule, dans `out/web/app`, et la racine mène à `/app/`.

## [3.5.0] — 26 décembre 2026

### Ajouté

- Inscription : dès deux lettres, le logiciel propose les joueurs inscrits dans vos autres concours, sans tenir compte
  des accents. Un clic remplit le nom. Rien n'est envoyé : ces noms viennent des concours enregistrés sur votre appareil.
- Durée limite : elle peut être ajoutée, changée ou retirée pendant le concours, avec le bouton « Durée limite » à côté de
  « Terrains ».
- Écran public par joueur : le temps qui reste s'affiche aussi à côté de la partie de chacun.

### Modifié

- En haut du concours : « Terrains » et « Durée limite » sont plus discrets, l'un sous l'autre. Sur un écran étroit,
  les chiffres passent sous le nom du concours au lieu de le recouvrir.
- Fenêtre de simulation : une fiole remplace le symbole d'avertissement.
- Aide : toutes les images montrent la version actuelle du logiciel.

## [3.4.0] — 26 décembre 2026

### Ajouté

- Par équipe ou par joueur : un choix en haut de la liste des participants. Les joueurs sont rangés par ordre alphabétique,
  avec leur équipe.
- Écran public et impression : les parties en cours et le classement s'affichent au choix par équipe ou par joueur,
  pour tous les concours. Par joueur, chacun trouve son nom, sa partie, ses partenaires et ses adversaires.
  À la mêlée tournante, le classement par équipe porte sur le dernier tour.
- Mêlée tournante : un clic sur une équipe du tour montre sa partie et ses joueurs, et un clic sur un joueur ouvre sa fiche.
- Création d'un concours : une étape « Parties » pour choisir le score à atteindre et la durée limite. Sans rien toucher,
  on joue en 13 points, sans limite de temps.
- Score à atteindre : 13, 11, 9 ou 7 points, ou « Autre » pour écrire le vôtre, de 5 à 21. Les victoires d'office suivent :
  13 à 6, 11 à 5, 15 à 7…
- Durée limite : 45 min, 1 h, 1 h 15 ou 1 h 30, ou « Autre » pour écrire la vôtre, de 5 à 240 minutes. Le temps qui reste
  s'affiche sur chaque partie et sur l'écran public par équipe. Quand le temps arrête une partie, vous saisissez aussi les
  points de l'équipe gagnante.

### Modifié

- La vue « Équipes » (ou « Joueurs » à la mêlée tournante) s'appelle maintenant « Participants ».
- Parties : la durée, le terrain et la poule sont écrits en petit sous « Partie 1 », au tableau, dans les listes et dans
  les résultats d'une équipe. On voit d'abord les équipes et le score. Le crayon pour corriger reste à droite.

### Corrigé

- Messages d'avertissement : le symbole « Attention » est orange, et non plus vert.

### Technique

- Le dépôt GitHub s'appelle maintenant `pedtanca-marca` : les liens et la recherche de mises à jour utilisent cette adresse.

## [3.3.1] — 26 décembre 2026

### Corrigé

- Saisie d'un score : quand on changeait d'équipe gagnante dans la fenêtre « Qui a gagné ? », c'est la première équipe
  cliquée qui était enregistrée. L'équipe choisie dans la fenêtre est maintenant bien la gagnante. Ce défaut existait
  depuis la version 3.1.0 : en cas de doute, vérifiez les résultats et cliquez dessus pour les corriger.

## [3.3.0] — 26 décembre 2026

### Ajouté

- Poules, puis phase finale : un nouveau déroulement au choix à la création. Des poules de 3 ou 4 équipes avec barrage,
  puis un tableau jusqu'à la finale. Un cadrage est ajouté quand le nombre d'équipes qualifiées ne tombe pas juste.
  Il faut au moins 6 équipes.
- Concours B : une option des poules. Les équipes éliminées jouent entre elles un second tableau, jusqu'à sa finale.
- Le tableau montre la composition des poules et les équipes qualifiées au fur et à mesure.
  La feuille imprimée et l'écran public indiquent aussi la poule ou l'étape de chaque partie.

### Modifié

- Création d'un concours : une question de plus, « Comment se déroule le concours ? ».
- Menu plus aéré : « Créer un concours » est le seul bouton mis en avant. « Restaurer » se trouve à côté de « Vos concours ».
  La recherche de mises à jour et le lien vers GitHub sont dans « Paramètres ».
- Le bouton pour ouvrir ou fermer le menu est une languette au milieu de son bord, toujours à la même place.

## [3.2.0] — 26 décembre 2026

### Ajouté

- Mêlée : les joueurs s'inscrivent seuls, un nom après l'autre, et les équipes sont tirées au sort au démarrage.
  Par défaut, elles restent les mêmes jusqu'à la fin. Il faut au moins 8 joueurs.
- Mêlée tournante : une option de la mêlée, « Changer les équipes à chaque tour ». On évite de remettre ensemble
  les mêmes partenaires. Le classement et les fiches se font par joueur. Un joueur peut arriver en retard ou s'en aller.
- Mêlée : si le compte ne tombe pas juste, quelques triplettes complètent les doublettes, ou l'inverse.
  Tout le monde joue et personne n'est exempté au premier tour. La répartition s'affiche avant de démarrer.
- Mêlée : la feuille des rencontres liste les joueurs par ordre alphabétique, avec leur équipe et leur partie.

### Modifié

- Le logiciel s'appelle désormais Concors, une application de la suite PedTanca. Son nouveau logo reste visible quand le menu est replié, et vos concours restent accessibles comme avant.
- Le choix de partager les statistiques se trouve dans « Paramètres ».
- Création d'un concours : une question de plus, « Comment sont formées les équipes ? ».
- Écran public : un seul bouton, dans la barre du haut. On choisit ensuite ce que les joueurs verront,
  les parties en cours ou le classement.
- Fiche d'une équipe : son classement, ses victoires, ses défaites et sa différence de points s'affichent en haut.
  Chaque résultat dit s'il est gagné ou perdu, avec le score et l'adversaire ; un clic le corrige.
  Les exemptions et les tours manqués apparaissent aussi.
- L'abandon d'une équipe se trouve maintenant en haut de sa fiche.
- Les précisions sous les titres et les choix sont plus discrètes : l'essentiel se lit d'abord.

## [3.1.0] — 26 décembre 2026

### Ajouté

- Corriger un score à tout moment : cliquez sur le résultat d'une partie terminée (un crayon le signale),
  même si d'autres tours ont été joués depuis ou si le concours est terminé. On peut changer les points ou l'équipe gagnante,
  sans annuler le reste. Le classement est recalculé ; les tours déjà tirés gardent leurs rencontres.
- Équipe en retard : un bouton, sous la recherche, l'inscrit pendant le concours. Si une équipe est exemptée,
  elles peuvent jouer l'une contre l'autre tout de suite ; sinon l'équipe entre au tirage suivant.
  Chaque tour manqué compte comme une défaite 6 à 13.
- Abandon : choisissez une équipe dans la liste pour indiquer qu'elle s'en va. Elle garde ses résultats,
  n'est plus tirée, et son adversaire gagne la partie en cours 13 à 6.
- En choisissant une équipe dans la liste, on voit aussi toutes les parties qu'elle a déjà jouées.
- Le menu de gauche peut se fermer pour laisser plus de place au concours : il ne reste que ses icônes.
  PedTanca se souvient de votre choix.

### Modifié

- Tirage : deux équipes ne se rencontrent plus une deuxième fois tant qu'un autre tirage est possible.
  Les équipes restent rapprochées selon leur classement. Les tours déjà tirés ne changent pas.
- L'équipe gagnante ressort en doré, avec son trophée ; la perdante reste en gris. On voit le résultat d'un coup d'œil.
- Tableau : les titres sont mieux équilibrés. « Partie 1 » a la même taille que les noms d'équipe,
  et les deux équipes d'une partie sont écrites de la même façon.
- Toutes les équipes d'un tour ont la même hauteur, même quand des noms longs prennent deux lignes.
- « Contre » reste affiché entre les deux équipes une fois la partie terminée.
- Les illustrations du site, des articles et des guides reprennent la palette graphite et menthe de PedTanca.

### Corrigé

- Tablette tenue à l'horizontale : dans la vue Équipes, les deux équipes d'une partie s'affichent l'une sous
  l'autre, au lieu d'être écrasées dans une colonne trop étroite. En haut du concours, les compteurs ne
  recouvrent plus le nom du jeu.

## [3.0.0] — 26 décembre 2026

### Modifié

- Nouvelle identité visuelle PEDTANCA « graphite et menthe » : nouveau logo (le P dans la boule,
  le cochonnet vert menthe), nouvelles couleurs (graphite, vert menthe, blanc et gris perle)
  et nouvelle police, DM Sans. Le logiciel, la version en ligne, les écrans publics et le site
  changent d'apparence ; toutes les fonctions restent à la même place.
- Nouvelle icône de l'application, de l'onglet du navigateur et de l'écran d'accueil du téléphone.
- La barre de gauche est graphite ; le concours ouvert y apparaît sur fond blanc.
- Le choix « Équipes / Tableau » est souligné de vert menthe, comme des onglets.
- Les gagnants et leurs points sont en graphite et en gras ; une partie en cours et un concours en cours
  sont repérés en vert menthe : c'est ce qui attend encore un score.
- Les boutons sont arrondis et leurs textes en gras, pour être mieux repérés.
- Le classement se lit avec de simples lignes, sans quadrillage.
- Les écrans publics sont en graphite, le terrain de chaque partie dans une pastille bien visible.
- Les captures de la documentation et du site montrent la nouvelle apparence.

### Corrigé

- Tableau de bord : le titre « Comment ça marche ? » n'est plus collé aux trois étapes.

## [2.6.0] — 19 décembre 2026

### Modifié

- Enregistrement de l'écran : les textes du logiciel (boutons, titres, explications) restent lisibles,
  pour mieux comprendre où l'on hésite. Les noms des joueurs, des équipes, des clubs et des concours,
  comme tout ce que vous tapez, sont toujours remplacés par des étoiles.
- La question des statistiques le dit désormais. Si vous aviez déjà accepté, PedTanca vous la repose une fois.

## [2.5.1] — 19 décembre 2026

### Corrigé

- Les enregistrements de l'écran arrivent maintenant dans PostHog. En 2.5.0, ils étaient tous refusés
  à la réception, car l'heure de chaque envoi était effacée par erreur.

## [2.5.0] — 19 décembre 2026

### Ajouté

- Si vous acceptez les statistiques, PedTanca enregistre aussi l'écran du logiciel, pour voir où l'on hésite.
  Tous les textes et toutes les saisies y sont remplacés par des étoiles : on voit la mise en page et les clics,
  jamais les noms des joueurs, des équipes ou des concours. Rien n'est enregistré sans votre accord.

### Modifié

- La question des statistiques mentionne l'enregistrement de l'écran. Si vous aviez déjà accepté, PedTanca
  vous la repose une fois, avec ce nouveau texte. Un refus déjà donné reste valable.

## [2.4.0] — 19 décembre 2026

### Ajouté

- Le site www.pedtanca.fr demande lui aussi, dans un bandeau en bas de page, si vous acceptez les
  statistiques anonymes. Avec votre accord, les pages consultées sont comptées pour savoir ce qui intéresse
  les visiteurs. Rien n'est envoyé tant que vous n'avez pas répondu.
- Un seul choix pour le site et pour PedTanca en ligne : accepté ou refusé sur l'un, il vaut aussi sur l'autre.
  Le lien « Statistiques anonymes », en bas de chaque page du site, permet de changer d'avis.

## [2.3.0] — 19 décembre 2026

### Ajouté

- [Le site de PedTanca](https://www.pedtanca.fr/) présente le logiciel avec une démo, des guides et un blog de conseils pour les organisateurs. [Ouvrir PedTanca en ligne](https://www.pedtanca.fr/app/) donne directement accès aux concours, comme l’icône du logiciel installé.

## [2.2.2] — 19 décembre 2026

### Modifié

- Cartes des parties : « En cours » n'est plus écrit à côté de la durée. La couleur suffit :
  pastille jaune tant que la partie se joue, chronomètre gris une fois terminée.

## [2.2.1] — 19 décembre 2026

### Corrigé

- Tableau : sur une carte de partie, le terrain et la durée ne se chevauchent plus. La durée (« En cours · … »)
  s'affiche sous « Partie N » et son terrain, et aucun texte n'est coupé sur deux lignes.

### Technique

- Statistiques (seulement si vous les avez acceptées) : l'ouverture de PedTanca compte aussi comme une
  « page vue », pour que la fréquentation apparaisse dans PostHog. Aucune nouvelle information personnelle n'est envoyée.

## [2.2.0] — 19 décembre 2026

### Modifié

- Après l’écran de bienvenue, un bandeau permet d’accepter ou de refuser les statistiques en un clic.
  Si vous avez déjà fait votre choix, PedTanca le conserve.

## [2.1.0] — 19 décembre 2026

### Ajouté

- Terrains : indiquez combien de terrains vous avez (compteur « Terrains » en haut du concours).
  Au tirage, chaque partie reçoit un terrain ; s'il y a plus de parties que de terrains, les suivantes
  attendent et reçoivent automatiquement le premier terrain libéré. Le terrain s'affiche sur les cartes,
  l'écran public et la feuille imprimée. Le nombre se modifie à tout moment, et s'annule avec « Annuler ».
- Sur ordinateur et sur le web, vous pouvez partager des statistiques d’usage avec PostHog pour aider à
  améliorer PedTanca. La case est décochée par défaut et vous pouvez changer d’avis dans la barre latérale.

### Technique

- Une branche par version (`version/2.1.0`) : les modifications y sont préparées et vérifiées,
  puis publiées en une seule fois quand la branche rejoint `main`.
- Ce journal des modifications, dont chaque section devient les notes de la Release GitHub.
- Le numéro de version est celui du projet, choisi à l'avance, et non plus le numéro du lancement de la CI.

## [2.0.22] — 18 décembre 2026

### Modifié

- « Tableau de bord » garde son fond clair en permanence, pour qu'on le voie toujours comme un bouton.
- La durée d'une partie se recalcule à chaque affichage de sa carte.

## [2.0.21] — 18 décembre 2026

### Modifié

- Barre latérale : « Tableau de bord », « Créer un concours » et « Restaurer une sauvegarde » ont la même
  taille, avec les icônes alignées.
- Cartes de concours plus courtes : l'état et le nombre d'équipes tiennent sur une ligne.

## [2.0.20] — 18 décembre 2026

### Modifié

- Les icônes de sauvegarde et de suppression reviennent à droite de chaque concours.
- « Restaurer une sauvegarde » passe sous « Créer un concours ».
- « Accueil » devient « Tableau de bord ».
- Pied de la barre latérale rangé : version et « Vérifier » sur une seule ligne.

## [2.0.19] — 18 décembre 2026

### Ajouté

- Bouton pour revenir au tableau de bord depuis n'importe quel écran.

### Modifié

- Concours de la barre latérale : état en un mot (Inscriptions, En cours, Terminé) et nombre d'équipes accordé.
- « Vérifier les mises à jour » écrit en toutes lettres.

### Corrigé

- La mise en ligne de la version web réessaie toute seule quand GitHub tarde à trouver le site.

## [2.0.18] — 18 décembre 2026

### Ajouté

- Durée de chaque partie : « En cours · 25 min » pendant le jeu, puis la durée totale.

### Modifié

- Cartes de partie : les points sont dans une case à part, le numéro d'équipe n'apparaît qu'une fois,
  « Terminée » et « contre » disparaissent des parties finies.

## [2.0.17] — 18 décembre 2026

### Ajouté

- Affichage adapté aux tablettes et aux téléphones : menu repliable, page des équipes sur une colonne,
  fenêtres en pleine largeur.

### Modifié

- L'accueil occupe toute la largeur de l'écran.

## [2.0.16] — 18 décembre 2026

### Modifié

- Création d'un concours en trois questions simples (nom, joueurs par équipe, vérification),
  avec un nom proposé d'un clic et beaucoup moins de texte.

## [2.0.15] — 18 décembre 2026

### Modifié

- Les problèmes et idées envoyés par le formulaire ne créent plus d'issue GitHub automatiquement.

## [2.0.13] — 18 décembre 2026

### Modifié

- Accueil repensé pour les personnes peu habituées à l'informatique : concours en cours mis en avant,
  avancement du tour, liste claire des concours.
- Feuille des rencontres et classements imprimés plus lisibles, avec un index « Trouver son équipe ».

## [2.0.10] — 18 décembre 2026

### Ajouté

- Présentation de PedTanca à la première ouverture.
- Statistiques d'utilisation anonymes, seulement avec l'accord de l'utilisateur.
- Licence libre GPL-3.0.

### Modifié

- « Signaler un problème » devient « Un problème ? Une idée ? ».

## [2.0.9] — 18 décembre 2026

### Modifié

- Signaler un problème ne demande plus de compte GitHub : le bouton ouvre un formulaire Google,
  avec la version et l'appareil déjà remplis.

## [2.0.8] — 18 décembre 2026

### Ajouté

- Bouton « Signaler un problème ».
- Mention du créateur et lien vers le projet GitHub.

### Modifié

- « Simulation » passe dans la barre du haut.
- Seul le déroulement disponible est proposé à la création d'un concours.
- Formulaire d'inscription centré.

## [2.0.5] — 18 décembre 2026

### Corrigé

- Mise en ligne de la version web fiabilisée.

## [2.0.4] — 18 décembre 2026

### Ajouté

- Version web installable, utilisable sans internet, avec sauvegarde et restauration des concours.

## [2.0.3] — 18 décembre 2026

### Modifié

- Le tour suivant se tire à la main : une équipe exemptée d'un tour jamais joué n'a plus de victoire en trop.
- Un concours ne peut plus se terminer au milieu d'un tour commencé.

## [2.0.2] — 16 décembre 2026

### Ajouté

- Mises à jour automatiques de l'application, depuis les Releases GitHub.

## [2.0.0] — 16 décembre 2026

### Ajouté

- Réécriture complète de PetanqueManager en TypeScript, sous le nom PedTanca : concours
  « nombre de parties non défini » en équipes formées, inscriptions, tirages, saisie des scores,
  classements, écrans publics, impression et PDF, annuler et rétablir.
- Design PedTanca, tableau des rencontres déplaçable, installeurs Windows, macOS et Linux.
