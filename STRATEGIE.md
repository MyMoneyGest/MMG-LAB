# MMG / MyMoneyGest — état des lieux et questions ouvertes

**Document de travail, 2 décembre 2026 — complété les 15 et 19 décembre 2026.** Écrit pour être
lu par quelqu'un qui ne connaît pas le projet : il est autonome, et destiné à servir de base à
une discussion de stratégie.

Les chiffres d'usage viennent de la base de mesure et des consoles Apple et Google, relevés
le 19 décembre. Ils ne sont pas arrondis en faveur du projet.

*Ajouté le 19 décembre, et c'est la correction la plus lourde depuis l'écriture de ce document :
**la rétention au 3ᵉ rappel existe, et le §6 affirmait le contraire.** Elle est de 5 %, pour un
seuil « négatif » fixé à 20 %. Mais le même relevé montre que ce chiffre ne mesure pas ce qu'on
croyait : l'installation médiane ouvre l'app **une seule fois**, et le premier rappel arrive
trente jours plus tard. Le rituel mensuel n'a jamais été mis à l'épreuve. §5 et §6 sont réécrits
en conséquence, et la question centrale du produit (§9.6) a changé.*

*Ajouté le 15 décembre : l'historique de la V1 (§2), l'ambition en quatre univers (§7), le
concurrent GhettoPay (§8) et cinq questions de trajectoire (§9). La première version de ce
document passait sous silence le fait que le projet avait commencé par une application
connectée, ce qui en faussait la lecture.*

*Ajouté le soir du 15 décembre, après un premier échange avec le fondateur de GhettoPay :
une **troisième voie** en §8 — lire les soldes mobile money sans jamais détenir les fonds.
C'est le développement le plus important depuis le rétropédalage de juillet.*

---

## 1. Ce qu'est MMG, en un paragraphe

Une application mobile d'épargne **100 % manuelle**. Elle ne se connecte à aucune banque,
ne détient aucun argent, ne lit aucun compte. L'utilisateur déclare ce qu'il met de côté ;
l'app tient le plan, rappelle l'échéance et montre l'avancement. Son positionnement
fondateur, inscrit dans ses CGU : **ce n'est pas une banque, c'est un outil de méthode**, et
elle ne donne aucun conseil financier.

Cible annoncée : **France et Afrique francophone**. L'app gère l'euro, le dollar et les deux
francs CFA (XAF, XOF), sur 16 pays.

Développée par une personne seule, en parallèle d'un emploi, avec l'assistance d'IA.
Première version en juillet 2026. Version **en distribution : 2.2.0**, livrée le 11 novembre
2026. Version **2.3.0** construite et envoyée aux deux magasins le 19 décembre, en examen.

---

## 2. D'où vient le projet : la V1, le rétropédalage, la version actuelle

**Ce paragraphe est indispensable pour comprendre le reste.** L'application décrite plus bas
n'est pas le projet d'origine : c'en est le repli.

### La V1, spécifiée le 30 janvier 2026

Un cahier des charges de sept pages, adressé à un **agrégateur Mobile Money** (Intouch cité en
exemple), décrivait une application **connectée à Airtel Money et Moov Money au Gabon** :

- des **coffres** — des sous-soldes par objectif, parce que « les soldes Mobile Money sont
  tout-en-un : difficile de répartir son argent par objectifs » ;
- du **P2P** par numéro, du **cash-in / cash-out**, du **request-to-pay** ;
- un **budget** avec calcul du reste à vivre ;
- et un principe non négociable : **MMG ne détient pas les fonds**, qui sont cantonnés chez un
  établissement agréé. MMG n'est qu'une interface d'initiation et de suivi.

Le document allait jusqu'au RACI entre les acteurs, aux exigences KYB/KYC et AML/CFT, aux
contraintes BEAC, à la clé d'idempotence contre les doubles débits, aux webhooks signés, à la
réconciliation journalière, au settlement et au prefunding.

*Transcrit dans `docs/V1-CAHIER-DES-CHARGES.md`, document d'origine dans `docs/`.*

### Pourquoi elle n'a pas été construite

Le cahier des charges contient sa propre réponse : il suppose une société enregistrée, un
dossier KYB accepté, un cantonnement chez un établissement agréé, probablement du capital
immobilisé en prefunding, un back-office, un pentest et une disponibilité de 99 %.

Pour une personne seule, salariée par ailleurs, sans capital levé, c'est une liste
d'empêchements, pas une feuille de route.

### Ce qui a été construit à la place

L'application décrite dans ce document : **manuelle, sans compte, sans serveur de fonds, sans
agrément**. C'est ce qui restait du projet une fois retirées toutes les dépendances qu'une
personne seule ne peut pas satisfaire.

**C'est aussi la seule version qui ait jamais été finie et livrée.**

Ce repli a une conséquence qu'il faut nommer : la proposition de valeur a changé de nature.
La V1 promettait de **ranger de l'argent réel** ; la version actuelle promet d'**aider à tenir
une méthode**. Le premier est un service, le second est un outil. Ils ne s'adressent pas au
même besoin et ne se monétisent pas de la même façon.

---

## 3. Ce que l'application fait aujourd'hui

### Le plan d'épargne

- **Un ou plusieurs projets**, chacun avec un nom, une catégorie, un montant cible et une
  date. Un montant déjà mis de côté peut être déclaré au départ.
- **Deux sens de calcul**, au choix à la création :
  - *Je fixe la date* → l'app calcule la mensualité ;
  - *Je fixe mon montant* → l'app calcule la date d'arrivée. Dans ce sens, le montant est
    l'engagement : un mois creux **allonge le plan** au lieu d'augmenter l'effort suivant.
- **Deux modes** : *guidé* (l'app propose un montant mensuel) et *épargne libre* (aucun
  montant imposé, seul le rituel mensuel subsiste).
- **Trois rythmes** en mode guidé : stable, progressif (on commence doucement), régressif.
- **Démarrage différé** possible : le plan peut ne commencer que plus tard.

### Le budget et le garde-fou

- Trois saisies : revenus nets, charges fixes, dépenses variables.
- L'app en déduit le **reste à vivre**, puis une **capacité prudente** = reste à vivre moins
  une marge de sécurité de 20 %.
- Un **diagnostic** — *Confortable / Juste / Trop serré* — compare le mois le plus exigeant
  de **tous** les projets cumulés à cette capacité.
- Si les plans dépassent la capacité, un **réajustement global** est proposé, jamais appliqué
  sans accord. Un refus est mémorisé et relancé 14 jours plus tard, sans notification.
- Une aide facultative estime les dépenses variables en cinq postes ; le détail n'est ni
  conservé ni transmis.

### Le rituel mensuel

- **Un rappel par mois**, au jour (1 à 28) et à l'heure (7 h, 9 h, 12 h, 18 h, 20 h) choisis
  par projet. Notification locale, aucun serveur de push.
- **Report sans pénalité** : l'échéance se décale jusqu'à la veille du rappel suivant, et on
  peut la décaler dès qu'on sait, sans attendre le jour J.
- **Confirmation en un geste** le jour venu, ou saisie d'un montant différent. Un versement
  inférieur au prévu est accueilli par « même moins que prévu, c'est déjà bien » : le plan se
  recalcule, il ne reproche rien.
- **Petits points entre deux rappels** *(prochaine version)* : une petite chose à faire en une minute,
  tous les trois jours les deux premières semaines puis chaque semaine, réglable ou à couper.
- **Solde réel** : l'utilisateur peut déclarer périodiquement ce qu'il a vraiment de côté,
  tous projets confondus ; l'app recale la progression à partir de là.

### Les données

- **Tout vit sur le téléphone** (stockage local). Aucun compte, aucune inscription, aucune
  synchronisation.
- **Sauvegarde et restauration** par fichier JSON, exporté via la feuille de partage du
  système. C'est ce qui couvre le changement d'appareil ; cela ne protège pas du téléphone
  perdu.
- **Masquage des montants** par défaut, un œil pour révéler, le choix se retient.
- **Mesure** : des événements pseudonymisés partent vers une base (ouverture, création de
  projet, versement confirmé, rappel ouvert ou reporté…). **Aucun montant n'est transmis**,
  même en tranche : seul le fait qu'un versement a eu lieu. Identifiant d'installation
  aléatoire, affiché et copiable dans l'écran Confidentialité pour exercer ses droits.

### Multi-devises

- EUR, USD, XAF, XOF sur 16 pays. Le changement de pays propose une **conversion** de toutes
  les données au taux indiqué, ou le maintien des valeurs à l'unité près.
- Formatage manuel (pas d'`Intl`) : le franc CFA s'affiche sans centimes, les plafonds de
  saisie sont par devise (10 M en euro, 5 Md en CFA).

---

## 4. Ce que l'application ne fait PAS

C'est au moins aussi important que la liste précédente.

- **Pas de compte, pas de synchronisation, pas de cloud.**
- **Pas de connexion bancaire, pas de mobile money.** L'app ne déplace pas un centime.
- **Pas de tontine, pas d'épargne collective, pas de partage.**
- **Pas de version anglaise.**
- **Pas de mode sombre.**
- **Aucune monétisation.** Ni abonnement, ni publicité, ni modèle économique défini. La
  question n'a jamais été tranchée.
- **Pas de simulateur de placements** — écarté délibérément : cela relèverait du conseil en
  investissement, encadré, et contredirait le positionnement.

---

## 5. Où en est le projet, en chiffres

### Distribution

| Canal | État |
|---|---|
| Google Play | Piste **Alpha fermée**. Jamais passé en production. 2.3.0 en examen depuis le 19/12. |
| TestFlight (iOS) | Build 2.2.0 actif, expire le 10 février 2027. Build 8 (2.3.0) envoyé le 19/12. |
| APK direct | Abandonné comme canal officiel (friction, méfiance), mais quelques personnes en ont encore un. |

### Usage réel

- **Google Play, 1er août → 10 novembre** : l'audience installée est de **1 appareil**, en
  **France**, avec quelques pics à 2 sur une journée. Aucun autre pays. Le Play Store n'a
  donc **jamais distribué l'app hors de France**.
- **TestFlight, build 2.2.0** : 9 invitations, **5 installations**, **1 session**. Aucune
  panne, aucun commentaire.
- **Base de mesure, depuis juillet** : 63 installations réelles tous canaux confondus (après
  exclusion des appareils de test et des sessions de navigateur), 251 événements.
- **Quinze derniers jours (relevé du 19 décembre)** : **1 personne** a ouvert l'app, **aucun
  versement**.
- **Dernier versement enregistré** : 15 novembre, par un utilisateur iPhone au Gabon qui avait
  l'app depuis le 10 août et n'avait jamais versé jusque-là.

**L'entonnoir, mesuré le 19 décembre — c'est le chiffre qui manquait à ce document :**

| Étape | Personnes |
|---|---|
| Ont ouvert l'app | **62** |
| Ont créé un projet | **23** |
| Ont versé au moins une fois | **8** |
| Ont déjà ouvert un rappel | **1** |

Et la forme de l'usage, qui compte plus que ces totaux :

- **Ouvertures de l'app par installation, médiane : 1.** La moitié des gens ouvrent MMG une
  seule fois et ne reviennent jamais.
- Sur 23 créateurs de projet : **7 reviennent après 7 jours, 4 après 30, 1 après 60.**
- **8 ont supprimé leur projet**, délai médian entre création et suppression : **1 jour**.

### Le blocage structurel

Google exige, pour un compte développeur **personnel**, d'avoir **12 testeurs inscrits** à une
piste fermée et de **tenir 14 jours consécutifs** avant de pouvoir demander l'accès à la
production.

**Il y a 2 testeurs inscrits sur 12.** Ce compteur n'a pratiquement pas bougé depuis
septembre. Tant qu'il ne monte pas : pas de production, donc pas de distribution ouverte,
donc pas de volume, donc pas de données de rétention exploitables.

Un compte **organisation** échapperait à cette règle, mais exige un numéro D-U-N-S, donc une
entité enregistrée — et un compte personnel ne se convertit pas : il faudrait un nouveau
compte et un transfert d'application. Préalable non résolu : la clause d'exclusivité ou de
non-concurrence du contrat de travail du développeur.

### Autres contraintes de calendrier

- **Avant le 1er février 2027** : déclarer un statut de professionnel sur Google Play, sous
  peine de suppression mondiale du profil et des applications.
- **10 février 2027** : expiration du build TestFlight, qui fixe la date du prochain envoi.
- La base de mesure est sur un palier gratuit qui **met le projet en pause après une semaine
  sans requête**. Les événements sont mis en file localement et rejoués, donc rien n'est
  perdu, mais la mesure peut s'interrompre sans prévenir.

---

## 6. Comment le succès est censé se mesurer

Critère posé dès le départ, jamais modifié :

> **Rétention au 3ᵉ rappel mensuel.** Dénominateur : les personnes ayant créé un projet.
> Numérateur : celles encore actives — elles font le geste — au 3ᵉ rappel.
>
> Seuils de décision : **≥ 40 %** bon signal · **20–40 %** zone grise · **< 20 %** négatif.

### ⚠️ Ce chiffre existe depuis le 19 décembre, et il est mauvais

Ce document affirmait jusqu'ici qu'il n'existait pas. C'était faux : la cohorte était là,
personne n'avait posé la requête.

> Cohorte de **20 personnes** ayant créé un projet il y a plus de 90 jours.
> **1 seule** était encore active au 3ᵉ rappel. **5 %.**

Le seuil « négatif » était fixé à 20 %. On est quatre fois en dessous.

**Mais ce chiffre ne mesure pas ce que le critère croyait mesurer**, et c'est le point le plus
important de ce document. Le premier rappel mensuel tombe **jusqu'à trente jours après la
création du projet**. À cette échéance, sur 23 créateurs, il en reste **quatre**. Le rituel
mensuel — la partie la plus soignée de l'application — **n'a jamais été mis à l'épreuve** : les
gens sont partis avant qu'il ne se déclenche la première fois.

Autrement dit : **le produit ne perd pas ses utilisateurs au 3ᵉ rappel, il les perd avant le
premier**, et le plus souvent dans les vingt-quatre heures. Les 5 % mesurent une cérémonie à
laquelle presque personne n'a assisté. Ce n'est pas un verdict sur la méthode — c'est le constat
qu'on ne l'a pas encore testée.

**Le biais que ce document invoquait ne protège plus.** Il était écrit que la quasi-totalité des
installations viennent du réseau personnel du développeur, et qu'on mesurerait donc la
complaisance des proches plutôt que l'attrait du produit. C'était juste — mais ce biais
**gonfle** la rétention, il ne la déprime pas. Un parc de proches bienveillants rend 5 %. Il
faut donc lire ce chiffre comme un plafond optimiste, pas comme une mesure à relativiser.

⚠️ **Deux réserves de méthode, dans l'autre sens.** La mesure comportait jusqu'au 19 décembre
deux angles morts, tous deux réparés depuis : traiter son rappel depuis l'application plutôt
que depuis la notification n'était enregistré nulle part, et le résultat de la demande de
permission n'était jamais noté — on ne pouvait donc pas distinguer un rappel ignoré d'un rappel
qui n'a jamais pu partir. L'usage réel des rappels est donc **sous-estimé d'un montant
inconnu**. Cela n'explique pas la courbe d'abandon, qui se lit sur les ouvertures de l'app.

---

## 7. Ce qui est visé à moyen terme

Par ordre de ce qui est écrit dans le suivi du projet, pas nécessairement de priorité.

1. **Franchir le cap des 12 testeurs + 14 jours** pour accéder à la production Google Play.
   C'est le chemin critique déclaré, et il est à l'arrêt.
2. **Obtenir une première mesure de rétention** exploitable, pour arbitrer sur la donnée
   plutôt que sur l'avis — notamment la question de l'écran d'accueil, où deux positions
   défendables s'opposent depuis août.
3. **Un compte et une sauvegarde serveur**. C'est la trajectoire annoncée par le porteur du
   projet, et la V2 connectée au mobile money l'imposerait de toute façon. Chantier lourd :
   authentification, données personnelles, politique de confidentialité à réécrire,
   synchronisation, suppression de compte obligatoire sur les stores. Un schéma de données
   existe déjà, hérité d'une version antérieure du projet (comptes, transactions,
   bénéficiaires, annuaire téléphonique).
4. **Finir le travail de forme** : une échelle typographique et une grille d'espacement sont
   en cours d'application, écran par écran.
5. **Créer une entreprise**, envisagé surtout pour échapper à la règle des 12 testeurs —
   suspendu à la question du conflit d'intérêts avec l'employeur.

### L'ambition longue, telle qu'elle est formulée aujourd'hui

Au-delà du moyen terme, le projet est pensé comme **un écosystème de gestion financière et de
réalisation de projets**, structuré en quatre univers complémentaires sur une infrastructure
commune (partenaires financiers, sécurité, gestion des flux, traçabilité, conformité) :

| Univers | Pour qui | Ce qu'il porte |
|---|---|---|
| **Personal** | Particuliers | Budget, coffres d'épargne, objectifs, transferts et paiements, tontines et cagnottes, multi-comptes et devises |
| **Merchant** | Commerçants, indépendants | Encaissements, paiement par QR, historique des ventes, suivi des recettes, facturation, trésorerie |
| **Business** | Entreprises | Collaborateurs, rôles et habilitations, factures, circuits de validation, suivi comptable, budgets par activité |
| **Services** | Accompagnement de projets | Agents dédiés, suivi de réalisation, prestataires, suivi des dépenses, justificatifs, reporting au client |

Les noms sont des propositions de structuration, pas des marques arrêtées.

**Deux choses à dire sur cette vision, et elles ne se contredisent pas.**

Elle est **cohérente** : les quatre univers partagent la même infrastructure, et chacun est un
prolongement plausible du précédent — on passe du particulier au commerçant qu'il paie, puis à
l'entreprise qui emploie, puis au projet qu'elle finance.

Elle est aussi **hors de portée de l'état actuel**, et de plusieurs ordres de grandeur. La
version livrée ne couvre qu'une fraction du seul univers Personal — budget, objectifs, une
forme de coffre — sans transferts, sans paiements, sans tontines, sans multi-comptes. Les
univers Business et Services supposent des équipes, pas une personne.

Son utilité aujourd'hui est donc **de donner une direction, pas un plan**. Et la question
qu'elle pose est celle de l'ordre : par quel bout commencer, et avec qui.

---


---

## 8. Le paysage, et la tension centrale

### GhettoPay — quelqu'un a construit la V1

Découverte en novembre 2026, conçue à Libreville, **active au Gabon**. Un contact direct avec
le fondateur a été établi ; un premier échange téléphonique a lieu le 15 décembre 2026.

Elle couvre **le périmètre du cahier des charges de janvier**, et davantage : envoi et
réception par numéro ou QR, recharge et retrait via **Airtel Money et Moov Money**, **Coffre**
(bloquer une somme jusqu'à une date), **tontine**, budget par catégorie, et des **comptes
marchands** avec encaissement par QR sans terminal.

Modèle économique déjà chiffré et public : recevoir 0 F, payer un commerçant 0 F, **envoyer
1,5 %**, **retirer 2 %**, **recharger 2,5 %**, commission marchand **1 %** payée par le
commerçant, **casser un coffre en avance 2 %**. Pas d'abonnement.

Deux choix délibérés, affirmés dans leur propre FAQ :

- **Numéro gabonais obligatoire** — « toute personne de 18 ans et plus avec un numéro de
  téléphone au Gabon ». C'est leur définition de marché, et probablement une contrainte des
  rails et de la conformité.
- **Pas sur les magasins d'applications** — « GhettoPay s'ouvre dans le navigateur de ton
  téléphone ». C'est une **PWA assumée**, qui évite la revue des stores et, au passage, la
  règle des 12 testeurs qui bloque MMG depuis septembre.

**Le point qu'il reste à élucider :** leur page dit « GhettoPay garde ton argent ». Si c'est
exact, c'est l'inverse du principe non négociable de la V1 (non-détention, cantonnement chez
un établissement agréé) — et cela suppose un agrément d'émetteur de monnaie électronique ou le
statut d'agent d'un établissement agréé. C'est la première question à leur poser, parce
qu'elle détermine à qui on parle.

**Ce que leur existence prouve, et ce qu'elle ne prouve pas.** Elle prouve que l'intuition de
janvier était juste et qu'elle est exécutable au Gabon. Elle ne prouve pas que MMG aurait pu
l'exécuter : le cahier des charges listait précisément les dépendances qu'une personne seule
ne peut pas satisfaire.

### Paykko — le même pari, en plus grand

Application d'épargne et de tontine, ~100 000 installations, une dizaine de pays africains,
1 520 avis. Elle fait **l'inverse** de MMG sur le point décisif : elle détient l'argent et se
connecte au mobile money.

Deux constats tirés de son examen :

- Ses utilisateurs réclament une épargne libre sans contrainte de montant, et l'éditeur a
  publiquement refusé. **MMG a déjà ce mode.**
- Son vocabulaire est incohérent (le même objet est tour à tour tontine, épargne personnelle,
  caisse d'épargne), au point qu'un bouton « Tutoriel » flotte en permanence sur l'accueil.
  MMG dit « projet » partout.

### La tension que le projet n'a pas résolue

MMG est conçue pour qu'on l'ouvre **une fois par mois**. C'est une qualité revendiquée : pas
de sollicitation, pas de gamification, pas de notification de confort.

Mais c'est aussi ce qui rend le produit **difficile à faire adopter et difficile à mesurer** :

- Cinq personnes ont installé la version iOS. Apple compte **une session**. Ce n'est pas
  anormal pour une app mensuelle — leur premier rappel tombe en décembre — mais cela signifie
  qu'on ne saura rien avant que ces rappels partent.
- Le problème n'est déjà plus d'être installé, il est **d'être ouvert**.
- Une app qui réussit à ne pas déranger ne crée aucun signal faible permettant de corriger le
  tir avant trois mois.

L'autre tension, plus fondamentale : **le manuel est-il un choix durable ou une étape ?** Il
porte l'argument de confiance (« rien ne quitte votre téléphone ») et supprime toute charge
réglementaire. Il impose en retour une friction à chaque versement, et interdit toute
vérification de ce que l'utilisateur déclare.

L'existence de GhettoPay durcit cette question au lieu de la trancher. Le manuel n'a jamais
été choisi pour ses qualités : il a été ce qui restait. La question honnête n'est donc pas
« manuel ou connecté ? » mais : **ce qui a été construit depuis a-t-il créé une valeur propre,
qui tiendrait même à côté d'une app connectée ?** La réponse plaide plutôt oui — le plan, la
capacité prudente, le rythme, le report sans reproche, le diagnostic sur l'ensemble des
projets n'existent chez aucun des deux concurrents observés, dont les coffres se contentent de
bloquer une somme. Mais cette valeur n'a encore **aucune preuve d'usage**, et c'est là tout le
problème.

### Une troisième voie, apparue le 15 décembre : lire sans détenir

Le débat était posé en deux termes — manuel ou connecté — et ils semblaient incompatibles :

- **ne pas détenir l'argent** supprime l'agrément, le cantonnement, le capital immobilisé et
  toute la charge réglementaire ; c'était le principe n°1 du cahier des charges de janvier ;
- **ne pas imposer de saisie** est la condition pour qu'une application mensuelle soit
  seulement ouverte.

Il existe un troisième terme : **lire le solde mobile money, sans jamais le détenir.**
L'utilisateur ne déclare plus ce qu'il a mis de côté, l'application le constate. MMG ne touche
toujours à rien.

**Ce que ça change sur le plan réglementaire est considérable.** On ne va plus demander à un
agrégateur le droit de détenir des fonds — on lui demande un **accès en lecture**. Ce n'est
ni le même dossier, ni le même KYB, ni le même capital. Le mur de janvier redevient une porte.

### Vérification faite le soir même : la voie est fermée chez eBilling

La documentation développeur d'eBilling (Digitech Africa), l'agrégateur par lequel passe
GhettoPay, est publique et complète. **Elle ne contient aucun accès en lecture au solde d'un
particulier.** L'API est entièrement marchande :

- **PAYIN** — créer une facture, l'envoyer, déclencher un **USSD Push** que le client valide
  par son code PIN, consulter le statut, rembourser ;
- **PAYOUT** (API SHAP) — verser vers le portefeuille Mobile Money d'un bénéficiaire ;
- `GET /merchant/balance` — **le solde du marchand**, pas celui du client. La documentation est
  explicite : *« Un payout est débité de votre solde marchand : contrôlez
  GET /merchant/balance avant d'ordonner. »*

Il n'existe ni parcours de consentement, ni liaison de compte, ni lecture tierce. Le MSISDN du
client n'est qu'une cible de facturation ou de versement.

**Et la conséquence est plus large que l'absence d'une fonction.** Toute utilisation d'eBilling
suppose d'être marchand avec un solde chez eux — donc **de détenir de l'argent**. Il n'y a pas
d'usage de cet agrégateur qui préserve le principe de non-détention. La troisième voie
n'existe pas sur ces rails.

Restent deux pistes, faibles l'une et l'autre : les API directes Airtel et Moov, qui relèvent
du même modèle marchand et ne sont pas documentées publiquement ; et la lecture des **SMS de
confirmation**, qui ne demande aucun accord mais se heurte à la politique de Google Play sur
la permission SMS, laquelle refuse la plupart des demandes.

**Conclusion, à assumer : le manuel n'est pas une étape, c'est l'état du marché.** Tant qu'il
n'existe pas en zone CEMAC d'équivalent à l'accès aux comptes de paiement, une application qui
refuse de détenir l'argent ne peut pas lire les soldes. La saisie déclarative n'est pas un
pis-aller provisoire : c'est le prix du principe de non-détention, et il faut concevoir
l'application en conséquence — en rendant la déclaration la plus légère possible plutôt qu'en
attendant de pouvoir s'en passer.

**Corollaire sur GhettoPay.** Puisque eBilling ne fait qu'encaisser et verser pour un marchand,
leur « coffre » ne peut être qu'une écriture sur leur propre position. **Ils détiennent donc
bien les fonds de leurs utilisateurs**, et l'exigence bancaire de 100 millions de FCFA s'en
trouve expliquée. L'hypothèse du §précédent n'en est plus vraiment une.

---

## 9. Les questions ouvertes

Celles sur lesquelles un regard extérieur serait utile.

**Sur la distribution**
1. Comment franchir les 12 testeurs quand le seul canal ayant jamais produit une installation
   est le réseau personnel, et qu'une campagne en ligne (Reddit, Discord) a échoué ?
2. Vaut-il mieux persévérer sur Google Play, ou basculer l'effort sur un canal où la règle des
   12 testeurs ne s'applique pas ?
3. Créer une entreprise pour contourner la règle : raccourci réel, ou détour coûteux pour un
   produit dont on ne sait pas encore s'il tient ?

**Sur le produit**
4. Le 100 % manuel : position durable, ou étape vers une app connectée ? Les deux options
   mènent à des produits très différents.
5. France ou Afrique francophone : où concentrer ? Les deux marchés n'ont ni les mêmes usages
   d'épargne, ni les mêmes canaux, ni les mêmes concurrents.
6. ~~Une app mensuelle peut-elle se mesurer à un rythme raisonnable ?~~ **Reformulée le 19
   décembre, et c'est devenue la question centrale du produit.** L'installation médiane ouvre
   MMG **une fois**. Le premier rappel arrive trente jours plus tard, quand il ne reste plus
   personne. **Que peut offrir MMG dans les sept premiers jours sans trahir sa promesse de
   silence ?** C'est une tension réelle, pas un oubli de conception : l'app est faite pour ne
   pas déranger, donc elle ne donne aucune raison de revenir avant l'échéance. Le prix de la
   sobriété est apparu dans les chiffres.
   Un levier existait déjà, et personne ne l'avait trouvé : un message après dix jours sans
   ouverture, construit et fonctionnel — **activé par 2 personnes sur 23**, parce qu'il était
   éteint par défaut. Il est allumé d'office depuis le 19 décembre. La question que ça pose, et
   qui n'est pas technique : jusqu'où une app qui promet le silence peut-elle aller pour
   rappeler son existence, avant de devenir ce qu'elle refuse d'être ?

**Sur le modèle**
7. Aucune monétisation n'a jamais été définie. Faut-il la poser maintenant, ou cela n'a-t-il
   de sens qu'après une preuve de rétention ?
8. Quelle est la plus petite preuve qui autoriserait à investir sérieusement — et, à
   l'inverse, quel résultat ferait arrêter ?

**Sur la méthode**
9. Cinq mois de développement soigné pour une poignée d'utilisateurs : le produit est-il en
   avance sur sa distribution, et si oui, que faudrait-il arrêter de construire ?

**Sur la trajectoire, depuis que la V1 est redevenue visible**
10. La PWA : GhettoPay se passe entièrement des magasins d'applications. Est-ce transposable à
    MMG, et est-ce la sortie du blocage des 12 testeurs — ou un renoncement à la crédibilité
    que donne une fiche de store quand on parle d'argent ?
11. Quelqu'un a exécuté la V1. Cela invite-t-il à **reprendre la trajectoire connectée** avec
    un partenaire qui a déjà les rails, ou au contraire à **assumer définitivement** le
    créneau de la méthode, que personne n'occupe ?
12. S'il doit y avoir collaboration : qu'est-ce qui est apporté, qu'est-ce qui est gardé, et
    sous quelle forme écrite ? Le cahier des charges V1 est un actif — travail de conformité
    et d'intégration déjà fait — et un actif se négocie, il ne se donne pas.
13. L'ambition en quatre univers suppose des équipes et du capital. Faut-il la garder comme
    cap affiché, ou la ranger tant qu'un seul univers n'a pas trouvé ses utilisateurs ?
14. ~~La lecture de solde est-elle accessible ?~~ **Répondu le 15 décembre : non.** La
    documentation eBilling est marchande de bout en bout, sans lecture du solde d'un
    particulier. La vraie question devient : **puisque la déclaration manuelle est
    structurelle et non provisoire, qu'est-ce qui la rendrait assez légère pour qu'on la
    fasse sans y penser ?** C'est désormais un problème de conception, plus un problème
    d'accès.
