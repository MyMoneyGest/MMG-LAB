import { useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Modal } from '@/components/app-modal';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';

import { colors, fonts, radius } from '@/constants/theme';
import { useStore } from '@/lib/store';
import type { Goal } from '@/lib/types';
import { Button } from './ui';

// La personne range ses projets comme elle veut (Patrick, 29/12/2026) : elle pose le doigt sur
// une ligne et la fait glisser. L'ordre vaut partout, sur l'accueil, dans le menu et dans la
// répartition. La poignée seule déplace, pour que le reste de la ligne laisse défiler la liste.

const ROW = 60;

export function OrderGoalsModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const goals = useStore((s) => s.goals);
  const [dragging, setDragging] = useState<string | null>(null);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {/* Une fenêtre est une autre racine : les gestes y ont besoin de la leur. */}
      <GestureHandlerRootView style={styles.root}>
        <Pressable accessible={false} style={styles.backdrop} onPress={onClose}>
          <Pressable
            accessible={false}
            accessibilityViewIsModal
            style={styles.sheet}
            onPress={() => {}}>
            <Text style={styles.title}>Ranger mes projets</Text>
            <Text style={styles.body}>
              Fais glisser un projet par sa poignée. Cet ordre est repris partout.
            </Text>
            <ScrollView scrollEnabled={dragging === null} style={styles.list}>
              {goals.map((goal, index) => (
                <Row
                  key={goal.id}
                  goal={goal}
                  index={index}
                  count={goals.length}
                  lifted={dragging === goal.id}
                  onLift={setDragging}
                />
              ))}
            </ScrollView>
            <Button label="Terminé" onPress={onClose} />
          </Pressable>
        </Pressable>
      </GestureHandlerRootView>
    </Modal>
  );
}

function Row({
  goal,
  index,
  count,
  lifted,
  onLift,
}: {
  goal: Goal;
  index: number;
  count: number;
  lifted: boolean;
  onLift: (id: string | null) => void;
}) {
  const moveGoal = useStore((s) => s.moveGoal);
  const offset = useRef(new Animated.Value(0)).current;
  // Ce que la ligne a déjà parcouru en changeant de place, et sa place du moment.
  const moved = useRef(0);
  const place = useRef(index);
  place.current = index;
  const last = useRef(count - 1);
  last.current = count - 1;

  const drag = Gesture.Pan()
    .runOnJS(true)
    .onStart(() => {
      moved.current = 0;
      onLift(goal.id);
    })
    .onUpdate((event) => {
      let rest = event.translationY - moved.current;
      // Passé la moitié de la ligne voisine, les deux échangent leur place.
      // En boucle : un geste rapide peut franchir plusieurs lignes d'un coup.
      while (rest > ROW / 2 && place.current < last.current) {
        moveGoal(goal.id, 1);
        place.current += 1;
        moved.current += ROW;
        rest -= ROW;
      }
      while (rest < -ROW / 2 && place.current > 0) {
        moveGoal(goal.id, -1);
        place.current -= 1;
        moved.current -= ROW;
        rest += ROW;
      }
      offset.setValue(rest);
    })
    .onFinalize(() => {
      onLift(null);
      Animated.spring(offset, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
    });

  return (
    <Animated.View
      style={[styles.row, lifted && styles.rowLifted, { transform: [{ translateY: offset }] }]}>
      <Text numberOfLines={1} style={styles.name}>
        {goal.name}
      </Text>
      <GestureDetector gesture={drag}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`Déplacer ${goal.name}, place ${index + 1} sur ${count}`}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(event) =>
            moveGoal(goal.id, event.nativeEvent.actionName === 'increment' ? -1 : 1)
          }
          collapsable={false}
          style={styles.handle}>
          <View style={styles.handleBar} />
          <View style={styles.handleBar} />
          <View style={styles.handleBar} />
        </View>
      </GestureDetector>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(30, 22, 16, 0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  sheet: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: 20,
    maxHeight: '80%',
  },
  title: { fontFamily: fonts.sansBold, fontSize: 21, color: colors.text, marginBottom: 4 },
  body: { fontSize: 15, lineHeight: 22, color: colors.textSecondary, marginBottom: 12 },
  list: { flexGrow: 0, marginBottom: 16 },
  row: {
    height: ROW,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 12,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowLifted: {
    zIndex: 2,
    elevation: 4,
    borderRadius: 12,
    borderBottomWidth: 0,
    backgroundColor: colors.cardSoft,
    shadowColor: '#1E1610',
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  name: { flex: 1, fontFamily: fonts.sansSemiBold, fontSize: 16, color: colors.text },
  handle: { width: 56, height: ROW, alignItems: 'center', justifyContent: 'center', gap: 4 },
  handleBar: { width: 20, height: 2, borderRadius: 1, backgroundColor: colors.textSecondary },
});
