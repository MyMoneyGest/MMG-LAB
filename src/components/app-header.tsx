import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '@/constants/theme';
import { scheduleTestReminder } from '@/lib/notifications';
import { remainingAmount, suggestedAmount } from '@/lib/plan';
import { useStore } from '@/lib/store';
import { TEST_TOOLS_ENABLED } from '@/lib/test-tools';
import { useMoney } from '@/lib/use-money';
import { AppDialog } from './app-dialog';
import type { AppDialogTone } from './app-dialog';
import { MenuModal } from './menu-modal';
import { TipTarget } from './screen-tips';

export function AppHeader({
  showBack,
  currentGoalId,
  title = 'MMG',
  titleSerif = false,
  subtitle,
  showTestMark = !showBack,
  fallbackHref = '/',
  onBack,
  greeting = false,
}: {
  showBack?: boolean;
  currentGoalId?: string;
  title?: string;
  /** Titre en serif éditorial : réservé au nom du projet sur sa fiche. */
  titleSerif?: boolean;
  subtitle?: string;
  showTestMark?: boolean;
  /** Destination du retour quand il n'y a pas d'historique de navigation
   * (écran atteint par un `replace`, ex. premier lancement). */
  fallbackHref?: Href;
  /** Remplace la navigation arrière : pour un écran à étapes internes, où
   * « retour » veut dire revenir à l'étape précédente, pas quitter l'écran. */
  onBack?: () => void;
  /** Salutation à gauche, marque à droite : réservé à la fiche projet. */
  greeting?: boolean;
}) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [testPending, setTestPending] = useState(false);
  const [dialog, setDialog] = useState<{
    title: string;
    message: string;
    tone: AppDialogTone;
  } | null>(null);
  const goals = useStore((s) => s.goals);
  const lastViewedGoalId = useStore((s) => s.lastViewedGoalId);
  const userName = useStore((s) => s.userName);
  // L'exemple s'ouvre aussi depuis l'accueil, avant le choix du pays : le menu y
  // mènerait à une création sans devise. Il apparaît une fois le pays choisi.
  const hasCountry = useStore((s) => Boolean(s.country));
  const { currencyCode } = useMoney();

  const preferredGoal =
    goals.find((goal) => goal.id === currentGoalId) ??
    goals.find((goal) => goal.id === lastViewedGoalId);
  const testGoal =
    (preferredGoal && remainingAmount(preferredGoal) > 0 ? preferredGoal : undefined) ??
    goals.find((goal) => remainingAmount(goal) > 0) ??
    preferredGoal;

  const testNotification = async () => {
    if (testPending) return;
    if (!testGoal) {
      setDialog({
        title: 'Aucun projet à tester',
        message: 'Crée d’abord un projet, puis maintiens le M à nouveau.',
        tone: 'info',
      });
      return;
    }
    setTestPending(true);
    try {
      const result = await scheduleTestReminder(testGoal, suggestedAmount(testGoal, undefined, currencyCode));
      if (result.ok) {
        setDialog({
          title: 'Rappel test programmé',
          message: `Il apparaîtra dans 15 secondes pour « ${testGoal.name} ». Déplie la notification pour voir les trois actions.`,
          tone: 'success',
        });
      } else if (result.reason === 'unsupported') {
        setDialog({
          title: 'Test indisponible ici',
          message:
            'Utilise le dev build Android : les notifications ne sont pas disponibles sur le web ni dans Expo Go Android.',
          tone: 'info',
        });
      } else if (result.reason === 'permission') {
        setDialog({
          title: 'Notifications désactivées',
          message: 'Autorise les notifications MMG dans les réglages du téléphone.',
          tone: 'danger',
        });
      } else if (result.reason === 'completed') {
        setDialog({
          title: 'Projet déjà atteint',
          message: 'Choisis un projet qui a encore un montant à financer.',
          tone: 'info',
        });
      } else {
        setDialog({
          title: 'Test non programmé',
          message: 'Une erreur est survenue. Réessaie dans quelques instants.',
          tone: 'danger',
        });
      }
    } finally {
      setTestPending(false);
    }
  };

  // Variante « accueil » (fiche projet) : une salutation à gauche, la marque
  // à droite en guise d'accès au menu. Pas de flèche retour — c'est l'écran
  // d'arrivée de l'app, il n'y a rien derrière.
  if (greeting) {
    return (
      <>
        <View style={styles.greetingRow}>
          <View style={styles.greetingCopy}>
            {/* Sans prénom, une seule ligne : « Bonjour, » suivi du nom du
                projet donnerait « Bonjour, Déménagement ». */}
            {userName ? <Text style={styles.greetingHello}>Bonjour,</Text> : null}
            <Text numberOfLines={1} style={styles.greetingName}>
              {userName ? `${userName} ✨` : 'Bonjour ✨'}
            </Text>
          </View>
          <TipTarget tip="menu">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ouvrir le menu"
              accessibilityHint={
                TEST_TOOLS_ENABLED ? 'Maintenir appuyé pour un rappel test' : undefined
              }
              delayLongPress={700}
              disabled={testPending}
              onPress={() => setMenuOpen(true)}
              onLongPress={TEST_TOOLS_ENABLED ? testNotification : undefined}
              style={[styles.greetingBadge, testPending && styles.logoPending]}>
              <Text style={styles.greetingBadgeLetter}>M</Text>
            </Pressable>
          </TipTarget>
          <MenuModal
            visible={menuOpen}
            onClose={() => setMenuOpen(false)}
            currentGoalId={currentGoalId}
          />
        </View>
        <AppDialog
          visible={dialog !== null}
          eyebrow="Rappel test"
          title={dialog?.title ?? ''}
          message={dialog?.message ?? ''}
          tone={dialog?.tone}
          onClose={() => setDialog(null)}
        />
      </>
    );
  }

  return (
    <>
      <View style={styles.row}>
      {showBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retour"
          style={styles.iconButton}
          onPress={() =>
            onBack
              ? onBack()
              : router.canGoBack()
                ? router.back()
                : router.replace(fallbackHref)
          }>
          <Text style={styles.iconLabel}>‹</Text>
        </Pressable>
      ) : showTestMark ? (
        TEST_TOOLS_ENABLED ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Programmer un rappel test"
            accessibilityHint="Maintenir appuyé pour recevoir un rappel dans 15 secondes"
            delayLongPress={700}
            disabled={testPending}
            onLongPress={testNotification}
            style={[styles.logo, testPending && styles.logoPending]}>
            <Text style={styles.logoLetter}>M</Text>
          </Pressable>
        ) : (
          // Distribution : le M reste un simple élément de marque. Le rappel de test
          // (appui long) est réservé au dev et aux builds de test explicites, car ses
          // actions Fait/Modifier/Reporter modifieraient le vrai plan de l'utilisateur.
          <View style={styles.logo}>
            <Text style={styles.logoLetter}>M</Text>
          </View>
        )
      ) : (
        <View style={styles.iconPlaceholder} />
      )}
      <View style={styles.heading}>
        <Text numberOfLines={1} style={[styles.title, titleSerif && styles.titleSerif]}>
          {title}
        </Text>
        {subtitle ? <Text numberOfLines={1} style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {hasCountry ? (
        <TipTarget tip="menu">
          <Pressable accessibilityRole="button" accessibilityLabel="Ouvrir le menu" style={styles.iconButton} onPress={() => setMenuOpen(true)}>
            <Text style={[styles.iconLabel, { letterSpacing: 1, fontSize: 20 }]}>⋯</Text>
          </Pressable>
        </TipTarget>
      ) : (
        <View style={styles.iconPlaceholder} />
      )}
        <MenuModal visible={menuOpen} onClose={() => setMenuOpen(false)} currentGoalId={currentGoalId} />
      </View>
      <AppDialog
        visible={dialog !== null}
        eyebrow="Rappel test"
        title={dialog?.title ?? ''}
        message={dialog?.message ?? ''}
        tone={dialog?.tone}
        onClose={() => setDialog(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
    marginBottom: 18,
  },
  logo: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoLetter: { color: '#FFFFFF', fontSize: 21, fontWeight: '800' },
  logoPending: { opacity: 0.65 },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16,
  },
  greetingCopy: { flex: 1 },
  greetingHello: { fontSize: 15, color: colors.textSecondary },
  greetingName: {
    fontFamily: fonts.serifItalic,
    fontSize: 26,
    lineHeight: 33,
    color: colors.text,
  },
  greetingBadge: {
    width: 46,
    height: 46,
    borderRadius: 16,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  greetingBadgeLetter: { fontFamily: fonts.serifBold, fontSize: 22, color: colors.accent },
  heading: { flex: 1 },
  title: { fontSize: 18, fontWeight: '800', color: colors.text },
  titleSerif: { fontFamily: fonts.serifBold, fontSize: 20, fontWeight: '400' },
  subtitle: { fontSize: 12, fontWeight: '600', color: colors.textSecondary, marginTop: 1 },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPlaceholder: { width: 40, height: 40 },
  iconLabel: { fontSize: 24, fontWeight: '700', color: colors.text, marginTop: -2 },
});
