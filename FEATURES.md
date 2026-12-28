# FEATURES — MMG

Description technique de toutes les fonctionnalités : ce qu'elles font, comment elles
fonctionnent, où elles vivent dans le code. **Mis à jour à chaque fonctionnalité ajoutée ou
modifiée**, pas après coup.

Dernière mise à jour : 2026-08-11 (Claude Code).

> **Distribution (V2)** : Android via le **Google Play Store** (abandon du lien APK direct,
> jugé source de friction/méfiance) ; iOS via **TestFlight**. Procédure et stratégie de
> lancement dans `PLAY-STORE.md` ; build/version dans `GUIDE-MAINTENANCE.md` §4.

---

## 0. Pays et devise (V2)

- **Quoi** : MMG sait afficher et saisir les montants en euro (`EUR`), franc CFA d'Afrique
  centrale (`XAF`), franc CFA d'Afrique de l'Ouest (`XOF`) et dollar américain (`USD`). Le
  store local conserve le pays ISO et la devise choisis ; les données des utilisateurs V1
  restent intactes et l'euro sert de repli avant leur premier choix V2.
- **Affichage** : tous les écrans monétaires, les fenêtres d'action, l'exemple pédagogique et
  les notifications utilisent la devise active. Le rendu français conserve la virgule
  décimale, l'espace fine insécable entre les milliers et l'espace insécable avant le symbole.
  L'euro reste ainsi strictement identique à la V1. Le FCFA ne montre jamais de centimes.
- **Saisie** : les champs affichent le symbole de la devise active et acceptent les montants
  avec ou sans symbole (`€`, `FCFA`, `$`) ainsi que les codes de devise. La précision est
  normalisée selon la devise : deux décimales pour EUR/USD, aucune pour XAF/XOF. Cette
  normalisation est aussi réappliquée à l'enregistrement d'un versement rapide afin qu'un
  montant de plan calculé en interne ne crée jamais de centimes invisibles en FCFA. Pendant la
  frappe, les milliers sont regroupés en direct dans toutes les devises (`2500` → `2 500`,
  `2500,50` → `2 500,50`) sur toutes les surfaces monétaires afin de réduire les erreurs de
  lecture.
- **Pays disponibles (starter)** : Gabon, Cameroun, Congo, Tchad, République centrafricaine,
  Guinée équatoriale, Sénégal, Côte d'Ivoire, Mali, Burkina Faso, Bénin, Togo, Niger, France,
  Belgique et États-Unis. Une locale inconnue retombe sur l'euro.
- **Premier lancement et réglages** : après hydratation du store, l'absence de pays dirige vers
  un écran minimal prérempli avec `expo-localization` (`regionCode`). Seule la proposition
  détectée est affichée au départ : un appui la confirme, tandis que **Changer** déplie la liste
  accessible des autres pays. Le menu **Pays et devise** permet de modifier ensuite ce choix.
  MMG ne convertit jamais silencieusement les montants existants. Si un changement d'unité
  concerne déjà des données, l'écran propose explicitement **Convertir mes montants** ou
  **Garder les mêmes valeurs**, affiche le taux éditable et un aperçu avant validation. Une
  conversion recalcule atomiquement budget, « Mon mois », projets, mensualités fixées,
  versements, soldes confirmés et répartitions, avec l'arrondi de la devise cible ; les rappels
  sont ensuite reprogrammés à partir de ces nouveaux montants. Une mensualité fixée et
  « Mon mois » deviennent des montants ronds en FCFA, vers le haut (20 € donnent 13 500 FCFA), et
  la conversion n'allonge jamais un plan. Le plan qu'un imprévu a changé se convertit aussi, pour que son annulation rende le
  bon montant.
- **Montants proposés ronds en FCFA** (Patrick, 27/12/2026) : personne ne met 13 636 francs de
  côté. Tout ce que l'app propose (mensualités, rappels, échéancier, réajustement, plan après un
  imprévu, parts d'un versement ou d'un imprévu réparti) suit une unité ronde selon la taille : 50 sous 1 000, 100 sous 5 000, 500 sous
  20 000, 1 000 sous 100 000, 5 000 sous 500 000, 10 000 au-delà (`roundSteps`). 150 000 en onze
  mois donnent 14 000 trois fois puis 13 500, et le dernier versement est ce qui reste vraiment.
  Une somme **saisie** (versement, solde, objectif) n'est jamais arrondie : un solde de mobile
  money tombe où il veut. L'euro et le dollar gardent leurs centimes.
- **Taux proposé et mode hors ligne** : EUR/XAF/XOF utilisent localement la parité fixe
  `1 EUR = 655,957 FCFA` (XAF et XOF restent distingués). Quand USD intervient, MMG demande
  uniquement le taux EUR/USD de la Banque centrale européenne via l'API sans clé Frankfurter,
  puis compose la paire voulue. Aucun montant personnel n'est envoyé. Si la requête échoue,
  la saisie manuelle du taux reste disponible.
- **Où** : `src/lib/currency.ts`, `src/lib/currency-conversion.ts`, `src/lib/format.ts`,
  `src/lib/use-money.ts`, `src/lib/exchange-rate.ts`, `src/lib/store.ts`,
  `src/app/onboarding/country.tsx`,
  `src/lib/actions.ts` (`changeLocale`) et l'ensemble des surfaces monétaires sous `src/app` /
  `src/components`.

---

## 1. Aiguillage d'ouverture

- **Quoi** : à l'ouverture, l'app répond à « qu'est-ce qui a besoin de moi maintenant ? » —
  elle ouvre le projet ayant un versement dû ou en retard (échéance la plus urgente d'abord) ;
  sinon le dernier projet consulté ; sinon le premier projet ; sinon l'accueil.
- **Comment** : après hydratation, l'absence de pays ouvre d'abord le choix V2. Sinon,
  `hasPendingAction()` (échéance passée + reste à financer > 0), tri par `nextReminderAt`
  croissant, puis `<Redirect>` expo-router.
- **Où** : `src/app/index.tsx`, `src/lib/plan.ts` (`hasPendingAction`).

## 2. Accueil « Avant le projet »

- **Quoi** : premier lancement volontairement minimal — grand M terracotta, promesse
  « Un projet, un geste par mois. », CTA principal adaptatif, lien exemple et courte
  réassurance. L'espace autour de la marque est intentionnel et l'écran ne comporte plus la
  checklist pédagogique ni un header de type site. **Commencer** ouvre le choix entre plan
  guidé et épargne libre avant de demander un budget.
- **Comment** : le **plan guidé** passe par le budget et calcule des mensualités. L'**épargne
  libre** va directement au projet : aucun budget imposé, mais le rappel mensuel est conservé.
  Un même utilisateur peut choisir un mode différent pour chacun de ses projets.
- **Où** : `src/app/home.tsx`, `src/app/onboarding/mode.tsx`.

## 3. Budget et capacité d'épargne

- **Quoi** : 3 saisies globales (revenus nets, charges fixes, dépenses variables) → capacité
  prudente mensuelle affichée dans la devise active. Les revenus représentent le total mensuel que l'utilisateur
  considère comme disponible, pas les entrées d'un compte bancaire particulier.
- **Comment** : reste à vivre = revenus − charges − variables ; capacité prudente =
  reste à vivre × (1 − marge de sécurité 20 %) (`SAFETY_MARGIN`). À l'écran, elle s'appelle
  « Sans te serrer » et ne descend jamais sous zéro. Après une modification du
  budget, MMG compare cette capacité à la somme des efforts de tous les plans actifs. Un nouvel
  échéancier global est proposé, jamais appliqué sans accord. Si le reste à vivre est nul ou
  insuffisant, l'impossibilité est signalée et aucun plan irréaliste n'est appliqué.
- **Aide facultative** : sous les dépenses variables, **M'aider à estimer mes dépenses** ouvre
  une fenêtre MMG avec cinq moyennes mensuelles (alimentation, transport, santé, loisirs et
  autres). Le total est affiché en direct dans la devise active puis recopié dans le budget
  uniquement si l'utilisateur le valide. Le détail n'est ni persisté ni transmis ; l'aide
  rappelle de ne pas recompter les charges fixes.
- **Refus non oublié** : si l'utilisateur conserve ses anciens plans, MMG mémorise ce choix et
  attend 14 jours. Une bannière non bloquante (« On refait le point ? ») propose alors **Revoir**
  ou **Dans 14 jours**. Quand le rythme tenait déjà, garder ses plans ne programme aucune relance,
  et une relance devenue sans objet ne s'affiche pas (`rhythmHolds`).
  Aucune notification système n'est envoyée. Appliquer le réajustement efface la relance.
- **Parcours visible** : Budget est un écran autonome, sans numérotation d'étape. Il précède la
  première création d'un **plan guidé**, mais il est entièrement ignoré par le mode libre. Son
  accès depuis le menu revient à l'écran précédent après enregistrement et ne relance jamais
  la création d'un projet. Il accueille la
  checklist expliquant le reste à vivre, la marge de sécurité de 20 % et l'effort cumulé des
  projets.
- **Récap à la création** : lorsqu'un budget existe déjà, l'étape Projet affiche sans étape
  supplémentaire les revenus, charges fixes, dépenses et l'effort cumulé des projets actifs
  calculé sur leur mois le plus exigeant. Il en déduit le **reste réellement disponible** et la
  capacité prudente encore disponible pour un nouveau plan ; un résultat négatif est signalé
  en terracotta et n'est pas artificiellement borné à zéro. Le lien **Ajuster** ouvre l'écran
  Budget puis revient au projet en conservant le formulaire.
- **Où** : `src/app/onboarding/budget.tsx`, `src/components/expense-estimate-modal.tsx`,
  `src/lib/plan.ts` (`resteAVivre`, `prudentCapacity`).

## 4. Création et ajustement d'un plan

- **Choix du cadre** : avant chaque nouveau projet, MMG propose **Plan guidé** pour les revenus
  réguliers ou **Épargne libre** pour les revenus irréguliers. Un champ `savingsMode` est
  persisté sur le projet ; son absence sur une donnée plus ancienne signifie `guided`.
- **Plan guidé** : parcours de création en deux écrans compacts : étape 1/2 **Projet** avec les neuf
  catégories (Fonds d'urgence, Voiture, Déménagement, Vacances, Immobilier, Mariage,
  Anniversaire, Rentrée des enfants, Autre), nom, montant cible,
  déjà disponible et date cible ; puis étape 2/2 **Rythme** avec le jour de rappel (1-28) et le
  choix entre trois rythmes : **stable** (même montant), **progressif** (effort croissant)
  et **régressif** (effort décroissant). Chaque carte affiche la moyenne et le mois-pic.
  L'aperçu sombre indique le rythme et, si le montant varie, la première et la dernière
  échéance. Le diagnostic de compatibilité est calculé sur le mois le plus élevé, pas sur la
  moyenne, et additionne l'effort des autres projets actifs. Un nouveau plan ne peut donc pas
  consommer à lui seul une capacité déjà utilisée ailleurs.
- **Épargne libre** : l'étape Projet conserve le nom, la cible, le déjà disponible et la date
  cible. L'étape 2 devient **Rappel** : l'utilisateur choisit uniquement son jour mensuel.
  Aucun montant n'est conseillé, aucun budget n'est demandé et le projet ne consomme aucune
  capacité dans les propositions de réajustement. L'objectif, la progression, l'historique,
  le solde réel et le rituel mensuel restent identiques.
- **Démarrage différé** : à la création, **Dès maintenant** reste le choix par défaut. L'option
  **Plus tard** demande une date future antérieure à la cible. Le plan calcule sa première
  échéance à partir de cette date ; la cible doit laisser la place à ce premier rappel et
  aucune notification n'est programmée avant. En attendant,
  l'écran projet affiche un état planifié sans bouton de versement ou de report. Le premier
  rappel mensuel conserve le jour choisi par l'utilisateur. Les projets plus anciens sans
  `startDate` restent actifs immédiatement.
- **Ajustement dédié** : « Ajuster le plan » ouvre un seul écran, séparé du parcours de
  création. La catégorie reste inchangée ; l'utilisateur peut modifier le nom, le montant
  cible, la date cible, le jour de rappel et le rythme. Un tableau **Avant → après** recalcule
  immédiatement le versement conseillé et le mois le plus élevé. Pour un projet libre, il
  montre seulement la cible, la date et le jour de rappel, sans recréer de mensualité. La
  nouvelle cible ne peut pas
  être inférieure au montant déjà mis de côté. Toute sauvegarde reprogramme les rappels, y
  compris quand seul le nom change : les notifications déjà posées portent alors le nouveau.
- **Suggestions** : sélectionner une catégorie préremplit le nom correspondant. Changer de
  catégorie actualise un nom suggéré, sans écraser un nom personnalisé ; « Autre » vide le
  champ et affiche « Choisis un nom pour ton projet » pour guider la saisie libre. Un nom tapé
  sans choisir de catégorie donne « Autre », jamais « Fonds d'urgence ».
- **Saisie** : la date cible est une seule ligne `JJ / MM / AAAA` dont les séparateurs restent
  toujours visibles. Chaque bloc utilise le clavier numérique et passe automatiquement au
  suivant. L'écran reste défilable et remonte son contenu lorsque le clavier est affiché.
- **Comment** : les rythmes progressif et régressif utilisent des poids linéaires bornés de
  0,7 à 1,3, dont la moyenne vaut 1. La répartition interne conserve le total exact ; la saisie
  et l'affichage respectent la précision de la devise (aucun centime en FCFA).
  `createGoal()` orchestre : store + première demande de permission notifications (uniquement
  ici, jamais à l'ouverture) + programmation du rappel + événement `goal_created`.
- **Retour d'action** : la création et l'ajustement affichent après 40 ms une fenêtre de
  traitement qui précise ce que MMG calcule. Elle reste perceptible pendant au moins 1,2 seconde
  au total ; si l'opération technique a déjà duré davantage, aucun délai ne s'ajoute. L'écran
  projet affiche ensuite une confirmation animée et temporaire (« Ton projet est prêt » ou
  « Plan mis à jour »).
- **Où** : `src/app/onboarding/mode.tsx`, `src/app/onboarding/new-goal.tsx`, `src/app/adjust-goal.tsx`,
  `src/lib/actions.ts` (`createGoal`, `changeReminderDay`),
  `src/components/plan-summary.tsx`.
- **Le type suit le nom** (Patrick, 28/12/2026) : choisir « Voiture » dans la liste remplit le nom. Effacer
  ce nom pour écrire autre chose annule le type, et l'icône devient 🎯 ; le préciser (« Voiture de maman »)
  le garde. L'icône est affichée à côté du nom : avant, un type choisi par erreur ne se voyait qu'une fois
  le projet créé. Ouvrir la liste après avoir écrit son propre nom ne l'efface plus.
  **Où** : `src/lib/project-type.ts`, `src/app/onboarding/new-goal.tsx`.

## 5. Écran projet (cœur de l'app)

- **Quoi** : header contextuel compact, progression centrée sur le montant déjà mis et le reste,
  puis barre avec une étiquette de pourcentage placée sous le remplissage. Son repère reste
  contenu dans la carte aux extrêmes 0 % et 100 %. Seule la date cible reste centrée sous la
  barre ; l'ancien statut de confirmation du solde global a été retiré car il n'offrait aucune
  action à cet endroit. Sous le montant, le repère facultatif **Où ?** permet d'indiquer librement
  le compte ou le moyen utilisé (compte épargne, mobile money, espèces…). Il se modifie dans une
  petite fenêtre à un seul champ et n'ajoute aucune étape à la création. La saisie libre évite
  d'imposer une liste incomplète ou propre à un pays. Les 3 onglets restent fixés en bas de l'écran :
  - **Aujourd'hui** : « Action du mois » (montant conseillé + date de rappel), boutons
    **Versement fait (montant dans la devise active)** (1 tap), puis trois petits boutons côte à
    côte, icône à gauche du mot, **Autre montant**, **Reporter**, **Imprévu** (`action-tiles.tsx`,
    aux couleurs de l'app, les mêmes pour les trois ; l'un sous l'autre en très gros texte ; deux seulement en épargne libre), puis
    **Mettre à jour le solde réel** accompagné d'un bouton d'information. Celui-ci explique
    dans une petite fenêtre MMG qu'il s'agit de ce qu'on a réellement de côté pour ce projet,
    déclaré sans connexion bancaire. Les deux prochaines échéances sont reprises
    sous l'action mensuelle afin d'éviter une zone vide et de donner le prochain repère sans
    quitter l'onglet.
    Le **Jour de rappel** ouvre une petite fenêtre dédiée avec un seul champ « Jour du mois
    (1 à 28) » et les boutons Annuler / Valider. L'édition complète du plan ne s'ouvre plus.
  - **Échéancier** : occurrences mensuelles futures jusqu'à la cible avec montants reflétant
    le rythme stable, progressif ou régressif choisi.
  - **Historique** : versements datés ; les retraits saisis dans les anciennes versions restent
    visibles pour préserver les données existantes.
  Bannière si permission de notification manquante (fidèle à l'ancienne app).
- **Variante libre** : le header indique **Épargne libre**, la carte principale affiche
  **Aucun montant imposé** et le CTA **J'ai mis de côté** ouvre la saisie du montant réel.
  Les échéances restent visibles avec **Montant libre** au lieu d'un faux montant nul.
- **Couleur encourageante** : la barre, sa flèche et « X % atteint » évoluent ensemble et sans
  palier brutal selon la progression : argile sombre au démarrage, terracotta MMG, ocre à un
  stade avancé puis vert profond à 100 %. Le début n'utilise jamais un rouge d'alerte. Le
  pourcentage écrit reste présent pour que la couleur ne soit pas l'unique information.
- **Comment** : le reste à financer est redistribué sur les échéances selon le rythme choisi,
  puis recalculé après chaque geste : les écarts sont absorbés sans pénalité. Les projets créés
  avant l'ajout de ce réglage restent automatiquement en rythme stable (`rhythm ?? 'stable'`).
  En mode libre, les dates de rappel sont conservées mais `upcomingSchedule()` produit des
  montants nuls uniquement comme valeur technique ; l'interface ne les affiche jamais et le
  projet est exclu de `buildGlobalRebalanceProposal()`.
  Le rattachement aux cycles suit les règles détaillées en section 8 : une dette est soldée en
  priorité, tandis qu'un surplus ne supprime pas le rappel mensuel.
- **Où** : `src/app/goal/[id].tsx`, `src/lib/plan.ts` (`suggestedAmount`, `upcomingSchedule`,
  `savedTotal`…), `src/lib/actions.ts` (`confirmContribution`, `confirmGoalBalance`).
- **Les confirmations flottent en bas, au-dessus des onglets** (Patrick, 28/12/2026) : jour du rappel, petits
  points, solde réel, « Où ? ». Posées en haut de la page, elles échappaient à qui venait de toucher un
  bouton du bas. Quatre secondes, ou un toucher pour les ranger. **Où** : `Screen` (`notice`),
  `src/components/feedback-banner.tsx` (`floating`).
- **L'anneau grandit avec l'écriture du téléphone** (jusqu'à une fois et demie) : à taille fixe, le montant
  se coupait en très gros texte.
- **Étiquette sur « Où ? »** (Patrick, 28/12/2026) : « Banque, espèces, mobile money : note où est ton
  argent. » Montrée une fois, seulement si l'endroit n'est pas encore noté ; toucher le bouton ouvre
  directement la fenêtre. **Où** : `src/lib/tips.ts`, `src/components/screen-tips.tsx`.
- **L'anneau avance devant la personne** (Patrick, 28/12/2026 : « sinon c'est comme si tu n'avais rien
  fait ») : après un versement, « Continuer » ramène en haut de la fiche. L'anneau y montre encore son
  niveau d'avant, puis monte jusqu'au nouveau : la part ajoutée se dessine en vert un instant, avec
  « + 100 € » écrit au centre. Avant, il
  avançait pendant que « C'est noté » le recouvrait. À l'ouverture, les anneaux partent
  de zéro et s'arrêtent où la personne en est ; pareil au premier retour du jour quand l'app était restée
  en mémoire.
  L'enregistrement et « C'est noté » partagent une même fenêtre, qui arrive et repart en fondu : avant,
  la fiche blanche réapparaissait un instant entre les deux. Même règle pour les deux questions posées
  quand un versement vient d'être noté (`question-modal.tsx`).
  **Où** : `src/lib/ring-move.ts`, `src/components/ring-progress.ts`, `src/app/goal/[id].tsx`,
  `src/app/projects.tsx`.

## 6. Confirmation de versement (« moment marquant »)

- **Quoi** : écran sombre plein écran après tout versement — check terracotta, montant,
  message qui suit ce qui vient d'être noté (moins que prévu, la somme prévue, plus, ou un extra ;
  `depositVerdict`, « Même moins que prévu, c'est déjà bien » ne s'affiche donc plus à qui a tout
  mis), heure et batterie en clair, prochain rappel + montant,
  variante « objectif atteint 🎉 ».
- **Animation** : la confirmation se révèle en une séquence courte — coche, montant et message,
  cycle concerné, prochain rappel, puis bouton. Lorsque la cible est financée, une capsule
  « Objectif atteint » et un message dédié marquent l'événement sans confettis ni animation
  permanente. L'anneau avance ensuite sur la fiche, en 1,1 seconde, et effectue une célébration
  sobre de 0 à 100 lorsque l'objectif est atteint (1,4 seconde). Les mouvements respectent le
  réglage système de réduction des animations ; les fondus restent.
- **Traitements et succès** : l'enregistrement d'un versement se passe sur cet écran sombre, dans
  la même fenêtre que le résultat. Les opérations plus courtes (report, jour de rappel, solde
  réel et rééquilibrage) conservent le bouton visible avec spinner et libellé explicite, puis
  affichent une bannière de succès animée pendant 4,2 secondes sur l'écran projet. Leur
  chargement reste visible au moins 900 ms. Les boutons sont désactivés durant l'attente afin
  d'empêcher les doubles actions.
- **Rattachement visible** : lorsqu'un versement solde une dette, l'écran indique le cycle
  concerné (« Ce versement compte pour juillet. »).
- **Où** : `src/components/confirmation-overlay.tsx`,
  `src/components/action-loading-overlay.tsx`, `src/components/feedback-banner.tsx` et
  `src/components/ui.tsx` (le fond sombre est réservé à ces moments, cf. direction visuelle).

## 7. Report de rappel

- **Quoi** : modal « Quand te le rappeler ? » — Demain / Dans 3 jours / Dans 7 jours (dates
  affichées) ou date précise JJ/MM/AAAA. Message d'erreur si permission de notification
  manquante (« Report impossible pour le moment… »).
- **Confirmation** (Patrick, 28/12/2026) : la même fenêtre passe en fondu à « C'est noté », avec la
  nouvelle date, l'heure, et le rappel suivant qui ne bouge pas. Avant, le message s'affichait en haut de
  la fiche, hors de la vue. Le raccourci touché (« + 3 jours ») reste marqué.
- **Saisie** : la fenêtre compacte affiche une seule ligne `JJ / MM / AAAA` dont les deux
  séparateurs restent visibles avant et pendant la saisie. Elle reste défilable au-dessus du
  clavier et peut être fermée par son bouton Annuler,
  le bouton retour Android ou un appui sur l'arrière-plan.
- **Actions** : les boutons sont compacts et forcés sur une ligne ; **Valider la date** dispose
  d'une part plus large que **Annuler** pour éviter toute coupure sur les petits écrans Android.
- **Limite avant l'ancre** : tant que le jour du rappel n'est pas arrivé, le report ne peut pas
  le dépasser (rappel le 28 juillet → le 29 juillet est refusé avant le 28).
- **Limite à partir de l'ancre** : le jour du rappel arrivé, le report peut aller jusqu'à la
  veille de l'ancre suivante (le 28 juillet → jusqu'au 27 août inclus). La fenêtre affiche la
  limite active, masque les raccourcis hors limite et la logique métier refuse tout dépassement.
- **Ancre immuable** : le report crée un unique rappel ponctuel pour le cycle ciblé ; il ne
  change jamais le jour mensuel. L'ancre suivante reste donc programmée et ouvre son propre
  cycle, sans fusion ni mois sauté.
- **Proximité informative** : si la date choisie se situe à trois jours ou moins de l'ancre
  suivante, une simple ligne rappelle sa date. Il n'existe aucune question « garder/ignorer »
  et aucune règle de proximité ne supprime un rappel.
- **Extinction par cycle** : dès qu'un cycle est soldé, ses notifications programmées sont
  annulées silencieusement. Une autre ancre ne disparaît que si son propre cycle est soldé.
- **Comment** : `postponeReminder()` revérifie la permission, rattache le report au cycle le
  plus ancien en attente, reprogramme les cycles et trace `reminder_postponed`.
- **Où** : `src/components/report-modal.tsx`, `src/lib/plan.ts`
  (`postponeDateLimit`, `postponeIsNearNextAnchor`, `cyclesAfterPostpone`),
  `src/lib/actions.ts`, `src/lib/notifications.ts`.

## 8. Versements, solde réel et réconciliation

- **Montant différent** : la saisie libre suit le même parcours que le 1 tap (dette, extra ou
  choix du mois). Les fenêtres sont compactes, défilables et protégées contre le clavier.
- **Cycles et dettes** : chaque ancre correspond à un cycle. Un versement solde toujours le
  cycle non soldé le plus ancien ; dans ce cas, le rattachement est automatique et visible.
  Le montant peut être inférieur au conseil : le cycle est tout de même soldé.
- **Sans dette** : le versement est un surplus par défaut. Il augmente la progression et
  recalcule le plan, sans solder le cycle courant ou un cycle futur. Avant l'ancre, un choix
  radio permet explicitement de conserver ce défaut ou de compter le geste comme versement du
  mois ; seule cette seconde option solde le cycle en avance.
- **Versements rapprochés** : avant un nouveau versement, MMG recherche ceux des trois derniers
  jours. S'il en trouve, une confirmation affiche chaque montant et chaque date ; l'utilisateur
  peut annuler ou confirmer explicitement le nouveau versement. Cette vérification précède le
  choix surplus/mois lorsque les deux sont nécessaires.
- **Solde réel d'un projet** (Patrick, 28/12/2026 : « ça concerne que ce projet-là ») : sur la page d'un
  projet, le bouton dédié demande combien la personne a réellement de côté **pour ce projet**, nommé dans
  la question dès qu'il y en a plusieurs. Le cercle affiche exactement le montant écrit, et les autres
  projets ne bougent pas. Cette confirmation remplace le suivi manuel de chaque retrait. Elle devient
  aussi proposée après 90 jours sans vérification de ce projet.
- **L'objectif ne change jamais avec le solde** (Patrick, 28/12/2026) : un nouveau solde remplace ce que
  MMG comptait, pas ce que la personne avait prévu. Au-delà de l'objectif, tout reste compté : la fiche
  affiche « En plus » et « Tu avais prévu 2 000 €, tu as 5 000 €. Ton objectif ne change pas. » L'objectif se
  change seulement dans « Ajuster le plan ». Le mot d'après donne le nouveau rythme par mois.
- **Une nouvelle base** : le solde confirmé remplace ce que MMG comptait pour ce projet, l'ancien historique
  n'est pas recompté. Il n'y a plus de total partagé entre les projets : les soldes enregistrés ainsi avant
  le 28/12/2026 restent lisibles dans l'historique.
- **« On vérifie ensemble ? »** : la fenêtre du solde ne demande quelque chose que dans deux cas. Un écart
  d'au moins 3 fois (ou un solde à zéro), qui ressemble à une faute de frappe : « Corriger » ou « Oui, c'est
  bien ça ». Ou de l'argent au-dessus d'un objectif alors qu'un autre projet n'est pas rempli : le laisser
  là, ou le mettre sur les autres selon ce qu'il leur manque. Rien n'est coché d'avance.
- **Le solde réel dans l'historique** : une ligne « Solde réel », le nouveau montant et « Avant : 430 € »,
  sans signe ni couleur de versement, avec « Annuler ce solde ». Le projet retrouve son montant d'avant, ce qui a été noté depuis reste compté, et un
  échéancier changé par « Appliquer » revient aussi s'il n'a pas été réglé à la main entre-temps. Le
  dernier solde de chaque projet s'annule, sauf si un projet qui en a reçu une part a été supprimé (`src/lib/balance.ts`).
- **Retour après un imprévu** (Patrick, 28/12/2026) : une petite fenêtre « C'est noté » dit que ça
  arrive et comment le projet continue (montant par mois, mois d'arrivée). Une seule fois, et jamais
  pour un imprévu annulé entre-temps. Une fois lue, la page est sur l'anneau, qui recule avec « − 50 € »
  comme il avance après un versement ; sans rouge, le but n'est pas de culpabiliser.
- **Note d'un imprévu** (Patrick, 28/12/2026) : sous le montant, « C'était pour quoi ? », facultatif,
  60 caractères. Elle se lit sous « Imprévu » dans les dernières opérations, l'historique complet et
  l'historique du projet ; en touchant l'imprévu dans l'historique complet, elle s'ajoute, se change ou
  se retire, y compris sur les anciens. Elle reste sur le téléphone et dans la sauvegarde : jamais dans
  la mesure ni les notifications, et retirée d'une note de panne (`src/lib/gesture-note.ts`,
  `src/components/note-modal.tsx`). Pas de note sur un versement : la raison, c'est le projet.
- **Réajustement volontaire** : après un nouveau solde, MMG recalcule les restes à financer et
  propose des dates cibles compatibles avec la capacité globale. L'utilisateur choisit
  explicitement **Garder mes plans** ou **Appliquer**. La fenêtre « On ajuste ton rythme ? » parle
  sans vocabulaire de banque : ce qu'il faudrait par mois pour garder la date, ce qui serait plus
  confortable d'après le budget, et la date qui va avec. Un seul projet tient dans la phrase,
  plusieurs ont une ligne chacun. Si le budget permet d'aller plus vite, elle le dit sans y
  pousser ; si rien n'est à changer ou si aucune date ne tient, il ne reste que **Garder mes
  plans** (`src/lib/rebalance-text.ts`, `npm run test:rebalance-text`).
- **Où** : `src/components/amount-modal.tsx`, `src/components/balance-modal.tsx`,
  `src/components/rebalance-modal.tsx`, `src/components/recent-contribution-sheet.tsx`,
  `src/components/contribution-choice-sheet.tsx`, `src/lib/plan.ts` (`recentDeposits`,
  `contributionPlan`, `settleReminderCycle`,
  `buildGlobalRebalanceProposal`), `src/lib/balance.ts`, `src/lib/actions.ts`.

## 9. Notifications locales + deep link (boucle de rétention)

- **Quoi** : des rappels locaux datés et rattachés à leurs cycles (report ponctuel et ancres
  mensuelles distinctes), à 9h, avec le montant de
  la prochaine échéance calculé selon le rythme choisi (« Mets X de côté pour “Nom”. Même
  moins, c'est déjà bien. »). Le tap ouvre l'app directement sur le bon projet. La notification
  propose aussi trois actions : **Fait**, **Modifier**, **Reporter**.
- **Projet planifié** : pour un démarrage différé, le premier cycle est créé à la première
  ancre mensuelle située à partir de la date choisie. Aucun rappel régulier ne peut donc partir
  avant l'activation, y compris après un changement du jour mensuel.
- **Actions** : Fait exécute la même confirmation en un tap et affiche l'écran de confirmation ;
  Modifier ouvre la saisie d'un autre montant ; Reporter ouvre les choix de date. Dans les trois
  cas, l'onglet Aujourd'hui du projet porté par `data.goalId` est ouvert. Pour l'épargne libre,
  **Fait** ouvre la saisie du montant réel, puisque aucune mensualité n'existe à confirmer.
- **Mode libre** : le rappel ne contient aucun faux montant nul. Il invite à saisir ce qui
  convient aujourd'hui ; les surplus déjà enregistrés peuvent être rappelés sans culpabiliser.
- **Six rappels d'avance, renouvelés à chaque ouverture** (Patrick, 28/12/2026) : chaque projet a
  ses propres rappels, posés six mois à l'avance (trois avant). À chaque passage au premier plan,
  `renewReminders` compare avec ce que le téléphone a vraiment en attente et complète les projets
  auxquels il en manque. Avant, rien ne les renouvelait sans un geste sur le plan : après trois
  mois sans rien noter, plus aucun rappel. Couvre aussi les notifications refusées puis autorisées,
  et le retour après une longue absence (les mois passés étaient comptés comme « d'avance »).
  iOS ne garde que 64 notifications par app : au-delà de neuf projets, les rappels se partagent
  (`remindersAhead`). Toute écriture passe par `src/lib/reminder-sync.ts`, un projet à la fois, et
  recommence si le projet a changé entre-temps : un « Fait » touché dans la notification ne peut
  pas être effacé par le renouvellement.
- **La cloche** (Patrick, 28/12/2026) : à gauche du M, sur « Mes projets » et sur la fiche d'un projet
  unique. Elle compte ce qui a été **manqué** (ni noté, ni ouvert depuis le téléphone, ni vu) et
  ouvre `/notifications` : les rappels et petits points des 60 derniers jours. Les rappels se lisent
  dans les cycles du projet, donc sans pouvoir contredire la fiche ; les petits points gardent le
  texte envoyé (`pastNudges`, sur le téléphone seulement, absent des sauvegardes). Aucun montant :
  deux rappels manqués ne font pas une dette. L'écran dit aussi quand les notifications sont coupées,
  avec le bouton pour les activer. Rien n'est ajouté à la mesure.
  **Où** : `src/lib/notices.ts`, `src/components/notice-bell.tsx`, `src/app/notifications.tsx`.
- **Test caché retiré (28/12/2026)** : l'appui long sur le **M** ne programme plus de rappel test,
  dans aucune version. Le M ouvre le menu ou reste un élément de marque.
- **Message contextuel** : les surplus du cycle sont additionnés dans le rappel d'ancre
  (« Tu as déjà mis X € ce mois-ci… »). Chaque nouveau surplus reprogramme les rappels afin que
  le message et le montant conseillé restent à jour.
- **Petits points entre deux rappels** (décision de Patrick du 25/12/2026, remplace le « coup de
  pouce ») : un message court qui propose **une petite chose à faire en une minute**.
  - **Rythme** : tous les trois jours pendant les deux premières semaines d'un projet, puis une fois
    par semaine. La personne choisit sur la fiche d'un projet, **pour toute l'app** (`nudgeRhythm` du
    store) : chaque semaine (défaut), tous les trois jours, ou rappel du mois seulement.
  - **Jamais à quelqu'un qui vient de venir** : tout se compte à partir de la dernière ouverture, et
    chaque ouverture reprogramme tout. Le rappel du mois compte aussi comme un rendez-vous, même
    celui d'un autre projet : rien la veille ni le jour même, et le décompte repart de lui.
  - **Silence après huit messages sans visite** (environ 40 jours). Le rappel du mois, lui, continue.
    Trop insister, c'est risquer que la personne coupe tout, rappel compris.
  - **Aucun message** pour un projet atteint, pas encore démarré, ou dont les messages ont été éteints
    à la main. Plusieurs projets : un seul message à la fois, à tour de rôle.
  - ⚠️ **Ne jamais lire `goal.midCycleNudgeEnabled` directement** : passer par `nudgeEnabled()`
    (`plan.ts`), seul endroit qui sache que `undefined` vaut OUI. Deux tests l'interdisent. Un refus
    posé avant le 25/12 reste valable, et la fiche affiche alors « Rappel du mois seulement ».
  - **La petite chose** (`nudgeSteps`) dépend de ce qui manque : première petite somme, endroit où
    l'argent est gardé, budget (mode guidé seulement), petite somme, ou « regarde où tu en es ». Une
    chose faite n'est jamais redemandée : noter l'endroit ou le budget reprogramme aussitôt.
  - **Grandes dates** (`SEASONS`, demande de Patrick du 25/12) : un mot aux fêtes (25 au 28 décembre),
    au Nouvel An (1er au 5 janvier) et à la rentrée (1er au 7 septembre). Le téléphone le programme
    seul, sans serveur. Il **prend la place** d'un petit point, avec les mêmes règles : au moins trois
    jours après une visite ou un rappel, rien pour « Rappel du mois seulement », et il compte dans les
    huit. D'où une période et non un jour : un rappel fixé au 25 ou au 1er passe d'abord. Un mot reçu
    ne revient pas (`lastSeason`). « Fêtes » et pas « Noël », que tout le monde ne fête pas. La carte
    des fêtes et celle de la rentrée ouvrent un projet déjà amorcé (nom, date, exemple de 150 €).
  - **La carte « Petit point »** (`nudge-card.tsx`) : le dernier message arrivé attend un jour en haut
    de la fiche, que la personne ait touché la notification ou ouvert l'app elle-même.
  - **Textes** (`src/lib/nudge-copy.ts`) : aucun montant, aucun pointage du restant, on ne réclame
    pas (ni « verse », ni « ajoute », ni « mets »), aucun reproche d'être absent, nom du projet
    toujours présent. Le texte avance d'un cran quand une même étape revient, au lieu d'être tiré au
    sort : tiré au sort, il se répétait trois fois de suite dans le premier essai.
  - **Visible** : bandeau et son habituels sur iOS (Patrick, 28/12/2026 ; « passif », le message
    n'apparaissait que dans le centre de notifications). Importance basse sur Android, à revoir sur un
    vrai téléphone. Aucun bouton.
  - **Planification** (`src/lib/nudge-planner.ts`) : module PUR, tout s'y teste. `scheduleNudges()`
    annule d'après la liste du **téléphone** et non du store, et passe un appel après l'autre : sinon
    des messages en double pourraient partir sans que personne ne sache les annuler.
  - **Mesure (`nudge_shown`)** : tracé avec son déclencheur (`first_weeks`, `weekly`, `three_days`, `season`),
    **jamais compté comme rétention** (cf. `retention-queries.sql`).
- **Petites sommes** (`small-amounts.tsx`, 25/12/2026, revues le 28/12/2026) : trois pastilles sur la
  fiche, à la mesure de ce qui est prévu par mois. Des échelons fixes (`smallAmountTiers`) : pour
  66,59 €, 10, 20 et 30 € ; pour 600 €, 100, 200 et 300 € ; pour 40 000 FCFA, 5 000, 10 000 et 15 000.
  En épargne libre, la moyenne mise par mois sert de repère ; sans aucun versement, 2, 5 et 10 €
  (500, 1 000 et 2 000 FCFA). Un toucher ne note rien : il ouvre la fenêtre du montant déjà remplie,
  puis le parcours est celui d'« Autre montant », jusqu'à « C'est noté ». Une petite somme ne solde
  jamais un mois en attente. Une pastille qui finirait le projet n'est pas proposée.
- **Ouverture normale de l'app** : si un rappel est encore dans le tiroir Android, MMG le retire
  puis affiche une fenêtre compacte au-dessus de l'écran courant avec **Fait**, **Modifier**,
  **Reporter** et **Fermer pour le moment**. Plusieurs rappels sont mis en file sans doublon.
  Un rappel reçu pendant que l'app est déjà ouverte utilise la même fenêtre.
- **Extinction fiable** : les identifiants natifs sont stockés par cycle. Un versement qui solde
  un cycle annule son ancre ou son report, sans toucher aux notifications des autres cycles ;
  une réponse native déjà associée à un cycle soldé est ignorée lors du routage.
- **Nettoyage système** : un tap simple ou une action effectuée directement depuis la
  notification retire explicitement celle-ci du tiroir avant le routage vers le projet. Un
  versement retire également le rappel déjà affiché du cycle qu'il vient de solder, sans
  retirer celui d'un autre cycle.
- **Comment** : `scheduleGoalReminders()` (triggers DATE, channel Android `reminders`) et
  `scheduleTestReminder()` (trigger TIME_INTERVAL, channel `reminder_tests_v2`) utilisent la
  catégorie `mmg_reminder_actions`. `addReminderOpenListener()` déduplique les réponses,
  retire la notification, efface la dernière réponse native après traitement et route vers
  `/goal/[id]` à chaud comme à froid. `takePresentedReminders()` inspecte les notifications
  présentes à l'ouverture. L'écran projet attend l'hydratation du store avant de décider qu'un
  projet manque. Les ouvertures et gestes issus du test ne sont pas envoyés à Supabase.
  Aucun son personnalisé n'est déclaré : cela évite qu'Android interprète `default` comme un
  fichier absent du binaire.
  ⚠️ expo-notifications est chargé **paresseusement** : indisponible sur web et Expo Go
  Android (crash à l'import sinon) — support complet sur iOS Expo Go et dev builds.
- **Où** : `src/lib/notifications.ts` (unique point d'accès au module), `src/lib/nudge-copy.ts`
  (textes des petits points), `src/lib/nudge-planner.ts` (décision pure : rythme, espacement, cas
  « ne rien envoyer »), `src/components/nudge-card.tsx`, `src/components/nudge-rhythm-modal.tsx`,
  `src/components/small-amounts.tsx`, `src/app/_layout.tsx`, `src/lib/notification-model.ts`,
  `src/components/pending-reminder-modal.tsx`, `src/components/app-header.tsx`,
  `src/app/goal/[id].tsx`.

## 10. Menu / switcher de projets (⋯)

- **Quoi** : bottom sheet compacte ouverte depuis `⋯`, à hauteur de contenu — liste « Mes
  projets » (nom, % atteint, restants, badge Actif, Supprimer avec confirmation), puis Nouveau
  projet comme unique CTA principal. En dessous, **cinq lignes** (Patrick, 28/12/2026 ; il y en avait
  onze) : **Ajuster le plan**, **Mon budget**, **Aide** (Voir un exemple, Revoir les explications,
  Vidéos et guides), **Mes réglages** (Mon prénom, Pays et devise) et **Mes données** (Sauvegarder,
  Restaurer, Confidentialité · CGU). Les trois dernières s'ouvrent sur place, une seule à la fois
  (`src/components/fold.tsx`) ; celle de l'écran où l'on se trouve est déjà ouverte. Quand il y aura un
  compte, « Mon prénom » deviendra « Mes informations personnelles ». Le contenu reste défilable et le
  bas de la feuille respecte la zone sûre Android : aucune action ne passe sous la navigation
  système, avec une marge supplémentaire qui remonte légèrement l'ensemble. **Mon budget** ouvre
  `/budget`, la page du troisième onglet de l'ensemble, maintenant accessible avec un seul projet :
  « Mon mois » et le budget s'y règlent, en mode autonome, sans déclencher le parcours de création. « Vidéos et guides » ouvre
  `mymoneygest.com/#guides` dans le navigateur, sans rien ajouter à l'adresse. L'entrée Accueil a été retirée : « Mes
  projets » remplit ce rôle. Le projet
  actuellement consulté est toujours présenté en tête, sans modifier l'ordre stocké.
- **Le retour ramène au menu** (Patrick, 28/12/2026) : une page ouverte depuis le menu (Mon budget,
  Ajuster le plan, Voir un exemple, Pays et devise, Confidentialité, Nouveau projet) y ramène quand on en
  revient sans rien enregistrer, par la flèche, le glissement ou le bouton du téléphone. Le menu se rouvre
  comme on l'avait laissé, même partie dépliée. Annuler Mon prénom, une sauvegarde, une restauration ou
  une suppression fait pareil. Après un enregistrement, il ne revient pas : on voit le résultat. Un projet
  ouvert depuis le menu garde un retour ordinaire (`src/lib/menu-return.ts`).
- **Actions sensibles** : la suppression n'utilise plus la boîte de dialogue système Android.
  Une fenêtre aux couleurs MMG rappelle le nom du projet, la suppression définitive de son
  historique et propose Annuler / Supprimer. Après validation, « Suppression… » reste visible
  au moins 1,2 seconde, puis une bannière « Projet supprimé » confirme le résultat sur le projet
  restant ou sur l'accueil. Les retours du test de notification et l'explication du solde réel
  utilisent la même fenêtre commune ; aucune `Alert` native ne subsiste dans l'interface.
- **L'argent d'un projet supprimé** (27/12/2026) : quand le projet contient une somme, la même
  fenêtre pose une question, « Que devient l'argent mis de côté ? », avec trois réponses et
  aucune cochée d'avance. « J'ai réalisé ce projet » : la somme sort du total, le message
  d'après dit bravo. « Je le garde pour un autre projet » : la somme entière passe sur le projet
  choisi (nommé dans la réponse s'il n'y en a qu'un), le total ne change pas. « Ne plus en tenir
  compte » : la somme sort du total, sans commentaire. Un projet vide se confirme sans question,
  et le dernier projet n'a que la première et la dernière réponse. La somme reprise s'écrit
  « Repris de « Vacances » » dans l'historique. Ce n'est pas un versement : elle ne compte ni
  dans les ajouts du mois, ni dans le montant du prochain rappel, et un rappel en attente reste
  dû. Les soldes réels des autres projets ne changent pas. La réponse reste sur le
  téléphone, la mesure ne sait que la suppression.
- **Où** : `src/components/menu-modal.tsx`, `src/lib/menu-return.ts`, `src/components/app-dialog.tsx`,
  `src/components/delete-goal-dialog.tsx`, `src/lib/goal-money.ts`,
  `src/lib/use-goal-deletion.ts`, `src/components/app-header.tsx` et `src/app/goal/[id].tsx`.
- **Changer de projet sans le supprimer** (Patrick, 28/12/2026) : avant la question sur l'argent, la
  fenêtre de suppression rappelle qu'il suffit de renommer le projet, avec un lien vers « Ajuster ».
  Pas pour un projet atteint. « Ajuster » permet maintenant de changer aussi le **type** : l'icône et
  la couleur en viennent. Un nom d'origine suit le type, un nom choisi n'est jamais remplacé.

## 11. Exemple et pages légales

- **Quoi** : `/example` = plan statique de démonstration (récap sombre + « ensuite, chaque
  mois » pédagogique). `/legal` = éditeur et contact, positionnement (pas une banque),
  données locales, tracking pseudonymisé détaillé, interrupteur de la mesure d'usage, lien vers
  la politique en ligne, notifications, suppression et droits, CGU. Contact :
  `contact@mymoneygest.com`.
- **RGPD** : responsable du traitement = **Patrick NGOUALA** (contact `contact@mymoneygest.com`) ;
  base légale de la mesure d'usage = **intérêt légitime** (statistiques anonymes
  d'amélioration, aucune donnée personnelle identifiante) avec **droit d'opposition**
  par l'interrupteur « Autoriser la mesure d'usage » (`measureUsage` dans le store, vrai par
  défaut, propre au téléphone, jamais touché par une restauration). Coupé, `track` n'envoie rien
  et ne garde rien, et la file en attente est effacée. L'effacement des événements déjà envoyés
  se demande par email ; **conservation des événements : 12 mois** maximum puis suppression. Choix de
  l'intérêt légitime plutôt que du consentement pour éviter un écran d'opt-in qui biaiserait
  le test de rétention (cf. décision dans EXCHANGES.md).
- **Où** : `src/app/example.tsx`, `src/app/legal.tsx`, `src/lib/analytics.ts`. Test :
  `scripts/test-measure-opt-out.mjs`.

## 12. Persistance locale

- **Quoi** : budget, projets (dont leur mode guidé/libre, éventuelle date de démarrage, repère
  facultatif du lieu d'épargne, rythme, cycles et solde réel confirmé),
  versements,
  soldes réels confirmés, éventuelle relance de réajustement différée,
  pays, devise, fréquence des petits points, dernier projet consulté, installId — tout survit au redémarrage, uniquement
  sur le téléphone.
- **Comment** : zustand + middleware `persist` sur AsyncStorage (`mmg-store-v1`).
  `installId` généré une fois (`install-<timestamp>-<aléa>`, format de l'ancienne app).
- **Où** : `src/lib/store.ts`, types dans `src/lib/types.ts`.

## 13. Tracking de rétention (Supabase)

- **Quoi** : événements pseudonymisés dans la table `events` du projet MMG-LAB — `app_open`
  (pays + devise sélectionnés + état de la permission de notification), `onboarding_step`
  (étape du parcours de création atteinte), `goal_created`
  (catégorie générale + rythme + mode
  guidé/libre + délai d'activation en jours + pays/devise + état de la permission),
  `contribution_logged` (type
  deposit/withdrawal, **sans aucun montant**), `reminder_opened` (avec `source` :
  `notification` ou `in_app`), `reminder_postponed`,
  `balance_confirmed` (sans solde ni montant), `rebalance_decided` (choix `applied`, `kept` ou
  `deferred`), `nudge_shown` (avec son déclencheur, jamais compté comme rétention) et `goal_deleted`.
  Aucune donnée liée à l'argent.
- **Comment** : `track()` fire-and-forget, no-op si `.env` absent. **Aucune donnée de montant
  transmise** (la tranche `amountBucket` a été retirée au contre-audit Codex). RLS « anon insert
  only » → jamais de `.select()`.
  Le premier `app_open` V2 attend l'hydratation et la confirmation du pays, puis n'est envoyé
  qu'une fois par lancement. `scripts/retention-queries.sql` fournit la répartition des
  installations et la rétention au 3e rappel regroupées par pays, ainsi qu'une lecture séparée
  par mode d'épargne. Les événements V1 sans pays apparaissent sous `legacy_inconnu` et ceux
  sans mode sous `guided`. Les deux modes ne doivent pas être agrégés pour juger le rituel :
  un épargnant libre peut être fidèle avec des versements plus irréguliers.
  Pour un projet différé, les cohortes commencent au démarrage choisi et non à la création.
  Seul le nombre de jours d'attente est transmis, jamais la date exacte ; un ancien événement
  sans ce champ garde un délai nul.
  Le lieu d'épargne saisi sur un projet n'est inclus dans aucun événement : il reste local.
  Les notifications marquées `isTest` et les gestes déclenchés depuis leurs actions sont
  volontairement exclus du tracking afin de ne pas fausser la mesure de rétention.
  Un petit point est lui aussi exclu : ni son ouverture ni le lancement de l'app
  qu'elle provoque ne produisent `reminder_opened` ou `app_open`.
- **Les pannes, depuis le 27/12/2026** (`app_error`, `src/lib/crash-note.ts` et `src/lib/crash-report.ts`).
  L'app note l'erreur qui la ferme, se ferme comme avant, et transmet la note à l'ouverture suivante :
  message, fonctions et composants traversés, écran, heure, versions. Le message perd ses nombres, le
  prénom, les noms de projets et les lieux d'épargne **sur le téléphone**, avant l'envoi. Mesure
  coupée : ni envoi ni note. Deux chemins sont écoutés, car une erreur d'affichage ne passe pas par le
  gestionnaire global : `ErrorUtils` pour le reste, `CrashBoundary` pour React. Limites : une panne
  purement native n'y est pas, et une note qui met plus de 300 ms à s'écrire est abandonnée.
- **L'entonnoir de création, instrumenté le 19/12/2026.** Entre `app_open` et `goal_created` il
  n'y avait rien : 62 personnes entrées, 23 projets créés, et aucune donnée pour dire où
  partaient les trente-neuf autres — un abandon au pays, un au budget et un devant le
  formulaire produisaient le même silence. `onboarding_step` porte `step` :
  `country`, `goal_form`, `budget`, `goal_plan`.
  - **`country` était le trou le plus profond** : `app_open` n'est tracé qu'une fois le pays
    choisi, donc quiconque renonçait sur le premier écran n'existait dans **aucune** mesure.
    Vérifié à l'écran : l'événement `country` précède bien le premier `app_open`.
  - **`budget` est un détour, pas une marche.** Il n'est compté que si l'on n'arrive pas par le
    menu — ajuster son budget en utilisateur installé n'est pas un pas vers un premier projet.
    Le garde-fou exclut le menu plutôt que d'exiger `returnToGoal`, sinon un troisième chemin
    vers cet écran serait muet et l'entonnoir perdrait une marche en silence.
  - **Déduplication par session, pas par installation** : revenir à l'étape 1 ne gonfle pas le
    compte, mais retenter le lendemain est une information réelle. Un entonnoir se lit donc en
    `count(distinct install_id)`, jamais en `count(*)`. Lecture : `retention-queries.sql` §2.b.
  - ⚠️ **Ce n'est pas un signal d'activité** — ouvrir un écran n'est pas revenir dans l'app.
    Même statut que `nudge_shown`, et le même piège : à exclure de toute mesure de rétention.
- **Deux angles morts fermés le 19/12/2026**, après un relevé qui montrait **1 seul rappel
  ouvert pour 23 projets créés** sans qu'on puisse dire pourquoi :
  - `reminder_opened` ne naissait que du listener des réponses aux notifications. L'autre
    chemin — ouvrir MMG normalement et traiter le rappel dans la fenêtre prévue — ne produisait
    **aucun** événement. Il est désormais tracé, avec `source` pour séparer les deux. « Fermer
    pour le moment » ne compte pas : on enregistre l'engagement, jamais l'exposition, comme
    pour `nudge_shown`. Les chiffres d'avant la 2.3.0 sous-estiment donc l'usage des rappels,
    d'un montant inconnu — ne pas les lire comme une absence d'usage.
  - Le **résultat** de la demande de permission n'était enregistré nulle part : `createGoal`
    marquait « déjà demandé » que la personne ait accepté ou refusé. `notifPermission`
    (`granted` / `denied` / `blocked` / `unavailable`) part maintenant avec `app_open` et
    `goal_created`. Lu par `notificationPermissionState()`, qui ne redemande **jamais** la
    permission — sinon une demande surgirait à l'ouverture de l'app, contre la règle du §9.
  - Lecture : `scripts/retention-queries.sql` §1.e, 1.f, 1.g et 2.b.
- **Où** : `src/lib/analytics.ts`, `src/lib/supabase.ts`. Contrat verrouillé par
  `scripts/test-analytics.mjs`, notamment l'absence de `.select()` et l'absence de tout montant.

## 14. Thème et composants UI

- **Quoi** : tokens de la direction visuelle (fond `#F4EFE6`, accent terracotta `#B5432A`,
  sombre `#2B211A`, radius généreux) et primitives (Screen, Card, Button 4 variantes, Field,
  ProgressBar, Eyebrow, StepIndicator). Les CTA principaux sont terracotta ; le sombre reste
  réservé au récapitulatif et aux moments marquants. Les champs sont compacts, bordés,
  signalent clairement le focus et les erreurs ; `Screen` centralise l'évitement du clavier
  et le défilement des formulaires.
  `KeyboardSafeScrollView` révèle le champ dès le focus, conserve 64 px d'espace avec le clavier,
  puis recalcule sa position après l'animation Android, sans attendre la première frappe.
  `Screen` accepte aussi un pied fixe pour la navigation projet. Les actions asynchrones
  importantes (création, versement, report, changement du jour, solde et réajustement) affichent
  un spinner dans leur bouton et empêchent le double appui pendant leur exécution.
- **Progression** : quatre tokens dédiés et suffisamment contrastés (`progress.start`,
  `steady`, `advanced`, `complete`) sont interpolés avec Reanimated pendant le remplissage. Ils
  ne modifient ni les CTA terracotta ni les couleurs de catégories.
- **Identité installée** : l'icône système reprend le monogramme de l'interface, un M blanc sur
  fond terracotta. Android utilise un premier plan adaptatif séparé, une couleur de fond native
  et une version monochrome pour les icônes thématiques. iOS, le splash et le favicon utilisent
  les déclinaisons MMG correspondantes ; aucun asset Expo/React par défaut n'est encore référencé.
- **Densité mobile** : rayons, espacements de carte, boutons, champs, chips, choix de rythme et
  récapitulatif sombre ont été réduits d'un cran après validation Android. Les libellés de
  bouton restent sur une seule ligne et peuvent se réduire légèrement plutôt que se couper.
- **Où** : `src/constants/theme.ts`, `src/components/ui.tsx`, `app.json`,
  `assets/images/`, `scripts/generate-app-icons.swift`.
