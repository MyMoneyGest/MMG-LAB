import { Redirect, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppDialog } from '@/components/app-dialog';
import { AppHeader } from '@/components/app-header';
import { Button, Card, Screen } from '@/components/ui';
import { colors, fonts, radius, type } from '@/constants/theme';
import { confirmSplitDeposit, undoGesture } from '@/lib/actions';
import { formatDate, formatDayMonth, parseAmountInput } from '@/lib/format';
import { savedTotal } from '@/lib/plan';
import {
  monthDues,
  previewSplit,
  splitCandidates,
  splitExplanation,
  splitPresets,
} from '@/lib/split-goals';
import type { SplitLine } from '@/lib/split-goals';
import { useStore } from '@/lib/store';
import type { GoalCategory } from '@/lib/types';
import { useMoney } from '@/lib/use-money';

// Répartir un versement entre tous les projets (lot D, 26/12/2026). Forme
// reprise de la maquette V02 de ChatGPT, sur décision de Patrick (« celui
// proposé par ChatGPT est meilleur ») : tout sur un seul écran. La somme en
// haut, avec des sommes en un geste ; Automatique ou Personnalisée ; une ligne
// par projet, cochable, avec sa part et sa part en pourcentage ; la barre des
// parts ; le nouveau total ; puis « Enregistrer ». Ensuite l'écran dit ce qui
// a été noté, projet par projet, et laisse annuler l'opération.
//
// L'écran ne calcule rien : il montre ce que `previewSplit` rend et le
// confirme tel quel. Les montants sont visibles : la personne est venue exprès.

const tone = (category: GoalCategory) => colors.category[category] ?? colors.category.other;

type Done = {
  splitId: string;
  total: number;
  date: string;
  rows: { goalId: string; name: string; category: GoalCategory; part: number; after: number }[];
  totalAfter: number;
};

export default function SplitScreen() {
  const router = useRouter();
  const [hydrated, setHydrated] = useState(useStore.persist.hasHydrated());
  const goals = useStore((s) => s.goals);
  const monthlyAmount = useStore((s) => s.monthlyAmount);
  const { currency, currencyCode, money, amountInput } = useMoney();

  // Mon mois (D7) : le montant fixé une fois prérempli le geste, il n'y a plus
  // qu'à confirmer. Sans montant fixé, la somme se tape comme avant.
  const [entered, setEntered] = useState(
    monthlyAmount ? amountInput(String(monthlyAmount)) : ''
  );
  const [custom, setCustom] = useState(false);
  /** Parts fixées en mode Personnalisée, telles que tapées. */
  const [locks, setLocks] = useState<Record<string, string>>({});
  const [excluded, setExcluded] = useState<Record<string, true>>({});
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [undoAsk, setUndoAsk] = useState(false);
  const [undoing, setUndoing] = useState(false);

  useEffect(() => useStore.persist.onFinishHydration(() => setHydrated(true)), []);

  const total = parseAmountInput(entered, currencyCode) ?? 0;

  // Une part fixée vaut ce qui est tapé ; un projet décoché vaut zéro. Une
  // saisie illisible bloque l'enregistrement plutôt que d'être devinée.
  const { numericLocks, invalidLock, lockedSum } = useMemo(() => {
    const result: Record<string, number> = {};
    let invalid = false;
    let sum = 0;
    for (const goal of goals) {
      if (excluded[goal.id]) {
        result[goal.id] = 0;
        continue;
      }
      const text = custom ? locks[goal.id]?.trim() : undefined;
      if (!text) continue;
      const value = parseAmountInput(text, currencyCode);
      if (value === null) invalid = true;
      else {
        result[goal.id] = value;
        sum += value;
      }
    }
    return { numericLocks: result, invalidLock: invalid, lockedSum: sum };
  }, [goals, excluded, custom, locks, currencyCode]);

  const preview = useMemo(
    () => previewSplit(goals, total, numericLocks, currencyCode),
    [goals, total, numericLocks, currencyCode]
  );

  if (!hydrated) return null;
  if (!done && splitCandidates(goals).length < 2) return <Redirect href="/projects" />;

  if (done) {
    const undo = async () => {
      if (undoing) return;
      setUndoing(true);
      try {
        await undoGesture(done.splitId);
        setUndoAsk(false);
        router.back();
      } finally {
        setUndoing(false);
      }
    };
    return (
      <Screen
        footer={
          <View style={styles.doneFooter}>
            <Button label="Voir mes projets" onPress={() => router.back()} />
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => setUndoAsk(true)}
              style={({ pressed }) => [styles.undoLink, pressed && styles.pressed]}>
              <Text style={styles.undoLinkText}>Annuler cette opération</Text>
            </Pressable>
          </View>
        }>
        <AppHeader showBack title="Versement enregistré" fallbackHref="/projects" />
        <View accessibilityLiveRegion="polite" style={styles.splash}>
          <View style={styles.badge}>
            <Text style={styles.badgeCheck}>✓</Text>
          </View>
          <Text style={styles.doneAmount}>+ {money(done.total)}</Text>
          <Text style={styles.doneSub}>
            {formatDate(done.date)} · {done.rows.length} {done.rows.length > 1 ? 'projets' : 'projet'}
          </Text>
        </View>
        <Card>
          {done.rows.map((row, index) => (
            <View
              key={row.goalId}
              accessible
              accessibilityLabel={`${row.name}, plus ${money(row.part)}, solde après ce versement ${money(row.after)}`}
              style={[styles.row, index === 0 && styles.rowFirst]}>
              <View style={[styles.dot, { backgroundColor: tone(row.category) }]} />
              <View style={styles.rowCopy}>
                <Text numberOfLines={1} style={styles.rowName}>
                  {row.name}
                </Text>
                <Text style={styles.rowSub}>Solde après ce versement · {money(row.after)}</Text>
              </View>
              <Text style={styles.donePart}>+ {money(row.part)}</Text>
            </View>
          ))}
          <View style={styles.statusBox}>
            <Text style={styles.statusText}>
              Total après l'opération <Text style={styles.statusStrong}>{money(done.totalAfter)}</Text>
            </Text>
          </View>
        </Card>
        <AppDialog
          visible={undoAsk}
          tone="danger"
          eyebrow="Annuler"
          title="Annuler cette opération ?"
          message={`Les soldes et les rappels retrouveront leur valeur précédente. Le total reviendra à ${money(done.totalAfter - done.total)}.`}
          cancelLabel="Conserver"
          confirmLabel="Annuler la saisie"
          loading={undoing}
          loadingLabel="Annulation…"
          onConfirm={() => void undo()}
          onClose={() => {
            if (!undoing) setUndoAsk(false);
          }}
        />
      </Screen>
    );
  }

  const lines = preview.lines;
  const served = lines.filter((line) => line.part > 0);
  const dues = monthDues(lines);
  const selectionCapacity = lines.reduce(
    (sum, line) => sum + (excluded[line.goalId] ? 0 : line.remaining),
    0
  );
  const presets = [
    ...new Set([
      ...splitPresets(currencyCode),
      ...(dues > 0 ? [dues] : []),
      ...(monthlyAmount ? [monthlyAmount] : []),
    ]),
  ]
    .filter((amount) => amount <= preview.capacity)
    .sort((a, b) => a - b);
  const presetTag = (amount: number) =>
    amount === dues ? ' · ce mois' : amount === monthlyAmount ? ' · mon mois' : '';
  const totalBefore = goals.reduce((sum, goal) => sum + savedTotal(goal), 0);
  const hasChanges = custom && (Object.keys(locks).length > 0 || Object.keys(excluded).length > 0);
  const canSave = !saving && !invalidLock && preview.problem === null && served.length > 0;

  const problemText = (() => {
    if (entered.trim() && total <= 0) return 'Indique un montant positif.';
    if (invalidLock) return 'Vérifie le montant de chaque part.';
    switch (preview.problem) {
      case 'locks_exceed':
        return `Réduis les parts de ${money(lockedSum - preview.total)} pour respecter le total.`;
      case 'unallocated':
        return `Il reste ${money(preview.total - lockedSum)} à répartir.`;
      case 'too_much':
        return `Il reste ${money(selectionCapacity)} à atteindre sur cette sélection. Réduis le montant ou coche un projet.`;
      default:
        return '';
    }
  })();

  const save = async () => {
    if (!canSave) return;
    const parts = served
      .filter((line) => line.intent)
      .map((line) => ({ goalId: line.goalId, amount: line.part, intent: line.intent! }));
    if (!parts.length) return;
    setSaving(true);
    try {
      const splitId = await confirmSplitDeposit(parts);
      const after = useStore.getState().goals;
      const savedAfter = (goalId: string) => {
        const goal = after.find((g) => g.id === goalId);
        return goal ? savedTotal(goal) : 0;
      };
      setDone({
        splitId,
        total: preview.total,
        date: new Date().toISOString(),
        rows: served.map((line) => ({
          goalId: line.goalId,
          name: line.name,
          category: line.category,
          part: line.part,
          after: savedAfter(line.goalId),
        })),
        totalAfter: after.reduce((sum, goal) => sum + savedTotal(goal), 0),
      });
    } finally {
      setSaving(false);
    }
  };

  const toggle = (goalId: string) =>
    setExcluded((current) => {
      if (current[goalId]) {
        const { [goalId]: _included, ...rest } = current;
        return rest;
      }
      return { ...current, [goalId]: true };
    });

  return (
    <Screen
      footer={
        <Button
          label={preview.total > 0 ? `Enregistrer ${money(preview.total)}` : 'Enregistrer'}
          disabled={!canSave}
          loading={saving}
          loadingLabel="Enregistrement…"
          onPress={() => void save()}
        />
      }>
      <AppHeader showBack title="Répartir un versement" fallbackHref="/projects" />

      <Card style={styles.amountCard}>
        <Text style={styles.amountLabel}>Montant mis de côté</Text>
        <View style={styles.amountRow}>
          <TextInput
            accessibilityLabel="Montant mis de côté"
            autoFocus
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={colors.textSecondary}
            selectionColor={colors.accent}
            selectTextOnFocus
            value={entered}
            onChangeText={(text) => setEntered(amountInput(text))}
            style={styles.amountInput}
          />
          <Text style={styles.amountSuffix}>{currency.symbol}</Text>
        </View>
        <View style={styles.chips}>
          {presets.map((amount) => {
            const on = total === amount;
            return (
              <Pressable
                key={amount}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${money(amount)}${amount === dues ? ', les échéances du mois' : amount === monthlyAmount ? ', mon mois' : ''}`}
                onPress={() => setEntered(amountInput(String(amount)))}
                style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.pressed]}>
                <Text style={[styles.chipText, on && styles.chipTextOn]}>
                  {money(amount)}
                  {presetTag(amount)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      <View style={styles.seg}>
        {[
          ['Automatique', false],
          ['Personnalisée', true],
        ].map(([label, value]) => {
          const on = custom === value;
          return (
            <Pressable
              key={String(label)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => setCustom(Boolean(value))}
              style={[styles.segItem, on && styles.segItemOn]}>
              <Text style={[styles.segText, on && styles.segTextOn]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      {hasChanges ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => {
            setLocks({});
            setExcluded({});
          }}
          style={({ pressed }) => [styles.reset, pressed && styles.pressed]}>
          <Text style={styles.resetText}>Réinitialiser</Text>
        </Pressable>
      ) : null}
      <Text style={styles.explanation}>{splitExplanation(lines, custom)}</Text>

      <View style={styles.rows}>
        {lines.map((line) => {
          const checked = !excluded[line.goalId];
          const color = tone(line.category);
          const sub = rowSub(line, money);
          // Une part minuscule n'est pas « 0 % » : elle existe.
          const hint =
            line.part <= 0
              ? ''
              : line.part === line.remaining
                ? 'Objectif atteint'
                : line.percent < 1
                  ? '< 1 %'
                  : line.percent > 99 && line.percent < 100
                    ? '> 99 %'
                    : `${Math.round(line.percent)} %`;
          const typed = locks[line.goalId] ?? '';
          return (
            <View key={line.goalId} style={styles.row}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked }}
                accessibilityLabel={line.name}
                hitSlop={8}
                onPress={() => toggle(line.goalId)}
                style={[styles.check, checked && { backgroundColor: color, borderColor: color }]}>
                {checked ? <Text style={styles.checkMark}>✓</Text> : null}
              </Pressable>
              <View style={styles.rowCopy}>
                <Text numberOfLines={1} style={[styles.rowName, !checked && styles.muted]}>
                  {line.name}
                </Text>
                <Text style={styles.rowSub}>{checked ? sub : 'Exclu de ce versement'}</Text>
              </View>
              {custom && checked ? (
                <View style={styles.share}>
                  <View style={[styles.shareInput, typed ? styles.shareInputLocked : null]}>
                    <TextInput
                      accessibilityLabel={`Montant pour ${line.name}`}
                      keyboardType="decimal-pad"
                      placeholder={amountInput(String(line.part))}
                      placeholderTextColor={colors.textSecondary}
                      selectionColor={colors.accent}
                      selectTextOnFocus
                      value={typed}
                      onChangeText={(text) =>
                        setLocks((current) => {
                          const formatted = amountInput(text);
                          if (!formatted) {
                            const { [line.goalId]: _cleared, ...rest } = current;
                            return rest;
                          }
                          return { ...current, [line.goalId]: formatted };
                        })
                      }
                      style={styles.shareField}
                    />
                    <Text style={styles.shareSuffix}>{currency.symbol}</Text>
                  </View>
                  <Text style={[styles.hint, { color }]}>{hint}</Text>
                </View>
              ) : (
                <View style={styles.share}>
                  <Text style={[styles.rowAmount, !checked && styles.muted]}>
                    {checked ? money(line.part) : '—'}
                  </Text>
                  <Text style={[styles.hint, { color }]}>{checked ? hint : ''}</Text>
                </View>
              )}
            </View>
          );
        })}
      </View>

      {served.length ? (
        <View accessible accessibilityLabel={`Répartition : ${served.map((line) => `${line.name} ${Math.round(line.percent)} %`).join(', ')}`} style={styles.bar}>
          {served.map((line) => (
            <View key={line.goalId} style={{ flex: line.part, backgroundColor: tone(line.category) }} />
          ))}
        </View>
      ) : null}
      {problemText ? (
        <Text accessibilityLiveRegion="polite" style={styles.problem}>
          {problemText}
        </Text>
      ) : null}
      {preview.problem === null && served.length ? (
        <View style={styles.summary}>
          <Text style={styles.summaryText}>
            {served.length} {served.length > 1 ? 'projets' : 'projet'} · {money(preview.total)}
          </Text>
          <Text style={styles.summaryText}>
            Nouveau total <Text style={styles.summaryStrong}>{money(totalBefore + preview.total)}</Text>
          </Text>
        </View>
      ) : null}
      <Text style={styles.note}>ⓘ Tu notes ton épargne. Aucun argent n'est déplacé.</Text>
    </Screen>
  );
}

/** Ce que l'échéance attend de ce projet, et ce que la part en fait, en une ligne. */
export function rowSub(line: SplitLine, money: (amount: number) => string): string {
  if (line.kind === 'free') return 'Épargne libre';
  if (line.kind === 'upcoming') return 'Pas encore démarré';
  const effect =
    line.part <= 0
      ? ''
      : line.outcome === 'settle'
        ? line.dueState === 'covered'
          ? ' · notée en avance'
          : ' · notée'
        : ' · rappel maintenu';
  if (line.dueState === 'late' && line.dueAt) {
    return `Rappel du ${formatDayMonth(line.dueAt)} en attente · ${money(line.due)}${effect}`;
  }
  if (line.dueState === 'covered' && line.dueAt) {
    return `Déjà couvert · prochaine le ${formatDayMonth(line.dueAt)}${effect}`;
  }
  return `Prévu ${money(line.due)}${effect}`;
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  muted: { color: colors.textSecondary },
  amountCard: { alignItems: 'center', backgroundColor: colors.field },
  amountLabel: { ...type.label, color: colors.textSecondary, marginBottom: 4 },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 12 },
  amountInput: {
    fontFamily: fonts.sansBold,
    fontSize: 36,
    lineHeight: 44,
    color: colors.text,
    fontVariant: ['tabular-nums'],
    minWidth: 64,
    textAlign: 'center',
    padding: 0,
  },
  amountSuffix: { ...type.heading, color: colors.textSecondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  chip: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  chipOn: { borderColor: colors.accent, backgroundColor: colors.cardSoft },
  chipText: { ...type.labelStrong, color: colors.text },
  chipTextOn: { color: colors.accent },
  seg: {
    flexDirection: 'row',
    backgroundColor: colors.field,
    borderRadius: radius.field,
    padding: 4,
    marginBottom: 8,
  },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.field - 4 },
  segItemOn: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  segText: { ...type.bodyStrong, color: colors.textSecondary },
  segTextOn: { color: colors.accent },
  reset: { alignSelf: 'flex-end', paddingVertical: 4 },
  resetText: { ...type.labelStrong, color: colors.accent },
  explanation: { ...type.label, color: colors.textSecondary, marginBottom: 8 },
  rows: { marginBottom: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  rowFirst: { borderTopWidth: 0, paddingTop: 0 },
  check: {
    width: 24,
    height: 24,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkMark: { color: '#FFFFFF', fontSize: 14, lineHeight: 16, fontFamily: fonts.sansBold },
  dot: { width: 12, height: 12, borderRadius: 6 },
  rowCopy: { flex: 1, gap: 2 },
  rowName: { ...type.bodyStrong, color: colors.text },
  rowSub: { ...type.label, color: colors.textSecondary },
  share: { alignItems: 'flex-end', gap: 2, minWidth: 96 },
  rowAmount: { ...type.bodyStrong, color: colors.text, fontVariant: ['tabular-nums'] },
  hint: { ...type.caption },
  shareInput: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.field,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.field,
    paddingHorizontal: 8,
    minWidth: 112,
  },
  shareInputLocked: { borderColor: colors.accent, backgroundColor: colors.card },
  shareField: {
    flex: 1,
    ...type.bodyStrong,
    color: colors.text,
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
    paddingVertical: 8,
  },
  shareSuffix: { ...type.caption, color: colors.textSecondary, marginLeft: 4 },
  bar: {
    flexDirection: 'row',
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    gap: 2,
    backgroundColor: colors.field,
    marginBottom: 12,
  },
  problem: { ...type.label, color: colors.accent, marginBottom: 8 },
  summary: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginBottom: 12 },
  summaryText: { ...type.label, color: colors.textSecondary },
  summaryStrong: { ...type.bodyStrong, color: colors.text },
  note: { ...type.label, color: colors.textSecondary },
  // L'écran de confirmation.
  splash: { alignItems: 'center', gap: 4, marginBottom: 16 },
  badge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.cardSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  badgeCheck: { color: colors.success, fontSize: 28, lineHeight: 32, fontFamily: fonts.sansBold },
  doneAmount: { ...type.figure, color: colors.success },
  doneSub: { ...type.label, color: colors.textSecondary },
  donePart: { ...type.bodyStrong, color: colors.success, fontVariant: ['tabular-nums'] },
  statusBox: {
    backgroundColor: colors.field,
    borderRadius: radius.field,
    padding: 12,
    marginTop: 12,
  },
  statusText: { ...type.label, color: colors.textSecondary },
  statusStrong: { ...type.bodyStrong, color: colors.text },
  doneFooter: { gap: 8 },
  undoLink: { alignSelf: 'center', paddingVertical: 8 },
  undoLinkText: { ...type.bodyStrong, color: colors.accent },
});
