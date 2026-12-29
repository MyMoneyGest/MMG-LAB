import { useRef } from 'react';
import { Linking, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import type { LayoutChangeEvent, ScrollView } from 'react-native';

import { AppHeader } from '@/components/app-header';
import { Card, Eyebrow, Screen } from '@/components/ui';
import { colors } from '@/constants/theme';
import { useStore } from '@/lib/store';

const CONTACT_EMAIL = 'contact@mymoneygest.com';
const PRIVACY_POLICY_URL = 'https://mymoneygest.com/confidentialite';

/** Le titre visé s'arrête sous l'en-tête, qui reste en haut de la page. */
const HEADER_ROOM = 96;
// Identifiant, titre, carte qui le porte, et s'il s'agit d'un sous-titre.
const CHAPTERS: readonly (readonly [string, string, string, boolean])[] = [
  ['editeur', 'Éditeur et contact', 'editeur', false],
  ['service', "Ce que MMG est, et n'est pas", 'service', false],
  ['conf', 'Données conservées sur ton téléphone', 'conf', false],
  ['compte', 'Ton compte, si tu en crées un', 'conf', true],
  ['mesure', "Mesure d'usage", 'conf', true],
  ['taux', 'Taux de conversion', 'conf', true],
  ['notifs', 'Notifications', 'conf', true],
  ['droits', 'Suppression et droits', 'conf', true],
  ['identifiant', 'Ton identifiant de suivi', 'conf', true],
  ['cgu', "Conditions d'utilisation", 'cgu', false],
];

export default function LegalScreen() {
  const installId = useStore((s) => s.installId);
  const measureUsage = useStore((s) => s.measureUsage);
  const setMeasureUsage = useStore((s) => s.setMeasureUsage);
  const scrollRef = useRef<ScrollView | null>(null);
  // Où commence chaque carte dans la page, et chaque sous-titre dans sa carte.
  const cards = useRef<Record<string, number>>({});
  const heads = useRef<Record<string, number>>({});
  const place = (id: string) => (event: LayoutChangeEvent) => {
    cards.current[id] = event.nativeEvent.layout.y;
  };
  const head = (id: string) => (event: LayoutChangeEvent) => {
    heads.current[id] = event.nativeEvent.layout.y;
  };
  const jump = (id: string) => {
    const chapter = CHAPTERS.find(([key]) => key === id);
    if (!chapter) return;
    const y = (cards.current[chapter[2]] ?? 0) + (heads.current[id] ?? 0) - HEADER_ROOM;
    scrollRef.current?.scrollTo({ y: Math.max(0, y), animated: true });
  };
  return (
    <Screen scrollRef={scrollRef}>
      <AppHeader showBack />

      {/* La page est longue (Patrick, 29/12/2026) : on voit d'abord tout ce qu'elle contient,
          et un toucher mène à la partie voulue. */}
      <Card>
        <Eyebrow>Sommaire</Eyebrow>
        {CHAPTERS.map(([id, label, , sub], index) => (
          <Pressable
            key={id}
            accessibilityRole="link"
            onPress={() => jump(id)}
            style={({ pressed }) => [
              styles.chapter,
              sub && styles.chapterSub,
              index === CHAPTERS.length - 1 && styles.chapterLast,
              pressed && styles.linkPressed,
            ]}>
            <Text style={[styles.chapterLabel, sub && styles.chapterLabelSub]}>{label}</Text>
            <Text style={styles.chapterArrow}>›</Text>
          </Pressable>
        ))}
      </Card>

      <View onLayout={place('editeur')}>
      <Card>
        <Eyebrow>Informations</Eyebrow>
        <Text style={styles.title}>Éditeur et contact</Text>
        <Text style={styles.paragraph}>
          MMG est éditée sous le nom MyMoneyGest par Patrick NGOUALA, responsable du
          traitement des données au sens du RGPD. Pour toute question sur l'app, tes données
          ou les présentes conditions, écris à :
        </Text>
        <Text selectable style={styles.contact}>{CONTACT_EMAIL}</Text>
      </Card>
      </View>

      <View onLayout={place('service')}>
      <Card>
        <Eyebrow>Le service</Eyebrow>
        <Text style={styles.title}>Ce que MMG est, et n'est pas</Text>
        <Text style={styles.paragraph}>
          MMG est un outil de méthode pour préparer et suivre des projets d'épargne manuels.
          MMG n'est pas une banque, n'est pas connectée à ta banque et ne détient aucun fonds.
          L'app marche en entier sans compte. Tes mises de côté restent toujours réalisées par
          toi, avec le moyen que tu utilises habituellement.
        </Text>
      </Card>
      </View>

      <View onLayout={place('conf')}>
      <Card>
        <Eyebrow>Confidentialité</Eyebrow>
        <Text style={styles.title}>Données conservées sur ton téléphone</Text>
        <Text style={styles.paragraph}>
          Ton prénom si tu l'indiques, ton budget global, les noms et montants de tes projets, le support d'épargne que tu peux
          indiquer, le solde réel que tu confirmes pour chaque projet,
          l'historique de tes versements et les petites notes de tes imprévus sont stockés localement sur ton téléphone. Les anciens
          retraits éventuellement enregistrés restent lisibles dans leur historique. Sans compte, ces
          informations ne sont pas envoyées à MMG. Dans tous les cas, MMG ne collecte aucune
          donnée bancaire.
        </Text>
        <Pressable
          accessibilityRole="link"
          hitSlop={8}
          onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)}
          style={({ pressed }) => [styles.link, pressed && styles.linkPressed]}>
          <Text style={styles.linkLabel}>Lire la politique de confidentialité en ligne ›</Text>
        </Pressable>

        <Text onLayout={head('compte')} style={styles.section}>Ton compte, si tu en crées un</Text>
        <Text style={styles.paragraph}>
          Le compte est facultatif. Si tu en crées un, MMG garde sur son serveur, hébergé par
          Supabase, ton adresse e-mail et une copie de ce que tu notes dans l'app : ton prénom si
          tu l'indiques, tes projets, tes montants, tes versements, tes notes, ton budget et tes
          réglages. Cette copie sert à une seule chose : te les rendre si tu perds ou changes de
          téléphone. Ton adresse sert à te connecter, et à t'envoyer un lien si tu oublies ton
          mot de passe, par un prestataire d'envoi d'e-mails. Ton mot de passe n'est jamais
          gardé en clair, ni sur le serveur ni sur ton téléphone.
        </Text>
        <Text style={styles.paragraph}>
          Chaque compte n'a accès qu'à ses propres données, et elles sont chiffrées pendant leur
          trajet. Il n'y a pas de code secret que toi seul connaîtrais, car l'oublier te ferait
          tout perdre : MyMoneyGest a donc techniquement la possibilité de les lire. Elles ne sont
          ni vendues, ni utilisées pour la publicité, et MyMoneyGest ne les rapproche pas de la
          mesure d'usage décrite ci-dessous.
        </Text>
        <Text style={styles.paragraph}>
          La base légale est la fourniture du service que tu demandes en créant ce compte. La
          copie est gardée tant que le compte existe. Tu peux le supprimer à tout moment, derrière le
          rond en haut à gauche de l'écran : ton adresse et la copie sont alors effacées du serveur,
          et tes projets restent sur ton téléphone. Si tu n'as plus l'app, écris à
          contact@mymoneygest.com depuis l'adresse de ton compte.
        </Text>

        <Text onLayout={head('mesure')} style={styles.section}>Mesure d'usage</Text>
        <View style={styles.measureRow}>
          <View style={styles.measureCopy}>
            <Text style={styles.measureTitle}>Autoriser la mesure d'usage</Text>
            <Text style={styles.measureText}>
              {measureUsage
                ? "Activée. Elle aide à améliorer l'app, sans aucun montant ni nom de projet."
                : "Coupée. Plus aucun événement n'est envoyé depuis ce téléphone."}
            </Text>
          </View>
          <Switch
            accessibilityLabel="Autoriser la mesure d'usage"
            accessibilityState={{ checked: measureUsage }}
            value={measureUsage}
            onValueChange={setMeasureUsage}
            trackColor={{ false: colors.border, true: colors.cardSoftBorder }}
            thumbColor={measureUsage ? colors.accent : colors.card}
            ios_backgroundColor={colors.border}
          />
        </View>
        <Text style={styles.paragraph}>
          Pour vérifier la fiabilité du rituel et améliorer l'app, MMG transmet à Supabase des
          événements techniques pseudonymisés, avec leur date et leur heure : ouverture de
          l'app, étape atteinte dans le parcours de création, création ou suppression d'un
          projet, versement confirmé, rappel ouvert ou reporté, petit point affiché,
          confirmation périodique du solde et choix face à une proposition de réajustement.
          Le solde réel n'est jamais transmis. Ces événements sont reliés à un identifiant
          d'installation aléatoire, pas à un nom, une adresse e-mail ou un compte.
        </Text>
        <Text style={styles.paragraph}>
          Les événements peuvent contenir l'identifiant technique du projet, sa catégorie
          générale, le rythme et le mode guidé ou libre choisis, le pays et la devise
          sélectionnés dans MMG, ainsi que le nombre de jours avant le démarrage d'un projet
          différé, jamais sa date exacte. Ils indiquent aussi si les notifications sont
          autorisées sur ce téléphone, afin de distinguer un rappel ignoré d'un rappel qui n'a
          jamais pu partir, par quel chemin un rappel a été ouvert (depuis la notification
          ou depuis l'app) et si un versement a été confirmé en un geste ou avec un autre
          montant, sans jamais dire lequel. Ils peuvent enfin contenir le système du téléphone,
          la version de l'app et son canal de distribution, qui décrivent le logiciel et non la
          personne. Aucune donnée liée à l'argent n'est transmise : ni les montants, même
          approximatifs, ni le nom des projets, ni le détail du budget. Ces données ne servent
          ni à la publicité ni à la revente.
        </Text>
        <Text style={styles.paragraph}>
          Si une erreur ferme l'app, MMG garde sur ton téléphone une courte note technique : le
          message de l'erreur, l'endroit du code, l'écran concerné, l'heure et la version du
          système. Elle part à l'ouverture suivante, reliée au même identifiant d'installation.
          MMG retire d'abord du message ton prénom, les noms de tes projets, les lieux d'épargne
          que tu as notés, les notes de tes imprévus, les montants et tout autre nombre, sauf les codes d'erreur. Si la mesure
          est coupée, cette note n'est ni envoyée ni conservée.
        </Text>
        <Text style={styles.paragraph}>
          La base légale de cette mesure est l'intérêt légitime de MyMoneyGest à vérifier la
          fiabilité du rituel et à améliorer l'app, sans traiter aucune donnée personnelle
          identifiante. Tu peux t'y opposer à tout moment, sans te justifier : coupe
          l'interrupteur ci-dessus. Plus aucun événement ne part alors de ce téléphone, ceux
          qui attendaient d'être envoyés sont effacés, et l'app fonctionne comme avant. Ce
          choix est propre à ce téléphone : il est à refaire si tu en changes ou si tu
          réinstalles l'app. Ces événements pseudonymisés sont conservés 12 mois au maximum,
          puis supprimés.
        </Text>

        <Text onLayout={head('taux')} style={styles.section}>Taux de conversion</Text>
        <Text style={styles.paragraph}>
          Si tu changes de devise, MMG peut proposer un taux indicatif. La parité euro/franc
          CFA est calculée localement. Lorsqu'un taux avec le dollar est nécessaire, MMG
          consulte la paire EUR/USD publiée par la Banque centrale européenne via le service
          Frankfurter. Aucun budget, projet, solde ni montant personnel n'est envoyé ; la
          requête réseau transmet seulement la paire de devises et les informations techniques
          habituelles d'une connexion Internet. Tu peux toujours saisir ton propre taux ou
          choisir de ne pas convertir les valeurs.
        </Text>

        <Text onLayout={head('notifs')} style={styles.section}>Notifications</Text>
        <Text style={styles.paragraph}>
          La permission de notification est demandée lors de la création du premier projet.
          Les rappels sont programmés localement sur le téléphone et servent uniquement au
          rituel choisi. Entre deux rappels du mois, l'app envoie aussi de petits points
          facultatifs : tous les trois jours pendant les deux premières semaines d'un projet,
          puis une fois par semaine, avec un mot aux fêtes, au Nouvel An et à la rentrée. Ils sont
          actifs par défaut. Sur la fiche d'un projet, tu
          peux en choisir la fréquence ou ne garder que le rappel du mois. Ils sont eux aussi
          programmés sur le téléphone, et une ouverture venue de là n'est pas comptée dans la
          mesure de rétention. Tu peux désactiver les notifications dans les réglages de ton téléphone ;
          cela n'efface pas tes projets, mais empêche les rappels et leur report.
        </Text>

        <Text onLayout={head('droits')} style={styles.section}>Suppression et droits</Text>
        <Text style={styles.paragraph}>
          Tu peux supprimer un projet et son historique depuis le menu de l'app. Supprimer
          l'application retire ses données locales actives du téléphone ; selon tes réglages,
          la sauvegarde de ton téléphone (iCloud ou Google) peut toutefois en conserver une
          copie, dans ton propre espace Apple ou Google. MMG n'y a pas accès. Supprimer
          l'application ne supprime pas ton compte MMG : fais-le avant, dans Mon compte, ou
          écris à {CONTACT_EMAIL}.
        </Text>
        <Text style={styles.paragraph}>
          Couper la mesure d'usage n'efface pas les événements déjà envoyés. Pour les faire
          effacer, ou pour toute question à leur sujet, écris à {CONTACT_EMAIL}. Tu peux
          également adresser une réclamation à la CNIL.
        </Text>

        <Text onLayout={head('identifiant')} style={styles.section}>Ton identifiant de suivi</Text>
        <Text style={styles.paragraph}>
          Pour qu'une demande d'accès ou d'effacement puisse être rattachée à tes événements,
          joins cet identifiant à ton message (il ne révèle aucune donnée personnelle) :
        </Text>
        <Text selectable style={styles.trackingId}>{installId}</Text>
      </Card>
      </View>

      <View onLayout={place('cgu')}>
      <Card>
        <Eyebrow>CGU</Eyebrow>
        <Text style={styles.title}>Conditions d'utilisation</Text>
        <Text style={styles.paragraph}>
          MMG t'aide à préparer et suivre tes propres projets. En utilisant l'application, tu
          acceptes les présentes conditions. Les fonctionnalités peuvent évoluer, être
          corrigées ou être temporairement indisponibles.
        </Text>
        <Text style={styles.paragraph}>
          Les plans et diagnostics sont des estimations fondées sur les informations que tu
          saisis. Ils ne constituent pas un conseil financier, fiscal ou juridique. Tu restes
          responsable de vérifier les montants et dates, puis d'effectuer toi-même les
          opérations nécessaires avec ton moyen d'épargne habituel.
        </Text>
        <Text style={styles.paragraph}>
          Les taux de change proposés sont indicatifs et peuvent différer du taux réellement
          appliqué par une banque, un opérateur ou un service de paiement. Avant une conversion,
          MMG affiche le taux et un aperçu : tu restes responsable de les vérifier et de les
          valider.
        </Text>
        <Text style={styles.paragraph}>
          Utilise MMG uniquement à des fins personnelles et licites. L'équipe MyMoneyGest
          apporte un soin raisonnable au fonctionnement du service, sans pouvoir garantir une
          disponibilité continue. La version des conditions affichée dans l'app est la version
          applicable.
        </Text>
      </Card>
      </View>
      <Pressable
        accessibilityRole="button"
        hitSlop={8}
        onPress={() => scrollRef.current?.scrollTo({ y: 0, animated: true })}
        style={({ pressed }) => [styles.top, pressed && styles.linkPressed]}>
        <Text style={styles.topLabel}>↑ Revenir au sommaire</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 28, fontWeight: '800', color: colors.text, lineHeight: 35, marginBottom: 12 },
  section: { fontSize: 20, fontWeight: '800', color: colors.text, marginTop: 10, marginBottom: 8 },
  paragraph: { fontSize: 16, color: colors.textSecondary, lineHeight: 24, marginBottom: 12 },
  link: { alignSelf: 'flex-start', marginBottom: 12 },
  linkPressed: { opacity: 0.6 },
  chapter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  chapterSub: { paddingLeft: 16 },
  chapterLast: { borderBottomWidth: 0, paddingBottom: 0 },
  chapterLabel: { flex: 1, fontSize: 16, lineHeight: 22, fontWeight: '700', color: colors.text },
  chapterLabelSub: { fontWeight: '400', color: colors.textSecondary },
  chapterArrow: { fontSize: 18, color: colors.textSecondary },
  top: { alignSelf: 'center', paddingVertical: 12, marginTop: 4 },
  topLabel: { fontSize: 16, fontWeight: '700', color: colors.accent },
  linkLabel: { fontSize: 16, fontWeight: '700', color: colors.accent, lineHeight: 24 },
  measureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.cardSoft,
    borderWidth: 1,
    borderColor: colors.cardSoftBorder,
    borderRadius: 15,
    padding: 14,
    marginBottom: 14,
  },
  measureCopy: { flex: 1, minWidth: 0 },
  measureTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  measureText: { fontSize: 14, color: colors.textSecondary, lineHeight: 20, marginTop: 4 },
  contact: { fontSize: 18, fontWeight: '800', color: colors.accent, marginBottom: 4 },
  trackingId: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
    fontFamily: 'monospace',
    backgroundColor: colors.cardSoft,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
});
