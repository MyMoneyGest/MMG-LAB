import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppDialog } from '@/components/app-dialog';
import { AppHeader } from '@/components/app-header';
import { Card, Screen } from '@/components/ui';
import { colors, type } from '@/constants/theme';
import { undoByKey } from '@/lib/actions';
import { formatDate, formatMonth } from '@/lib/format';
import {
  allGestures,
  gestureChangesPlan,
  gestureTitle,
  gestureUndoable,
  gesturesByMonth,
  totalWithoutGesture,
} from '@/lib/overview';
import type { Gesture } from '@/lib/overview';
import { useStore } from '@/lib/store';
import { useMoney } from '@/lib/use-money';

// L'historique tous projets confondus (« Tout voir » de la maquette V02) :
// chaque geste sur une ligne, un versement, un versement réparti ou un
// imprévu, du plus récent au plus ancien, regroupés par mois. Un toucher
// ouvre le détail (les parts d'un geste réparti) et propose d'annuler le
// geste EN ENTIER, par l'inverse du lot C : ses parts sont retirées de tous
// les projets servis, les mois qu'elles avaient soldés redeviennent dus, les
// rappels sont reprogrammés. Une part seule ne s'annule pas.
//
// Un geste absorbé par un solde réel confirmé depuis ne s'annule plus :
// le solde l'ignore déjà, l'annuler ne changerait rien et ferait mentir
// l'historique. La ligne le dit, sans lien.
//
// Depuis la fiche, l'écran s'ouvre sur ce seul projet (ses gestes, parts
// comprises) et propose les autres. Les montants passent par l'œil
// (`glance`) : c'est un écran de lecture, comme l'ensemble et la fiche.

export default function HistoryScreen() {
  const { goalId } = useLocalSearchParams<{ goalId?: string }>();
  const [hydrated, setHydrated] = useState(useStore.persist.hasHydrated());
  const goals = useStore((s) => s.goals);
  const { glance } = useMoney();
  const [scope, setScope] = useState<'single' | 'all'>(goalId ? 'single' : 'all');
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [undoAsk, setUndoAsk] = useState<Gesture | null>(null);
  const [undoing, setUndoing] = useState(false);

  useEffect(() => useStore.persist.onFinishHydration(() => setHydrated(true)), []);

  if (!hydrated) return null;

  const filterGoal = scope === 'single' ? (goals.find((goal) => goal.id === goalId) ?? null) : null;
  const gestures = allGestures(goals, filterGoal?.id);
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
    <Screen>
      <AppHeader
        showBack
        title="Historique"
        subtitle={filterGoal ? filterGoal.name : 'Tous les projets'}
        fallbackHref="/"
      />

      {filterGoal && goals.length >= 2 ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => {
            setScope('all');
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
              const undoable = gestureUndoable(goals, gesture);
              const color = out ? colors.accent : colors.success;
              const sign = out ? '− ' : '+ ';
              return (
                <View key={gesture.key} style={[styles.op, index === 0 && styles.opFirst]}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: open }}
                    accessibilityLabel={`${gestureTitle(gesture)}, ${formatDate(gesture.date)}, ${who}, ${out ? 'moins' : 'plus'} ${glance(gesture.amount)}`}
                    accessibilityHint={open ? 'Replie le détail' : 'Ouvre le détail'}
                    onPress={() => setOpenKey(open ? null : gesture.key)}
                    style={({ pressed }) => [styles.opRow, pressed && styles.pressed]}>
                    <View style={[styles.opDot, { backgroundColor: color }]} />
                    <View style={styles.opCopy}>
                      <Text style={styles.opTitle}>{gestureTitle(gesture)}</Text>
                      <Text numberOfLines={1} style={styles.opSub}>
                        {formatDate(gesture.date)} · {who}
                      </Text>
                    </View>
                    <Text style={[styles.opAmount, { color }]}>
                      {sign}
                      {glance(gesture.amount)}
                    </Text>
                  </Pressable>
                  {open ? (
                    <View style={styles.detail}>
                      {gesture.parts.length > 1
                        ? gesture.parts.map((part) => (
                            <View key={part.goalId} style={styles.part}>
                              <Text numberOfLines={1} style={styles.partName}>
                                {part.name}
                              </Text>
                              <Text style={[styles.partAmount, { color }]}>
                                {sign}
                                {glance(part.amount)}
                              </Text>
                            </View>
                          ))
                        : null}
                      {undoable ? (
                        <Pressable
                          accessibilityRole="button"
                          hitSlop={8}
                          onPress={() => setUndoAsk(gesture)}
                          style={({ pressed }) => [styles.undoLink, pressed && styles.pressed]}>
                          <Text style={styles.undoLinkText}>Annuler cette opération</Text>
                        </Pressable>
                      ) : (
                        <Text style={styles.locked}>
                          Solde réel confirmé depuis : cette opération ne peut plus être annulée.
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

      <AppDialog
        visible={undoAsk !== null}
        tone="danger"
        eyebrow="Annuler"
        title="Annuler cette opération ?"
        message={
          undoAsk
            ? undoMessage(
                undoAsk,
                totalWithoutGesture(goals, undoAsk.key),
                glance,
                gestureChangesPlan(goals, undoAsk.key)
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
    </Screen>
  );
}

/** Le titre d'un mois : « Décembre 2026 ». */
export function monthTitle(date: string): string {
  const name = formatMonth(date);
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${new Date(date).getFullYear()}`;
}

/** Ce que l'annulation défait, en une phrase, avec le total d'après. */
export function undoMessage(
  gesture: Gesture,
  totalAfter: number,
  glance: (amount: number) => string,
  planChanged: boolean = false
): string {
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
  opAmount: { ...type.bodyStrong, fontVariant: ['tabular-nums'] },
  detail: { paddingLeft: 22, paddingBottom: 12, gap: 6 },
  part: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  partName: { ...type.label, color: colors.text, flex: 1 },
  partAmount: { ...type.labelStrong, fontVariant: ['tabular-nums'] },
  undoLink: { alignSelf: 'flex-start', paddingVertical: 6 },
  undoLinkText: { ...type.bodyStrong, color: colors.accent },
  locked: { ...type.label, color: colors.textSecondary },
});
