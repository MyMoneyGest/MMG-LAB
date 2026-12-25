# Ce que tu dois trancher avant l'App Store

25 décembre 2026. Rien n'est envoyé à Apple. Ma recommandation est en gras à chaque ligne.
Les règles citées ont été lues ce jour sur les pages officielles d'Apple. Ce n'est pas un avis juridique.
**Déjà fait** : textes de test retirés de l'app, sauvegarde et restauration vérifiées dans le simulateur (pas
encore sur un vrai iPhone), défauts trouvés corrigés, fiche et captures prêtes.

| # | Décision | Ce qu'il faut savoir | Ma recommandation |
|---|---|---|---|
| 1 | **Adresse dans l'app** | L'écran Confidentialité affiche encore mymoneygest@gmail.com, trois fois. Le site et la fiche donnent contact@mymoneygest.com. | **Remplacer par contact@.** Une seule adresse partout. |
| 2 | **Couper la mesure d'usage dans l'app** | Aujourd'hui, on s'y oppose par e-mail. Apple veut un accord, ou l'« intérêt légitime » du RGPD respecté en entier, et un retrait facile (règle 5.1.1(ii)). C'est notre deuxième risque de refus. | **Ajouter un interrupteur** dans l'écran Confidentialité, avec un lien vers la politique en ligne. |
| 3 | **« Trader » ou non en Europe (DSA)** | Apple ne décide pas pour toi. Si **oui** : adresse ou boîte postale, téléphone et e-mail affichés sur la fiche dans l'UE, avec un justificatif. Si **non** : rien à afficher, mais les acheteurs lisent que le droit de la consommation ne s'applique pas à leurs contrats avec toi. | **« Non » semble coller aujourd'hui** : ni revenu, ni publicité dans l'app, ni société. Deux points jouent en sens inverse : ta promotion sur six réseaux, et une intention de gagner de l'argent plus tard. Le choix se change. Donne la même réponse à Google, qui la demande avant février 2027. |
| 4 | **Ton nom ou une société** | À ton nom, « Patrick NGOUALA » s'affiche comme vendeur. Une société exige une entité légale et un numéro D-U-N-S ; un nom commercial seul est refusé. Apple veut que la « gestion d'argent » soit soumise par l'établissement qui la fournit (3.2.1(viii)), et les domaines très réglementés par une société (5.1.1(ix)). | **Commencer à ton nom.** MMG ne fournit aucun service financier, et les notes à l'examinateur le disent. Un refus reste possible : c'est le premier risque. On répond alors, ou tu passes en société. |
| 5 | **Moment de l'envoi** | Il faut d'abord : les décisions 1 et 2, le site sans « bêta », un nouveau build, un essai sur ton iPhone. Je n'ai pas trouvé de délai d'examen officiel, donc je n'en annonce pas. | **Envoyer une fois ces quatre points cochés**, avec mise en ligne manuelle. |
| 6 | **Pays de mise en vente** | L'app est en français seulement. | **Les pays francophones de ta cible d'abord**, pas les États-Unis. |
| 7 | **Textes et captures** | Nom, sous-titre, description, mots-clés et ordre des captures sont dans [FICHE.md](FICHE.md). | **Les lire à voix haute**, puis me dire ce qui sonne faux. |

## Ce que toi seul peux faire

- Te connecter à App Store Connect, et saisir mots de passe et codes.
- Répondre à la question « trader » et accepter les contrats.
- Donner ton téléphone de contact pour l'examen.
- Dire « oui » avant tout build et tout envoi.

## Dans l'ordre, le jour où tu dis oui

1. Je corrige l'app selon 1 et 2. 2. Codex met le site à jour. 3. Je lance le build.
4. Tu l'essaies sur ton iPhone, sauvegarde et restauration comprises. 5. On remplit la fiche. 6. Tu cliques sur « Envoyer ».
