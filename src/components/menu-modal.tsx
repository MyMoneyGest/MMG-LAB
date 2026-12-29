import { useGlobalSearchParams, useNavigation, usePathname, useRouter } from 'expo-router';
import type { NativeStackNavigationProp } from 'expo-router';
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Animated,
  Linking,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Modal } from '@/components/app-modal';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, radius } from '@/constants/theme';
import { describeBackup, type BackupFile } from '@/lib/backup';
import { BUILD_LABEL } from '@/lib/build-info';
import { accountAvailable } from '@/lib/account-client';
import { accountMenuValue } from '@/lib/account-copy';
import { useAccountSync } from '@/lib/account-sync';
import { hapticDestructive } from '@/lib/haptics';
import {
  exportBackup,
  pickBackup,
  restoreBackup,
  type RestoredReminders,
} from '@/lib/backup-io';
import { awaitMenuReturn, takeMenuReturn } from '@/lib/menu-return';
import { progressText, remainingAmount } from '@/lib/plan';
import { useRestoreReport } from '@/lib/restore-report';
import { useStore } from '@/lib/store';
import { TEST_TOOLS_ENABLED } from '@/lib/test-tools';
import { useGoalDeletion } from '@/lib/use-goal-deletion';
import { useMoney } from '@/lib/use-money';
import { DeleteGoalDialog } from './delete-goal-dialog';
import { AppDialog } from './app-dialog';
import { Fold } from './fold';
import { Button } from './ui';

// Switcher de projets + navigation générale, accessible depuis tous les écrans.
// Chaque ligne porte un « Supprimer » discret : c'est d'ici qu'on gère ses
// projets, y compris pour en retirer un. La confirmation passe par un dialogue
// (action définitive), et l'écran « Ajuster » propose la même action.
//
// Choisir l'écran où l'on se trouve déjà ferme simplement le menu. Sans ça
// chaque sélection empilait une copie de l'écran courant, et il fallait ensuite
// autant de retours qu'on avait tapé pour ressortir.
//
// Revenir d'une page ouverte d'ici, ou annuler une de ses fenêtres, rouvre le menu tel
// qu'on l'avait laissé (`src/lib/menu-return.ts`).
//
// Un `Pressable` est par défaut UN élément pour le lecteur d'écran, et sur iPhone
// il cache tout ce qu'il contient. Le fond et la feuille ne servent qu'à fermer
// au toucher : ils portent donc `accessible={false}`, ici comme dans toutes les
// fenêtres bâties ainsi. Sans ça, VoiceOver ne lisait aucune entrée du menu.

/** La section « MMG en vidéo » du site, et non son accueil : on arrive sur les vidéos. */
const GUIDES_URL = 'https://mymoneygest.com/#guides';

const RESTORED_REMINDERS_COPY: Record<RestoredReminders, string> = {
  scheduled: 'Tes rappels ont été reprogrammés sur ce téléphone.',
  blocked:
    'Les notifications sont coupées pour MMG : autorise-les dans les réglages du téléphone pour recevoir tes rappels.',
  none: '',
};

/**
 * Ce que l'on dit AVANT d'ouvrir la feuille de partage ou le sélecteur de
 * fichiers. Les deux lignes du menu partaient directement dans un écran du
 * système, sans dire ce qu'est une sauvegarde ni ce que la restauration
 * remplace (Patrick, 26/12/2026). On explique d'abord, on ouvre ensuite.
 */
const BACKUP_INTRO = {
  export: {
    eyebrow: 'Sauvegarde',
    title: 'Emporter tes données',
    message:
      "Sans compte, tout ce que tu notes dans MMG reste sur ce téléphone. Si tu le perds, le changes ou désinstalles l'app, l'historique peut partir avec lui.\n\nCette sauvegarde crée un fichier daté avec tes projets, tes versements et tes réglages. Tu choisis ensuite où l'envoyer : Fichiers, un espace en ligne, ou un e-mail à toi-même.",
    confirmLabel: 'Créer le fichier',
    loadingLabel: 'Préparation du fichier…',
  },
  import: {
    eyebrow: 'Restauration',
    title: 'Reprendre une sauvegarde',
    message:
      "Choisis un fichier de sauvegarde MMG, par exemple celui envoyé depuis ton ancien téléphone.\n\nRien n'est remplacé tout de suite : MMG te montre d'abord ce que contient le fichier, puis te demande de confirmer. Tes projets actuels sur ce téléphone seraient alors remplacés.",
    confirmLabel: 'Choisir le fichier',
    loadingLabel: 'Ouverture…',
  },
} as const;

/**
 * Identifie l'écran affiché, pour reconnaître celui qu'on occupe déjà.
 * `pathname` ne suffit pas partout : l'écran pays sert à la fois d'accueil et
 * de réglage, et seul le paramètre `settings` les distingue.
 */
function screenKey(pathname: string, params: { settings?: string }): string {
  if (pathname === '/onboarding/country') {
    return params.settings === '1' ? 'country-settings' : 'country-welcome';
  }
  return pathname;
}

/**
 * Cinq lignes au lieu de onze (Patrick, 28/12/2026 : « plusieurs pourraient se rejoindre »).
 * Ce qui sert rarement se range dans une partie qui s'ouvre sur place. « Mes données » garde sa
 * propre ligne : une sauvegarde oubliée, c'est tout l'historique perdu avec le téléphone.
 */
type MenuGroup = 'help' | 'settings' | 'data';

const GROUP_OF_SCREEN: Record<string, MenuGroup> = {
  '/example': 'help',
  'country-settings': 'settings',
};

/** Si l'écran ne signale pas la fin de son glissement, le menu n'attend pas plus. */
const RETURN_FALLBACK_MS = 800;

export function MenuModal({
  visible,
  onClose,
  onReopen,
  currentGoalId,
  here,
}: {
  visible: boolean;
  onClose: () => void;
  /** Le menu revient de lui-même, après un retour sans rien avoir changé. */
  onReopen: () => void;
  currentGoalId?: string;
  /** Remplace le chemin pour dire où l'on est : un onglet n'a pas le sien. */
  here?: string;
}) {
  const { money, glance } = useMoney();
  const router = useRouter();
  const pathname = usePathname();
  // `useGlobalSearchParams` et non `useLocalSearchParams` : ce dernier renvoyait
  // `settings: undefined` sur /onboarding/country?settings=1, et l'écran de
  // réglage passait alors pour l'écran d'accueil — donc il s'empilait quand même.
  const searchParams = useGlobalSearchParams<{ settings?: string }>();
  const currentKey = here ?? screenKey(pathname, searchParams);
  const insets = useSafeAreaInsets();
  const goals = useStore((s) => s.goals);
  const accountLinked = useStore((s) => Boolean(s.account));
  const accountEmail = useStore((s) => s.account?.email);
  const accountStatus = useAccountSync((s) => s.status);
  const pendingEvents = useStore((s) => s.pendingEvents);
  const lastTrackFailure = useStore((s) => s.lastTrackFailure);
  const replayTips = useStore((s) => s.replayTips);
  const { goalToDelete, deletePending, deleteError, askDelete, closeDelete, confirmDelete } =
    useGoalDeletion({ navigate: 'replace' });
  const activeGoal = currentGoalId ? goals.find((goal) => goal.id === currentGoalId) : undefined;
  // L'ordre choisi par la personne. Replié, le menu garde tout de même le projet ouvert en vue.
  const orderedGoals = goals;

  // Une seule partie ouverte à la fois. Le menu rouvert repart fermé, sauf la partie de
  // l'écran où l'on se trouve : elle porte la pastille « Ici ».
  const scrollRef = useRef<ScrollView>(null);
  // Tirer la fenêtre vers le bas la ferme (Patrick, 29/12/2026). Seulement quand la liste est
  // tout en haut : plus bas, le même geste fait défiler. La fenêtre suit le doigt.
  const pull = useRef(new Animated.Value(0)).current;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const pullDown = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_event, gesture) =>
        scrolled.current <= 0 && gesture.dy > 6 && gesture.dy > Math.abs(gesture.dx) * 1.5,
      onPanResponderMove: (_event, gesture) => pull.setValue(Math.max(0, gesture.dy)),
      onPanResponderRelease: (_event, gesture) => {
        if (gesture.dy > 90 || gesture.vy > 0.8) closeRef.current();
        else Animated.spring(pull, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
      },
      onPanResponderTerminate: () => pull.setValue(0),
    }),
  ).current;
  useEffect(() => {
    if (!visible) return;
    pull.setValue(0);
    // Le menu se rouvre replié, sauf quand on revient d'une page qu'il avait ouverte.
    if (returnTo.current === null) setAllGoalsShown(false);
  }, [visible, pull]);
  // Au-delà de cinq projets, le menu en montre quatre et déplie le reste à la demande.
  const [allGoalsShown, setAllGoalsShown] = useState(false);
  const shownGoals =
    allGoalsShown || orderedGoals.length <= 5
      ? orderedGoals
      : activeGoal && orderedGoals.indexOf(activeGoal) > 3
        ? [...orderedGoals.slice(0, 3), activeGoal]
        : orderedGoals.slice(0, 4);
  const [openGroup, setOpenGroup] = useState<MenuGroup | null>(null);
  const [wasVisible, setWasVisible] = useState(false);
  const [resumed, setResumed] = useState(false);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible && !resumed) setOpenGroup(GROUP_OF_SCREEN[currentKey] ?? null);
    if (visible) setResumed(false);
  }
  const toggleGroup = (group: MenuGroup) => {
    returnTo.current = null;
    setOpenGroup((current) => (current === group ? null : group));
  };
  // Avec beaucoup de projets, la partie s'ouvre sous le bord de l'écran : on l'y amène.
  const showOpened = () => scrollRef.current?.scrollToEnd({ animated: true });

  // Rouvert, le menu retrouve sa partie dépliée et sa hauteur de défilement.
  const menuId = useId();
  const navigation = useNavigation<NativeStackNavigationProp<ReactNavigation.RootParamList>>();
  const scrolled = useRef(0);
  const returnTo = useRef<number | null>(null);
  const reopen = () => {
    returnTo.current = scrolled.current;
    setResumed(true);
    onReopen();
  };
  useEffect(() => {
    if (!visible) return;
    // Ouvert par la personne, et non rouvert : il repart du haut.
    if (returnTo.current === null) scrolled.current = 0;
    return () => {
      returnTo.current = null;
    };
  }, [visible]);
  /** Une fenêtre du menu se ferme sans rien avoir fait : on revient au menu. */
  const backToMenu = () => setTimeout(reopen, 50);
  const screenIsBack = useEffectEvent(() => {
    if (navigation.isFocused() && takeMenuReturn(menuId)) reopen();
  });
  useEffect(() => {
    // Une fois la page partie, pas pendant qu'elle glisse : iOS peut refuser d'ouvrir une
    // fenêtre au milieu d'un changement d'écran.
    const stopEnd = navigation.addListener('transitionEnd', (event) => {
      if (!event.data.closing) screenIsBack();
    });
    const stopFocus = navigation.addListener('focus', () => {
      setTimeout(screenIsBack, RETURN_FALLBACK_MS);
    });
    return () => {
      stopEnd();
      stopFocus();
      takeMenuReturn(menuId);
    };
  }, [navigation, menuId]);

  /** `comesBack` : on part voir une page, et en revenir ramène ici. */
  const go = (fn: () => void, comesBack = false) => {
    if (comesBack) awaitMenuReturn(menuId);
    onClose();
    // Laisse le modal se fermer avant de naviguer.
    setTimeout(fn, 50);
  };

  /**
   * `targetKey` absent = l'entrée n'ouvre pas un écran (ex. un modal) : elle ne
   * peut donc jamais être « celle où l'on est ».
   */
  // Sauvegarde et restauration. Tout vit dans le stockage local : sans ce
  // couple, désinstaller l'app ou changer de téléphone efface définitivement
  // l'historique, et c'est le retour le plus sérieux de la revue du 01/11.
  const [backupBusy, setBackupBusy] = useState<'export' | 'import' | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<BackupFile | null>(null);
  // L'explication affichée avant la feuille du système. Elle reste ouverte
  // pendant que la feuille est présentée par-dessus, et se ferme au retour.
  const [backupIntro, setBackupIntro] = useState<'export' | 'import' | null>(null);

  const runExport = async () => {
    setBackupBusy('export');
    try {
      const result = await exportBackup();
      if (!result.ok) setBackupError(result.reason);
    } finally {
      setBackupBusy(null);
    }
  };

  /** Vrai si la personne a refermé le sélecteur sans choisir de fichier. */
  const runPick = async (): Promise<boolean> => {
    setBackupBusy('import');
    try {
      const result = await pickBackup();
      if ('cancelled' in result) return true;
      if (!result.ok) {
        setBackupError(result.reason);
        return false;
      }
      // On ne restaure RIEN avant confirmation : l'opération écrase tout.
      setPendingRestore(result.backup);
      return false;
    } finally {
      setBackupBusy(null);
    }
  };

  // Les deux entrées du menu ouvrent d'abord l'explication ; c'est son bouton
  // qui lance la feuille du système, et l'explication se ferme au retour. Un
  // fichier choisi laisse la fenêtre ouverte : elle devient la confirmation.
  const startExport = async () => {
    await runExport();
    setBackupIntro(null);
  };
  const startPick = async () => {
    const cancelled = await runPick();
    setBackupIntro(null);
    if (cancelled) backToMenu();
  };

  // Le navigateur du téléphone, comme pour la politique de confidentialité. Rien
  // n'est ajouté à l'adresse : le site ne sait ni qui l'ouvre, ni pour quel projet.
  const openGuides = async () => {
    try {
      await Linking.openURL(GUIDES_URL);
    } catch {
      setBackupError("Impossible d'ouvrir le navigateur. Les vidéos sont sur mymoneygest.com.");
    }
  };

  // Les étiquettes vivent sur la fiche et sur l'ensemble. Depuis l'un des deux on
  // y reste, sinon on rejoint l'accueil : l'entrée doit toujours montrer quelque chose.
  const showTipsAgain = () => {
    replayTips();
    if (pathname === '/projects' || pathname.startsWith('/goal/')) return;
    if (goals.length >= 2) router.dismissTo('/projects');
    else router.dismissTo({ pathname: '/goal/[id]', params: { id: goals[0].id } });
  };

  const confirmRestore = async () => {
    const backup = pendingRestore;
    if (!backup) return;
    setBackupBusy('import');
    try {
      const reminders = await restoreBackup(backup);
      // Seuil franchi, au même titre qu'une suppression : tout ce qui était sur
      // ce téléphone vient d'être remplacé.
      hapticDestructive();
      setPendingRestore(null);
      useRestoreReport
        .getState()
        .show([describeBackup(backup), RESTORED_REMINDERS_COPY[reminders]].filter(Boolean).join(' '));
      // Restaurer depuis l'écran de création laissait devant un formulaire vide,
      // comme si rien n'était revenu. L'aiguillage ramène au projet qui attend.
      router.replace('/');
    } catch (cause) {
      setPendingRestore(null);
      setBackupError(
        cause instanceof Error ? cause.message : "La restauration n'a pas pu aboutir."
      );
    } finally {
      setBackupBusy(null);
    }
  };

  const action = (
    label: string,
    targetKey: string | null,
    onPress: () => void,
    value?: string,
    /** L'entrée fait quitter l'app : on l'annonce au lieu de surprendre. */
    external = false,
    nested = false
  ) => {
    const current = targetKey !== null && targetKey === currentKey;
    return (
      <Pressable
        accessibilityRole={external ? 'link' : 'button'}
        accessibilityState={{ selected: current }}
        accessibilityLabel={
          value ? `${label} : ${value}${targetKey ? '' : '. Modifier'}` : label
        }
        accessibilityHint={external ? 'Ouvre le site dans ton navigateur' : undefined}
        onPress={() => (current ? onClose() : go(onPress, targetKey !== null))}
        style={({ pressed }) => [
          styles.actionItem,
          nested && styles.actionItemNested,
          pressed && styles.actionItemPressed,
        ]}>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.85}
          style={[
            styles.actionLabel,
            nested && styles.actionLabelNested,
            current && styles.actionLabelCurrent,
          ]}>
          {label}
        </Text>
        {value ? (
          <Text numberOfLines={1} style={styles.actionValue}>
            {value}
          </Text>
        ) : null}
        {current ? (
          <Text style={styles.currentBadge}>Ici</Text>
        ) : (
          <Text style={styles.actionChevron}>{external ? '↗' : '›'}</Text>
        )}
      </Pressable>
    );
  };

  /** Une ligne rangée dans une partie. */
  const nested = (
    label: string,
    targetKey: string | null,
    onPress: () => void,
    value?: string,
    external = false
  ) => action(label, targetKey, onPress, value, external, true);

  const group = (key: MenuGroup, label: string, content: ReactNode) => {
    const open = openGroup === key;
    return (
      <View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ expanded: open }}
          onPress={() => toggleGroup(key)}
          style={({ pressed }) => [styles.actionItem, pressed && styles.actionItemPressed]}>
          <Text numberOfLines={1} style={styles.actionLabel}>
            {label}
          </Text>
          <Text style={[styles.actionChevron, styles.groupChevron, open && styles.groupChevronOpen]}>
            ›
          </Text>
        </Pressable>
        <Fold open={open} onOpened={showOpened}>
          {content}
        </Fold>
      </View>
    );
  };

  return (
    <>
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessible={false} style={styles.backdrop} onPress={onClose}>
        <Animated.View {...pullDown.panHandlers} style={[styles.sheetWrap, { transform: [{ translateY: pull }] }]}>
        <Pressable
          accessible={false}
          accessibilityViewIsModal
          onAccessibilityEscape={onClose}
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom + 8, 20) }]}
          onPress={() => {}}>
          <ScrollView
            ref={scrollRef}
            scrollEventThrottle={32}
            onScroll={(event) => {
              if (returnTo.current === null) scrolled.current = event.nativeEvent.contentOffset.y;
            }}
            onScrollBeginDrag={() => {
              returnTo.current = null;
            }}
            // Sur iPhone, la liste garde le doigt et rebondit : tirée franchement au-delà du
            // haut puis lâchée, elle ferme la fenêtre. Sur Android, c'est le geste de la fenêtre.
            onScrollEndDrag={(event) => {
              if (event.nativeEvent.contentOffset.y < -70) onClose();
            }}
            onContentSizeChange={() => {
              // La partie dépliée se mesure après coup : on repose la hauteur à chaque fois.
              if (returnTo.current)
                scrollRef.current?.scrollTo({ y: returnTo.current, animated: false });
            }}
            contentContainerStyle={styles.scrollContent}
            contentInsetAdjustmentBehavior="automatic"
            showsVerticalScrollIndicator={false}>
            <View style={styles.grabber} />
            {/* Visible sans rien déplier (Patrick, 28/12/2026) : on sait d'un coup d'œil si un
                compte est lié, et sinon qu'on peut en créer un. */}
            {accountAvailable ? (
              <Pressable
                accessibilityRole="button"
                // Sans compte, la ligne ramène à la page de connexion elle-même, celle de
                // l'ouverture (Patrick, 29/12/2026) : on peut changer d'avis à tout moment.
                onPress={() =>
                  go(() => router.push(accountEmail ? '/account' : '/onboarding/welcome'))
                }
                style={({ pressed }) => [styles.accountStrip, pressed && styles.actionItemPressed]}>
                <View style={[styles.accountDot, accountEmail ? styles.accountDotOn : null]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.accountStripTitle}>
                    {accountEmail ? 'Compte connecté' : 'Pas de compte'}
                  </Text>
                  <Text style={styles.accountStripNote} numberOfLines={1}>
                    {accountEmail
                      ? `${accountEmail} · ${accountMenuValue(true, accountStatus)}`
                      : 'Tes projets restent sur ce téléphone.'}
                  </Text>
                </View>
                <Text style={styles.accountStripAction}>
                  {accountEmail ? 'Voir ›' : 'Me connecter ›'}
                </Text>
              </Pressable>
            ) : null}
            <View style={styles.titleRow}>
              <Text style={styles.title}>Mes projets</Text>
              {/* L'écran des panneaux n'a de sens qu'à partir de deux projets. */}
              {goals.length >= 2 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Voir tous mes projets"
                  hitSlop={8}
                  onPress={() =>
                    pathname === '/projects' ? onClose() : go(() => router.dismissTo('/projects'))
                  }
                  style={({ pressed }) => [styles.seeAll, pressed && styles.seeAllPressed]}>
                  <Text style={styles.seeAllLabel}>Tout voir ›</Text>
                </Pressable>
              ) : null}
            </View>

            {shownGoals.map((g) => {
              const active = g.id === currentGoalId;
              // Le projet déjà ouvert : on ferme, sans réempiler sa fiche.
              const onGoalScreen = active && pathname === `/goal/${g.id}`;
              const open = () =>
                onGoalScreen
                  ? onClose()
                  : go(() =>
                      // D'un projet à un autre, la fiche remplace la précédente : retour ramène
                      // à « Mes projets », pas à chaque projet visité (Patrick, 29/12/2026).
                      pathname.startsWith('/goal/')
                        ? router.replace({ pathname: '/goal/[id]', params: { id: g.id } })
                        : router.push({ pathname: '/goal/[id]', params: { id: g.id } }),
                    );
              return (
                // Toute la ligne s'ouvre au toucher, mais le lecteur d'écran y
                // trouve deux boutons distincts : ouvrir et supprimer.
                <Pressable
                  key={g.id}
                  accessible={false}
                  onPress={open}
                  style={[styles.goalRow, active && styles.goalRowActive]}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: onGoalScreen }}
                    onPress={open}
                    style={{ flex: 1 }}>
                    <Text style={styles.goalName}>{g.name}</Text>
                    <Text style={styles.goalMeta}>
                      {progressText(g)} % atteint · {glance(remainingAmount(g))} restants
                    </Text>
                  </Pressable>
                  <View style={styles.goalActions}>
                    {active ? <Text style={styles.activeBadge}>Actif</Text> : null}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Supprimer ${g.name}`}
                      onPress={(event) => {
                        event.stopPropagation();
                        askDelete(g);
                        onClose();
                      }}
                      hitSlop={8}>
                      <Text style={styles.deleteAction}>Supprimer</Text>
                    </Pressable>
                  </View>
                </Pressable>
              );
            })}
            {orderedGoals.length > 5 ? (
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => setAllGoalsShown((shown) => !shown)}
                style={({ pressed }) => [styles.moreGoals, pressed && styles.seeAllPressed]}>
                <Text style={styles.seeAllLabel}>
                  {allGoalsShown
                    ? 'Replier la liste ‹'
                    : `Afficher les ${orderedGoals.length - shownGoals.length} autres ›`}
                </Text>
              </Pressable>
            ) : null}

            <View style={[styles.actions, { marginTop: goals.length ? 10 : 2 }]}>
              <Button
                label="Nouveau projet"
                onPress={() =>
                  currentKey === '/onboarding/new-goal'
                    ? onClose()
                    : go(() => router.push('/onboarding/new-goal'), true)
                }
              />
              <View style={styles.actionList}>
                {currentGoalId
                  ? action(
                      activeGoal?.savingsMode === 'free' ? 'Ajuster le projet' : 'Ajuster le plan',
                      '/adjust-goal',
                      () =>
                        router.push({
                          pathname: '/adjust-goal',
                          params: { id: currentGoalId },
                        })
                    )
                  : null}
                {/* La page réunit « Mon mois » et le budget ; les deux formulaires s'ouvrent d'elle. */}
                {action('Mon budget', '/budget', () => router.push('/budget'))}
                {/* Le prénom, le pays et la devise se règlent derrière le rond de l'en-tête, avec
                    le compte (Patrick, 29/12/2026) : le menu ne porte que l'app. */}
                {/* Avec un compte, la sauvegarde se fait toute seule : les fichiers à la main, et
                    toute cette partie, ne s'affichent plus (Patrick, 28/12/2026). « Mon compte »
                    se lit en haut du menu. */}
                {accountLinked
                  ? null
                  : group(
                      'data',
                      'Mes données',
                      <>
                        {nested('Sauvegarder mes données', null, () => setBackupIntro('export'))}
                        {nested('Restaurer une sauvegarde', null, () => setBackupIntro('import'))}
                      </>
                    )}
                {group(
                  'help',
                  'Aide',
                  <>
                    {nested('Voir un exemple', '/example', () => router.push('/example'))}
                    {goals.length ? nested('Revoir les explications', null, showTipsAgain) : null}
                    {nested('Vidéos et guides', null, () => void openGuides(), undefined, true)}
                  </>
                )}
              </View>
              {/* État de la mesure, sur un build de test seulement. Deux pannes
                  de tracking (août et septembre 2026) sont passées inaperçues
                  plusieurs semaines faute du moindre signal : ces deux lignes
                  sont le signal. */}
              {TEST_TOOLS_ENABLED && (pendingEvents.length > 0 || lastTrackFailure) ? (
                <Text style={styles.trackingStatus}>
                  Mesure : {pendingEvents.length} évènement
                  {pendingEvents.length === 1 ? '' : 's'} en attente
                  {lastTrackFailure ? ` · dernier échec : ${lastTrackFailure.message}` : ''}
                </Text>
              ) : null}
              {/* Version et canal, visibles par TOUT LE MONDE et pas seulement
                  sur un build de test — c'est précisément quand quelqu'un dit
                  « ça ne marche pas » qu'il faut savoir sur quoi il est, et
                  cette personne-là n'a jamais un build de test. Deux enquêtes
                  de plusieurs jours (août, septembre 2026) ont commencé par
                  cette question sans réponse. Sélectionnable pour être recopié
                  dans un message. */}
              <Pressable
                accessibilityRole="link"
                hitSlop={8}
                onPress={() => go(() => router.push('/legal'), true)}
                style={({ pressed }) => [styles.legalLink, pressed && styles.seeAllPressed]}>
                <Text style={styles.legalLinkLabel}>Confidentialité · CGU</Text>
              </Pressable>
              <Text selectable style={styles.buildInfo}>
                Version {BUILD_LABEL}
              </Text>
            </View>
          </ScrollView>
        </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
      <AppDialog
        visible={backupIntro === 'export'}
        eyebrow={BACKUP_INTRO.export.eyebrow}
        title={BACKUP_INTRO.export.title}
        message={BACKUP_INTRO.export.message}
        cancelLabel="Annuler"
        confirmLabel={BACKUP_INTRO.export.confirmLabel}
        loading={backupBusy === 'export'}
        loadingLabel={BACKUP_INTRO.export.loadingLabel}
        onConfirm={() => void startExport()}
        onClose={() => {
          setBackupIntro(null);
          backToMenu();
        }}
      />
      {/* Une seule fenêtre pour la restauration : l'explication, puis, le
          fichier choisi, la confirmation. Elle ne se ferme pas entre les deux,
          ce qui évite d'enchaîner deux fenêtres natives. */}
      <AppDialog
        visible={backupIntro === 'import' || pendingRestore !== null}
        eyebrow={pendingRestore ? 'Action sensible' : BACKUP_INTRO.import.eyebrow}
        title={pendingRestore ? 'Remplacer tes données ?' : BACKUP_INTRO.import.title}
        message={
          pendingRestore
            ? `${describeBackup(pendingRestore)} Tes projets et ton historique actuels sur ce téléphone seront remplacés. Cette action est définitive.`
            : BACKUP_INTRO.import.message
        }
        tone={pendingRestore ? 'danger' : 'info'}
        cancelLabel="Annuler"
        confirmLabel={pendingRestore ? 'Restaurer' : BACKUP_INTRO.import.confirmLabel}
        loading={backupBusy === 'import'}
        loadingLabel={pendingRestore ? 'Restauration…' : BACKUP_INTRO.import.loadingLabel}
        onConfirm={() => void (pendingRestore ? confirmRestore() : startPick())}
        onClose={() => {
          if (pendingRestore) setPendingRestore(null);
          else setBackupIntro(null);
          backToMenu();
        }}
      />
      <AppDialog
        visible={backupError !== null}
        title="Opération interrompue"
        message={backupError ?? ''}
        tone="danger"
        onClose={() => {
          setBackupError(null);
          backToMenu();
        }}
      />
      <DeleteGoalDialog
        goal={goalToDelete}
        pending={deletePending}
        error={deleteError}
        onClose={closeDelete}
        onCancel={backToMenu}
        onConfirm={(choice) => void confirmDelete(choice)}
        onEdit={(goal) => {
          // Déjà sur cet écran : fermer la fenêtre suffit.
          if (currentKey === '/adjust-goal' && goal.id === currentGoalId) return;
          go(() => router.push({ pathname: '/adjust-goal', params: { id: goal.id } }), true);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  accountStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 14,
    borderRadius: 12,
    borderWidth: 1,
    // Blanc et contour beige, comme les autres lignes : pas d'aplat de couleur.
    borderColor: colors.border,
  },
  accountDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.textSecondary,
  },
  accountDotOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  accountStripTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  accountStripNote: { fontSize: 12, color: colors.textSecondary, marginTop: 1 },
  accountStripAction: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.accent },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  seeAll: { paddingVertical: 4, paddingHorizontal: 8 },
  seeAllPressed: { opacity: 0.6 },
  seeAllLabel: { fontFamily: fonts.sansSemiBold, fontSize: 15, color: colors.accent },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(30, 22, 16, 0.45)',
    justifyContent: 'flex-end',
    paddingHorizontal: 12,
  },
  sheetWrap: { maxHeight: '88%' },
  moreGoals: { alignSelf: 'flex-start', paddingVertical: 12 },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    paddingHorizontal: 16,
    paddingTop: 8,
    flexShrink: 1,
  },
  scrollContent: { paddingBottom: 2 },
  grabber: {
    width: 42,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: 10,
  },
  title: { fontSize: 21, fontWeight: '800', color: colors.text, marginBottom: 10 },
  goalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 15,
    padding: 10,
    marginBottom: 6,
  },
  goalRowActive: { backgroundColor: colors.cardSoft, borderColor: colors.cardSoftBorder },
  // Les mots de l'utilisateur, pas les nôtres (cf. la règle dans theme.ts).
  goalName: { fontFamily: fonts.serifItalic, fontSize: 16, color: colors.text },
  goalMeta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  goalActions: { alignItems: 'flex-end', gap: 5 },
  deleteAction: { fontSize: 12, fontWeight: '700', color: colors.accent },
  activeBadge: {
    color: colors.accent,
    backgroundColor: colors.card,
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 2,
    fontSize: 11,
    fontWeight: '800',
    overflow: 'hidden',
  },
  actions: { gap: 8 },
  actionList: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.field,
    overflow: 'hidden',
  },
  actionItem: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  // En retrait, et un peu moins gras : on voit ce qui appartient à la ligne du dessus.
  actionItemNested: { paddingLeft: 28 },
  actionLabelNested: { fontWeight: '600' },
  actionItemPressed: { backgroundColor: colors.cardSoft },
  actionLabel: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.text },
  actionLabelCurrent: { color: colors.textSecondary },
  trackingStatus: {
    fontSize: 11,
    lineHeight: 15,
    color: colors.accent,
    marginTop: 8,
  },
  // Discret par construction : c'est une information de dépannage, pas une
  // fonctionnalité. Assez lisible pour être recopiée, assez effacée pour que
  // personne ne la lise par accident.
  legalLink: { alignSelf: 'center', paddingVertical: 8, marginTop: 10 },
  legalLinkLabel: { fontSize: 13, color: colors.textSecondary, textDecorationLine: 'underline' },
  buildInfo: {
    fontSize: 11,
    lineHeight: 15,
    color: colors.textSecondary,
    marginTop: 10,
    opacity: 0.7,
  },
  // Valeur courante à droite du libellé : on lit son prénom sans ouvrir le modal.
  actionValue: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    marginRight: 8,
    maxWidth: 150,
  },
  actionChevron: { fontSize: 20, lineHeight: 22, fontWeight: '500', color: colors.textSecondary },
  // Une partie qui s'ouvre : la flèche pointe vers le bas une fois ouverte.
  // La marge négative l'aligne sur les flèches des autres lignes, malgré sa boîte plus large.
  groupChevron: { width: 22, textAlign: 'center', marginRight: -7 },
  groupChevronOpen: { transform: [{ rotate: '90deg' }] },
  // Même traitement que la pastille « Actif » des projets : on dit où l'on est,
  // pour qu'un appui sans navigation ne passe pas pour un bouton mort.
  currentBadge: {
    color: colors.accent,
    backgroundColor: colors.cardSoft,
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 2,
    fontSize: 11,
    fontWeight: '800',
    overflow: 'hidden',
  },
});
