import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Modal } from '@/components/app-modal';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';

/** Le bouton de la question suivante est au même endroit : un double appui la validerait. */
const SETTLE_MS = 350;

/**
 * Une fenêtre pour plusieurs questions à la suite. Chacune avait la sienne : l'une se
 * fermait, la fiche claire réapparaissait, l'autre s'ouvrait. Ici le fond reste, et
 * `step` fait arriver la question suivante en fondu.
 */
export function QuestionModal({
  visible,
  step,
  onClose,
  children,
}: {
  visible: boolean;
  step?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const [settled, setSettled] = useState<string | undefined>(undefined);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(step), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [step]);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Animated.View
          key={step}
          entering={FadeIn.duration(280).reduceMotion(ReduceMotion.Never)}
          pointerEvents={settled === step ? 'auto' : 'none'}>
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(30, 22, 16, 0.45)',
  },
});
