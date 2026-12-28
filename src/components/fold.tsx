import { useEffect, useEffectEvent, useState } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

const FOLD_MS = 240;

/**
 * Un contenu qui s'ouvre et se referme sur place, en douceur. Il est toujours monté : sa
 * hauteur se mesure avant qu'on l'ouvre, et rien ne saute à la première ouverture.
 */
export function Fold({
  open,
  onOpened,
  children,
}: {
  open: boolean;
  /** Une fois entièrement ouvert : c'est le moment d'amener le contenu à l'écran. */
  onOpened?: () => void;
  children: ReactNode;
}) {
  const [height, setHeight] = useState(0);
  const progress = useSharedValue(open ? 1 : 0);

  const opened = useEffectEvent(() => onOpened?.());

  useEffect(() => {
    // Déjà en place : une partie ouverte dès le départ ne s'anime pas et ne fait rien défiler.
    if (progress.get() === (open ? 1 : 0)) return;
    // La dernière image doit être posée avant de mesurer ou de faire défiler.
    const settled = () => requestAnimationFrame(() => opened());
    progress.set(
      withTiming(
        open ? 1 : 0,
        {
          duration: FOLD_MS,
          easing: Easing.out(Easing.cubic),
          reduceMotion: ReduceMotion.System,
        },
        (finished) => {
          if (finished && open) scheduleOnRN(settled);
        }
      )
    );
  }, [open, progress]);

  const animatedStyle = useAnimatedStyle(() => ({
    height: height * progress.get(),
    opacity: progress.get(),
  }));

  return (
    <Animated.View
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
      pointerEvents={open ? 'auto' : 'none'}
      style={[styles.window, animatedStyle]}>
      <View
        onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
        style={styles.content}>
        {children}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  window: { overflow: 'hidden' },
  content: { position: 'absolute', top: 0, left: 0, right: 0 },
});
