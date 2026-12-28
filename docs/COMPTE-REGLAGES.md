# Le compte facultatif : réglages à faire hors de l'app

Écrit le 28 décembre 2026. L'app est prête ; sans ces réglages, « Mon compte » ne marche pas.

**Fait le 28 décembre 2026 au soir, dans le projet MMG-LAB : les points 1 à 4.**

- Point 1 : fichier SQL passé et vérifié, table de mesure intacte. Région relevée : `eu-west-1` (Irlande), offre gratuite.
- Point 2 : adresse du site et adresse de retour `mmg://connexion` posées.
- Point 3 : envoi par Resend (offre gratuite, 3 000 e-mails par mois, 100 par jour partagés avec un autre projet du même
  compte). Domaine `mymoneygest.com` vérifié (trois enregistrements ajoutés chez l'hébergeur du domaine), expéditeur
  `contact@mymoneygest.com`. Plafond d'envoi de Supabase relevé à 100 e-mails par heure.
- Point 4 : les deux modèles en français, objet « Ton lien pour ouvrir MMG ».
- Essai réel sur un téléphone Android : e-mail reçu, compte créé, sauvegarde enregistrée.

**Restent les points 5 et 6.**
Aucune clé secrète n'est nécessaire dans l'app ni dans ce dépôt, qui est public.

## 1. La base (Supabase, éditeur SQL)

Coller [`supabase/migrations/20261228170000_compte_facultatif.sql`](../supabase/migrations/20261228170000_compte_facultatif.sql).
Le fichier ne touche ni n'efface la table de mesure, et se rejoue sans danger.

## 2. Le retour vers l'app (Supabase, Authentication, URL Configuration)

- Ajouter exactement `mmg://connexion` aux adresses de retour autorisées.
- Adresse du site : `https://mymoneygest.com`.

## 3. L'envoi des e-mails (indispensable)

L'envoi intégré à Supabase se limite à deux messages par heure, et seulement vers l'équipe du projet. Il faut donc :

- un service d'envoi d'e-mails (compte à ouvrir par Patrick) ;
- les lignes DNS qu'il demande sur `mymoneygest.com` (SPF, DKIM, DMARC), pour ne pas finir en indésirable ;
- ses identifiants SMTP dans Supabase, saisis par Patrick ;
- la limite d'envoi relevée au-dessus des 30 e-mails par heure posés par défaut.

## 4. Les deux modèles d'e-mail (Authentication, Email Templates)

Le même texte dans « Confirm signup » (première fois) et « Magic Link » (les suivantes).

Objet : `Ton lien pour ouvrir MMG`

```html
<h2>Ton lien de connexion</h2>
<p>Touche ce bouton sur le téléphone où tu utilises MMG. Il sert une seule fois, pendant une heure.</p>
<p><a href="{{ .ConfirmationURL }}">Ouvrir MMG</a></p>
<p>Tu n'as rien demandé ? Ignore ce message, il ne se passera rien.</p>
```

**À surveiller** : certaines messageries d'entreprise ouvrent les liens toutes seules, et un lien ne sert qu'une fois. Si
des personnes voient « Ce lien ne marche plus » du premier coup, il faudra une page intermédiaire sur le site.

## 5. À relever dans Supabase, pour la page de confidentialité

- la région où sont rangées les données ;
- la durée de conservation des journaux (adresses IP) et des copies de secours.

## 6. Avant l'envoi à Apple et à Google

- Site (publié par Codex) : page de confidentialité à jour, et une page « Supprimer mon compte ». Google la demande en
  plus du bouton dans l'app, pour quelqu'un qui a déjà désinstallé MMG. Le paquet est prêt, hors dépôt :
  `MMG-Site-Avant-App-Store-Claude-Code-28dec-V02`, avec trois blancs à remplir (nom du service d'envoi, durée des
  copies de secours, date).
- Cette page engage Patrick : une demande reçue par e-mail se traite à la main, sous trente jours, en supprimant
  l'utilisateur dans Supabase.
- App Store Connect : cinq types de données en plus, voir la partie 5 de [`app-store/FICHE.md`](app-store/FICHE.md).
- Google Play : « Sécurité des données » à jour, avec l'adresse de cette page.
- Essai réel : créer un compte, changer de téléphone, supprimer le compte.

## 7. Ce qui a été essayé, et ce qui ne l'a pas été

Essayé le 28 décembre 2026 sur un simulateur iPhone, contre un faux serveur local qui applique le vrai fichier SQL :
création du compte, lien, première sauvegarde, coupure du réseau et reprise seule, deux versions à départager,
connexion expirée puis reconnexion, app désinstallée puis réinstallée, suppression, déconnexion.

**Jamais essayé** : le vrai Supabase, un vrai e-mail, un vrai iPhone, Android. Tant que les réglages 1 à 4 ne sont
pas faits, « Recevoir mon lien » ne peut pas aboutir, y compris sur les simulateurs de développement.

## 8. Limites connues de cette première version

- Deux téléphones en même temps : chacun suit le compte à l'ouverture s'il n'a rien noté entre-temps ; sinon l'app
  demande lesquels garder. Il n'y a pas de fusion.
- La mesure d'usage et la copie du compte contiennent toutes deux l'identifiant technique des projets. MMG s'engage à
  ne pas les rapprocher (page légale), mais rien ne l'empêche techniquement. Un identifiant séparé pour la mesure est
  à prévoir, sans casser les relevés existants.
