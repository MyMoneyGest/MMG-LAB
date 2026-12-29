import { Redirect, useIsFocused, useRouter } from 'expo-router';
import { Fragment, useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { AppHeader } from '@/components/app-header';
import { BudgetHeader, BudgetPage } from '@/components/budget-page';
import { HistoryList, balanceChange } from '@/components/history-list';
import { RemindersOffLine, useRemindersOff } from '@/components/reminders-off';
import { useDailyRefill, useRingProgress } from '@/components/ring-progress';
import { ScreenTips, TipTarget } from '@/components/screen-tips';
import { ClockIcon, EyeIcon, GridIcon, WalletIcon } from '@/components/tab-icons';
import { OrderGoalsModal } from '@/components/order-goals-modal';
import { PagedScreen } from '@/components/tab-pager';
import type { TabDef } from '@/components/tab-pager';
import { Button, Card } from '@/components/ui';
import { WithdrawNoticeDialog } from '@/components/withdraw-notice';
import { colors, fonts, progressColor, radius, type } from '@/constants/theme';
import { formatDate, formatDayMonth } from '@/lib/format';
import {
  budgetLine,
  expectedPerMonth,
  gestureTitle,
  monthAdded,
  monthlyLine,
  overviewStatus,
  recentGestures,
  totalSaved,
} from '@/lib/overview';
import type { BudgetLine, MonthlyLine, OverviewStatus } from '@/lib/overview';
import { progressPct, progressText, remainingAmount, savedTotal } from '@/lib/plan';
import { splitCandidates } from '@/lib/split-goals';
import { useStore } from '@/lib/store';
import { CATEGORY_EMOJI } from '@/lib/types';
import type { GoalCategory } from '@/lib/types';
import { useMoney } from '@/lib/use-money';
import { withdrawCandidates } from '@/lib/withdraw-goals';
import { useWithdrawNotice } from '@/lib/withdraw-notice';

// L'écran d'ensemble : tous les projets d'un coup d'œil. Forme reprise de la
// maquette V02 de ChatGPT, sur décision de Patrick du 26/12/2026 : « je
// préfère celui de ChatGPT avec l'affichage du total des avoirs aussi, et
// garder l'affichage standard actuel pour voir le détail de chaque projet ».
// Donc : le total mis de côté en tête, avec le geste qui concerne tous les
// projets (« Répartir un versement », lot D) ; une ligne par projet, son
// état du mois et son anneau ; les dernières opérations tous projets
// confondus. Un toucher sur un projet ouvre sa fiche, inchangée.
//
// C'est l'ACCUEIL dès deux projets (Patrick, 26/12 : « cet écran devrait
// devenir l'écran principal pour quelqu'un qui a au moins 2 projets »), d'où
// l'en-tête de salutation et l'absence de retour. Avec un seul projet, la
// fiche reste l'accueil : l'aiguillage y renvoie.
//
// L'ordre reprend celui de l'ancien aiguillage : d'abord ce qui a besoin de
// la personne (un rappel qui attend, le plus ancien en premier), puis le
// projet actif, puis les autres. Les montants passent par `glance` : l'œil
// du bandeau les masque partout, ici comme sur la fiche.

//
// Structure à onglets (26/12/2026) : l'ensemble, l'historique tous projets et
// « Mon budget » sont trois pages côte à côte, dans l'ordre de la maquette V02,
// avec la barre d'onglets de la fiche en pied. Glisser latéralement change de
// page, l'onglet suit. La fiche d'un projet reste un écran empilé par-dessus,
// avec son retour par le bord.

const tone = (category: GoalCategory) => colors.category[category] ?? colors.category.other;

type OverviewTab = 'projects' | 'history' | 'budget';
const TABS: TabDef<OverviewTab>[] = [
  { key: 'projects', label: 'Mes projets', Icon: GridIcon },
  { key: 'history', label: 'Historique', Icon: ClockIcon },
  { key: 'budget', label: 'Mon budget', Icon: WalletIcon },
];

export default function ProjectsScreen() {
  const router = useRouter();
  // Même attente que l'aiguillage de l'accueil : rien n'est rendu tant que le
  // stockage n'est pas relu, sinon un écran vide ferait croire à zéro projet.
  const [hydrated, setHydrated] = useState(useStore.persist.hasHydrated());
  const goals = useStore((s) => s.goals);
  const budget = useStore((s) => s.budget);
  const monthlyAmount = useStore((s) => s.monthlyAmount);
  const balanceSnapshots = useStore((s) => s.balanceSnapshots);
  const hideAmounts = useStore((s) => s.hideAmounts);
  const setHideAmounts = useStore((s) => s.setHideAmounts);
  const seenTips = useStore((s) => s.seenTips);
  const overviewScroll = useRef<ScrollView | null>(null);
  const { currencyCode, glance } = useMoney();
  const [tab, setTab] = useState<OverviewTab>('projects');
  const [remindersOff] = useRemindersOff();
  const withdrawNotice = useWithdrawNotice((state) => state.notice);

  useEffect(() => useStore.persist.onFinishHydration(() => setHydrated(true)), []);
  // « Revoir les explications » se touche aussi depuis l'historique ou le budget :
  // les boutons à présenter sont sur la première page, on y revient.
  const replaying = seenTips?.length === 0;
  useEffect(() => {
    if (replaying) setTab('projects');
  }, [replaying]);

  // Les anneaux avancent sous les yeux de la personne : à l'ouverture, et au retour
  // d'un versement.
  // Le bouton retour d'Android (Patrick, 29/12/2026) : depuis « Historique » ou « Mon budget »,
  // il ramène à « Mes projets » au lieu de fermer l'app. Depuis « Mes projets », il la ferme.
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused || tab === 'projects') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setTab('projects');
      return true;
    });
    return () => subscription.remove();
  }, [focused, tab]);

  const ringsVisible = focused && tab === 'projects';
  const refill = useDailyRefill(hydrated && ringsVisible && goals.length >= 2);

  if (!hydrated) return null;
  if (goals.length < 2) return <Redirect href="/" />;

  const now = new Date();
  // L'ordre est celui que la personne a choisi (« Ranger », 29/12/2026) : plus de remontée
  // automatique, une liste qui bouge seule ne se range pas. Ce qui attend un geste se voit
  // déjà sur sa carte.
  const ordered = goals;
  const [ordering, setOrdering] = useState(false);
  // Répartir n'a de sens qu'entre au moins deux projets qui peuvent recevoir ;
  // avec un seul, le geste est celui de sa fiche.
  const candidates = splitCandidates(goals);
  const canSplit = candidates.length >= 2;
  const single = candidates.length === 1 ? candidates[0] : null;
  // Un imprévu se note dès qu'un projet a quelque chose de côté (lot F).
  const canWithdraw = withdrawCandidates(goals).length > 0;
  const total = totalSaved(goals);
  const expected = expectedPerMonth(goals, now, currencyCode);
  const added = monthAdded(goals, now);
  const allReached = goals.every((goal) => remainingAmount(goal) <= 0);
  const rhythm =
    expected > 0
      ? `${glance(expected)} prévus par mois`
      : allReached
        ? 'Tous tes objectifs sont atteints'
        : 'À ton rythme, sans mensualité';
  const gestures = recentGestures(goals, 3, balanceSnapshots);
  // La ligne budget, sous le bandeau : seulement quand un budget est estimé
  // et qu'un projet attend une mensualité. Elle ouvre l'écran du budget.
  const budgetStatus = budgetLine(goals, budget, now, currencyCode);
  // Mon mois (D7) : quand la personne a fixé ce qu'elle met de côté chaque
  // mois, c'est ce chiffre-là que la ligne compare aux projets, à la place de
  // la capacité du budget. Sans montant fixé, une invitation à le fixer.
  const monthStatus = monthlyLine(goals, monthlyAmount, now, currencyCode);

  const overviewPage = (
    <>
      <AppHeader greeting title="Mes projets" />

      {remindersOff ? <RemindersOffLine /> : null}

      <View style={styles.hero}>
        <View style={styles.heroHead}>
          <Text style={styles.heroLabel}>Total mis de côté</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hideAmounts ? 'Afficher les montants' : 'Masquer les montants'}
            hitSlop={8}
            onPress={() => setHideAmounts(!hideAmounts)}
            style={({ pressed }) => [styles.eye, pressed && styles.pressed]}>
            <EyeIcon color="#FFFFFF" crossed={hideAmounts} />
          </Pressable>
        </View>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} style={styles.heroAmount}>
          {glance(total)}
        </Text>
        <Text style={styles.heroNote}>
          {rhythm}
          {added > 0 ? ` · ${glance(added)} ajoutés ce mois-ci` : ''}
        </Text>
        {canSplit ? (
          <TipTarget tip="split" style={styles.heroButton}>
            <Button
              variant="light-on-dark"
              label="Répartir un versement"
              onPress={() => router.push('/split')}
            />
          </TipTarget>
        ) : single ? (
          <Button
            variant="light-on-dark"
            label="J'ai mis de côté"
            onPress={() => router.push({ pathname: '/goal/[id]', params: { id: single.id } })}
            style={styles.heroButton}
          />
        ) : null}
        {canWithdraw ? (
          <TipTarget tip="unexpected" style={styles.heroSecond}>
            <Pressable
              accessibilityRole="button"
              accessibilityHint="Note une dépense prise sur l'argent mis de côté"
              onPress={() => router.push('/withdraw')}
              style={({ pressed }) => [styles.heroGhost, pressed && styles.pressed]}>
              <Text style={styles.heroGhostText}>Noter un imprévu</Text>
            </Pressable>
          </TipTarget>
        ) : null}
      </View>

      {monthStatus ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={monthlyLineText(monthStatus, glance)}
          accessibilityHint="Ouvre Mon mois"
          onPress={() => router.push('/monthly-amount')}
          style={({ pressed }) => [
            styles.budgetLine,
            monthStatus.kind === 'over' && styles.budgetLineOver,
            pressed && styles.pressed,
          ]}>
          <Text
            style={[styles.budgetLineText, monthStatus.kind === 'over' && styles.budgetLineTextOver]}>
            {monthlyLineText(monthStatus, glance)}
          </Text>
          <Text style={[styles.budgetLineChevron, monthStatus.kind === 'over' && styles.budgetLineTextOver]}>
            ›
          </Text>
        </Pressable>
      ) : (
        <>
          {budgetStatus ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={budgetLineText(budgetStatus, glance)}
              accessibilityHint="Ouvre ton budget"
              onPress={() => router.push({ pathname: '/onboarding/budget', params: { standalone: '1' } })}
              style={({ pressed }) => [
                styles.budgetLine,
                budgetStatus.kind === 'over' && styles.budgetLineOver,
                pressed && styles.pressed,
              ]}>
              <Text
                style={[styles.budgetLineText, budgetStatus.kind === 'over' && styles.budgetLineTextOver]}>
                {budgetLineText(budgetStatus, glance)}
              </Text>
              <Text style={[styles.budgetLineChevron, budgetStatus.kind === 'over' && styles.budgetLineTextOver]}>
                ›
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityHint="Ouvre Mon mois"
            onPress={() => router.push('/monthly-amount')}
            style={({ pressed }) => [styles.budgetLine, styles.inviteLine, pressed && styles.pressed]}>
            <Text style={styles.inviteText}>Fixer ce que je mets de côté chaque mois</Text>
            <Text style={styles.budgetLineChevron}>›</Text>
          </Pressable>
        </>
      )}

      <View style={styles.sectionHead}>
        <View style={styles.sectionTitleRow}>
          <Text style={styles.sectionTitle}>Mes projets</Text>
          <Text style={styles.count}>{goals.length}</Text>
        </View>
        <View style={styles.sectionLinks}>
          {goals.length >= 2 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ranger mes projets"
              hitSlop={8}
              onPress={() => setOrdering(true)}
              style={({ pressed }) => [pressed && styles.pressed]}>
              <Text style={styles.linkQuiet}>Ranger</Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => router.push('/onboarding/new-goal')}
            style={({ pressed }) => [pressed && styles.pressed]}>
            <Text style={styles.link}>+ Nouveau</Text>
          </Pressable>
        </View>
      </View>
      <OrderGoalsModal visible={ordering} onClose={() => setOrdering(false)} />

      {ordered.map((goal) => {
        const saved = savedTotal(goal);
        const status = statusLine(overviewStatus(goal, now, currencyCode), glance);
        const pctLabel = progressText(goal);
        return (
          // La ligne entière est UN bouton pour le lecteur d'écran : son
          // libellé dit tout ce que la ligne montre.
          <Pressable
            key={goal.id}
            accessibilityRole="button"
            accessibilityLabel={`${goal.name}, ${status.text}, ${pctLabel} % atteint, ${glance(saved)} sur ${glance(goal.targetAmount)}`}
            accessibilityHint="Ouvre la fiche du projet"
            onPress={() => router.push({ pathname: '/goal/[id]', params: { id: goal.id } })}
            style={({ pressed }) => [pressed && styles.rowPressed]}>
            <Card style={styles.rowCard}>
              <View style={[styles.tile, { backgroundColor: `${tone(goal.category)}22` }]}>
                <Text style={styles.tileEmoji}>
                  {CATEGORY_EMOJI[goal.category] ?? CATEGORY_EMOJI.other}
                </Text>
              </View>
              <View style={styles.rowCopy}>
                <Text numberOfLines={2} style={styles.rowName}>
                  {goal.name}
                </Text>
                {/* En FCFA, la ligne coupait l'objectif : elle se resserre plutôt. */}
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                  style={styles.rowAmounts}>
                  <Text style={styles.rowSaved}>{glance(saved)}</Text> sur {glance(goal.targetAmount)}
                </Text>
                <Text numberOfLines={2} style={[styles.rowStatus, status.tone && { color: status.tone }]}>
                  {status.text}
                </Text>
              </View>
              <MiniRing
                pct={withdrawNotice?.rings[goal.id]?.pct ?? progressPct(goal)}
                text={withdrawNotice?.rings[goal.id]?.text ?? pctLabel}
                refill={refill}
                paused={!ringsVisible}
              />
            </Card>
          </Pressable>
        );
      })}

      {gestures.length ? (
        <>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>Dernières opérations</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityHint="Ouvre l'onglet Historique, où une opération peut être annulée"
              hitSlop={8}
              onPress={() => setTab('history')}
              style={({ pressed }) => [pressed && styles.pressed]}>
              <Text style={styles.link}>Tout voir ›</Text>
            </Pressable>
          </View>
          <Card>
            {gestures.map((gesture, index) => {
              const out = gesture.kind === 'withdrawal';
              const change = gesture.kind === 'balance' ? balanceChange(gesture, glance) : null;
              const color = change ? colors.text : out ? colors.accent : colors.success;
              const who =
                gesture.parts.length > 1 ? `${gesture.parts.length} projets` : gesture.parts[0].name;
              return (
                <View
                  key={gesture.key}
                  accessible
                  accessibilityLabel={`${gestureTitle(gesture)}${gesture.note ? `, ${gesture.note}` : ''}, ${formatDate(gesture.date)}, ${who}, ${change ? change.spoken : `${out ? 'moins' : 'plus'} ${glance(gesture.amount)}`}`}
                  style={[styles.op, index === 0 && styles.opFirst]}>
                  <View
                    style={[styles.opDot, { backgroundColor: change ? colors.textSecondary : color }]}
                  />
                  <View style={styles.rowCopy}>
                    <Text style={styles.opTitle}>{gestureTitle(gesture)}</Text>
                    {change?.line ? (
                      <Text numberOfLines={1} style={styles.opNote}>
                        {change.line}
                      </Text>
                    ) : null}
                    {gesture.note ? (
                      <Text numberOfLines={1} style={styles.opNote}>
                        {gesture.note}
                      </Text>
                    ) : null}
                    <Text numberOfLines={1} style={styles.opSub}>
                      {formatDate(gesture.date)} · {who}
                    </Text>
                  </View>
                  <Text style={[styles.opAmount, { color }]}>
                    {change ? change.amount : `${out ? '− ' : '+ '}${glance(gesture.amount)}`}
                  </Text>
                </View>
              );
            })}
          </Card>
        </>
      ) : null}
    </>
  );

  const historyPage = (
    <>
      <AppHeader title="Historique" subtitle="Tous les projets" />
      <HistoryList />
    </>
  );

  // Trois étiquettes, la première fois (28/12/2026). Elles remplacent le mot
  // d'accueil du deuxième projet, qui expliquait quatre choses d'un seul bloc.
  return (
    <ScreenTips
      screen="projects"
      ready={tab === 'projects' && !withdrawNotice}
      available={{ split: canSplit, unexpected: canWithdraw, tabs: true }}
      scrollRef={overviewScroll}>
      <PagedScreen
        tabs={TABS}
        activeKey={tab}
        onChange={setTab}
        menuHere={tab === 'budget' ? '/budget' : undefined}
        firstPageScrollRef={overviewScroll}
        pages={[
          overviewPage,
          historyPage,
          <Fragment key="budget">
            <BudgetHeader />
            <BudgetPage />
          </Fragment>,
        ]}
      />
      <WithdrawNoticeDialog />
    </ScreenTips>
  );
}

/** L'état du mois en une ligne, et la couleur qui va avec quand elle dit quelque chose. */
export function statusLine(
  status: OverviewStatus,
  glance: (amount: number) => string
): { text: string; tone?: string } {
  switch (status.kind) {
    case 'reached':
      return { text: '✓ Objectif atteint', tone: colors.success };
    case 'upcoming':
      return { text: `Démarre le ${formatDayMonth(status.at)}` };
    case 'free':
      return {
        text: status.added > 0 ? `Épargne libre · ${glance(status.added)} ce mois-ci` : 'Épargne libre',
      };
    case 'pending':
      return {
        text: `Rappel en attente · ${formatDayMonth(status.at)} · ${glance(status.due)}`,
        tone: colors.accent,
      };
    case 'noted':
      return {
        text: status.added > 0 ? `✓ Noté ce mois-ci · ${glance(status.added)}` : '✓ Noté ce mois-ci',
        tone: colors.success,
      };
    case 'planned':
      return { text: `Rappel · ${formatDayMonth(status.at)} · ${glance(status.due)}` };
  }
}

/** La ligne « Mon mois », en mots : le montant de la personne face à ses projets. */
export function monthlyLineText(line: MonthlyLine, glance: (amount: number) => string): string {
  switch (line.kind) {
    case 'margin':
      return `Ton mois : ${glance(line.monthly)} · ${glance(line.amount)} de marge après tes projets`;
    case 'exact':
      return `Ton mois : ${glance(line.monthly)} · tes projets le prennent en entier`;
    case 'over':
      return `Tes projets attendent ${glance(line.amount)} de plus que ton mois de ${glance(line.monthly)}`;
    case 'idle':
      return `Ton mois : ${glance(line.monthly)} · aucun projet n'attend de mensualité`;
  }
}

/** La ligne budget en une phrase : la marge, ou le dépassement, contre la capacité prudente. */
export function budgetLineText(line: BudgetLine, glance: (amount: number) => string): string {
  if (line.kind === 'margin') return `Marge après tes projets · ${glance(line.amount)} par mois`;
  if (line.kind === 'exact') return 'Tes projets tiennent tout juste dans ton budget';
  return `Tes projets attendent ${glance(line.amount)} de plus par mois que ce que ton budget permet`;
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** Le petit anneau d'une ligne : la même teinte et les mêmes mouvements que celui de la fiche. */
function MiniRing({
  pct,
  text,
  refill,
  paused,
  size = 56,
  strokeWidth = 6,
}: {
  pct: number;
  text: string;
  refill: number;
  paused: boolean;
  size?: number;
  strokeWidth?: number;
}) {
  const target = Math.min(100, Math.max(0, pct));
  const radiusPx = (size - strokeWidth) / 2;
  const circumference = radiusPx * 2 * Math.PI;
  const color = progressColor(target);
  const progress = useRingProgress(target, { refill, paused });
  const animatedCircleProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference - (progress.value / 100) * circumference,
  }));
  return (
    <View style={[styles.ring, { width: size, height: size }]}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radiusPx}
          stroke={colors.border}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={radiusPx}
          stroke={color}
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={circumference}
          animatedProps={animatedCircleProps}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <Text style={[styles.ringText, { color }]}>{text}%</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  rowPressed: { opacity: 0.85 },
  hero: {
    backgroundColor: colors.accent,
    borderRadius: radius.card,
    padding: 20,
    marginBottom: 16,
  },
  heroHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  heroLabel: { ...type.bodyStrong, color: colors.textOnDark },
  eye: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  heroAmount: {
    fontFamily: fonts.sansBold,
    fontSize: 36,
    lineHeight: 44,
    color: colors.textOnDark,
    fontVariant: ['tabular-nums'],
    marginTop: 4,
  },
  heroNote: { ...type.label, color: colors.textOnDark, opacity: 0.9, marginTop: 4 },
  heroButton: { marginTop: 16 },
  // Le second geste du bandeau, en creux : même hauteur qu'un bouton, sans fond.
  heroSecond: { marginTop: 8 },
  heroGhost: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.textOnDark,
  },
  heroGhostText: { ...type.bodyStrong, color: colors.textOnDark },
  // La ligne budget, juste sous le bandeau : discrète quand il reste de la
  // marge, à la teinte du bandeau quand les projets dépassent.
  budgetLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.cardSoft,
    borderRadius: radius.button,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginTop: -4,
    marginBottom: 16,
  },
  budgetLineOver: { backgroundColor: `${colors.accent}14` },
  // L'invitation à fixer son mois : un cadre en pointillés, pas un état.
  inviteLine: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
  },
  inviteText: { ...type.label, color: colors.accent, flex: 1 },
  budgetLineText: { ...type.label, color: colors.text, flex: 1 },
  budgetLineTextOver: { ...type.labelStrong, color: colors.accent },
  budgetLineChevron: { ...type.bodyStrong, color: colors.textSecondary },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
  },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { ...type.heading, color: colors.text },
  count: {
    ...type.labelStrong,
    color: colors.textSecondary,
    backgroundColor: colors.field,
    borderRadius: 12,
    paddingHorizontal: 8,
    overflow: 'hidden',
  },
  link: { ...type.bodyStrong, color: colors.accent },
  linkQuiet: { ...type.bodyStrong, color: colors.textSecondary },
  sectionLinks: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tile: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  tileEmoji: { fontSize: 26 },
  rowCopy: { flex: 1, gap: 2 },
  // Le nom du projet, ce sont les mots de la personne : serif italique, jamais un poids.
  rowName: { fontFamily: fonts.serifItalic, fontSize: 19, lineHeight: 24, color: colors.text },
  rowAmounts: { ...type.label, color: colors.textSecondary },
  rowSaved: { ...type.bodyStrong, color: colors.text, fontVariant: ['tabular-nums'] },
  rowStatus: { ...type.label, color: colors.textSecondary },
  ring: { alignItems: 'center', justifyContent: 'center' },
  ringText: { fontFamily: fonts.sansBold, fontSize: 12, lineHeight: 16 },
  op: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  opFirst: { borderTopWidth: 0, paddingTop: 0 },
  opDot: { width: 10, height: 10, borderRadius: 5 },
  opTitle: { ...type.bodyStrong, color: colors.text },
  opSub: { ...type.label, color: colors.textSecondary },
  opNote: { ...type.label, color: colors.text },
  opAmount: { ...type.bodyStrong, fontVariant: ['tabular-nums'] },
});
