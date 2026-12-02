# MMG / MyMoneyGest — état des lieux et questions ouvertes

**Document de travail, 2 décembre 2026.** Écrit pour être lu par quelqu'un qui ne connaît
pas le projet : il est autonome, et destiné à servir de base à une discussion de stratégie.

Les chiffres d'usage viennent de la base de mesure et des consoles Apple et Google, relevés
le 2 décembre. Ils ne sont pas arrondis en faveur du projet.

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
Première version en juillet 2026, version courante **2.2.0** livrée le 11 novembre 2026.

---

## 2. Ce que l'application fait aujourd'hui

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
- **Coup de pouce à mi-parcours**, désactivé par défaut : un message entre deux rappels, sans
  action demandée.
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

## 3. Ce que l'application ne fait PAS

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

## 4. Où en est le projet, en chiffres

### Distribution

| Canal | État |
|---|---|
| Google Play | Piste **Alpha fermée**. Jamais passé en production. |
| TestFlight (iOS) | Build 2.2.0 actif, expire le 10 février 2027. |
| APK direct | Abandonné comme canal officiel (friction, méfiance), mais quelques personnes en ont encore un. |

### Usage réel

- **Google Play, 1er août → 10 novembre** : l'audience installée est de **1 appareil**, en
  **France**, avec quelques pics à 2 sur une journée. Aucun autre pays. Le Play Store n'a
  donc **jamais distribué l'app hors de France**.
- **TestFlight, build 2.2.0** : 9 invitations, **5 installations**, **1 session**. Aucune
  panne, aucun commentaire.
- **Base de mesure, depuis juillet** : 59 installations réelles tous canaux confondus (après
  exclusion des appareils de test et des sessions de navigateur).
- **Quinze derniers jours** : **4 ouvertures**, par 4 appareils, **aucun versement**. Un seul
  de ces appareils est un **retour** (il avait créé un projet deux semaines plus tôt).
- **Dernier versement enregistré** : 15 novembre, par un utilisateur iPhone au Gabon qui avait
  l'app depuis le 10 août et n'avait jamais versé jusque-là.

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

## 5. Comment le succès est censé se mesurer

Critère posé dès le départ, jamais modifié :

> **Rétention au 3ᵉ rappel mensuel.** Dénominateur : les personnes ayant créé un projet.
> Numérateur : celles encore actives — elles font le geste — au 3ᵉ rappel.
>
> Seuils de décision : **≥ 40 %** bon signal · **20–40 %** zone grise · **< 20 %** négatif.

**Ce chiffre n'existe pas encore.** Il faudrait un cohorte suffisante ayant passé trois
rappels mensuels, c'est-à-dire trois mois d'usage par un groupe de personnes. On n'en est
nulle part près.

Un biais connu et assumé : la quasi-totalité des installations actuelles viennent du réseau
personnel du développeur. Ce qu'on mesurerait aujourd'hui mesurerait la complaisance des
proches, pas l'attrait du produit.

---

## 6. Ce qui est visé à moyen terme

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

---

## 7. Le paysage, et la tension centrale

### Un concurrent observé de près

**Paykko** : application d'épargne et de tontine, ~100 000 installations, présente dans une
dizaine de pays africains, 1 520 avis. Elle fait **l'inverse** de MMG sur le point décisif :
elle détient l'argent et se connecte au mobile money.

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

---

## 8. Les questions ouvertes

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
6. Une app mensuelle peut-elle se mesurer et s'améliorer à un rythme raisonnable, ou faut-il
   accepter des cycles de trois mois ?

**Sur le modèle**
7. Aucune monétisation n'a jamais été définie. Faut-il la poser maintenant, ou cela n'a-t-il
   de sens qu'après une preuve de rétention ?
8. Quelle est la plus petite preuve qui autoriserait à investir sérieusement — et, à
   l'inverse, quel résultat ferait arrêter ?

**Sur la méthode**
9. Cinq mois de développement soigné pour une poignée d'utilisateurs : le produit est-il en
   avance sur sa distribution, et si oui, que faudrait-il arrêter de construire ?
