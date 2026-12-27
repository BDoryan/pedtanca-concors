Vos concours sont enregistrés automatiquement sur votre appareil. Une copie de sauvegarde vous permet de les conserver après une suppression accidentelle ou de les déplacer vers un autre appareil.

Si vous utilisiez [Concors en ligne](https://concors.pedtanca.fr/) ou l’ancienne adresse [www.pedtanca.fr/app/](https://www.pedtanca.fr/app/), rouvrez l’adresse correspondante avec internet, sur le même appareil et dans le même navigateur. Le logiciel y retrouve vos concours, les copie et ouvre [marca.pedtanca.fr](https://marca.pedtanca.fr/).

## Avec un compte — Copie en ligne automatique

Le compte est facultatif. Il est commun au site et à Marca.

1. En bas du menu, cliquez sur **Se connecter**. Pas encore de compte ? Cliquez sur **Créer un compte**.
2. Saisissez votre adresse e-mail et votre mot de passe.
3. Vos concours sont copiés dans votre compte, puis à chaque changement. Dans le menu, chaque concours indique s'il est **Enregistré en ligne**.

Connectez-vous avec le même compte sur un autre appareil : vos concours y arrivent.

- **Sans internet**, continuez normalement. Un bandeau rouge vous prévient que l'enregistrement en ligne est arrêté. Les changements partent au retour de la connexion.
- **Le même concours a changé sur deux appareils ?** Si l'une contient déjà tout ce qu'il y a dans l'autre, Marca garde la plus avancée. Sinon, il vous montre où en est chaque version et vous demande laquelle garder. Vous pouvez aussi garder les deux : l'une porte alors la mention « (autre appareil) ». Pendant un concours, saisissez les scores sur un seul appareil.
- **Supprimer un concours** le supprime aussi du compte et des autres appareils connectés.
- **Se déconnecter** laisse les concours sur l'appareil et dans le compte.
- **Changer de compte** : chaque concours reste lié au compte dans lequel il a été enregistré. Il n'est jamais envoyé tout seul dans un autre. Pour l'y ajouter, cliquez sur **Ajouter à ce compte** dans les Paramètres.

## Version web — Télécharger une sauvegarde

1. Dans **Mes concours**, retrouvez votre concours.
2. Cliquez sur l'icône de téléchargement intitulée **Télécharger une sauvegarde**.
3. Retrouvez le fichier dans les téléchargements de votre navigateur. Son nom se termine par `.pedtanca.json`.
4. Conservez ce fichier dans un dossier de sauvegarde ou sur un support externe.

Vous pouvez effectuer cette opération à tout moment, y compris au milieu d'un concours. Faites une nouvelle sauvegarde lorsque les résultats évoluent.

![Accueil web avec les commandes de téléchargement et de restauration dans le menu](images/sauvegarde.png)

## Version web — Restaurer une sauvegarde

1. Ouvrez [Marca](https://marca.pedtanca.fr/) sur l'appareil souhaité.
2. Dans le menu, cliquez sur **Restaurer**, à côté de **Vos concours**.
3. Sélectionnez votre fichier JSON de sauvegarde.
4. Le concours restauré s'ouvre automatiquement avec ses équipes, son avancement et son historique.

Si le même concours existe déjà sur l'appareil, la restauration ajoute une copie indépendante. L'original est conservé.

> [!IMPORTANT]
> Vider les données d'un navigateur, changer de profil ou utiliser la navigation privée peut rendre vos concours inaccessibles. Les sauvegardes sont particulièrement importantes sur tablette et dans Safari. Sans compte, les concours ne passent pas d'un appareil à l'autre.

## Application de bureau — Faire une copie des concours

La version de bureau conserve les concours dans un dossier utilisateur. Le nom historique du dossier est encore PetanqueManager.

| Système | Dossier habituel |
| --- | --- |
| Windows | `%APPDATA%\PetanqueManager\contests` |
| macOS | `~/Library/Application Support/PetanqueManager/contests` |
| Linux | `~/.config/PetanqueManager/contests` |

1. Fermez Marca.
2. Ouvrez le dossier correspondant à votre système dans le gestionnaire de fichiers.
3. Copiez le dossier `contests` vers un support de sauvegarde.

Pour retrouver les données sur un autre ordinateur, installez et ouvrez une première fois Marca, fermez-le, puis copiez les fichiers JSON sauvegardés dans son dossier `contests`. Conservez une copie des fichiers déjà présents avant tout remplacement. Relancez Marca et vérifiez les concours restaurés.

L'application de bureau actuelle ne propose pas les deux boutons d'import et d'export de la version web. Les fichiers de la réécriture Marca sont au format JSON. Les anciens fichiers `.pm` du logiciel Java ne sont pas compatibles.

## Supprimer un concours

Dans **Mes concours**, cliquez sur la corbeille de la fiche du concours, puis vérifiez et confirmez la suppression. Cette suppression ne peut pas être annulée depuis le logiciel. Créez une sauvegarde avant de supprimer un concours que vous pourriez vouloir retrouver.

**À lire aussi** — [Reprendre un concours après une pause](Gerer-les-tours.md#reprendre-un-concours-après-une-pause).
