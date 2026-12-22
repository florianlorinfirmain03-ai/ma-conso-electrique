<p align="center"><img src="logo.png" width="128" alt="Logo Ma consommation électrique"></p>

<h1 align="center">Ma consommation électrique</h1>

Une application web personnelle pour suivre sa consommation d'électricité (relevés Enedis / EDF), son coût et ses paiements. Elle tourne gratuitement sur **Google Apps Script**, et toutes les données restent dans **ton propre Google Drive**.

## Ce qu'elle fait

- **Accueil** : le coût et les kWh d'hier, avec une pastille de couleur (dans ta moyenne, au-dessus, en dessous), une grande carte de synthèse et « Ton empreinte », la consommation demi-heure par demi-heure.
- **Analyses** : graphiques par jour, mois ou année, heures pleines et heures creuses, lien avec la météo (Open-Meteo).
- **Contrat** : fournisseur, puissance, tarifs avec historique des changements de prix.
- **Profil** : foyer, logements (utile en cas de déménagement), thème clair ou sombre, animations, résumé par mail.
- **Mes paiements** (bouton €) : échéancier, validation de chaque prélèvement (« Débité ✓ »), factures en plus, et comparaison mois par mois entre ce qui est payé et ce qui est vraiment consommé (avance ou régularisation probable).
- **Imports** : fichiers Enedis / EDF (ZIP, XLSX, CSV) et PDF de factures ou d'échéancier.
- **Relevés automatiques** (facultatif) via [Conso API](https://conso.boris.sh), limités à 3 appels par jour.
- **Mail du matin** (facultatif) avec le résumé de la veille, envoyé seulement quand il y a de nouvelles données.
- **Partage en lecture seule** avec une autre personne.
- **Sauvegarde automatique** chaque semaine dans un dossier « Ma conso – sauvegardes » du Drive (les 8 dernières sont gardées).
- Pensée pour le téléphone : glisser pour changer d'onglet, tirer pour actualiser, animations douces.

## Fichiers

| Fichier | Rôle |
|---|---|
| `Code.gs` | La partie serveur : lecture et écriture des données dans le Drive, relevés Conso API, mail du matin, sauvegardes |
| `index.html` | L'application elle-même (écran, graphiques, imports) |

## Installation (environ 10 minutes)

1. Va sur [script.google.com](https://script.google.com) et crée un **nouveau projet**.
2. Remplace le contenu de `Code.gs` par celui du fichier `Code.gs` de ce dépôt.
3. Ajoute un fichier HTML (**+ → HTML**), nomme-le exactement **`index`**, et colles-y le contenu de `index.html`.
4. Enregistre (💾), puis choisis la fonction **`autoriser`** dans la liste du haut et clique sur **Exécuter**. Accepte les autorisations demandées (Drive, mail, accès internet pour la météo et Conso API).
5. **Déployer → Nouveau déploiement → Application Web** :
   - Exécuter en tant que : **Utilisateur accédant à l'application Web**
   - Qui a accès : **Tous les utilisateurs disposant d'un compte Google**
6. Ouvre l'adresse qui se termine par `/exec`. Sur iPhone, tu peux l'ajouter à l'écran d'accueil.

**Mettre à jour** : remplace le code, enregistre, puis **Déployer → Gérer les déploiements → ✏️ → Nouvelle version**. L'adresse ne change pas.

## Premiers pas

1. Onglet **Contrat** : renseigne ton fournisseur, ta puissance et **tes vrais tarifs** (sur ta facture). Sans eux, les montants en euros utilisent des prix d'exemple.
2. Importe tes relevés : télécharge tes données sur ton espace Enedis ou EDF, puis bouton **Importer**.
3. Facultatif : active les relevés automatiques (Profil) et le mail du matin.

## Confidentialité

- Les données sont stockées dans un seul fichier `conso-electrique-donnees.json`, **dans le Drive de la personne qui utilise l'application**. Rien n'est envoyé ailleurs, sauf :
  - la météo, demandée à Open-Meteo à partir de la ville du logement ;
  - les relevés automatiques, si tu les actives : ils passent par Conso API, un service indépendant.
- Le token Conso API est gardé dans les propriétés privées de ton compte Google, jamais dans le code.
- Une personne invitée en lecture seule peut voir les données, mais Google refuse toute modification venant d'elle.
- **Ne publie jamais** ton fichier de données, ton token ou ton numéro de PDL.

## Limites connues

- Google affiche un bandeau « application créée par un utilisateur de Google Apps Script » en haut de la page : il ne peut pas être retiré avec un compte personnel.
- Sur iPhone, la page ne garde rien en mémoire d'une ouverture à l'autre : les données sont relues depuis le Drive à chaque fois.
- Conso API bloque les utilisateurs trop gourmands : l'application se limite volontairement à 3 appels par jour.

## Technologies

Google Apps Script · HTML / CSS / JavaScript sans framework · [Chart.js](https://www.chartjs.org/) · [JSZip](https://stuk.github.io/jszip/) · [pdf.js](https://mozilla.github.io/pdf.js/) · [Open-Meteo](https://open-meteo.com/)
