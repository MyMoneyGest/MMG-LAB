# MMG / MyMoneyGest — référentiel produit au 19 décembre 2026

**À quoi sert ce document.** Servir de base factuelle commune à la stratégie marketing, au
calendrier éditorial et à l'ordre de diffusion des vidéos — y compris quand le travail est
partagé avec d'autres outils (ChatGPT pour la stratégie, Codex pour la production vidéo).

**Comment il a été établi.** À partir du code source de la branche `v2` au 19 décembre 2026,
des documents internes du dépôt (`FEATURES.md`, `STRATEGIE.md`, `FEEDBACK.md`,
`PLAY-STORE.md`, `PROGRESS.md`, `BETA-RECRUTEMENT.md`) et de l'historique git. **Les chiffres
d'usage proviennent du relevé du 19 décembre**, fait directement dans la Play Console et dans la
base de mesure — pas repris d'un document.

*Mis à jour en fin de journée du 19 décembre : la 2.3.0 a été construite et envoyée aux deux
magasins, trois trous de mesure ont été fermés, et le coup de pouce est passé actif par défaut.
Les sections concernées sont §2.5, §4.2, §4.3, §4.5, §4.7, §4.8 et §7.6. Les quatre autres
documents internes ont été remis à jour le même jour : ils ne se contredisent plus.*

**Trois conventions de lecture**, tenues partout :

| Marque | Sens |
|---|---|
| ✅ **Opérationnel** | Présent dans le code livré, utilisable aujourd'hui par quelqu'un qui a l'app. |
| 🔨 **En développement** | Chantier commencé et visible dans l'historique git, pas terminé. |
| 💭 **Envisagé** | Écrit quelque part comme intention. Rien n'est commencé. |
| ⚠️ **Non vérifiable ici** | Dépend d'une console externe, d'un relevé daté ou d'un tiers. Signalé comme tel, jamais comblé par une estimation. |

**Deux avertissements, parce qu'ils changent la façon de lire tout le reste.**

1. Ce document décrit un **produit abouti et une distribution à l'arrêt**. L'écart entre les
   deux est un fait central du projet, et toute stratégie marketing qui l'ignore se trompera de
   problème (§4.6).
2. Le relevé du 19 décembre a fait apparaître un fait qui n'était dans aucun document interne :
   **l'installation médiane ouvre MMG une seule fois, et ne revient jamais.** Le premier rappel
   mensuel arrive jusqu'à trente jours après la création du projet — il n'y a presque plus
   personne pour le recevoir. Le produit ne perd pas ses utilisateurs au 3ᵉ rappel : il les perd
   **avant le premier**. C'est le fait qui doit gouverner toute la stratégie (§4.5).

---

## 1. Identité et positionnement

### 1.1 Vision actuelle ✅

Une application mobile d'épargne de projet **100 % manuelle**. Elle ne se connecte à aucune
banque, ne détient aucun argent, ne lit aucun compte, ne demande la création d'aucun compte.
L'utilisateur déclare ce qu'il met de côté ; l'application tient le plan, rappelle l'échéance
et montre l'avancement.

Le positionnement est inscrit dans les CGU de l'app (`src/app/legal.tsx`) : **ce n'est pas une
banque, c'est un outil de méthode**, et elle ne donne aucun conseil financier. La référence
revendiquée est YNAB : le tout-manuel est la méthode, pas une limitation technique.

### 1.2 Proposition de valeur ✅

Formulée telle quelle dans la fiche Play Store déjà rédigée (`PLAY-STORE.md` §4) :

> « Épargne à ta méthode. Un projet, un geste par mois. Sans banque connectée. »

Déployée, elle tient en quatre promesses :

1. **Un objectif devient un plan.** Tu dis combien et pour quand ; l'app calcule le montant
   mensuel réaliste — ou l'inverse : tu dis ce que tu peux mettre, elle calcule la date.
2. **Un rappel par mois, et rien d'autre.** Pas de sollicitation quotidienne, pas de
   gamification, pas de badge.
3. **Jamais de reproche.** Un versement inférieur au prévu solde quand même le mois. Le plan se
   recalcule en silence. Le message est « même moins que prévu, c'est déjà bien ».
4. **Rien ne sort du téléphone.** Aucun compte, aucune synchronisation, aucun montant transmis.

### 1.3 Évolution par rapport au projet initial ✅ *(fait documenté, pas une interprétation)*

**C'est le point le plus important du document pour quiconque découvre le projet**, et il est
contre-intuitif.

Le projet d'origine, spécifié le **30 janvier 2026** dans un cahier des charges de sept pages
adressé à un agrégateur Mobile Money (`docs/V1-CAHIER-DES-CHARGES.md`), décrivait une
application **connectée à Airtel Money et Moov Money au Gabon** : coffres par objectif, P2P par
numéro, cash-in/cash-out, request-to-pay, budget — avec un principe non négociable : **MMG ne
détient pas les fonds**, cantonnés chez un établissement agréé.

Elle n'a pas été construite, pour une raison inscrite dans le cahier des charges lui-même : il
suppose une société enregistrée, un KYB accepté, un cantonnement, du capital en prefunding, un
back-office, un pentest, 99 % de disponibilité. Pour une personne seule, salariée par ailleurs,
sans capital levé, c'est une liste d'empêchements.

**L'application actuelle est le repli** : ce qui restait du projet une fois retirées toutes les
dépendances qu'une personne seule ne peut pas satisfaire. C'est aussi **la seule version qui
ait jamais été finie et livrée**.

Conséquence à nommer pour le marketing : la proposition de valeur a changé de nature. La V1
promettait de **ranger de l'argent réel** (un service) ; la version actuelle promet d'**aider à
tenir une méthode** (un outil). Les deux ne s'adressent pas au même besoin et ne se vendent pas
de la même façon.

Un développement du 15 décembre ferme une porte qu'on croyait entrouverte : la « troisième
voie » — lire le solde mobile money sans jamais le détenir — **n'existe pas sur les rails
disponibles**. Vérification faite sur la documentation publique d'eBilling (Digitech Africa) :
l'API est marchande de bout en bout, `GET /merchant/balance` donne le solde du *marchand*, pas
celui du client ; il n'existe ni consentement, ni liaison de compte, ni lecture tierce. Et
toute utilisation suppose d'être marchand avec un solde chez eux, donc de détenir de l'argent.

**Conclusion assumée : le manuel n'est pas une étape, c'est l'état du marché.** C'est le prix
du principe de non-détention. Argument marketing utilisable tel quel, et argument honnête.

### 1.4 Publics cibles

**Cible annoncée** : France et Afrique francophone. L'app couvre 16 pays et 4 devises (§3).

**Cible réelle observée**, et elle ne recoupe pas la cible annoncée :

- Le Play Store n'a **jamais** distribué l'app hors de France (§4.5).
- Les installations existantes viennent presque toutes du réseau personnel du développeur.
- Le seul versement enregistré au dernier relevé vient d'un **utilisateur iPhone au Gabon**.

**Segments pertinents pour le message**, par ordre de cohérence avec ce que fait le produit :

1. **Quelqu'un qui épargne déjà, mal ou sans méthode** — l'argent part et il ne sait pas où il
   en est. C'est le cœur : MMG ne crée pas la capacité d'épargne, elle la structure.
2. **Revenus irréguliers** — commerçants, indépendants, travail informel. Le mode « épargne
   libre » est fait pour eux, et c'est un différenciant vérifié (§1.5).
3. **Diaspora et zone CFA** — plusieurs devises, pas de banque exigée, l'épargne peut vivre en
   mobile money ou en espèces sans que l'app n'ait son mot à dire.
4. **Méfiants des apps financières** — rien ne sort du téléphone, pas de compte, pas de
   publicité, montants masqués par défaut.

### 1.5 Éléments différenciants ✅

Classés par solidité de la preuve.

**Vérifié par observation d'un concurrent.** Paykko (~100 000 installations, une dizaine de
pays africains) : ses utilisateurs réclament une épargne libre sans contrainte de montant, et
l'éditeur a **publiquement refusé**. **MMG a déjà ce mode.** C'est à ce jour le seul signal de
marché favorable dont dispose le projet.

**Vérifié dans le code, absent chez les deux concurrents observés** (Paykko, GhettoPay), dont
les « coffres » se contentent de bloquer une somme jusqu'à une date :

- le calcul d'une **capacité prudente** à partir d'un budget réel, marge de sécurité incluse ;
- le **diagnostic sur l'ensemble des projets** — un nouveau plan ne peut pas consommer une
  capacité déjà engagée ailleurs ;
- les **trois rythmes** (stable, progressif, régressif) ;
- le **report sans reproche**, borné pour ne jamais manger le rappel suivant ;
- le **recalcul non punitif** après chaque écart.

**Différenciants de principe**, non mesurés :

- **Ne détient pas l'argent, ne lit aucun compte.** Zéro charge réglementaire, et un argument de
  confiance qu'aucun concurrent détenteur de fonds ne peut tenir.
- **Un vocabulaire unique** : MMG dit « projet » partout. Paykko appelle le même objet tantôt
  tontine, tantôt épargne personnelle, tantôt caisse d'épargne — au point qu'un bouton
  « Tutoriel » flotte en permanence sur son accueil.
- **Une app qu'on ouvre une fois par mois, revendiquée comme telle.** C'est une qualité en
  communication et un handicap en mesure (§7.5).

⚠️ **Non vérifiable ici** : l'état actuel de Paykko et de GhettoPay. Les relevés datent de
novembre et du 15 décembre 2026.

---

## 2. État fonctionnel

Tout ce qui suit sous ✅ a été lu dans le code de la branche `v2` au 19 décembre 2026.

> ⚠️ **Avertissement sur les documents internes.** `FEATURES.md` (dernière mise à jour
> 11 août) et `PROGRESS.md` (dernière entrée 13 août) décrivent encore des écrans supprimés
> depuis — notamment l'écran d'accueil et l'écran de choix du mode. **Ce référentiel-ci reflète
> le code, pas ces deux fichiers.** Ne pas les citer dans un support marketing sans
> revérification.

### 2.1 Fonctionnalités opérationnelles ✅

**Pays, devise et conversion**
- 4 devises (EUR, XAF, XOF, USD) sur 16 pays (§3).
- Choix du pays au premier lancement, prérempli depuis la locale du téléphone.
- Changement de pays ultérieur : MMG ne convertit **jamais** silencieusement. Elle propose
  explicitement « Convertir mes montants » ou « Garder les mêmes valeurs », avec le taux
  éditable et un aperçu avant validation. Une conversion recalcule atomiquement budget,
  projets, versements, soldes et répartitions, puis reprogramme les rappels.
- Taux : parité fixe locale `1 EUR = 655,957 FCFA` ; si le dollar intervient, référence
  EUR/USD de la BCE via l'API sans clé Frankfurter. Aucun montant personnel n'est envoyé. Si la
  requête échoue, la saisie manuelle reste disponible.
- Formatage manuel (sans `Intl`) : virgule décimale, espace fine insécable aux milliers, FCFA
  sans centimes. Plafonds de saisie par devise (10 M en euro, 5 Md en CFA) — là pour attraper
  les fautes de frappe, pas pour limiter l'ambition.

**Projets**
- Nombre illimité. Chacun porte un nom, une catégorie, un montant cible, un montant déjà
  disponible et une date cible.
- 9 catégories : Fonds d'urgence 🛟, Voiture 🚗, Déménagement 🏠, Vacances ✈️, Immobilier 🏡,
  Mariage 💍, Anniversaire 🎂, Rentrée des enfants 🎒, Autre projet 🎯. Les trois dernières avant
  « Autre » datent du 25/12 et ne sont pas dans la 2.3.0. Choisir une catégorie préremplit un nom suggéré sans écraser un nom
  personnalisé.
- **Deux sens de calcul** : *je fixe la date* → l'app calcule la mensualité ; *je fixe mon
  montant* → l'app calcule la date d'arrivée. Dans ce second sens, le montant est l'engagement :
  un mois creux **allonge le plan** au lieu d'alourdir le mois suivant.
- **Deux modes** : *guidé* (montant mensuel conseillé) et *épargne libre* (aucun montant imposé,
  seul le rituel mensuel subsiste). Le mode se choisit **par projet** : un même utilisateur peut
  mélanger.
- **Trois rythmes** en mode guidé : stable, progressif (effort croissant), régressif. Poids
  linéaires bornés de 0,7 à 1,3, de moyenne 1.
- **Démarrage différé** : le plan peut ne commencer qu'à une date future. Aucun rappel ne part
  avant.
- Repère facultatif **« Où ? »** : texte libre indiquant où l'épargne est gardée (compte
  épargne, mobile money, espèces…). Reste strictement local, n'est transmis à aucune mesure.

**Budget et garde-fou**
- Trois saisies : revenus nets, charges fixes, dépenses variables.
- Reste à vivre = revenus − charges − variables. **Capacité prudente** = reste à vivre × 0,8
  (marge de sécurité de 20 %, constante `SAFETY_MARGIN`).
- **Diagnostic** calculé sur le **mois le plus exigeant de tous les projets cumulés** :
  *Confortable* si l'effort tient dans la capacité prudente, *Juste* s'il tient dans le reste à
  vivre, *Trop serré* au-delà.
- Si les plans dépassent la capacité, un **réajustement global** est proposé — jamais appliqué
  sans accord. Un refus est mémorisé et relancé **14 jours** plus tard par une bannière non
  bloquante, sans notification système.
- Aide facultative à l'estimation des dépenses (cinq postes, et depuis septembre les charges
  fixes aussi). Le détail n'est ni conservé ni transmis.
- Le budget est **ignoré par le mode libre**, qui ne consomme aucune capacité.

**Le rituel mensuel — cœur du produit**
- Un rappel local par projet, au **jour** (1 à 28) et à l'**heure** (7 h, 9 h, 12 h, 18 h, 20 h)
  choisis projet par projet. Aucun serveur de push.
- La notification porte le montant conseillé et **trois actions** : *Fait*, *Modifier*,
  *Reporter*. Le tap ouvre directement le bon projet (deep link `mmg://goal/[id]`).
- **Confirmation en un tap**, ou saisie d'un montant différent.
- **Report sans pénalité**, jusqu'à la veille du rappel suivant — et décalable dès qu'on sait,
  sans attendre le jour J. L'ancre mensuelle n'est jamais déplacée : le mois suivant repart
  normalement.
- **Petits points entre deux rappels** *(prochaine version, pas livrés)* : un message court qui propose
  une petite chose à faire. Tous les trois jours pendant les deux premières semaines d'un projet, puis
  un par semaine ; la personne peut choisir tous les trois jours ou le rappel du mois seul. Jamais
  après une visite récente, silence après huit messages sans visite. Un mot aux fêtes, au Nouvel An
  et à la rentrée prend la place de l'un d'eux. *(2.3.0 : un message par
  quinzaine au plus, ou après dix jours sans ouverture.)*
- **Petite somme en un geste** *(prochaine version, pas livrée)* : trois pastilles sur la fiche, notées
  sans question et annulables pendant huit secondes. Toujours un supplément, le rappel du mois reste dû.
- **Écran de confirmation** après chaque versement : fond sombre, coche terracotta, montant,
  message encourageant, prochain rappel. Variante « objectif atteint ».

**Solde réel et enveloppes**
- L'utilisateur peut déclarer périodiquement ce qu'il a **vraiment** de côté, tous projets
  confondus. Proposé spontanément après 90 jours sans vérification.
- Le solde confirmé est réparti proportionnellement entre les projets sans dépasser leur cible ;
  l'excédent reste non affecté. Chaque projet distingue sa part confirmée de l'estimation issue
  des versements plus récents.
- Un nouveau solde déclenche une proposition de réajustement des dates — acceptée ou refusée
  explicitement.

**Données et vie privée**
- Tout vit sur le téléphone (zustand + AsyncStorage, clé `mmg-store-v1`). Aucun compte, aucune
  synchronisation.
- **Sauvegarde et restauration par fichier JSON**, exporté via la feuille de partage du système.
  Couvre le changement d'appareil ; ne protège pas du téléphone perdu.
- **Montants masqués par défaut** — un œil pour révéler, le choix se retient. Choix délibéré :
  « une protection qu'il faut découvrir dans un réglage ne protège personne, surtout pas celui
  qui prête son téléphone sans y penser ».
- Mesure d'usage pseudonymisée (§2.3), **sans aucun montant**, même en tranche.

**Confort et finition**
- Vibrations (haptique) sur les gestes d'engagement, pas sur la navigation.
- Bulles d'aide ponctuelles, là où un champ dit moins que ce qu'il fait.
- Choix des dates au calendrier, affichées en clair.
- Prénom facultatif, modifiable depuis le menu.
- Écran **Exemple** : un plan de démonstration consultable sans rien saisir.
- Écran **Confidentialité · CGU** : éditeur, contact `contact@mymoneygest.com`, positionnement,
  détail du tracking, interrupteur pour couper la mesure d'usage, identifiant d'installation affiché et copiable pour exercer ses droits.
- Identification du build, pour savoir de quelle version parle quelqu'un qui signale un problème.

### 2.2 Parcours utilisateurs ✅

**Premier lancement** — Pays (prérempli, un tap pour confirmer, « Changer » déplie la liste)
→ **directement l'écran de création de projet**. Il n'y a plus d'écran d'accueil ni d'écran de
choix du mode : les deux ont été supprimés le 16 août et fusionnés dans la création.

> ⚠️ **Point de tension connu, à ne pas masquer en communication.** Un développeur béninois
> (revue du 1ᵉʳ novembre) a jugé ⭐⭐⭐ que « la création de projet ne peut pas être dans le
> parcours initial » et réclamé un écran de présentation préalable. La décision est
> explicitement **en attente d'un arbitrage sur les données de rétention**, pas sur un avis.
> Deux positions défendables s'opposent depuis août. Une vidéo qui montre le premier
> lancement montrera donc un parcours contesté en interne.

**Création d'un projet** — Étape 1/2 : catégorie, nom, montant cible, déjà disponible, date
cible, mode (guidé ou libre), démarrage (maintenant ou plus tard). Étape 2/2 : jour de rappel,
heure, et en mode guidé le rythme, avec une carte par rythme indiquant moyenne et mois-pic.
Aperçu sombre du plan et diagnostic budgétaire en direct. À la validation : fenêtre de
traitement, puis l'écran projet avec une confirmation animée.

**Ouverture quotidienne** — L'app répond à « qu'est-ce qui a besoin de moi maintenant ? » :
projet avec versement dû ou en retard (le plus urgent d'abord) → sinon dernier projet consulté →
sinon premier projet → sinon création.

**Le rituel mensuel** — Notification au jour et à l'heure choisis → tap ou action directe → onglet
*Aujourd'hui* du bon projet → **Versement fait** en un tap → écran sombre de confirmation →
rappel suivant reprogrammé. **C'est la boucle que toute vidéo de démonstration doit montrer** :
c'est elle qui conditionne la rétention, et c'est le seul moment où l'app demande quelque chose.

**Écran projet** — trois onglets fixés en bas : *Aujourd'hui* (action du mois, versement, montant
différent, report, solde réel, deux prochaines échéances), *Échéancier* (occurrences futures
jusqu'à la cible, montants reflétant le rythme), *Historique* (versements datés).

**Menu ⋯** — liste des projets avec pourcentage et restant, nouveau projet, ajuster le plan,
budget, exemple, vidéos et guides (ouvre le site, après la 2.3.0), confidentialité, sauvegarde.

### 2.3 Règles de gestion importantes ✅

Celles qui ont un effet visible pour l'utilisateur, donc exploitables en communication :

| Règle | Effet |
|---|---|
| Marge de sécurité de 20 % | Le montant conseillé n'épuise jamais le reste à vivre. |
| Diagnostic sur le mois-pic, tous projets cumulés | Un nouveau plan ne peut pas consommer une capacité déjà engagée. |
| Un versement solde toujours le cycle non soldé le plus ancien | Une dette se rattrape d'abord ; le rattachement est automatique et affiché. |
| Un versement inférieur au conseil solde quand même le cycle | Pas de dette résiduelle, pas de pénalité. |
| Sans dette, un versement est un **surplus** par défaut | Il ne consomme pas le rappel du mois : on peut donner un coup de pouce sans « perdre » son mois. |
| Le report ne déplace jamais l'ancre mensuelle | Pas de mois sauté, pas de dérive du calendrier. |
| Une cible ne peut pas descendre sous le montant déjà mis de côté | Protection contre un ajustement absurde. |
| Versements rapprochés | Un versement à moins de trois jours d'un autre déclenche une confirmation explicite. |
| Mode libre exclu des propositions de réajustement | Un projet libre ne pèse sur le budget de personne. |
| Précision par devise | Aucun centime invisible en FCFA, y compris sur un montant calculé en interne. |

### 2.4 Automatismes et mécanismes intelligents ✅

- **Recalcul non punitif permanent** : le reste à financer est redistribué sur les échéances
  restantes après chaque geste, selon le rythme choisi.
- **Aiguillage d'ouverture** : l'app décide seule quel écran montrer (§2.2).
- **Répartition automatique du solde réel** en enveloppes virtuelles proportionnelles.
- **Extinction par cycle** : dès qu'un cycle est soldé, ses notifications programmées sont
  annulées en silence — y compris le coup de pouce — sans toucher aux autres cycles.
- **Planificateur global des messages** : module pur qui espace les messages entre tous les projets,
  avec des cas explicites de « ne rien envoyer » (projet atteint, avant activation, trop près d'un
  rappel). 2.3.0 : mi-cycle et inactivité. Prochaine version : petits points comptés à partir de la
  dernière visite.
- **File d'attente de la mesure** : les événements survivent à une panne réseau ou à une mise en
  pause de la base, et sont rejoués. Plafond de 300, les plus anciens sont jetés en premier.
- **Migration silencieuse des anciennes données** : chaque champ ajouté depuis la V1 a une
  valeur de repli (rythme → stable, mode → guidé, heure → 9 h), aucune migration ne casse un
  projet existant.

### 2.5 Notifications et accompagnement ✅

- Notifications **locales uniquement**, jamais de push serveur. Canal Android dédié.
- Permission demandée **uniquement** à la création du premier objectif — jamais à l'ouverture.
  Depuis la 2.3.0, son résultat est enregistré (§4.5) ; avant, il était perdu.
- Bannière dans l'app si la permission manque.
- Si un rappel est encore dans le tiroir à l'ouverture, MMG le retire et propose la même fenêtre
  *Fait / Modifier / Reporter / Fermer pour le moment*. Depuis la 2.3.0, ce chemin est compté
  comme une ouverture de rappel — il ne l'était pas, et c'est une part inconnue de l'usage réel
  qui n'apparaissait nulle part.
- **Le coup de pouce est actif par défaut depuis la 2.3.0**, et se désactive projet par projet.
  ⚠️ Changement de comportement, et il mérite d'être compris : le mécanisme existait depuis
  septembre, fonctionnait, et n'avait été rencontré que par **2 personnes sur 23** parce qu'il
  était éteint par défaut et caché derrière un interrupteur sur la fiche projet. Les 5 messages
  de ce type jamais envoyés sont **tous** des relances d'inactivité — la seule forme de rappel
  qui vise l'abandon précoce, c'est-à-dire exactement le problème du §4.5.
- ⚠️ **Limite technique** : `expo-notifications` est indisponible sur **web** et sur **Expo Go
  Android**. Support complet sur iOS et sur les builds natifs Android. La version web n'a donc
  **pas de rappel** — ce qui la prive du cœur du produit (§4.3).

Le ton de l'accompagnement est une décision produit explicite : registre familier, parlé,
concret — « pas coach, pas développement personnel », parce qu'une partie du public commence
tout juste à épargner.

### 2.6 En développement 🔨

- **Échelle typographique et grille d'espacement** appliquées écran par écran (commits des
  2 et 16 novembre, 2 décembre). La fiche projet, l'écran de création et le budget sont passés ;
  les autres non. C'est la réponse au retour « pas assez premium ».

### 2.7 Envisagé 💭

Rien n'est commencé sur ces points.

- **Compte utilisateur et sauvegarde serveur.** Trajectoire annoncée. Chantier lourd :
  authentification, données personnelles, politique de confidentialité à réécrire,
  synchronisation, suppression de compte obligatoire sur les stores. Un schéma de données hérité
  existe (comptes, transactions, bénéficiaires, annuaire).
- **Mode sombre.**
- **Version anglaise.**
- **PWA** (pour échapper à la revue des stores — voir §4.7).
- **Reprise de la trajectoire connectée** au mobile money, éventuellement avec un partenaire.
- **L'écosystème en quatre univers** : Personal, Merchant, Business, Services. Cohérent, et hors
  de portée de l'état actuel de plusieurs ordres de grandeur — la version livrée ne couvre
  qu'une fraction du seul univers Personal. **À traiter comme un cap, pas comme un plan**, et à
  ne pas évoquer en communication publique avant qu'un univers ait trouvé ses utilisateurs.
- **Écarté délibérément** : simulateur de placements. Cela relèverait du conseil en
  investissement, encadré, et contredirait le positionnement.

---

## 3. Internationalisation

### 3.1 Pays pris en charge ✅ — 16, exhaustif

Liste intégrale, lue dans `src/lib/currency.ts` :

| Zone | Pays | Devise |
|---|---|---|
| **CEMAC** (6) | Gabon 🇬🇦, Cameroun 🇨🇲, Congo 🇨🇬, Tchad 🇹🇩, République centrafricaine 🇨🇫, Guinée équatoriale 🇬🇶 | XAF |
| **UEMOA** (7) | Sénégal 🇸🇳, Côte d'Ivoire 🇨🇮, Mali 🇲🇱, Burkina Faso 🇧🇫, Bénin 🇧🇯, Togo 🇹🇬, Niger 🇳🇪 | XOF |
| **Zone euro** (2) | France 🇫🇷, Belgique 🇧🇪 | EUR |
| **Autre** (1) | États-Unis 🇺🇸 | USD |

Une locale inconnue retombe sur l'euro. La liste est triée alphabétiquement depuis septembre.

**Absents, et ce sont des absences qui comptent pour un plan média** : Maroc, Algérie, Tunisie,
RDC, Guinée, Madagascar, Suisse, Canada, Luxembourg.

### 3.2 Devises ✅ — 4

| Code | Symbole | Décimales | Plafond de saisie |
|---|---|---|---|
| EUR | € (après) | 2, masquées si entier | 10 000 000 |
| XAF | FCFA (après) | **0** | 5 000 000 000 |
| XOF | FCFA (après) | **0** | 5 000 000 000 |
| USD | $ (après) | 2 | 10 000 000 |

XAF et XOF restent **distingués** bien qu'ils partagent la parité. Le dollar est documenté dans
le code comme « réglages provisoires ».

### 3.3 Langues ✅

**Français uniquement.** Une seule langue dans toute l'application, dans les notifications et
dans la fiche store. Pas d'anglais, pas de mécanique d'internationalisation des textes.

C'est une limite structurante : les États-Unis sont dans la liste des pays et le dollar est géré,
mais **un utilisateur américain reçoit une application entièrement en français**. Voir §4.5, où
onze installations américaines n'ont eu aucun lendemain.

### 3.4 Adaptations par marché ✅

- **FCFA sans centimes** partout, y compris sur les montants calculés en interne.
- **Plafonds de saisie par devise**, parce que 10 millions ont un sens en euro et aucun en CFA.
- **Le repère « Où ? » est un champ libre**, délibérément : imposer une liste (mobile money,
  compte épargne, tontine…) serait toujours incomplet ou propre à un pays.
- **Mode épargne libre** pensé pour les revenus irréguliers, dominants dans plusieurs marchés
  visés.
- **Aucune dépendance à une banque**, à un opérateur ou à un réseau : l'app fonctionne hors
  ligne, sauf pour le taux EUR/USD.

### 3.5 Limitations géographiques ⚠️

- **Le ciblage Google Play couvre 14 pays** (configuré le 13 août) — les 16 de l'app **moins**
  la Guinée équatoriale et la République centrafricaine. ⚠️ Non revérifié dans la console
  depuis.
- **Dans les faits, le Play Store n'a jamais distribué l'app hors de France** (§4.5).
- Rien n'empêche techniquement l'usage depuis un pays non listé : l'utilisateur choisit un pays
  dans la liste, et la devise suit.

---

## 4. État technique et distribution

### 4.1 Versions ✅

- **Version en distribution : 2.2.0**, livrée le **11 novembre 2026** — c'est elle qui tourne
  sur les téléphones, en TestFlight comme en Alpha Play.
- **Version 2.3.0 : construite et envoyée aux deux magasins le 19 décembre**, en attente de
  validation (iOS build **8**, Android versionCode **6**). Elle porte les trois correctifs de
  mesure du 19/12 et le coup de pouce actif par défaut. ⚠️ **Envoyée n'est pas installée** :
  tant qu'elle ne tourne pas sur de vrais téléphones, aucun de ces changements ne produit de
  donnée. Compter plusieurs semaines (§7.6).
- Identifiant unique sur les deux plateformes : `com.mymoneygest.mmglab`.
- Branche de développement : `v2`. `main` reste la V1, taguée `v1.0.0`.
- ⚠️ `package.json` porte encore `1.0.0` : champ inutilisé, ne pas le citer.

**Socle technique** : Expo SDK 57, React Native 0.86.3, React 19.2.3, TypeScript intégral,
expo-router, zustand + AsyncStorage, Reanimated 4.5.1, Supabase (mesure uniquement),
Playfair Display + Inter.

### 4.2 Disponibilité par plateforme

| Plateforme | État | Détail |
|---|---|---|
| **Android** | ✅ Fonctionnel, 🔒 distribution bloquée | Piste **Alpha fermée** sur Google Play. **Jamais passé en production.** 2.3.0 (versionCode 6) : **examen terminé, mais pas encore publiée** — relevé dans la console le 20/12 au soir : « Modifications prêtes à être publiées », en attente d'un clic de Patrick sur « Publier 1 modification » (publication gérée activée). Le canal indique « Fichiers prêts à être publiés » pour la 2.3.0 ; seule la 2.2.0 est « Disponible pour certains testeurs ». |
| **iOS** | ✅ Fonctionnel, 🔒 distribution fermée | TestFlight, build 2.2.0, **expire le 10 février 2027**. Build 8 (2.3.0) transmis le 19/12 ; **état non relevé le 20/12** (App Store Connect a demandé une connexion), dernier état connu : en attente de vérification. |
| **Web** | 🔨 Partiel, non distribué | L'app compile pour le web, mais **sans notifications** — donc sans le rituel mensuel, c'est-à-dire sans le produit. |

⚠️ **Non vérifiable ici** : l'état exact des deux consoles aujourd'hui, et le statut de la page
`mymoneygest.netlify.app` (page de présentation, pas l'application).

### 4.3 État des publications sur les stores

**Google Play** — piste Tests fermés / Alpha, configurée le 13 août 2026, release
« MMG 2.0.0 — test fermé » puis 2.1.0 le 15 septembre, 2.2.0 le 11 novembre. Fiche store rédigée
et en ligne sur la piste. Aucun passage en production. ✅ **19/12** : la 2.3.0 est en examen, sous « Tests fermés — Alpha ».
✅ **20/12 au soir, lu à l'écran** : l'examen est passé. La vue d'ensemble de la publication affiche
« Modifications prêtes à être publiées » (Tests fermés — Alpha, 2.3.0, « Lancer le déploiement
complet ») et la page du canal « Fichiers prêts à être publiés ». **Rien n'est distribué tant que
Patrick n'a pas cliqué sur « Publier 1 modification »** ; l'agent n'a pas touché ce bouton.

⚠️ **Un piège de livraison, évité le 19/12 et noté pour la prochaine fois.** `eas submit` envoie
par défaut sur la piste `internal`, qui ne déclenche **pas** la règle des 12 testeurs / 14 jours
du §4.6. L'envoi aurait réussi sans la moindre erreur, et le compteur serait resté bloqué sans
que rien ne l'explique. La piste `alpha` est désormais épinglée dans `eas.json`.

**App Store** — rien. iOS n'existe que par TestFlight.

**APK direct** — abandonné comme canal officiel (friction et méfiance), mais quelques personnes
en ont encore un, et les installations correspondantes ne sont pas exclues de la mesure.

### 4.4 Conditions d'accès ✅ *(vérifié le 18 décembre 2026)*

Pour installer MMG aujourd'hui, sur Android, il faut :

1. Envoyer son adresse **Gmail** à `mymoneygest@gmail.com` ;
2. être ajouté à la liste de diffusion du test fermé ;
3. ouvrir `https://play.google.com/apps/testing/com.mymoneygest.mmglab` et accepter de devenir
   testeur ;
4. installer depuis le Play Store.

**Le lien fonctionne** : vérifié le 18 décembre sur un compte invité, la page affiche « You are
a tester ». Un compte non invité — y compris le compte développeur `mymoneygest` lui-même —
affiche « App not available », ce qui est normal et **n'est pas une panne**.

⚠️ La page s'affiche dans la langue du compte Google : « Devenir testeur » en français,
« Become a tester » en anglais. À savoir pour les vidéos d'installation.

Sur iOS : invitation TestFlight nominative.

**C'est le point de friction majeur de toute campagne.** Aucune vidéo ne peut se terminer par
« télécharge-la sur le Play Store ». Le parcours réel comporte un échange d'e-mail et une
inscription préalable — c'est pourquoi le film d'installation Android existe et porte l'adresse
de contact en clair.

### 4.5 Données d'adoption

#### Relevé Google Play du 19 décembre 2026 ✅ *(lu directement dans la console)*

| Mesure | Valeur |
|---|---|
| Audience installée, 21 novembre → 17 décembre | **2 appareils**, stable sur toute la période (un seul jour à 3, le 23 novembre) |
| Pays | **France uniquement** — la courbe « France » se superpose exactement à la courbe « tous pays » |
| Piste Production | **Inactif** |
| Testeurs inscrits au test fermé | **2 sur 12** |
| Dernière mise à jour publiée | 11 novembre 2026 |

**Le compteur de testeurs n'a pas bougé depuis le relevé du 2 décembre**, ni depuis septembre.
L'audience installée est passée de 1 à 2 appareils en six semaines.

#### Relevé de la base de mesure du 19 décembre 2026 ✅ *(vue `events_reels`, hors appareils de test et sessions navigateur)*

| Mesure | Valeur |
|---|---|
| Installations réelles depuis juillet, tous canaux | **63** (59 au 2 décembre) |
| Événements enregistrés | 251 |
| Répartition | **Android 32 · iOS 31** |
| Dernière activité | **17 décembre, 23 h 05** |
| Quinze derniers jours | **1 personne** a ouvert l'app, **0 versement** |
| Dernier versement enregistré | **15 novembre** — inchangé, plus d'un mois |

**L'entonnoir d'activation**, et c'est le tableau le plus instructif du document :

| Étape | Personnes | Passage |
|---|---|---|
| Ont ouvert l'app | **62** | — |
| Ont créé un projet | **23** | 37 % |
| Ont versé au moins une fois | **8** | 35 % des créateurs, **13 % des arrivants** |
| Ont déjà ouvert un rappel | **1** | — |

Pays déclarés dans l'app : France 22, **non renseigné 20**, États-Unis 12, Belgique 5, Gabon 4,
Bénin 3, Congo 3, Côte d'Ivoire 1, Guinée équatoriale 1, Mali 1. ⚠️ Le total dépasse 63 : une
même installation peut déclarer plusieurs pays au fil du temps, et « non renseigné » couvre les
événements V1 antérieurs au sélecteur.

#### ⚠️ Non vérifiable aujourd'hui

**TestFlight** : App Store Connect a demandé une authentification. Dernier relevé connu
(2 décembre) : 9 invitations, 5 installations, 1 session.

Deux précisions nécessaires pour ne pas surinterpréter :

- **Onze installations américaines n'ont eu aucun lendemain.** Aucune session suivante. Une app
  entièrement en français y est une explication suffisante.
- **« Pays » dans la mesure est le pays *choisi* dans l'app**, pas une géolocalisation. Deux
  erreurs de lecture ont déjà été commises sur cette base.

#### Rétention au 3ᵉ rappel — le chiffre existe désormais, et il est mauvais ✅

C'est le critère de succès posé dès le départ et jamais modifié : **≥ 40 % bon signal, 20–40 %
zone grise, < 20 % négatif.** Les documents internes le disaient inexistant. Il ne l'est plus :
une cohorte a maintenant passé le cap des 90 jours.

| | |
|---|---|
| Cohorte ayant eu le temps d'atteindre le 3ᵉ rappel | **20 personnes** |
| Encore actives au 3ᵉ rappel (un versement à partir du 90ᵉ jour) | **1** |
| **Rétention au 3ᵉ rappel** | **5 %** |

La courbe mois par mois, à partir de la création du projet :

| Mois 0 | Mois 1 | Mois 2 | Mois 3 |
|---|---|---|---|
| 6 personnes versent | 2 | **0** | 1 |

**Comment lire ce chiffre honnêtement.** Il est sous le seuil « négatif », et le biais connu ne
joue pas en sa faveur : la quasi-totalité de ces installations viennent du réseau personnel, donc
la complaisance des proches gonfle le résultat plutôt qu'elle ne le pénalise. La vraie valeur
n'est pas meilleure que 5 %.

#### Pourquoi les rappels ne sont pas ouverts — élucidé le 19 décembre ✅

Une seule personne a jamais ouvert un rappel, sur 23 créateurs de projet. L'explication n'est
pas une notification défaillante. Elle est plus simple, et plus grave.

| Mesure | Valeur |
|---|---|
| Ouvertures de l'app par installation, **médiane** | **1** |
| Créateurs de projet revenus après 7 jours | **7 sur 23** |
| … après 30 jours | **4 sur 23** |
| … après 60 jours | **1 sur 23** |
| Installations ayant supprimé leur projet | **8** (13 suppressions) |
| Délai médian entre création et suppression | **1 jour** |

**La moitié des gens ouvrent MMG une fois et ne reviennent jamais.** Le premier rappel mensuel
arrive jusqu'à trente jours après la création du projet ; à cette échéance il reste quatre
personnes sur vingt-trois, et huit ont supprimé leur projet — ce qui annule leurs rappels.

**Le produit ne perd donc pas ses utilisateurs au 3ᵉ rappel : il les perd avant le premier.** La
rétention de 5 % mesure un rituel auquel presque personne n'a assisté. Elle n'invalide pas la
méthode — elle dit qu'on ne l'a pas encore testée.

**Deux angles morts de mesure, trouvés dans le code au passage.** Ils ne causent pas le
problème, mais ils empêchaient de le suivre. ✅ **Les deux sont corrigés et partent dans la
2.3.0** (commit `fe085db`) :

1. `reminder_opened` n'était enregistré que si quelqu'un **entrait dans l'app depuis la
   notification**. Quelqu'un qui ouvrait MMG normalement et traitait son rappel dans la fenêtre
   prévue pour ça n'était jamais compté. L'événement porte désormais un champ `source`
   (`notification` ou `in_app`). ⚠️ **Conséquence pour la lecture** : tout ce qui a été mesuré
   avant la 2.3.0 sous-estime l'usage réel des rappels, d'un montant qui restera inconnu.
2. **Le résultat de la demande de permission n'était enregistré nulle part**, donc on ignorait
   combien d'utilisateurs **peuvent** recevoir un rappel. `app_open` et `goal_created` portent
   maintenant `notifPermission` (`granted` / `denied` / `blocked` / `unavailable`), lu sans
   jamais redemander la permission.

**Un troisième trou, plus profond, fermé le même jour** (commit `bffdc89`) : `app_open` n'était
émis qu'une fois le pays choisi. **Quiconque renonçait sur le tout premier écran n'existait dans
aucune mesure.** L'événement `onboarding_step` trace désormais les quatre étapes de la création
(`country`, `goal_form`, `budget`, `goal_plan`). C'est ce qui dira enfin **où** s'arrêtent les 39
personnes qui ont ouvert l'app sans jamais créer de projet.

⚠️ **À ne pas faire avant qu'un parc réel ne tourne sur la 2.3.0** : lire ces trois champs sur
l'historique. Les lignes antérieures ne les portent pas et ressortiront en « inconnu » ; les
compter comme des refus donnerait une image fausse, cette fois dans le sens pessimiste.

### 4.6 Le blocage structurel ✅ *(vérifié le 19 décembre 2026)*

Google exige d'un compte développeur **personnel** : **12 testeurs inscrits** à une piste fermée,
maintenus **14 jours consécutifs**, avant de pouvoir demander l'accès à la production. Si le
compteur retombe sous 12, il repart à zéro. Les faux testeurs et les émulateurs entraînent une
suspension permanente.

**Il y en a 2 sur 12** — relevé dans la console le 19 décembre. Le tableau de bord de l'app
affiche les trois conditions : « Publier une version de test fermé » ✓ faite, « Avoir au moins
12 testeurs inscrits » avec la mention *2 testeurs actuellement inscrits*, et « Exécuter votre
test fermé avec au moins 12 testeurs pendant au moins 14 jours » non commencée. Le bouton
**Demander à publier en production** est grisé.

Tant qu'il ne monte pas : pas de production → pas de distribution ouverte → pas de volume → pas
de rétention mesurable. **C'est le chemin critique du projet, et il est à l'arrêt.**

Un compte **organisation** échapperait à la règle, mais exige un numéro D-U-N-S donc une entité
enregistrée ; un compte personnel ne se convertit pas (nouveau compte + transfert d'app). Et le
préalable n'est pas résolu : la clause d'exclusivité du contrat de travail du développeur.

### 4.7 Échéances et contraintes de calendrier ⚠️

| Date | Échéance |
|---|---|
| **Février 2027** | Déclarer un statut de professionnel sur Google Play, sous peine de **suppression mondiale du profil et des applications**. ✅ Bandeau actif dans la console le 19 décembre : « Déclarez votre statut de professionnel d'ici février 2027 », marqué **Action requise**. La console dit « février » sans préciser le jour ; les notes internes retiennent le 1ᵉʳ février. |
| ~~10 février 2027~~ | Expiration du build TestFlight 2.2.0. ✅ **Levée le 19/12, confirmé dans la console** : le build 8 (2.3.0) est chargé et porte « expire dans 90 jours », soit **le 19 mars 2027**. La 2.2.0 affiche 52 jours, ce qui recoupe l'ancienne date. Cette échéance ne commande donc plus le calendrier — **c'est désormais février 2027 qui le commande, seul.** |
| En continu | La base de mesure est sur un palier gratuit qui **met le projet en pause après une semaine sans requête**. Les événements sont mis en file et rejoués, rien n'est perdu, mais la mesure peut s'interrompre sans prévenir. |

L'échéance du 1ᵉʳ février est la plus dure : elle n'est pas négociable et son non-respect efface
tout.

### 4.8 Limitations et anomalies connues

- ✅ **Pas de notifications sur web ni sur Expo Go Android** (limite de la bibliothèque).
- ✅ **Pas de mode sombre.**
- ✅ **Pas de version anglaise.**
- ✅ **Perte des données à la désinstallation** si aucune sauvegarde n'a été exportée. C'est le
  retour le plus sérieux de la revue du 1ᵉʳ novembre ; l'export JSON y répond partiellement,
  pas totalement — il ne protège pas du téléphone perdu.
- ⚠️ **À reproduire** : après un report, l'écran reparlerait du mois précédent (signalé le
  1ᵉʳ novembre, non reproduit depuis).
- ✅ **`FEATURES.md` et `PROGRESS.md` ont été remis à jour le 19 décembre** — cette ligne
  avertissait du contraire, elle n'a plus lieu d'être. `PROGRESS.md` signale désormais
  explicitement son propre trou : **93 commits** se sont écoulés entre son entrée du 13 août et
  celle du 19 décembre, et ses entrées antérieures décrivent des écrans supprimés. Elles ne
  doivent pas servir à décrire l'app d'aujourd'hui.

---

## 5. Modèle économique

### 5.1 État actuel ✅

**Aucune monétisation. Aucune.** Pas d'abonnement, pas de publicité, pas d'achat intégré, pas de
commission, pas de version payante. **Toutes les fonctionnalités sont gratuites et le resteront
tant que rien n'est décidé.**

Ce n'est pas un choix de lancement, c'est une **question jamais tranchée** — formulée telle
quelle dans `STRATEGIE.md` §9 : « Aucune monétisation n'a jamais été définie. Faut-il la poser
maintenant, ou cela n'a-t-il de sens qu'après une preuve de rétention ? »

L'absence de publicité est en revanche un **engagement explicite**, écrit dans la fiche Play
Store (« Pas de publicité, pas de revente ») et dans l'écran Confidentialité. Il est opposable :
le revenir dessus coûterait la confiance qui est l'argument principal du produit.

### 5.2 Tarification 💭

Aucune. Aucun prix n'a jamais été fixé, même à titre d'hypothèse.

### 5.3 Perspectives de monétisation 💭

Rien n'est décidé. Ce qui suit est une lecture de ce que le positionnement **permettrait** et
**interdirait**, pas un plan existant.

**Compatible avec le positionnement actuel** : un abonnement pour la sauvegarde serveur et la
synchronisation multi-appareils (le chantier « compte » est déjà annoncé) ; des fonctionnalités
avancées payantes (projets illimités, export enrichi) ; une version professionnelle.

**Incompatible, et à écarter explicitement** : la publicité (engagement pris) ; la revente de
données (il n'y en a pas — aucun montant ne quitte le téléphone) ; le conseil en placement
(encadré, et délibérément écarté) ; toute commission sur les flux (MMG ne touche à aucun flux).

**Le point de référence du marché**, pour information : GhettoPay, au Gabon, monétise les flux —
envoyer 1,5 %, retirer 2 %, recharger 2,5 %, commission marchand 1 %, casser un coffre en
avance 2 %, sans abonnement. **Ce modèle est structurellement fermé à MMG**, qui ne détient ni
ne déplace aucun fonds. Une app qui ne touche pas à l'argent ne peut pas se payer sur l'argent.

### 5.4 Services complémentaires 💭

Les quatre univers (§2.7) sont la seule piste formalisée, et elle suppose des équipes et du
capital. À ranger, pas à communiquer.

---

## 6. Identité visuelle et expérience utilisateur

### 6.1 Charte graphique ✅ *(valeurs exactes, `src/constants/theme.ts`)*

**Le parti-pris : tout est blanc — page et cartes — et chaque carte est délimitée par son
contour.** Ce choix arrive après plusieurs tentatives ratées de séparer les sections par la
couleur de fond (blanc cassé invisible, sable et crème fades, terracotta clair pesant, gris et
taupe froids). Un contour ne dépend ni du téléphone ni de la luminosité ambiante.

| Rôle | Valeur |
|---|---|
| Fond de page et cartes | `#FFFFFF` |
| Mise en avant sur carte | `#F6E0D5`, contour `#C97A5E` |
| Champs et surfaces en creux | `#F3F0E9` |
| **Accent terracotta** | `#C04A31` (pressé `#A63F29`) |
| Fond sombre des moments marquants | `#2B211A`, texte `#F7F2EA` |
| Texte | `#231F1A`, secondaire `#6E675C` |
| Bordure | `#E2DBCE` |
| Succès | `#5BA97C` |

**Progression — jamais de rouge d'alerte au démarrage.** Quatre paliers qui évoluent ensemble :
`#8A6554` argile (0 %), `#B5432A` terracotta (35 %), `#96641F` ocre (70 %), `#3F7D59` vert
profond (100 %). Le pourcentage écrit reste affiché pour que la couleur ne porte jamais seule
l'information.

**Couleurs de catégorie** : urgence `#2E7D8A`, voiture `#3A6EA5`, déménagement `#C08A2D`,
vacances `#8A3A62`, immobilier `#4F8B5B`, mariage `#C2607A`, anniversaire `#7657A8`, rentrée
`#9A5B34`, autre `#6E675C`.

**Typographie — une règle de voix, pas de décoration.** Le serif (Playfair Display) ne dit que
deux choses : **la question que MMG pose**, et **les mots de l'utilisateur** (nom de projet,
prénom) en italique. Tout le reste est en Inter. **Jamais de serif sur un chiffre.**

**Identité installée** : un M blanc sur fond terracotta, décliné en icône adaptative Android,
version monochrome, icône iOS, splash et favicon.

**Pas de mode sombre.** Le fond sombre est réservé aux moments marquants : récapitulatif de plan
et confirmation de versement.

### 6.2 Ton de communication ✅

Le ton est une décision produit, visible dans le code et dans les textes des notifications.

**Ce qu'il est** : tutoiement, registre familier et parlé, concret. Jamais de jargon financier.
Jamais de vocabulaire de coaching ou de développement personnel — parce qu'une partie du public
commence tout juste à épargner.

**Ce qu'il n'est jamais** :
- **Punitif.** « Même moins que prévu, c'est déjà bien. » Aucun écart n'est reproché.
- **Pressant.** Un petit point propose, il ne réclame pas : aucun montant, aucun pointage du restant,
  aucun reproche d'être absent. *(Jusqu'à la 2.3.0 : aucun verbe d'action non plus. Assoupli le
  25/12/2026 par Patrick, pour donner une raison de revenir.)*
- **Célébratoire à l'excès.** L'objectif atteint est marqué par une capsule et un message, sans
  confettis ni animation permanente.

**Vocabulaire** : MMG dit **« projet »** partout. Jamais « cagnotte », jamais « coffre », jamais
« tontine », jamais « caisse ». C'est un différenciant face à Paykko, dont l'incohérence lexicale
l'oblige à afficher un bouton « Tutoriel » en permanence.

**Le nom se prononce « M-M-G »**, trois lettres détachées.

### 6.3 Principaux écrans ✅

Neuf écrans et vingt-cinq composants. Par ordre d'apparition :

1. **Pays et devise** — prérempli, un tap pour confirmer.
2. **Création de projet** (2 étapes) — c'est l'écran d'entrée pour un nouvel utilisateur.
3. **Budget** — autonome, facultatif, ignoré par le mode libre.
4. **Fiche projet** — l'écran central. Anneau de progression, montant mis de côté, trois onglets
   (*Aujourd'hui*, *Échéancier*, *Historique*).
5. **Confirmation de versement** — plein écran sombre. **Le moment le plus photogénique de
   l'app.**
6. **Ajustement du plan** — tableau *avant → après*.
7. **Exemple** — démonstration sans rien saisir.
8. **Confidentialité · CGU**.
9. **Menu ⋯** — feuille basse : projets, nouveau projet, budget, exemple, légal, sauvegarde.

### 6.4 Éléments distinctifs de l'expérience ✅

Par ordre d'intérêt pour une démonstration filmée :

- **Le versement en un tap**, suivi de l'écran sombre de confirmation. C'est le geste du produit.
- **L'anneau de progression** qui change de couleur avec l'avancement et se remplit jusqu'au vert.
- **Les montants masqués par défaut**, révélés d'un œil.
- **Le report sans reproche** : trois raccourcis datés, ou une date précise au calendrier.
- **Le diagnostic en direct** pendant la création — *Confortable / Juste / Trop serré* — qui
  change à mesure qu'on tape.
- **L'absence de compte** : on arrive, on choisit son pays, on crée un projet. Rien d'autre.
- **Les vibrations sur l'engagement**, pas sur la navigation.

---

## 7. Potentiel marketing

Cette section propose ; elle ne constate pas. Les faits sont au-dessus.

### 7.1 Fonctionnalités à plus fort intérêt publicitaire

Classées par capacité à être **montrées** plutôt que racontées — critère décisif en vidéo.

1. **Le versement en un tap et l'écran de confirmation.** Un geste, une réaction immédiate,
   un écran qui change de registre. Montrable en six secondes, compréhensible sans son.
2. **L'anneau qui se remplit et change de couleur.** La progression est visible sans lire un
   chiffre.
3. **« Même moins que prévu, c'est déjà bien. »** La promesse la plus singulière du produit, et
   elle tient en une phrase à l'écran.
4. **Le mode épargne libre.** C'est le seul différenciant avec une preuve de marché : le leader
   l'a publiquement refusé alors que ses utilisateurs le réclament.
5. **Les montants masqués par défaut.** Une image suffit : un œil, et les chiffres apparaissent.
6. **Le diagnostic budgétaire en direct.** *Trop serré* qui devient *Confortable* quand on
   allonge la date : c'est le raisonnement du produit rendu visible.
7. **Aucun compte à créer.** À dire, pas à montrer — mais c'est ce qui lève le plus d'objections.

### 7.2 Problèmes concrets auxquels l'app répond

- « Je mets de l'argent de côté, mais je ne sais jamais où j'en suis. »
- « Je ne sais pas combien je peux mettre sans me mettre en difficulté. » → capacité prudente.
- « J'ai plusieurs projets et je ne sais pas s'ils sont tenables ensemble. » → diagnostic cumulé.
- « Quand je rate un mois, j'abandonne. » → recalcul non punitif, report sans pénalité.
- « Mes revenus changent tous les mois. » → épargne libre.
- « Je n'ai pas confiance dans les apps qui demandent mes comptes. » → rien ne sort du téléphone.
- « Je prête mon téléphone. » → montants masqués par défaut.

### 7.3 Scénarios d'utilisation

Deux exemples déjà utilisés dans les films, et volontairement **non interchangeables** — ils
décrivent des vies différentes, pas la même somme convertie :

- **Rentrée des enfants, 450 000 FCFA pour septembre 2027.** 45 000 FCFA par mois sur dix mois,
  rappel le 5. Mode guidé, rythme stable.
- **Billet pour Libreville, 900 € pour décembre 2027.** 75 € par mois sur douze mois. Un mois à
  40 € au lieu de 75 : le plan se recalcule, l'app ne dit rien.

Autres scénarios cohérents avec le produit : le commerçant à revenus irréguliers en épargne
libre ; le fonds d'urgence construit avant tout autre projet ; les trois projets simultanés dont
le diagnostic dit qu'ils ne tiennent pas ensemble.

### 7.4 Arguments utilisables sans promesse trompeuse

**Utilisables tels quels**, chacun vérifiable dans le produit :

- « MMG n'est pas une banque et ne touche pas à ton argent. »
- « Aucun compte à créer. »
- « Tes données restent sur ton téléphone. »
- « Pas de publicité, pas de revente. »
- « Un rappel par mois, pas un de plus. »
- « Même moins que prévu, c'est déjà bien. »
- « En euro, en FCFA et en dollar. »
- « Gratuit. » *(exact aujourd'hui — mais aucun engagement de gratuité perpétuelle n'a été pris,
  donc ne jamais écrire « gratuit pour toujours ».)*

**À ne jamais écrire** :

- Tout ce qui laisse croire à une connexion bancaire ou mobile money, même par allusion
  (« synchronise », « suit tes comptes », « détecte »).
- Tout conseil ou rendement (« fais fructifier », « le meilleur placement »). Le conseil en
  investissement est encadré, et l'app l'exclut explicitement de ses CGU.
- Toute promesse de résultat (« économise 500 € en trois mois »).
- « Disponible sur le Play Store » — **faux aujourd'hui** (§4.4).
- « Sécurisé » au sens bancaire : il n'y a ni chiffrement de la base locale, ni code d'accès.
- Un chiffre d'utilisateurs : il serait à la fois vrai et dévastateur.

### 7.5 Freins à l'adoption

Par ordre de gravité.

1. **L'installation n'est pas publique.** Il faut écrire un e-mail, attendre une réponse,
   cliquer un lien, puis installer. **C'est le frein numéro un**, il précède tous les autres, et
   aucune créativité publicitaire ne le compense. Toute campagne qui amène du trafic vers une
   impasse gaspille son budget.
2. **Le produit est manuel.** Il faut saisir soi-même. C'est le prix du principe de
   non-détention, et c'est structurel, pas provisoire. La question de conception est désormais :
   qu'est-ce qui rendrait la déclaration assez légère pour qu'on la fasse sans y penser ?
3. **Une app qu'on ouvre une fois par mois est difficile à faire adopter et à mesurer.** Le
   problème n'est déjà plus d'être installé, il est d'être ouvert. Et une app qui réussit à ne
   pas déranger ne produit aucun signal faible permettant de corriger avant trois mois.
4. **Pas de compte, donc pas de récupération.** Changer de téléphone sans avoir exporté sa
   sauvegarde efface tout. C'est le reproche le plus sérieux reçu à ce jour.
5. **Français uniquement.**
6. **Aucune preuve sociale.** Pas d'avis, pas de note, pas de compteur d'installations.
7. **La catégorie est encombrée** par des apps qui, elles, déplacent l'argent (Paykko, GhettoPay)
   et paraissent donc « faire plus » à première vue.

### 7.6 Ce que ce référentiel implique pour l'ordre de diffusion

Une recommandation, à discuter.

**Avant tout cela, un préalable qui n'est pas du marketing.** L'installation médiane ouvre MMG
une fois. Sur 23 créateurs de projet, 7 reviennent après une semaine, 4 après un mois. Amener
plus de monde en haut d'un entonnoir qui fuit à ce point, c'est payer pour grossir une fuite.

Et cela déplace la question produit : **le problème n'est pas le rituel mensuel, c'est les sept
premiers jours**, pendant lesquels MMG ne donne aucune raison de revenir — par construction,
puisqu'elle est faite pour ne pas déranger. C'est le prix de la sobriété, et il est visible
dans les chiffres pour la première fois.

**Deux choses ont bougé le 19 décembre sur ce point précis**, et elles changent ce qu'on pourra
dire dans quelques semaines :

- L'entonnoir de création est instrumenté (§4.5). On saura **où** les gens s'arrêtent, au lieu
  de constater qu'ils s'arrêtent. C'est la différence entre un problème diagnostiquable et un
  problème dont on débat.
- Le coup de pouce d'inactivité est actif par défaut (§2.5). C'est le premier mécanisme de MMG
  qui s'adresse aux sept premiers jours, et il existait déjà — il suffisait de l'allumer.

⚠️ **Ces deux changements ne produiront rien tant que personne ne tourne sur la 2.3.0.** Entre
l'examen Google, le traitement Apple et le délai d'installation des testeurs, compter plusieurs
semaines avant que la donnée ne devienne lisible. **Ne pas construire de plan éditorial sur des
chiffres qu'on n'aura pas avant la fin janvier.**

Ensuite seulement : tant que §4.6 n'est pas résolu, une campagne de notoriété large reste
prématurée — elle enverrait des gens vers une porte fermée. **Le seul objectif qui débloque la
distribution, c'est 12 testeurs inscrits.** Les vidéos les plus utiles sont donc, dans l'ordre :

1. **Installation Android** — déjà produite. Elle sert directement l'objectif des 12 testeurs.
2. **Démonstration du premier projet** — montre ce qu'on obtient après s'être donné la peine.
3. **Utilité** (« moins que prévu », épargne libre) — nourrit la conviction de ceux qui hésitent.
4. **Notoriété large** — à garder pour le jour où l'installation sera publique.

---

## Annexe — ce que ce document ne peut pas affirmer

**Vérifié le 19 décembre 2026.** Google Play Console : testeurs inscrits, audience installée,
pays, état de la piste Production, bandeau du statut professionnel. Base de mesure Supabase
(projet MMG-LAB, vue `events_reels`) : installations, entonnoir d'activation, pays, rétention au
3ᵉ rappel, courbe mois par mois. Voir §4.5, §4.6 et §4.7.

**Pas vérifiable sans une connexion de Patrick** :

- **App Store Connect** a demandé une authentification à l'agent. Les chiffres TestFlight
  globaux (9 invitations, 5 installations, 1 session) datent donc du 2 décembre.
  ✅ **Relevé par Patrick en fin de journée du 19/12** : le build **2.3.0 (8)** est chargé et
  **en attente de vérification** par Apple ; la 2.2.0 (7) reste « en cours de test » avec
  **1 session**. Le groupe externe « publics testers » compte **2 testeurs**.
- ✅ **Le texte « Éléments à tester » a été soumis** le 19/12 avec le build 8, par Patrick.
  Source dans `BETA-RECRUTEMENT.md`.
- ⚠️ **Le 20/12 au soir, App Store Connect a de nouveau demandé une connexion : l'état du build 8 n'a pas pu être relevé.** Dernier état connu (19/12) : en attente de vérification.
- ⚠️ **La revue bêta d'Apple n'est pas finie** (au dernier état connu). Tant qu'elle ne l'est pas, le build 8 n'est
  installable par personne dans le groupe externe. Les groupes internes, eux, ne passent pas par
  cette revue.

Restent également à revérifier :

- **Que la 2.3.0 soit effectivement distribuée** aux testeurs Alpha. Vérifié le 20/12 au soir :
  l'examen est terminé, la version est **prête à être publiée mais pas publiée** (clic de Patrick
  attendu). La liste de diffusion du canal compte 5 adresses ; le nombre de testeurs **inscrits** n'a
  pas été relevé (dernier chiffre connu : 2 sur 12). En examen n'est pas distribuée, et c'est une nuance qui a
  déjà coûté du temps sur ce projet.

- Le ciblage géographique réellement actif sur la piste Alpha (14 pays au 13 août).
- L'état actuel de Paykko et de GhettoPay (relevés de novembre et du 15 décembre).
- La page `mymoneygest.netlify.app`.
- Tout ce qui concerne le statut professionnel, l'entité juridique et la clause d'exclusivité du
  contrat de travail : ce sont des questions ouvertes, pas des faits établis.

---

*Établi le 19 décembre 2026 à partir de la branche `v2`. À réviser dès qu'un des blocages de
§4.6 ou §4.7 bouge.*
