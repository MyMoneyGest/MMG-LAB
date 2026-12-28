import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, type } from '@/constants/theme';
import { carryTargets, moneyAnswers } from '@/lib/goal-money';
import type { DeletionChoice, MoneyAnswer } from '@/lib/goal-money';
import { totalSaved } from '@/lib/overview';
import { remainingAmount, savedTotal } from '@/lib/plan';
import { useStore } from '@/lib/store';
import type { Goal } from '@/lib/types';
import { useMoney } from '@/lib/use-money';
import { AppDialog } from './app-dialog';
import { RadioOption } from './radio-option';

// La fenêtre de suppression, partagée par le menu et « Ajuster ». Un projet
// vide se confirme comme avant. Un projet qui contient de l'argent pose UNE
// question, trois réponses (Patrick, 27/12/2026 : « on pose la question et elle
// a 3 réponses possibles », « on lui impose rien ») : rien n'est coché
// d'avance, et la dernière réponse convient à qui ne veut rien raconter.
//
// Le montant est en clair, même quand l'œil est fermé : on ne décide pas du
// sort d'une somme qu'on ne voit pas.

export function DeleteGoalDialog({
  goal,
  pending,
  error,
  onClose,
  onCancel,
  onConfirm,
  onEdit,
}: {
  /** Le projet à supprimer ; `null` ferme la fenêtre. */
  goal: Goal | null;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  /** Fermée sans supprimer ni modifier : le menu se rouvre. */
  onCancel?: () => void;
  onConfirm: (choice?: DeletionChoice) => void;
  /** La personne voulait juste changer de projet : on l'emmène le modifier. */
  onEdit: (goal: Goal) => void;
}) {
  const goals = useStore((s) => s.goals);
  const { glance } = useMoney();
  // Le projet reste affiché pendant que la fenêtre s'efface.
  const [shown, setShown] = useState<Goal | null>(goal);
  const [answer, setAnswer] = useState<MoneyAnswer | null>(null);
  const [targetId, setTargetId] = useState<string | null>(null);
  /** L'effet annoncé, figé au moment de confirmer : les projets changent pendant la suppression. */
  const [settledEffect, setSettledEffect] = useState<string | null>(null);

  if (goal && goal !== shown) {
    setShown(goal);
    if (goal.id !== shown?.id) {
      setAnswer(null);
      setTargetId(null);
    }
  }

  const answers = shown ? moneyAnswers(goals, shown) : [];
  const asking = answers.length > 0;
  const saved = shown ? savedTotal(shown) : 0;
  const targets = shown ? carryTargets(goals, shown.id) : [];
  // Avec un seul autre projet, la réponse le nomme : rien d'autre à choisir.
  const target =
    targets.length === 1 ? targets[0] : (targets.find((other) => other.id === targetId) ?? null);

  const choice: DeletionChoice | null =
    answer === 'kept'
      ? target
        ? { answer: 'kept', goalId: target.id }
        : null
      : answer
        ? { answer }
        : null;

  const effect = (() => {
    if (!choice) return null;
    if (choice.answer === 'kept') {
      if (!target) return null;
      const before = savedTotal(target);
      return `« ${target.name} » : ${glance(before)} → ${glance(before + saved)}`;
    }
    return targets.length ? `Nouveau total : ${glance(totalSaved(targets))}` : null;
  })();
  const effectLine = pending ? settledEffect : effect;

  const close = () => {
    setAnswer(null);
    setTargetId(null);
    onClose();
  };

  const OPTIONS: Record<MoneyAnswer, { title: string; body: string }> = {
    realised: {
      title: "J'ai réalisé ce projet",
      body: "L'argent a servi, il sort de ton total.",
    },
    kept: {
      title:
        targets.length === 1
          ? `Je le garde pour « ${targets[0].name} »`
          : 'Je le garde pour un autre projet',
      body: 'Ton total ne change pas.',
    },
    dropped: {
      title: 'Ne plus en tenir compte',
      body: 'Dépensé pour autre chose, ou à oublier. Il sort de ton total.',
    },
  };

  return (
    <AppDialog
      visible={goal !== null}
      eyebrow="Action sensible"
      title={error ? 'Suppression interrompue' : 'Supprimer ce projet ?'}
      message={
        error ??
        `« ${shown?.name ?? ''} » et tout son historique seront supprimés de ce téléphone. Cette action est définitive.`
      }
      tone="danger"
      cancelLabel="Annuler"
      confirmLabel={error ? 'Réessayer' : 'Supprimer'}
      confirmDisabled={asking && !choice}
      loading={pending}
      loadingLabel="Suppression…"
      onClose={() => {
        close();
        onCancel?.();
      }}
      onConfirm={() => {
        setSettledEffect(effect);
        onConfirm(choice ?? undefined);
      }}>
      {/* Changer d'idée n'oblige pas à tout refaire (Patrick, 28/12/2026 : « pour
          quelqu'un qui n'aurait pas le réflexe, ça lui ferait perdre du temps »).
          Avant la question, parce qu'après y avoir répondu il est trop tard.
          Un projet atteint n'est pas concerné : son argent est là pour servir. */}
      {shown && !error && remainingAmount(shown) > 0 ? (
        <View style={styles.hint}>
          <Text style={styles.hintTitle}>Tu veux juste changer de projet ?</Text>
          <Text style={styles.hintBody}>
            {asking
              ? "Pas besoin de supprimer : renomme celui-ci. Tu gardes l'argent, l'historique et les rappels."
              : 'Pas besoin de supprimer : renomme celui-ci. Tu gardes tes réglages et tes rappels.'}
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={pending}
            hitSlop={8}
            onPress={() => {
              close();
              onEdit(shown);
            }}
            style={({ pressed }) => pressed && styles.pressed}>
            <Text style={styles.hintLink}>Modifier ce projet ›</Text>
          </Pressable>
        </View>
      ) : null}
      {asking ? (
        <View accessibilityRole="radiogroup" style={styles.question}>
          <Text style={styles.questionTitle}>Que devient l'argent mis de côté ?</Text>
          <Text style={styles.amount}>{glance(saved)}</Text>
          {answers.map((value) => {
            const on = answer === value;
            return (
              <View key={value}>
                <RadioOption
                  title={OPTIONS[value].title}
                  body={OPTIONS[value].body}
                  checked={on}
                  disabled={pending}
                  onPress={() => setAnswer(value)}
                />
                {value === 'kept' && on && targets.length > 1 ? (
                  <View accessibilityRole="radiogroup" accessibilityLabel="Lequel ?" style={styles.targets}>
                    {targets.map((other) => {
                      const chosen = target?.id === other.id;
                      return (
                        <Pressable
                          key={other.id}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: chosen, disabled: pending }}
                          disabled={pending}
                          onPress={() => setTargetId(other.id)}
                          style={[styles.chip, chosen && styles.chipOn]}>
                          <Text style={[styles.chipText, chosen && styles.chipTextOn]}>{other.name}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            );
          })}
          {effectLine ? (
            <Text accessibilityLiveRegion="polite" style={styles.effect}>
              {effectLine}
            </Text>
          ) : null}
        </View>
      ) : null}
    </AppDialog>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  hint: {
    marginTop: 14,
    gap: 4,
    padding: 12,
    borderRadius: radius.field,
    backgroundColor: colors.field,
  },
  hintTitle: { ...type.labelStrong, color: colors.text },
  hintBody: { ...type.label, color: colors.textSecondary },
  hintLink: { ...type.labelStrong, color: colors.accent, paddingTop: 4 },
  question: { marginTop: 16, gap: 8 },
  questionTitle: { ...type.bodyStrong, color: colors.text },
  amount: { ...type.figure, color: colors.accent, marginTop: -4 },
  targets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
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
  effect: { ...type.labelStrong, color: colors.text },
});
