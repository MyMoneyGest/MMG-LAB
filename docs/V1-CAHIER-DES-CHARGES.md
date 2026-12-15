# MMG V1 — cahier des charges de janvier 2026

**Ce fichier est une transcription de travail.** Le document qui fait foi est
`docs/2026-01-30-cahier-des-charges-v1.pdf` — version 1.0, datée du 30 janvier 2026,
destinataire : un agrégateur Mobile Money (Intouch cité en exemple).

Il est transcrit ici pour une raison simple : **l'historique du dépôt commençait après le
rétropédalage**, comme si le projet était né manuel. Il ne l'est pas. Tout ce qui suit a été
spécifié avant la première ligne de code de la version actuelle.

---

## Ce que la V1 devait être

Une application de gestion et de structuration d'argent pour **le marché gabonais**,
s'appuyant sur **Airtel Money et Moov Money via un agrégateur**.

Proposition de valeur centrale, citée telle quelle :

> Les soldes Mobile Money sont souvent « tout-en-un » : difficile de répartir son argent par
> objectifs.

D'où les **coffres** — des sous-soldes, des enveloppes par objectif — complétés par le P2P, le
cash-in/cash-out et le request-to-pay.

## Le principe qui commandait tout le reste

> **MMG ne détient pas les fonds des utilisateurs (pas de custody).** Les fonds sont cantonnés
> chez un établissement agréé (banque / EMI / établissement financier). MMG agit comme
> interface : initiation et suivi des opérations, statuts, réconciliation, historique.

Ce choix n'était pas un détail de mise en œuvre. Il décide du statut réglementaire, du capital
nécessaire, et de ce qu'il faut demander à un partenaire.

## Le périmètre fonctionnel

**Onboarding** — inscription par numéro au format international (+241…), vérification par OTP,
profil minimal, écran expliquant les coffres et les règles de sécurité.

**Coffres** — création, alimentation depuis le solde principal, retrait vers le solde
principal, suppression avec reversement. Historique à références uniques, confirmation par PIN
sur les opérations sensibles, verrouillage après N tentatives. *Coffres bloqués et coffres
partagés explicitement hors périmètre V1, prévus V2.*

**P2P** — bénéficiaire par numéro ou répertoire interne, montant et motif, validation PIN,
exécution via l'API de l'agrégateur, statuts par callback, reçu PDF des deux côtés.

**Request-to-pay** — A demande à B, B accepte ou refuse, B exécute le paiement. Monétisation
envisagée : frais faibles **uniquement en cas d'acceptation**.

**Budget (V1 light)** — revenus et dépenses mensuels, calcul du **reste à vivre**, catégories
simples. Fonctions avancées envisagées en Premium, hors périmètre initial.

**Transactions** — statuts `pending / success / failed / reversed`, **clé d'idempotence côté
MMG pour éviter les doubles débits**, reçus PDF.

## Ce qui était exigé de l'agrégateur

| Besoin | Criticité |
|---|---|
| Initier un P2P avec référence unique et clé d'idempotence | Must-have |
| Cash-in / cash-out (payout, disbursement, collection) | Must-have |
| Callbacks signés, notifiant success / failed / reversed | Must-have |
| Endpoint de statut par identifiant ou référence | Must-have |
| Réconciliation : exports journaliers et mensuels, totaux, frais | Must-have |
| Codes d'erreur stables, politique de retry, rate limits | Must-have |
| Sandbox documentée avec données simulées | Must-have |
| Configuration des frais, ou retour du détail par acteur | Nice-to-have |

Trois points restaient explicitement **à confirmer avec le partenaire**, et ce sont les trois
qui engagent le plus : le modèle de **settlement et de prefunding**, les **limites par
opération et par période**, et le traitement des **reversals et des échecs après débit**.

## Conformité, sécurité, exploitation

- **RACI** réparti entre MMG, l'agrégateur et l'opérateur / la banque de cantonnement, sur
  l'initiation, l'exécution, les statuts, la réconciliation, le KYC, le KYB, le settlement et
  les alertes fraude.
- **KYB** attendu : RCCM, NIF, statuts, identité des dirigeants, bénéficiaire effectif,
  justificatif d'adresse. **AML/CFT** : seuils, restrictions, typologies. **Contraintes BEAC**
  et opérateurs : limites transactionnelles, exigences KYC, règles d'affichage et de naming.
- **Sécurité** : TLS, secrets en coffre avec rotation des clés, **signature HMAC des webhooks**
  avec vérification d'horodatage, PIN haché en bcrypt ou argon2, journaux d'audit.
- **Antifraude** : seuils, fréquence, liste noire, cohérence du numéro, détection des tentatives
  PIN répétées, capacité de gel de compte avec escalade manuelle.
- **Exploitation** : disponibilité ≥ 99 %, sauvegardes chiffrées, RPO/RTO à définir, back-office
  minimal (transactions, export de réconciliation, suspension d'utilisateur, journal d'incidents).
- **Validation** : sandbox, tests de charge, revue de code et pentest léger, puis **pilote sur un
  petit groupe contrôlé avant ouverture publique**.

---

## Pourquoi cette V1 n'a pas été construite

Le document ne le dit pas — il a été écrit pour convaincre un agrégateur, pas pour arbitrer.
Mais il contient lui-même la réponse : il suppose une **société enregistrée** (RCCM, NIF,
bénéficiaire effectif), un **dossier KYB** accepté, un **cantonnement chez un établissement
agréé**, probablement du **prefunding** à immobiliser, un **back-office**, un **pentest** et une
**disponibilité de 99 %**.

Pour une personne seule, salariée par ailleurs, sans capital levé, c'est une liste
d'empêchements, pas une feuille de route.

La version actuelle de MMG — manuelle, sans compte, sans serveur de fonds, sans agrément —
est ce qui restait du projet une fois retirées toutes les dépendances qu'une personne seule ne
peut pas satisfaire. **Et c'est la version qui a été finie.**

## Ce qui reste vrai de ce document

Trois choses, et elles valent pour toute reprise de la trajectoire connectée :

1. **Le principe de non-détention des fonds.** Il reste la seule position tenable pour un
   acteur sans agrément, et c'est elle qu'il faut vérifier chez tout partenaire potentiel.
2. **La liste des exigences d'intégration.** Elle n'a pas vieilli : idempotence, webhooks
   signés, endpoint de statut, réconciliation journalière. C'est ce qu'il faut demander, et
   c'est ce qui distingue une intégration sérieuse d'une démonstration.
3. **Les trois inconnues laissées ouvertes** — settlement/prefunding, limites, reversals. Ce
   sont encore aujourd'hui les premières questions à poser à un agrégateur ou à un partenaire.
