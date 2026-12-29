# Fiche App Store de MMG (français)

Préparée le 25 décembre 2026, reprise le 28 décembre pour la version **2.4.0** (écran « Mes projets », versement
réparti, imprévu, « Mon budget »). **Rien n'a été envoyé à Apple.**
Chaque bloc gris se copie tel quel dans App Store Connect. Les longueurs sont vérifiées par
`node docs/app-store/verifier-fiche.mjs`. Ce que tu dois trancher est dans [DECISIONS.md](DECISIONS.md).

**La personne visée.** Mélissa, 29 ans. Elle met un peu d'argent de côté pour un billet d'avion.
En décembre, elle ne peut mettre que 50 € au lieu de 90. D'habitude, c'est là qu'elle abandonne.
Elle connaît déjà les applis de budget et elle compare. *Personnage inventé. Son découragement
après un mois creux est supposé : aucun utilisateur ne l'a encore écrit.*
**La promesse unique** : un mois plus faible ne met pas fin au projet. L'exemple de la description est
celui des captures, calculé par l'app : 1 200 € visés, 390 € de côté, 9 échéances, donc 90 € par mois.
Elle note 50 €. Il reste 760 €, sur 8 échéances : 95 €.

---

## 1. Informations sur l'app

**Nom** (30 caractères maximum)

```nom
MMG – MyMoneyGest
```

Même nom que sur l'autre magasin, et proche du « MMG » affiché sous l'icône (règle 2.3.8).

**Sous-titre** (30 caractères maximum)

```sous-titre
Suis ton projet et ton budget
```

Autres choix : « Un projet, un geste par mois » · « Ton projet, mois après mois ».

**Catégorie principale** : Finance. **Catégorie secondaire** : Productivité.
Apple range dans Finance les apps de budget et de finances personnelles, et demande la catégorie
la plus juste (règle 2.3.5). Mettre Productivité en premier pour éviter les questions se verrait.

**Langue principale** : français. **Copyright** :

```copyright
2026 Patrick NGOUALA
```

**Contrat de licence** : garder celui d'Apple (choix par défaut).

## 2. Textes de la version

**Texte promotionnel** (170 caractères maximum, modifiable sans nouvel examen)

```promo
Un mois plus serré ? Note ce que tu as vraiment mis de côté, même si c'est moins que prévu. Le plan se recalcule et ton projet continue.
```

**Description** (4 000 caractères maximum, texte simple)

```description
Ce mois-ci, tu as mis 50 € de côté au lieu de 90. D'habitude, c'est là qu'on laisse tomber.

Avec MMG, tu notes 50 €. Ton plan passe à 95 € par mois, et ton projet continue.

MMG (MyMoneyGest) t'aide à suivre un projet qui coûte de l'argent : un voyage, une voiture, un déménagement, la rentrée des enfants. Tu dis combien il te faut et pour quand. MMG te propose un montant par mois. Tu mets la somme de côté toi-même, là où tu veux, puis tu la notes.

UN PROJET, UN GESTE PAR MOIS
• Tu fixes la date : MMG calcule le montant du mois.
• Tu fixes le montant : MMG calcule la date d'arrivée.
• Tes revenus changent d'un mois à l'autre ? Choisis l'épargne libre : un rappel, aucun montant imposé.
• Tu choisis le jour et l'heure de ton rappel. Pas le bon moment ? Tu le reportes.

MOINS QUE PRÉVU, ÇA COMPTE
Note le montant réel. Aucun reproche, aucune pénalité : MMG répartit le reste sur les mois à venir.

UN IMPRÉVU ? NOTE-LE AUSSI
La machine à laver lâche, et tu prends 80 € dans ce que tu avais de côté. Tu choisis le projet qui les absorbe, les autres ne bougent pas. MMG te montre ce que ça change avant d'enregistrer.

PLUSIEURS PROJETS, UN SEUL COUP D'ŒIL
Dès le deuxième projet, l'app s'ouvre sur l'ensemble : le total mis de côté, et où en est chacun. Tu as mis 200 € ce mois-ci ? MMG te propose un partage, et tu le changes si tu veux.

TON BUDGET AUSSI
Indique ce qui rentre, ce qui est fixe et ce qui varie. MMG estime ce que tu peux mettre de côté sans te serrer, et le compare à ce que tes projets demandent chaque mois.

RIEN À CONNECTER
• Pas de compte obligatoire.
• Pas de banque à relier.
• Pas de publicité.
• Sans compte, tes projets, tes montants et ton budget restent sur ton téléphone.
• Tu masques tes montants d'un geste, quand tu n'es pas seul devant ton écran.
• Tu changes de téléphone ? Avec un compte, tout revient : ton adresse e-mail et ton mot de passe suffisent. Un fichier de sauvegarde marche aussi.

CE QUE MMG N'EST PAS
MMG n'est ni une banque, ni un service de paiement, ni un conseil en placement. L'app ne détient pas ton argent et ne le déplace jamais. Les montants proposés sont des estimations, calculées à partir de ce que tu saisis.

Pour améliorer l'app, MMG transmet des données d'usage reliées à un identifiant d'installation aléatoire. Elles ne contiennent aucun montant ni nom de projet. Tu peux couper cette mesure dans l'app, à tout moment.

L'app est en français. Les montants s'affichent en euro, en franc CFA ou en dollar. En franc CFA, MMG arrondit les montants qu'il propose.

MyMoneyGest est un projet indépendant. Une question ? Écris à contact@mymoneygest.com
```

**Mots-clés** (100 octets maximum, une lettre accentuée compte pour deux)

```mots-cles
épargne,économies,objectif,voyage,voiture,dépenses,mensuel,rappel,calcul,argent,FCFA,plan
```

Les mots du nom et du sous-titre n'y sont pas répétés, comme le conseille Apple.

**Nouveautés de cette version** : le champ n'existe pas pour une première publication.

## 3. Adresses

| Champ | Adresse | État le 28 décembre |
|---|---|---|
| Assistance (obligatoire) | `https://mymoneygest.com/#contact` | En ligne, avec contact@mymoneygest.com |
| Confidentialité (obligatoire) | `https://mymoneygest.com/confidentialite` | En ligne, sans « bêta », relue le 25 décembre |
| Marketing (facultatif) | `https://mymoneygest.com/` | En ligne |

**À changer sur le site avant l'envoi** (Codex publie le site, sur ChatGPT Sites) :
- ✅ **Les trois pages légales sont en ligne** depuis le 25 décembre : plus de « bêta », l'interrupteur de
  mesure expliqué, l'engagement de Supabase ajouté (Apple le demande, règle 5.1.1(i)). Relues en ligne.
- **Reste la page d'accueil**, qui dit encore « Sur iPhone, l'accès se fait via TestFlight » (relue le 28 décembre).
  L'app y mène maintenant toute seule : « Vidéos et guides », dans le menu, ouvre cette page. C'est vrai aujourd'hui. À rendre neutre juste avant l'envoi, puis à remplacer par le lien App Store.

L'examinateur ouvrira ces pages : une app présentée comme une bêta est refusée (règle 2.2).

## 4. Classification par âge

Réponse à toutes les questions : **Non** ou **Jamais**. Résultat attendu : **4+**.
Vérifié dans le code : pas de messagerie, pas de contenu publié par les utilisateurs, pas de
navigateur, pas de publicité, pas de jeu d'argent, pas de concours, pas de contenu médical, pas de
partage de position. Pas de contrôle parental ni de vérification d'âge.

## 5. Confidentialité de l'app (« App Privacy »)

Réponses tirées de `src/lib/analytics.ts`, `src/lib/actions.ts`, `src/app/_layout.tsx`,
`src/lib/notifications.ts` et `src/lib/crash-note.ts`.

**Collectes-tu des données ?** Oui.

| Type de donnée Apple | Ce que MMG envoie | Finalité | Lié à l'utilisateur | Suivi |
|---|---|---|---|---|
| Usage Data → **Product Interaction** | Ouverture, étape de création, projet créé ou supprimé, versement ou imprévu noté (jamais le montant), rappel ouvert ou reporté, coup de pouce affiché, solde confirmé, choix de réajustement | Analytics | **Oui** | Non |
| Usage Data → **Other Usage Data** | Pays et devise choisis, catégorie, rythme et mode du projet, délai avant démarrage, notifications autorisées ou non, version, système, canal | Analytics | **Oui** | Non |
| Diagnostics → **Crash Data** | Note d'une panne, envoyée à l'ouverture suivante : message sans montant ni nom, endroit du code, écran, heure, version du système | App Functionality | **Oui** | Non |
| Contact Info → **Email Address** | Seulement avec un compte : l'adresse saisie | App Functionality | **Oui** | Non |
| Contact Info → **Name** | Seulement avec un compte : le prénom, s'il est indiqué | App Functionality | **Oui** | Non |
| Financial Info → **Other Financial Info** | Seulement avec un compte : budget, montants, versements et soldes, tels qu'ils sont notés dans l'app | App Functionality | **Oui** | Non |
| User Content → **Other User Content** | Seulement avec un compte : noms des projets et petites notes | App Functionality | **Oui** | Non |
| Identifiers → **User ID** | Seulement avec un compte : son numéro | App Functionality | **Oui** | Non |
| Identifiers → **Device ID** | Identifiant d'installation aléatoire, créé par MMG, et identifiant technique du projet | Analytics | **Oui** | Non |

**L'interrupteur de l'app ne change pas ces réponses** : la mesure est allumée au départ, donc il faut
tout déclarer.

**Pourquoi « lié ».** Aucun nom n'est envoyé. Mais le même identifiant relie tous les événements d'un
téléphone, et Apple considère les données personnelles au sens du RGPD comme liées. Notre propre page
dit que ces données ne sont pas anonymes. Répondre « non lié » serait risqué.

**Pourquoi « pas de suivi ».** Pas de publicité, pas de revente, pas de croisement avec d'autres
apps. MMG n'utilise pas l'identifiant publicitaire. Aucune demande d'autorisation de suivi à afficher.

**Le compte change ces réponses** (28 décembre 2026). Il est facultatif, mais Apple demande de déclarer tout ce que
l'app **peut** collecter : cinq lignes s'ajoutent donc à celles déjà enregistrées dans App Store Connect.
Le 29 décembre 2026, ces cinq lignes sont saisies dans App Store Connect (neuf types en tout) : il reste le
clic « Publier » de Patrick sur la page « Confidentialité de l'app ».

**À ne pas cocher** : position, contacts, achats, historique de navigation.

**Point à contrôler** : la durée de conservation des adresses IP dans les journaux de Supabase. Je ne
l'ai pas vérifiée. Une IP conservée et reliée à un usage doit être déclarée.

## 6. Notes pour l'examinateur

En anglais, car l'équipe d'examen peut ne pas lire le français. 4 000 octets maximum.

```notes
MMG (MyMoneyGest) is a manual planning tool for a personal project (a trip, a car, a move) and a simple monthly budget. The interface is in French only.

WHAT IT DOES NOT DO
- It is not a bank, a wallet, a payment, lending, investment or crypto service.
- It never holds, moves, receives or connects to money. There is no bank linking, no card field and no in-app purchase.
- Every amount is typed by the user, like in a notebook. In the app, "J'ai mis de côté" ("I set money aside") and "versement" ("deposit") only record a note. No transaction takes place.
- Suggested monthly amounts are simple arithmetic: remaining amount divided by remaining months. It is not financial advice.
This is why the app is submitted by an individual developer: it provides no regulated financial service.

ACCOUNT (OPTIONAL)
The first screen offers "Se connecter", "Créer un compte" and "Continuer sans compte". The whole app works without an account. An account only keeps a copy of the user's data, to get it back on a new phone. A demo account with two projects is provided in the sign-in fields above. To delete an account: tap the round button at the top left, scroll down, "Supprimer mon compte" (the address and the copy are erased at once). With an account, the user may turn on a lock at launch (password, or Face ID / Touch ID handled by the device).

HOW TO TEST
A. With the demo account: type the e-mail and password, tap "Se connecter". The two projects appear on "Mes projets".
B. Without an account: tap "Continuer sans compte", pick a country and currency, tap "Continuer". Type a project name and a target amount, keep the default options, tap "Continuer vers le rythme", then "Créer le plan". The notification request appears here. It is optional: the app works if you refuse.
Then, in both cases:
1. Labels point at the main buttons the first time a screen opens: "Compris" shows the next one, "Passer" closes them all.
2. Open a project and tap "J'ai mis de côté" to record this month's amount, or "Noter un autre montant" for a different one. The plan is recalculated. Swipe sideways or use the bottom bar for "Échéancier" and "Historique".
3. The bottom bar has a menu button on the right (three lines): "Nouveau projet", "Mon budget", "Aide" and "Confidentialité · CGU". With two projects or more, the home screen is "Mes projets", with the tabs "Mes projets", "Historique" and "Mon budget".
4. There, "Répartir un versement" records one amount shared between projects, and "Noter un imprévu" records money already spent from savings. Both only write figures in the app: nothing is transferred.
5. The round button at the top left opens first name, country, currency and the account.

NOTIFICATIONS
Local notifications only, no push server, no advertising. The monthly reminder arrives on the day and time chosen by the user. Between two reminders, the app may send short optional check-ins (every three days during the first two weeks of a project, then weekly, plus a greeting at the end-of-year holidays, New Year and back-to-school), always about the user's own projects. The user can change this or keep the monthly reminder only: project screen, "Échéancier", "Petits points entre deux rappels".

DATA
Without an account, projects, amounts, budget, first name and notes stay on the device. With one, a copy is stored on our server for that single purpose. The app sends usage events (for example "project created", "deposit recorded") linked to a random installation ID, with no amount, no project name and no advertising ID. If an error closes the app, a technical note (no amount, no name) is sent at the next launch. The user can turn this off: menu, "Confidentialité · CGU", switch "Autoriser la mesure d'usage". Nothing is sent once it is off. There is no tracking and there are no ads. An exchange rate is requested from a public API only when the user changes currency.

MMG is an independent project. Contact: contact@mymoneygest.com
```

**Connexion requise** : oui depuis le 29 décembre 2026, avec le compte de démonstration créé par Patrick (deux projets). Son mot de passe n'est écrit nulle part dans le dépôt : Patrick le saisit lui-même dans la fiche. **Coordonnées de contact** : nom, téléphone et e-mail à saisir par toi, les tiens, pas ceux du compte de démonstration.

## 7. Captures

Refaites le 29 décembre 2026 dans le simulateur, avec le code du build 11 (version 2.4.0, commit `e3d159c`) servi sans
les outils de développement. Prénom, projets et montants sont inventés, et les calculs sont ceux de l'app. Dix écrans, le maximum
d'Apple, dans deux tailles, en PNG sans transparence :

- [captures/iphone-6.3-pouces/](captures/iphone-6.3-pouces/) : 1206 × 2622, **le format demandé en premier** par App Store Connect (relevé le 28 décembre)
- [captures/iphone-6.9-pouces/](captures/iphone-6.9-pouces/) : 1320 × 2868, pour les grands écrans

**Deux demandes de Patrick (28 décembre).** Le franc CFA à égalité avec l'euro, et la liste des pays, pour que
chacun voie tout de suite s'il peut utiliser l'app chez lui. Elle prend la place de « Montant différent », la capture 1
montrant déjà un montant plus bas que prévu. Les projets, eux, restent sans ville ni pays : « Prochain voyage ».

Les images sont prêtes à l'envoi telles quelles. Les phrases ci-dessous **ne sont pas** posées dessus :
ce sont des propositions, si tu veux un titre au-dessus de chaque écran.

| Ordre | Écran | Monnaie | Phrase proposée |
|---|---|---|---|
| 1 | 50 € notés au lieu de 90 | Euro | Moins que prévu ? C'est noté, on continue. |
| 2 | Mes projets | Franc CFA | Tout ce que tu as mis de côté, d'un coup d'œil. |
| 3 | La liste des pays | Les trois | Ton pays, ta monnaie. |
| 4 | Le projet en cours | Euro | Tu vois où en est ton projet. |
| 5 | Échéancier | Euro | Le reste se répartit sur les mois à venir. |
| 6 | Répartir un versement | Franc CFA | Une somme, trois projets, un seul geste. |
| 7 | Noter un imprévu | Euro | La machine à laver lâche ? Le voyage ne bouge pas. |
| 8 | Mon budget | Franc CFA | Combien mettre de côté sans te serrer ? |
| 9 | Création | Franc CFA | Donne une date, MMG calcule le montant. |
| 10 | Le projet terminé | Franc CFA | Le voyage ? Tout est de côté. |

Les captures 1, 4 et 5 racontent la même histoire que la description, la 7 montre son imprévu de 80 €, et la 10 le projet
arrivé au bout. La capture 3 va de la Belgique au Mali sur le petit format, à la République centrafricaine sur le grand :
la liste continue dessous.

**Ce qui diffère des captures du 28 décembre.** Les écrans sont ceux du build 11 : rond avec l'initiale en haut à gauche,
cloche ronde, « Ranger » à côté de « + Nouveau », barre du bas avec le menu à part. Les montants de l'exemple n'ont pas
bougé (1 200 € visés, 390 € de côté, 90 € par mois, puis 95 € après les 50 €). Les dates, si :

- Le jour de rappel de l'exemple passe du 28 au **5**, et l'échéance du 28 août au **5 septembre 2027**. Prises un 29
  décembre, les captures auraient sinon montré « Rappel en attente » sur les trois projets et une pastille sur la cloche.
- Le mois creux de l'exemple est donc **janvier** et plus décembre : la capture 1 dit « Ce versement compte pour janvier »,
  prochain rappel le 5 février 2027, 95 € conseillés. Le portrait de Mélissa, plus haut, dit encore « En décembre ».
- Capture 3 : la liste des pays s'ouvre maintenant en fenêtre par-dessus l'écran de bienvenue, elle montre moins de pays
  qu'avant (voir ci-dessus).
- Capture 6 : 75 000 FCFA répartis (45 000, 10 000, 20 000), chaque ligne dit « Déjà couvert · prochaine le 5 Jan · notée en
  avance », nouveau total 400 000 FCFA.
- Capture 7 : le champ « C'était pour quoi ? » est rempli (« Machine à laver »). Sur le petit format, la ligne du total est
  en partie cachée par le bouton « Voir l'impact ».
- Capture 9 : l'étape 1 est plus longue qu'avant. Sur le petit format, le bouton « Continuer vers le rythme » est hors de
  l'écran, sur le grand il est coupé en bas.

**À refaire** si les textes ou les écrans changent avant l'envoi : une capture doit montrer l'app
telle qu'elle est livrée (règle 2.3.3).

## 8. Autres réglages au moment de l'envoi

- **Prix** : 0 €. Aucun achat intégré.
- **iPad** : pas de captures à fournir, l'app est réservée à l'iPhone (`supportsTablet` absent).
- **Chiffrement** : déjà déclaré dans l'app (`ITSAppUsesNonExemptEncryption: false`).
- **Droits sur le contenu** : pas de contenu de tiers.
- **Mise en ligne** : choisir « manuellement », pour garder la main sur la date.
- **Pays** : à toi de choisir la liste. L'app en propose seize, et l'App Store existe dans treize d'entre eux. Il
  n'existe **pas** au Togo, en République centrafricaine ni en Guinée équatoriale (page d'Apple 118205, lue le 28
  décembre). Les textes ne promettent aucun nombre de pays.
- **Build** : version 2.4.0, build **9**, fabriqué et reçu par Apple le 28 décembre depuis `claude/prochaine-version` (commit `c9a82b3`), en
  même temps que l'Android (code 7). Le build 8 (2.3.0) ne doit pas être envoyé : il n'a aucun des écrans de ces captures.
- **Avertissement d'Apple sur les builds 9 et 11** (ITMS-90725, sans effet aujourd'hui) : à partir d'avril 2027, toute app envoyée devra être
  fabriquée avec Xcode 27 et le SDK d'iOS 27. Ils le sont avec celui d'iOS 26.5.
