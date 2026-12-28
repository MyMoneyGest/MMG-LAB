import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppDialog } from '@/components/app-dialog';
import { AppHeader } from '@/components/app-header';
import { HeroAmountField } from '@/components/hero-amount-field';
import { Button, Card, Field, Screen } from '@/components/ui';
import { colors, fonts, radius, type } from '@/constants/theme';
import { confirmSplitWithdrawal, undoGesture } from '@/lib/actions';
import { formatDate, formatMonth, parseAmountInput } from '@/lib/format';
import { NOTE_LABEL, NOTE_MAX, NOTE_PLACEHOLDER, cleanNote } from '@/lib/gesture-note';
import { progressPct, progressText, remainingAmount, savedTotal } from '@/lib/plan';
import { useStore } from '@/lib/store';
import type { GoalCategory } from '@/lib/types';
import { useMoney } from '@/lib/use-money';
import {
  afterWithdrawal,
  choiceOffered,
  defaultChoice,
  planChangeFor,
  previewWithdrawal,
  recentBalanceConfirmation,
  withdrawCandidates,
  withdrawExplanation,
  withdrawPresets,
  withdrawalEffect,
} from '@/lib/withdraw-goals';
import type { WithdrawChoice, WithdrawEffect, WithdrawLine } from '@/lib/withdraw-goals';
import { useWithdrawNotice, withdrawNoticeMessage } from '@/lib/withdraw-notice';

// Noter un imprévu (lot F, 26/12/2026) : une dépense déjà faite, prise sur
// l'argent mis de côté. Même forme que « Répartir un versement » (la V02
// retenue par Patrick), en trois temps sur un seul écran : la somme et sa
// répartition entre les projets (au prorata de ce qu'ils ont de côté, ou une
// somme par projet, ou « Tout ici ») ; l'impact sur chaque projet, selon son
// régime (à montant fixé la date recule, classique la mensualité monte, libre
// rien ne bouge) ; puis la confirmation, avec « Annuler cette opération ».
//
// Depuis une fiche, l'écran s'ouvre sur ce seul projet (D6 : l'imprévu existe
// dès un projet), et laisse élargir aux autres. L'écran ne calcule rien : il
// montre ce que `previewWithdrawal` rend et le confirme tel quel. Les montants
// sont visibles : la personne est venue exprès.

const tone = (category: GoalCategory) => colors.category[category] ?? colors.category.other;

type Done = {
  splitId: string;
  total: number;
  date: string;
  rows: { goalId: string; name: string; category: GoalCategory; part: number; after: number; effect: WithdrawEffect }[];
  totalAfter: number;
  /** Un réglage a changé le régime d'un projet : l'annulation le rendra aussi. */
  planChanged: boolean;
  note?: string;
};

export default function WithdrawScreen() {
  const router = useRouter();
  const { goalId } = useLocalSearchParams<{ goalId?: string }>();
  const [hydrated, setHydrated] = useState(useStore.persist.hasHydrated());
  const goals = useStore((s) => s.goals);
  const { currency, currencyCode, money, glance, amountInput } = useMoney();

  const [scope, setScope] = useState<'single' | 'all'>(goalId ? 'single' : 'all');
  const [step, setStep] = useState<'amount' | 'impact'>('amount');
  const [entered, setEntered] = useState('');
  /** La petite note, facultative : elle ne bloque jamais la suite. */
  const [note, setNote] = useState('');
  const [custom, setCustom] = useState(false);
  /** Le champ en cours de saisie : sa part calculée s'efface dès qu'on le touche. */
  const [editing, setEditing] = useState<string | null>(null);
  /** Parts fixées en mode « Je choisis », telles que tapées. */
  const [locks, setLocks] = useState<Record<string, string>>({});
  const [excluded, setExcluded] = useState<Record<string, true>>({});
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [undoAsk, setUndoAsk] = useState(false);
  const [undoing, setUndoing] = useState(false);
  /** Le réglage des échéances par projet servi (écran d'impact) ; absent = celui du régime. */
  const [choices, setChoices] = useState<Record<string, WithdrawChoice>>({});
  /** « Autre montant », tel que tapé, par projet. */
  const [customText, setCustomText] = useState<Record<string, string>>({});

  useEffect(() => useStore.persist.onFinishHydration(() => setHydrated(true)), []);

  const total = parseAmountInput(entered, currencyCode) ?? 0;
  const candidates = withdrawCandidates(goals);
  const fromGoal = goalId ? (candidates.find((goal) => goal.id === goalId) ?? null) : null;
  const single = scope === 'single' && fromGoal !== null;

  // Une part fixée vaut ce qui est tapé ; un projet décoché est préservé. Une
  // saisie illisible bloque plutôt que d'être devinée.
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

  const preview = useMemo(() => {
    const scoped = single ? [fromGoal] : withdrawCandidates(goals);
    return previewWithdrawal(scoped, total, numericLocks, currencyCode);
  }, [goals, single, fromGoal, total, numericLocks, currencyCode]);

  if (!hydrated) return null;
  if (!done && !candidates.length) return <Redirect href="/" />;

  const closeLabel = fromGoal ? 'Retour au projet' : 'Voir mes projets';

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
            <Button label={closeLabel} onPress={() => router.back()} />
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => setUndoAsk(true)}
              style={({ pressed }) => [styles.undoLink, pressed && styles.pressed]}>
              <Text style={styles.undoLinkText}>Annuler cette opération</Text>
            </Pressable>
          </View>
        }>
        <AppHeader showBack title="Imprévu enregistré" fallbackHref="/" />
        <View accessibilityLiveRegion="polite" style={styles.splash}>
          <View style={styles.badge}>
            <Text style={styles.badgeCheck}>✓</Text>
          </View>
          <Text style={styles.doneAmount}>− {glance(done.total)}</Text>
          <Text style={styles.doneSub}>
            {formatDate(done.date)} · {done.rows.length} {done.rows.length > 1 ? 'projets' : 'projet'}
          </Text>
          {done.note ? <Text style={styles.doneNote}>{done.note}</Text> : null}
        </View>
        <Card>
          {done.rows.map((row, index) => (
            <View
              key={row.goalId}
              accessible
              accessibilityLabel={`${row.name}, moins ${glance(row.part)}, solde après cet imprévu ${glance(row.after)}. ${effectLine(row.effect, glance)}`}
              style={[styles.row, index === 0 && styles.rowFirst]}>
              <View style={[styles.dot, { backgroundColor: tone(row.category) }]} />
              <View style={styles.rowCopy}>
                <Text numberOfLines={1} style={styles.rowName}>
                  {row.name}
                </Text>
                <Text style={styles.rowSub}>Solde après cet imprévu · {glance(row.after)}</Text>
                <Text style={styles.rowSub}>{effectLine(row.effect, glance)}</Text>
              </View>
              <Text style={styles.donePart}>− {glance(row.part)}</Text>
            </View>
          ))}
          <View style={styles.statusBox}>
            <Text style={styles.statusText}>
              Total après l'opération <Text style={styles.statusStrong}>{glance(done.totalAfter)}</Text>
            </Text>
          </View>
        </Card>
        <AppDialog
          visible={undoAsk}
          tone="danger"
          eyebrow="Annuler"
          title="Annuler cette opération ?"
          message={`Les soldes${done.planChanged ? ', les rythmes' : ''} et les rappels retrouveront leur valeur précédente. Le total reviendra à ${glance(done.totalAfter + done.total)}.`}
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
  const selectionCapacity = lines.reduce(
    (sum, line) => sum + (excluded[line.goalId] ? 0 : line.saved),
    0
  );
  const presets = withdrawPresets(currencyCode).filter((amount) => amount <= preview.capacity);
  const totalBefore = goals.reduce((sum, goal) => sum + savedTotal(goal), 0);
  const hasChanges = custom && (Object.keys(locks).length > 0 || Object.keys(excluded).length > 0);
  const canContinue = !saving && !invalidLock && preview.problem === null && served.length > 0;
  const confirmedAt = recentBalanceConfirmation(goals, lines);

  const problemText = (() => {
    if (entered.trim() && total <= 0) return 'Indique un montant positif.';
    if (invalidLock) return 'Vérifie le montant de chaque part.';
    switch (preview.problem) {
      case 'locks_exceed':
        return `Réduis les parts de ${money(lockedSum - preview.total)} pour respecter le total.`;
      case 'unallocated':
        return `Il reste ${money(preview.total - lockedSum)} à répartir.`;
      case 'too_much':
        return single
          ? `Ce projet a ${money(selectionCapacity)} de côté. Réduis le montant ou prends aussi sur d'autres projets.`
          : `Il y a ${money(selectionCapacity)} de côté sur cette sélection. Réduis le montant ou coche un projet.`;
      default:
        return '';
    }
  })();

  // Chaque projet servi, relu avec son réglage : l'effet qu'il aura, et ce
  // qu'il écrira dans le projet (null = rien, c'est déjà son régime).
  const today = new Date();
  const impactRows = served.map((line) => {
    const goal = goals.find((g) => g.id === line.goalId)!;
    const offered = choiceOffered(goal, line.part, today);
    const fallback: WithdrawChoice = defaultChoice(goal) ?? { mode: 'keep_date' };
    const chosen: WithdrawChoice = (offered && choices[line.goalId]) || fallback;
    const customValue =
      chosen.mode === 'custom' ? parseAmountInput(customText[line.goalId] ?? '', currencyCode) : null;
    const remainingAfter = remainingAmount(afterWithdrawal(goal, line.part, today));
    const customProblem =
      chosen.mode !== 'custom'
        ? null
        : customValue === null || customValue <= 0
          ? 'Indique un montant par mois.'
          : customValue > remainingAfter
            ? `Il reste ${money(remainingAfter)} à mettre de côté. Réduis le montant.`
            : null;
    const choice: WithdrawChoice =
      chosen.mode === 'custom' ? { mode: 'custom', monthly: customValue ?? 0 } : chosen;
    const effect = customProblem
      ? line.effect
      : withdrawalEffect(goal, line.part, today, choice, currencyCode);
    const plan = customProblem ? null : planChangeFor(goal, line.part, choice, today, currencyCode);
    return { line, offered, chosen, fallback, customProblem, effect, plan };
  });
  const choicesValid = impactRows.every((row) => row.customProblem === null);

  const pick = (goalId: string, mode: WithdrawChoice['mode']) =>
    setChoices((current) => ({
      ...current,
      [goalId]:
        mode === 'custom'
          ? { mode: 'custom', monthly: 0 }
          : mode === 'keep_date'
            ? { mode: 'keep_date' }
            : { mode: 'keep_monthly' },
    }));

  const confirm = async () => {
    if (!canContinue || !choicesValid) return;
    setSaving(true);
    try {
      const splitId = await confirmSplitWithdrawal(
        impactRows.map((row) => ({
          goalId: row.line.goalId,
          amount: row.line.part,
          ...(row.plan ? { plan: row.plan } : {}),
        })),
        note
      );
      const after = useStore.getState().goals;
      const savedAfter = (id: string) => {
        const goal = after.find((g) => g.id === id);
        return goal ? savedTotal(goal) : 0;
      };
      setDone({
        splitId,
        total: preview.total,
        date: new Date().toISOString(),
        rows: impactRows.map(({ line, effect }) => ({
          goalId: line.goalId,
          name: line.name,
          category: line.category,
          part: line.part,
          after: savedAfter(line.goalId),
          effect,
        })),
        totalAfter: after.reduce((sum, goal) => sum + savedTotal(goal), 0),
        planChanged: impactRows.some((row) => row.plan !== null),
        note: cleanNote(note),
      });
      // Lu au retour sur le projet, quel que soit le chemin pris pour y revenir.
      useWithdrawNotice.getState().show({
        splitId,
        message: withdrawNoticeMessage(
          impactRows.map(({ line, effect }) => ({ name: line.name, effect })),
          preview.total,
          money
        ),
        // `goals` est encore l'état d'avant : c'est de là que les anneaux reculeront.
        rings: Object.fromEntries(
          impactRows.map(({ line }) => {
            const goal = goals.find((g) => g.id === line.goalId)!;
            return [
              goal.id,
              { pct: progressPct(goal), text: progressText(goal), saved: savedTotal(goal), part: line.part },
            ];
          })
        ),
      });
    } finally {
      setSaving(false);
    }
  };

  if (step === 'impact') {
    const anyPlanned = served.some((line) => line.effect.kind !== 'free' && line.effect.kind !== 'reached');
    return (
      <Screen
        footer={
          <View style={styles.doneFooter}>
            <Button
              label="Confirmer l'imprévu"
              disabled={!canContinue || !choicesValid}
              loading={saving}
              loadingLabel="Enregistrement…"
              onPress={() => void confirm()}
            />
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => setStep('amount')}
              style={({ pressed }) => [styles.undoLink, pressed && styles.pressed]}>
              <Text style={styles.undoLinkText}>Revoir la répartition</Text>
            </Pressable>
          </View>
        }>
        <AppHeader showBack title="Impact sur mes projets" fallbackHref="/" onBack={() => setStep('amount')} />
        <View style={styles.splash}>
          <Text style={styles.doneSub}>Après l'imprévu de {money(preview.total)}</Text>
          <Text style={styles.impactAmount}>{money(totalBefore - preview.total)}</Text>
          <Text style={styles.doneSub}>sur {money(totalBefore)} de côté</Text>
        </View>
        <Card>
          {impactRows.map(({ line, offered, chosen, fallback, customProblem, effect }, index) => {
            const text = effectLine(effect, money);
            return (
              <View key={line.goalId} style={[styles.impactRow, index === 0 && styles.rowFirst]}>
                <View
                  accessible
                  accessibilityLabel={`${line.name}, de ${money(line.saved)} à ${money(line.after)}, moins ${money(line.part)}. ${text}`}
                  style={styles.impactInner}>
                  <View style={[styles.dot, { backgroundColor: tone(line.category) }]} />
                  <View style={styles.rowCopy}>
                    <Text numberOfLines={1} style={styles.rowName}>
                      {line.name}
                    </Text>
                    <Text style={styles.rowSub}>
                      {money(line.saved)} → <Text style={styles.rowSubStrong}>{money(line.after)}</Text>
                    </Text>
                    <Text style={[styles.rowSub, effect.kind === 'past_due' && styles.rowSubWarn]}>{text}</Text>
                  </View>
                  <Text style={styles.donePart}>− {money(line.part)}</Text>
                </View>
                {offered ? (
                  /* Le réglage du régime d'abord, l'autre à un toucher, un autre montant en troisième. */
                  <View style={styles.choices}>
                    {choiceOptions(fallback).map((option) => {
                      const on = chosen.mode === option.mode;
                      return (
                        <Pressable
                          key={option.mode}
                          accessibilityRole="button"
                          accessibilityState={{ selected: on }}
                          accessibilityLabel={`${option.label} pour ${line.name}`}
                          onPress={() => pick(line.goalId, option.mode)}
                          style={[styles.chip, on && styles.chipOn]}>
                          <Text style={[styles.chipText, on && styles.chipTextOn]}>{option.label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
                {offered && chosen.mode === 'custom' ? (
                  <View style={styles.customRow}>
                    <TextInput
                      accessibilityLabel={`Montant par mois pour ${line.name}`}
                      keyboardType="decimal-pad"
                      autoFocus
                      selectionColor={colors.accent}
                      value={customText[line.goalId] ?? ''}
                      onChangeText={(text) =>
                        setCustomText((current) => ({ ...current, [line.goalId]: amountInput(text) }))
                      }
                      placeholder="0"
                      placeholderTextColor={colors.textSecondary}
                      style={styles.customInput}
                    />
                    <Text style={styles.customSuffix}>{currency.symbol} par mois</Text>
                  </View>
                ) : null}
                {customProblem ? <Text style={styles.customProblem}>{customProblem}</Text> : null}
              </View>
            );
          })}
        </Card>
        <Text style={styles.note}>
          {anyPlanned
            ? "ⓘ Le réglage proposé est celui du rythme de chaque projet. En choisir un autre change le projet avec l'imprévu ; « Annuler cette opération » rendra le plan d'avant."
            : 'ⓘ Tes projets gardent leur fonctionnement, sans mensualité.'}
        </Text>
      </Screen>
    );
  }

  const toggle = (id: string) =>
    setExcluded((current) => {
      if (current[id]) {
        const { [id]: _included, ...rest } = current;
        return rest;
      }
      return { ...current, [id]: true };
    });

  /** « Tout ici » : toute la somme sur ce projet, les autres préservés. */
  const allHere = (line: WithdrawLine) => {
    setLocks({ [line.goalId]: amountInput(String(Math.min(preview.total, line.saved))) });
    setExcluded(
      Object.fromEntries(lines.filter((other) => other.goalId !== line.goalId).map((other) => [other.goalId, true]))
    );
  };

  return (
    <Screen
      footer={
        <Button
          label="Voir l'impact"
          disabled={!canContinue}
          onPress={() => setStep('impact')}
        />
      }>
      <AppHeader showBack title="Noter un imprévu" fallbackHref="/" />

      <Card style={styles.amountCard}>
        <Text style={styles.amountLabel}>Montant utilisé</Text>
        <HeroAmountField
          label="Montant utilisé"
          value={entered}
          onChangeText={(text) => setEntered(amountInput(text))}
          suffix={currency.symbol}
        />
        <View style={styles.chips}>
          {presets.map((amount) => {
            const on = total === amount;
            return (
              <Pressable
                key={amount}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={money(amount)}
                onPress={() => setEntered(amountInput(String(amount)))}
                style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.pressed]}>
                <Text style={[styles.chipText, on && styles.chipTextOn]}>{money(amount)}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.noteField}>
          <Field
            label={NOTE_LABEL}
            labelAccessory={<Text style={styles.optional}>Facultatif</Text>}
            accessibilityLabel={`${NOTE_LABEL} Facultatif`}
            value={note}
            onChangeText={setNote}
            placeholder={NOTE_PLACEHOLDER}
            autoCapitalize="sentences"
            maxLength={NOTE_MAX}
            returnKeyType="done"
            freeText
            wrapStyle={styles.noteWrap}
          />
        </View>
      </Card>

      <View style={styles.available}>
        <Text style={styles.availableLabel}>{single ? 'De côté sur ce projet' : 'Épargne disponible'}</Text>
        <Text style={styles.availableAmount}>{money(preview.capacity)}</Text>
      </View>
      {single && candidates.length > 1 ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => setScope('all')}
          style={({ pressed }) => [styles.widen, pressed && styles.pressed]}>
          <Text style={styles.widenText}>Prendre aussi sur d'autres projets ›</Text>
        </Pressable>
      ) : null}

      {!single ? (
        <>
          <View style={styles.seg}>
            {[
              ['Au prorata', false],
              ['Je choisis', true],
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
          <Text style={styles.explanation}>{withdrawExplanation(custom)}</Text>
        </>
      ) : null}

      <View style={styles.rows}>
        {lines.map((line) => {
          const checked = !excluded[line.goalId];
          const color = tone(line.category);
          const typed = locks[line.goalId] ?? '';
          return (
            <View key={line.goalId} style={styles.row}>
              {single ? (
                <View style={[styles.dot, { backgroundColor: color }]} />
              ) : (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                  accessibilityLabel={line.name}
                  hitSlop={8}
                  onPress={() => toggle(line.goalId)}
                  style={[styles.check, checked && { backgroundColor: color, borderColor: color }]}>
                  {checked ? <Text style={styles.checkMark}>✓</Text> : null}
                </Pressable>
              )}
              <View style={styles.rowCopy}>
                <Text numberOfLines={1} style={[styles.rowName, !checked && styles.muted]}>
                  {line.name}
                </Text>
                <Text style={styles.rowSub}>{checked ? `Solde ${money(line.saved)}` : 'Préservé'}</Text>
                {custom && checked && !single ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Tout prendre sur ${line.name}`}
                    hitSlop={8}
                    onPress={() => allHere(line)}
                    style={({ pressed }) => [styles.allHere, pressed && styles.pressed]}>
                    <Text style={styles.allHereText}>Tout ici</Text>
                  </Pressable>
                ) : null}
              </View>
              {custom && checked && !single ? (
                <View style={styles.share}>
                  <View style={[styles.shareInput, typed ? styles.shareInputLocked : null]}>
                    <TextInput
                      accessibilityLabel={`Montant pour ${line.name}`}
                      keyboardType="decimal-pad"
                      placeholder={editing === line.goalId ? '' : amountInput(String(line.part))}
                      onFocus={() => setEditing(line.goalId)}
                      onBlur={() => setEditing((current) => (current === line.goalId ? null : current))}
                      placeholderTextColor={colors.text}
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
                  <Text style={styles.hint}>{line.part > 0 ? `Reste ${money(line.after)}` : ''}</Text>
                </View>
              ) : (
                <View style={styles.share}>
                  <Text style={[styles.rowAmount, !checked && styles.muted]}>
                    {checked && line.part > 0 ? `− ${money(line.part)}` : '—'}
                  </Text>
                  <Text style={styles.hint}>{checked && line.part > 0 ? `Reste ${money(line.after)}` : ''}</Text>
                </View>
              )}
            </View>
          );
        })}
      </View>

      {served.length > 1 ? (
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
            Nouveau total <Text style={styles.summaryStrong}>{money(totalBefore - preview.total)}</Text>
          </Text>
        </View>
      ) : null}
      {confirmedAt ? (
        // D4 : un solde réel confirmé il y a peu tient peut-être déjà compte de
        // cette dépense. On le dit, on ne bloque pas : c'est la personne qui sait.
        <Text style={styles.problem}>
          Solde réel confirmé le {formatDate(confirmedAt)}. S'il tenait déjà compte de cette dépense, ne la note pas une deuxième fois.
        </Text>
      ) : null}
      <Text style={styles.note}>ⓘ Tu notes une dépense déjà faite. Aucun argent n'est déplacé.</Text>
    </Screen>
  );
}

/** Les trois réglages, celui du régime du projet en premier. */
function choiceOptions(fallback: WithdrawChoice): { mode: WithdrawChoice['mode']; label: string }[] {
  const keepMonthly = { mode: 'keep_monthly' as const, label: 'Garder la mensualité' };
  const keepDate = { mode: 'keep_date' as const, label: 'Garder la date' };
  const custom = { mode: 'custom' as const, label: 'Autre montant' };
  return fallback.mode === 'keep_monthly' ? [keepMonthly, keepDate, custom] : [keepDate, keepMonthly, custom];
}

/** Ce que la part fait au rythme du projet, en une ligne. */
export function effectLine(effect: WithdrawEffect, money: (amount: number) => string): string {
  const monthYear = (iso: string) => {
    const date = new Date(iso);
    return `${formatMonth(date)} ${date.getFullYear()}`;
  };
  const back = (reopened: boolean) => (reopened ? ' · les rappels reviennent' : '');
  switch (effect.kind) {
    case 'none':
      return '';
    case 'free':
      return 'Épargne libre · rien à ajuster';
    case 'reached':
      return 'Objectif toujours atteint';
    case 'fixed': {
      const end =
        effect.reopened || monthYear(effect.endBefore) === monthYear(effect.endAfter)
          ? `fin en ${monthYear(effect.endAfter)}`
          : `fin ${monthYear(effect.endBefore)} → ${monthYear(effect.endAfter)}`;
      const monthly =
        effect.monthlyBefore !== undefined && effect.monthlyBefore !== effect.monthly
          ? `${money(effect.monthlyBefore)} → ${money(effect.monthly)}`
          : money(effect.monthly);
      return `${monthly} par mois · ${end}${back(effect.reopened)}`;
    }
    case 'classic': {
      const monthly =
        effect.reopened || effect.monthlyBefore === effect.monthlyAfter
          ? `${money(effect.monthlyAfter)} par mois`
          : `${money(effect.monthlyBefore)} → ${money(effect.monthlyAfter)} par mois`;
      return `${monthly} · fin en ${monthYear(effect.end)}${back(effect.reopened)}`;
    }
    case 'past_due':
      return `Date cible dépassée · ${money(effect.remaining)} à mettre de côté · ajuste la date sur la fiche${back(effect.reopened)}`;
  }
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  muted: { color: colors.textSecondary },
  amountCard: { alignItems: 'center', backgroundColor: colors.field },
  amountLabel: { ...type.label, color: colors.textSecondary, marginBottom: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  noteField: { alignSelf: 'stretch', marginTop: 20 },
  // La carte est beige : le champ est blanc, sinon il s'y fond et on ne voit pas qu'on peut écrire.
  noteWrap: { backgroundColor: colors.card },
  optional: { ...type.caption, color: colors.textSecondary },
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
  available: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
    marginBottom: 8,
  },
  availableLabel: { ...type.label, color: colors.textSecondary },
  availableAmount: { ...type.bodyStrong, color: colors.text, fontVariant: ['tabular-nums'] },
  widen: { alignSelf: 'flex-start', paddingVertical: 4, marginBottom: 8 },
  widenText: { ...type.labelStrong, color: colors.accent },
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
  // L'écran d'impact : la ligne du projet, puis ses réglages en dessous, hors
  // de l'élément accessible de la ligne pour que chaque réglage reste un bouton.
  impactRow: {
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  impactInner: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10, paddingLeft: 24 },
  customRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, paddingLeft: 24 },
  customInput: {
    minWidth: 120,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radius.field,
    backgroundColor: colors.card,
    ...type.bodyStrong,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  customSuffix: { ...type.label, color: colors.textSecondary },
  customProblem: { ...type.label, color: colors.accent, marginTop: 6, paddingLeft: 24 },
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
  rowSubStrong: { ...type.labelStrong, color: colors.text },
  rowSubWarn: { color: colors.accent },
  allHere: { alignSelf: 'flex-start', paddingVertical: 2 },
  allHereText: { ...type.labelStrong, color: colors.accent },
  share: { alignItems: 'flex-end', gap: 2, minWidth: 96 },
  rowAmount: { ...type.bodyStrong, color: colors.accent, fontVariant: ['tabular-nums'] },
  hint: { ...type.caption, color: colors.textSecondary },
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
  // L'impact et la confirmation.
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
  badgeCheck: { color: colors.accent, fontSize: 28, lineHeight: 32, fontFamily: fonts.sansBold },
  impactAmount: { ...type.figure, color: colors.text },
  doneAmount: { ...type.figure, color: colors.accent },
  doneSub: { ...type.label, color: colors.textSecondary },
  doneNote: { ...type.body, color: colors.text, textAlign: 'center', marginTop: 4 },
  donePart: { ...type.bodyStrong, color: colors.accent, fontVariant: ['tabular-nums'] },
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
