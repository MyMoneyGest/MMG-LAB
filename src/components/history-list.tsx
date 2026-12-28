import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, type } from '@/constants/theme';
import { setWithdrawalNote, undoByKey } from '@/lib/actions';
import { formatDate, formatMonth } from '@/lib/format';
import {
  allGestures,
  freedByBalanceUndo,
  gestureChangesPlan,
  gestureTitle,
  gestureUndoable,
  gesturesByMonth,
  totalWithoutGesture,
} from '@/lib/overview';
import type { Gesture } from '@/lib/overview';
import { useStore } from '@/lib/store';
import { useMoney } from '@/lib/use-money';
import { AppDialog } from './app-dialog';
import { NoteModal } from './note-modal';
import { Card } from './ui';

// L'historique tous projets confondus (« Tout voir » de la maquette V02) :
// chaque geste sur une ligne, un versement, un versement réparti ou un
// imprévu, du plus récent au plus ancien, regroupés par mois. Un toucher
// ouvre le détail (les parts d'un geste réparti) et propose d'annuler le
// geste EN ENTIER, par l'inverse du lot C : ses parts sont retirées de tous
// les projets servis, les mois qu'elles avaient soldés redeviennent dus, les
// rappels sont reprogrammés. Une part seule ne s'annule pas.
//
// Un solde réel confirmé a sa ligne aussi (28/12/2026) : l'ancien et le nouveau
// montant, et de quoi l'annuler. Sans elle, un chiffre tapé de travers changeait
// tout sans laisser de trace.
//
// Un geste absorbé par un solde réel confirmé depuis ne s'annule plus :
// le solde l'ignore déjà, l'annuler ne changerait rien et ferait mentir
// l'historique. La ligne le dit, et dit s'il suffit d'annuler ce solde d'abord.
//
// Un imprévu porte une petite note facultative (28/12/2026), qui s'ajoute, se
// change ou se retire d'ici, y compris sur ceux d'avant : sur le moment, on n'a
// pas toujours envie d'écrire.
//
// La liste vit ici pour servir deux endroits : l'onglet « Historique » de
// l'écran d'ensemble et l'écran `/history`, que la fiche ouvre sur ce seul
// projet (ses gestes, parts comprises) avec les autres à portée. Les
// montants passent par l'œil (`glance`) : c'est une liste de lecture.

export function HistoryList({
  goalId,
  onShowAll,
}: {
  /** Ne montrer que les gestes qui touchent ce projet ; tous sans. */
  goalId?: string;
  /** Proposé quand la liste est réduite à un projet et qu'il y en a d'autres. */
  onShowAll?: () => void;
}) {
  const goals = useStore((s) => s.goals);
  const snapshots = useStore((s) => s.balanceSnapshots) ?? [];
  const { glance } = useMoney();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [undoAsk, setUndoAsk] = useState<Gesture | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [noteFor, setNoteFor] = useState<Gesture | null>(null);

  const filterGoal = goalId ? (goals.find((goal) => goal.id === goalId) ?? null) : null;
  const gestures = allGestures(goals, filterGoal?.id, snapshots);
  const months = gesturesByMonth(gestures);

  const undo = async () => {
    if (!undoAsk || undoing) return;
    setUndoing(true);
    try {
      await undoByKey(undoAsk.key);
      setUndoAsk(null);
      setOpenKey(null);
    } finally {
      setUndoing(false);
    }
  };

  return (
    <>
      {filterGoal && goals.length >= 2 && onShowAll ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => {
            onShowAll();
            setOpenKey(null);
          }}
          style={({ pressed }) => [styles.scopeLink, pressed && styles.pressed]}>
          <Text style={styles.scopeLinkText}>Voir tous les projets ›</Text>
        </Pressable>
      ) : null}

      {gestures.length === 0 ? (
        <Card>
          <Text style={styles.empty}>
            Aucune opération pour l'instant. Le premier versement lancera l'historique.
          </Text>
        </Card>
      ) : (
        <Text style={styles.hint}>
          Du plus récent au plus ancien. Touche une opération pour voir son détail ou l'annuler.
          {gestures.some((gesture) => gesture.kind === 'withdrawal')
            ? ' Sur un imprévu, tu peux aussi laisser une petite note.'
            : ''}
        </Text>
      )}

      {months.map((month) => (
        <View key={month.key} style={styles.month}>
          <Text style={styles.monthTitle}>{monthTitle(month.date)}</Text>
          <Card>
            {month.gestures.map((gesture, index) => {
              const out = gesture.kind === 'withdrawal';
              const who =
                gesture.parts.length > 1 ? `${gesture.parts.length} projets` : gesture.parts[0].name;
              const open = openKey === gesture.key;
              const undoable = gestureUndoable(goals, gesture, snapshots);
              const balance = gesture.kind === 'balance';
              const color = balance ? colors.text : out ? colors.accent : colors.success;
              const sign = out ? '− ' : '+ ';
              const change = balance ? balanceChange(gesture, glance) : null;
              return (
                <View key={gesture.key} style={[styles.op, index === 0 && styles.opFirst]}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: open }}
                    accessibilityLabel={`${gestureTitle(gesture)}${gesture.note ? `, ${gesture.note}` : ''}, ${formatDate(gesture.date)}, ${who}, ${change ? change.spoken : `${out ? 'moins' : 'plus'} ${glance(gesture.amount)}`}`}
                    accessibilityHint={open ? 'Replie le détail' : 'Ouvre le détail'}
                    onPress={() => setOpenKey(open ? null : gesture.key)}
                    style={({ pressed }) => [styles.opRow, pressed && styles.pressed]}>
                    <View
                      style={[styles.opDot, { backgroundColor: balance ? colors.textSecondary : color }]}
                    />
                    <View style={styles.opCopy}>
                      <Text style={styles.opTitle}>{gestureTitle(gesture)}</Text>
                      {change?.line ? <Text style={styles.opNote}>{change.line}</Text> : null}
                      {gesture.note ? (
                        <Text numberOfLines={open ? undefined : 1} style={styles.opNote}>
                          {gesture.note}
                        </Text>
                      ) : null}
                      <Text numberOfLines={1} style={styles.opSub}>
                        {formatDate(gesture.date)} · {who}
                      </Text>
                    </View>
                    <Text style={[styles.opAmount, { color }]}>
                      {change ? change.amount : `${sign}${glance(gesture.amount)}`}
                    </Text>
                  </Pressable>
                  {open ? (
                    <View style={styles.detail}>
                      {gesture.parts.length > 1
                        ? gesture.parts.map((part) => (
                            <View key={part.goalId} style={styles.part}>
                              <Text numberOfLines={balance ? 2 : 1} style={styles.partName}>
                                {part.name}
                              </Text>
                              <Text style={[styles.partAmount, { color }]}>
                                {part.before === undefined
                                  ? `${sign}${glance(part.amount)}`
                                  : `${glance(part.before)} → ${glance(part.amount)}`}
                              </Text>
                            </View>
                          ))
                        : null}
                      {out ? (
                        <Pressable
                          accessibilityRole="button"
                          hitSlop={8}
                          onPress={() => setNoteFor(gesture)}
                          style={({ pressed }) => [styles.undoLink, pressed && styles.pressed]}>
                          <Text style={styles.undoLinkText}>
                            {gesture.note ? 'Modifier la note' : 'Ajouter une note'}
                          </Text>
                        </Pressable>
                      ) : null}
                      {undoable ? (
                        <Pressable
                          accessibilityRole="button"
                          hitSlop={8}
                          onPress={() => setUndoAsk(gesture)}
                          style={({ pressed }) => [styles.undoLink, pressed && styles.pressed]}>
                          <Text style={styles.undoLinkText}>
                            {balance ? 'Annuler ce solde' : 'Annuler cette opération'}
                          </Text>
                        </Pressable>
                      ) : (
                        <Text style={styles.locked}>
                          {balance
                            ? gesture.before === undefined
                              ? 'Un projet a été supprimé depuis : ce solde ne peut plus être annulé.'
                              : 'Un autre solde a été confirmé depuis : seul le dernier peut être annulé.'
                            : freedByBalanceUndo(goals, gesture, snapshots)
                              ? "Solde réel confirmé depuis : pour annuler cette opération, annule d'abord ce solde."
                              : 'Solde réel confirmé depuis : cette opération ne peut plus être annulée.'}
                        </Text>
                      )}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </Card>
        </View>
      ))}

      <NoteModal
        visible={noteFor !== null}
        currentNote={noteFor?.note}
        onConfirm={(text) => {
          if (noteFor) setWithdrawalNote(noteFor.key, text);
          setNoteFor(null);
        }}
        onClose={() => setNoteFor(null)}
      />
      <AppDialog
        visible={undoAsk !== null}
        tone="danger"
        eyebrow="Annuler"
        title={undoAsk?.kind === 'balance' ? 'Annuler ce solde ?' : 'Annuler cette opération ?'}
        message={
          undoAsk
            ? undoMessage(
                undoAsk,
                totalWithoutGesture(goals, undoAsk.key, snapshots),
                glance,
                gestureChangesPlan(goals, undoAsk.key, snapshots)
              )
            : ''
        }
        cancelLabel="Conserver"
        confirmLabel="Annuler la saisie"
        loading={undoing}
        loadingLabel="Annulation…"
        onConfirm={() => void undo()}
        onClose={() => {
          if (!undoing) setUndoAsk(null);
        }}
      />
    </>
  );
}

/** Le titre d'un mois : « Décembre 2026 ». */
export function monthTitle(date: string): string {
  const name = formatMonth(date);
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${new Date(date).getFullYear()}`;
}

/**
 * Un solde réel, lu d'un coup d'œil : le nouveau à sa place, l'ancien dessous. Pas de
 * signe ni de vert : ce n'est pas un versement, et « + 170 000 » en aurait eu l'air.
 */
export function balanceChange(
  { amount, before }: Pick<Gesture, 'amount' | 'before'>,
  glance: (amount: number) => string
): { line: string | null; amount: string; spoken: string } {
  const now = glance(amount);
  if (before === undefined) return { line: null, amount: now, spoken: now };
  if (Math.abs(amount - before) < 0.005) return { line: 'Inchangé', amount: now, spoken: `${now}, inchangé` };
  return { line: `Avant : ${glance(before)}`, amount: now, spoken: `${now}, avant ${glance(before)}` };
}

/** Ce que l'annulation défait, en une phrase, avec le total d'après. */
export function undoMessage(
  gesture: Gesture,
  totalAfter: number,
  glance: (amount: number) => string,
  planChanged: boolean = false
): string {
  if (gesture.kind === 'balance') {
    const who =
      gesture.parts.length > 1 ? 'Chaque projet retrouvera' : `« ${gesture.parts[0].name} » retrouvera`;
    const what = planChanged ? "son montant et son échéance d'avant" : "son montant d'avant";
    return `${who} ${what}, et ce que tu as noté depuis reste compté. Le total reviendra à ${glance(totalAfter)}.`;
  }
  // Le projet supprimé ne revient pas avec sa somme : on le dit avant.
  if (gesture.carriedFrom !== undefined) {
    return `La somme reprise de « ${gesture.carriedFrom} » sortira de « ${gesture.parts[0].name} » et de ton total, qui reviendra à ${glance(totalAfter)}. Le projet supprimé ne reviendra pas.`;
  }
  const what =
    gesture.kind === 'withdrawal'
      ? 'Cet imprévu'
      : gesture.parts.length > 1
        ? 'Ce versement réparti'
        : 'Ce versement';
  // Un imprévu qui a changé un régime : le plan d'avant revient avec lui.
  const back = planChanged ? 'Les soldes, les rythmes et les rappels' : 'Les soldes et les rappels';
  return `${what} sera retiré de l'historique. ${back} retrouveront leur valeur d'avant. Le total reviendra à ${glance(totalAfter)}.`;
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  hint: { ...type.label, color: colors.textSecondary, marginBottom: 16 },
  empty: { ...type.body, color: colors.textSecondary },
  scopeLink: { alignSelf: 'flex-start', paddingVertical: 8, marginBottom: 8 },
  scopeLinkText: { ...type.bodyStrong, color: colors.accent },
  month: { marginBottom: 16 },
  monthTitle: { ...type.caption, color: colors.textSecondary, marginBottom: 8, textTransform: 'uppercase' },
  op: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  opFirst: { borderTopWidth: 0 },
  opRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  opDot: { width: 10, height: 10, borderRadius: 5 },
  opCopy: { flex: 1, gap: 2 },
  opTitle: { ...type.bodyStrong, color: colors.text },
  opSub: { ...type.label, color: colors.textSecondary },
  opNote: { ...type.label, color: colors.text },
  opAmount: { ...type.bodyStrong, fontVariant: ['tabular-nums'] },
  detail: { paddingLeft: 22, paddingBottom: 12, gap: 6 },
  part: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  partName: { ...type.label, color: colors.text, flex: 1 },
  partAmount: { ...type.labelStrong, fontVariant: ['tabular-nums'] },
  undoLink: { alignSelf: 'flex-start', paddingVertical: 6 },
  undoLinkText: { ...type.bodyStrong, color: colors.accent },
  locked: { ...type.label, color: colors.textSecondary },
});
