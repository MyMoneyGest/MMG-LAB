# MMG — MyMoneyGest

App d'épargne de projet **100 % manuelle** : soit un plan guidé par le budget, soit une
épargne libre pour revenus irréguliers ; dans les deux cas, objectif → rappel mensuel →
versements manuels confirmés → encouragements. Ce n'est pas une banque, elle n'est pas connectée
à ta banque, pas de compte à créer. Le tout-manuel est la méthode (référence YNAB), pas une
contrainte technique.

Reconstruction complète après perte du code d'origine — les décisions produit de référence sont
dans `../brief-reconstruction-mmg.md`.

## Démarrage

```bash
npm install
cp .env.example .env   # puis renseigner EXPO_PUBLIC_SUPABASE_ANON_KEY
npx expo start         # i = iOS (Expo Go), a = Android, w = web
```

Sans `.env` renseigné, l'app fonctionne normalement — seul le tracking d'événements est désactivé.

## Vérifications avant livraison

```bash
npm run test:notifications  # routage, retrait, déduplication et configuration sonore
npm run test:format         # masque JJ/MM/AAAA et validation des dates
npm run test:inputs         # champs, clavier, défilement et surfaces de saisie
npm run test:postpone       # reports, rappel conservé, proximité et échéancier
npm run test:balance        # solde réel, répartitions et réajustements
npm run test:analytics      # événements autorisés et protection de la rétention
npm run test:design         # contrats des écrans et composants
npm run test:currency       # devises, formatage et arrondis
npm run test:exchange       # taux et conversion multi-devises
npx tsc --noEmit            # cohérence TypeScript de toute l'application
npx expo export --platform android --output-dir /tmp/mmg-android-check
```

Ces contrôles sont exécutés par l'IA avant qu'une modification soit annoncée comme prête. Le
test sur téléphone sert ensuite de confirmation du comportement natif Android.

## Architecture

- `src/app/` — écrans (expo-router, deep-linkables). `index.tsx` fait l'aiguillage d'ouverture :
  projet avec versement dû/en retard (le plus urgent d'abord) → sinon dernier projet consulté.
- `src/lib/plan.ts` — logique pure du plan : capacité prudente (reste à vivre − marge 20 %),
  répartition stable, progressive ou régressive du reste à financer, recalcul non-punitif
  après tout versement, échéances sans montant calculé pour l'épargne libre et activation
  future facultative sans rappel anticipé.
- `src/lib/notifications.ts` — un rappel local par objectif à son échéance (9h), ou deux
  temporairement lorsqu'un report conserve aussi le rappel mensuel suivant. Le message contient
  le montant conseillé en mode guidé et invite à saisir le montant réel en mode libre, avec le
  deep link `mmg://goal/[id]`. De petits points facultatifs, actifs par défaut, partent entre deux
  rappels (tous les trois jours les deux premières semaines, puis chaque semaine), sans bouton ni
  effet sur la rétention ; leur fréquence se règle sur la fiche d'un projet. Permission demandée
  uniquement à la création du premier objectif ou lors d'un choix explicite. Inactif
  sur web.
- `src/lib/analytics.ts` — insertion d'événements dans la table Supabase `events`
  (tracking de rétention uniquement, aucune donnée utilisateur) : `app_open`, `goal_created`,
  `contribution_logged` (sans aucun montant), `reminder_opened`, `reminder_postponed`,
  `nudge_shown`, `goal_deleted`. Le pays et la devise choisis sont joints aux ouvertures/créations
  afin de lire la rétention par marché ; aucune donnée liée à l'argent n'est transmise.
- `src/lib/store.ts` — état persistant local (zustand + AsyncStorage), seule source de vérité
  des données utilisateur, y compris le repère facultatif indiquant où chaque épargne est gardée.
- `src/lib/exchange-rate.ts` — taux de conversion proposé lors d'un changement de devise :
  parité EUR/FCFA locale et, uniquement si USD intervient, référence EUR/USD de la BCE via
  Frankfurter. Le taux reste modifiable et aucun montant utilisateur n'est envoyé.
- `src/lib/currency-conversion.ts` — conversion pure et testable de toutes les valeurs
  financières persistées avant que le store remplace la devise.

## Boucle de rétention (priorité n°1)

Notification locale → deep link vers le bon projet → **confirmation en un tap** du montant
guidé, ou saisie du montant réellement épargné en mode libre → écran sombre de confirmation →
rappel suivant reprogrammé.
C'est cette boucle qui conditionne la validité du test de rétention au 3e rappel.

## Builds

- **Android (APK, lien direct)** : `eas build --profile preview --platform android`
- **Dev build Android** : `eas build --profile development --platform android`
- **iOS (TestFlight)** : `eas build --profile production --platform ios` puis `eas submit`
- Compte Expo : `mymoneygest` (projet historique : `mmg-france-expo-go-lab`).

## Suivi de rétention

Requêtes SQL directes dans Supabase (projet MMG-LAB, ref `ffoxlogtnstbagxitein`), pas de
dashboard. Seuils de décision et protocole : voir le brief, section 5.
