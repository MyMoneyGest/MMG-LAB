import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  Easing,
  ReduceMotion,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { localDay, ringMove } from '@/lib/ring-move';

/** Le temps que l'écran arrive, ou que celui du dessus ait fini de partir. */
const ARRIVAL_DELAY = 350;

/**
 * Le niveau animé d'un anneau, partagé par le grand et les petits.
 *
 * `paused` : l'écran est caché. L'anneau attend, puis avance au retour. Sans cela le
 * mouvement se jouait derrière l'écran du dessus, et personne ne le voyait.
 */
export function useRingProgress(
  target: number,
  { refill = 0, paused = false }: { refill?: number; paused?: boolean }
) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);
  const level = useRef(0);
  const played = useRef(0);
  const arriving = useRef(true);

  useEffect(() => {
    if (paused) {
      arriving.current = true;
      return;
    }
    const delay = arriving.current ? ARRIVAL_DELAY : 0;
    arriving.current = false;
    const move = ringMove(level.current, target, refill !== played.current && !reduced);
    played.current = refill;
    level.current = target;
    if (!move) return;
    if (move.restart) progress.value = 0;
    const [first, second] = move.steps.map((step) =>
      withTiming(step.to, {
        duration: step.ms,
        easing: Easing.inOut(Easing.cubic),
        reduceMotion: ReduceMotion.System,
      })
    );
    const motion = second ? withSequence(first, second) : first;
    progress.value = delay ? withDelay(delay, motion) : motion;
  }, [target, refill, paused, reduced]);

  return progress;
}

/**
 * L'anneau se remplit chaque fois que l'app s'ouvre. Mais elle reste souvent en mémoire
 * d'un jour à l'autre, sans se rouvrir : ce compteur change au premier retour du jour.
 * `ready` : l'accueil est à l'écran et rien ne le recouvre. Sinon, ce sera pour demain.
 */
export function useDailyRefill(ready: boolean): number {
  const [refill, setRefill] = useState(0);
  const [today, setToday] = useState(() => localDay());
  const filled = useRef(today);
  const readyNow = useRef(ready);
  useEffect(() => {
    readyNow.current = ready;
  }, [ready]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setToday(localDay());
    });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (filled.current === today) return;
    const timer = setTimeout(() => {
      filled.current = today;
      if (readyNow.current) setRefill((count) => count + 1);
    }, ARRIVAL_DELAY);
    return () => clearTimeout(timer);
  }, [today]);
  return refill;
}
