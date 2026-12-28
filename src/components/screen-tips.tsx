import { useIsFocused } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { MutableRefObject, ReactNode } from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { FadeIn, ReduceMotion, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { colors, radius, type } from '@/constants/theme';
import { useStore } from '@/lib/store';
import { SCREEN_TIPS, TIPS, pendingTips, scrollDelta, tipSide } from '@/lib/tips';
import type { TipKey, TipRect, TipScreen } from '@/lib/tips';

// Les étiquettes d'un écran, une à la fois : le reste s'assombrit, le bouton
// présenté reste en clair, une phrase dit à quoi il sert.
//
// Le voile est posé DANS l'écran, pas dans une fenêtre à part : le bouton et le
// voile se mesurent alors dans le même repère, et la découpe tombe juste quel
// que soit le téléphone (barre d'état, encoche, bord à bord d'Android).

type Register = (tip: TipKey, node: View | null) => void;
const TipContext = createContext<Register | null>(null);

/** Entoure le bouton qu'une étiquette présente. Sans effet hors d'un `ScreenTips`. */
export function TipTarget({
  tip,
  style,
  children,
}: {
  tip: TipKey;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const register = useContext(TipContext);
  const ref = useCallback((node: View | null) => register?.(tip, node), [register, tip]);
  return (
    <View ref={ref} collapsable={false} style={style}>
      {children}
    </View>
  );
}

/** Laisse l'écran finir de s'ouvrir avant de parler. */
const START_DELAY = 700;
const HOLE_PADDING = 6;
const EDGE = 16;
/** Place gardée en bas : la barre d'onglets. */
const FOOTER = 84;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function measure(view: View | null | undefined): Promise<TipRect | null> {
  return new Promise((resolve) => {
    if (!view) return resolve(null);
    view.measureInWindow((x, y, width, height) =>
      resolve(width > 0 && height > 0 ? { x, y, width, height } : null)
    );
  });
}

export function ScreenTips({
  screen,
  ready,
  available,
  onTarget,
  scrollRef,
  children,
}: {
  screen: TipScreen;
  /** Faux tant que l'écran a autre chose à dire (message, fenêtre, autre onglet). */
  ready: boolean;
  /** Les boutons réellement présents en ce moment. */
  available: Partial<Record<TipKey, boolean>>;
  /** Ce que fait un toucher sur le bouton présenté, quand il peut agir sans rien enregistrer. */
  onTarget?: Partial<Record<TipKey, () => void>>;
  scrollRef?: MutableRefObject<ScrollView | null>;
  children: ReactNode;
}) {
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const seenTips = useStore((s) => s.seenTips);
  const markTipsSeen = useStore((s) => s.markTipsSeen);

  const root = useRef<View>(null);
  const targets = useRef(new Map<TipKey, View>());
  const offset = useRef(0);
  const started = useRef(false);
  const register = useCallback<Register>((tip, node) => {
    if (node) targets.current.set(tip, node);
    else targets.current.delete(tip);
  }, []);

  const [shown, setShown] = useState<{ tip: TipKey; rect: TipRect } | null>(null);
  // Les étiquettes introuvables à l'écran : passées cette fois-ci, sans être
  // marquées vues, pour ne pas bloquer les suivantes.
  const [missed, setMissed] = useState<readonly TipKey[]>([]);
  const [done, setDone] = useState(0);
  const replayed = seenTips?.length === 0;
  useEffect(() => setMissed((current) => (current.length ? [] : current)), [focused, replayed]);

  const pending = pendingTips(screen, seenTips, available).filter((key) => !missed.includes(key));
  const tip = focused && ready ? pending[0] : undefined;
  const running = tip !== undefined && (shown !== null || done > 0);

  useEffect(() => {
    if (!tip) {
      setShown(null);
      setDone(0);
      started.current = false;
      return;
    }
    let active = true;
    const relative = async (): Promise<TipRect | null> => {
      const [box, target] = await Promise.all([
        measure(root.current),
        measure(targets.current.get(tip)),
      ]);
      return box && target ? { ...target, x: target.x - box.x, y: target.y - box.y } : null;
    };
    const locate = async () => {
      const top = insets.top + 8;
      const bottom = height - insets.bottom - FOOTER;
      let rect = await relative();
      const isFooter = tip === 'tabs';
      const delta = rect && !isFooter ? scrollDelta(rect, top, bottom) : 0;
      if (delta !== 0 && scrollRef?.current) {
        offset.current = Math.max(0, offset.current + delta);
        scrollRef.current.scrollTo({ y: offset.current, animated: !reduceMotion });
        await pause(120);
      }
      // Le défilement met un moment à s'arrêter : on lit la position jusqu'à ce
      // qu'elle ne bouge plus, au lieu de parier sur une durée.
      for (let tries = 0; tries < 20 && active; tries += 1) {
        const before = rect;
        await pause(80);
        rect = await relative();
        if (rect && before && Math.abs(rect.y - before.y) < 0.5) break;
      }
      if (!active) return;
      const visible = rect && (isFooter || scrollDelta(rect, top, bottom) === 0);
      if (rect && visible) {
        started.current = true;
        setShown({ tip, rect });
      } else {
        setMissed((current) => [...current, tip]);
      }
    };
    // La série commence toujours en haut de la page : c'est le seul moment où la
    // position est connue sans suivre le défilement en permanence.
    const start = () => {
      if (!started.current) {
        offset.current = 0;
        scrollRef?.current?.scrollTo({ y: 0, animated: false });
      }
      void locate();
    };
    const timer = setTimeout(start, started.current ? 0 : START_DELAY);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [tip, width, height, insets.top, insets.bottom, reduceMotion, scrollRef]);

  const next = () => {
    if (!tip) return;
    setDone((count) => count + 1);
    markTipsSeen([tip]);
  };
  const skip = () => markTipsSeen(SCREEN_TIPS[screen]);

  useEffect(() => {
    if (!running) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      markTipsSeen(SCREEN_TIPS[screen]);
      return true;
    });
    return () => subscription.remove();
  }, [markTipsSeen, running, screen]);

  const current = shown && shown.tip === tip ? shown : null;
  const bounds = useMemo(
    () => ({ width, height, top: insets.top, bottom: height - insets.bottom }),
    [width, height, insets.top, insets.bottom]
  );

  return (
    <TipContext.Provider value={register}>
      <View ref={root} collapsable={false} style={styles.fill}>
        <View
          accessibilityElementsHidden={running}
          importantForAccessibility={running ? 'no-hide-descendants' : 'auto'}
          style={styles.fill}>
          {children}
        </View>
        {/* Pas de fondu à la sortie : une vue qui s'efface garde les touchers, et le
            premier geste après « Passer » se perdait. */}
        {running ? (
          <Animated.View
            accessibilityViewIsModal
            onAccessibilityEscape={skip}
            entering={FadeIn.duration(220).reduceMotion(ReduceMotion.System)}
            style={StyleSheet.absoluteFill}>
            <Veil rect={current?.rect ?? null} bounds={bounds} />
            {current ? (
              <Label
                key={current.tip}
                tip={current.tip}
                rect={current.rect}
                bounds={bounds}
                step={done + 1}
                total={done + pending.length}
                onNext={next}
                onSkip={skip}
                onTarget={() => {
                  next();
                  onTarget?.[current.tip]?.();
                }}
              />
            ) : null}
          </Animated.View>
        ) : null}
      </View>
    </TipContext.Provider>
  );
}

interface Bounds {
  width: number;
  height: number;
  top: number;
  bottom: number;
}

const holeOf = (rect: TipRect, bounds: Bounds): TipRect => {
  const x = Math.max(4, rect.x - HOLE_PADDING);
  return {
    x,
    y: rect.y - HOLE_PADDING,
    width: Math.min(bounds.width - 4, rect.x + rect.width + HOLE_PADDING) - x,
    height: rect.height + HOLE_PADDING * 2,
  };
};

/** Le voile, percé à l'endroit du bouton. */
function Veil({ rect, bounds }: { rect: TipRect | null; bounds: Bounds }) {
  let hole = '';
  if (rect) {
    const { x, y, width, height } = holeOf(rect, bounds);
    const r = Math.min(18, height / 2, width / 2);
    hole = `M${x + r} ${y}h${width - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${height - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - width}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - height}a${r} ${r} 0 0 1 ${r} ${-r}z`;
  }
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width={bounds.width} height={bounds.height}>
        <Path
          fillRule="evenodd"
          fill="rgb(30, 22, 16)"
          fillOpacity={0.58}
          d={`M0 0H${bounds.width}V${bounds.height}H0z${hole}`}
        />
      </Svg>
    </View>
  );
}

function Label({
  tip,
  rect,
  bounds,
  step,
  total,
  onNext,
  onSkip,
  onTarget,
}: {
  tip: TipKey;
  rect: TipRect;
  bounds: Bounds;
  step: number;
  total: number;
  onNext: () => void;
  onSkip: () => void;
  onTarget: () => void;
}) {
  const hole = holeOf(rect, bounds);
  const side = tipSide(hole, bounds.top, bounds.bottom);
  const center = hole.x + hole.width / 2;
  const width = Math.min(330, bounds.width - EDGE * 2);
  const left = Math.min(bounds.width - EDGE - width, Math.max(EDGE, center - width / 2));
  const arrowLeft = Math.min(width - 32, Math.max(18, center - left - 7));
  const last = step >= total;
  // Android lit la zone quand elle change ; iOS a besoin qu'on la lui annonce.
  useEffect(() => {
    if (process.env.EXPO_OS !== 'ios') return;
    AccessibilityInfo.announceForAccessibility(`${TIPS[tip].name}. ${TIPS[tip].text}`);
  }, [tip]);
  return (
    <>
      {/* Toucher le bouton présenté vaut « Compris » : il n'enregistre rien par
          surprise pendant qu'on lit. L'œil montre et « Où ? » ouvre sa fenêtre : ceux-là agissent. */}
      <Pressable
        accessible={false}
        onPress={onTarget}
        style={{
          position: 'absolute',
          left: hole.x,
          top: hole.y,
          width: hole.width,
          height: hole.height,
        }}
      />
      <Animated.View
        accessibilityLiveRegion="polite"
        entering={FadeIn.duration(220).reduceMotion(ReduceMotion.System)}
        style={[
          styles.label,
          { left, width },
          side === 'below'
            ? { top: hole.y + hole.height + 14 }
            : { bottom: bounds.height - hole.y + 14 },
        ]}>
        <View
          style={[styles.arrow, { left: arrowLeft }, side === 'below' ? { top: -7 } : { bottom: -7 }]}
        />
        {total > 1 ? (
          <Text accessibilityLabel={`Étiquette ${step} sur ${total}`} style={styles.step}>
            {step} sur {total}
          </Text>
        ) : null}
        <Text accessibilityLabel={`${TIPS[tip].name}. ${TIPS[tip].text}`} style={styles.text}>
          {TIPS[tip].text}
        </Text>
        <View style={styles.actions}>
          {last ? (
            <View />
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Passer les explications"
              hitSlop={8}
              onPress={onSkip}
              style={({ pressed }) => [styles.skip, pressed && styles.pressed]}>
              <Text style={styles.skipText}>Passer</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={onNext}
            style={({ pressed }) => [styles.next, pressed && styles.nextPressed]}>
            <Text style={styles.nextText}>Compris</Text>
          </Pressable>
        </View>
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  label: {
    position: 'absolute',
    backgroundColor: colors.card,
    borderRadius: radius.field,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 14,
  },
  arrow: {
    position: 'absolute',
    width: 14,
    height: 14,
    backgroundColor: colors.card,
    transform: [{ rotate: '45deg' }],
  },
  step: { ...type.caption, color: colors.accent, marginBottom: 4 },
  text: { ...type.body, color: colors.text },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  skip: { minHeight: 40, justifyContent: 'center', paddingRight: 12 },
  skipText: { ...type.labelStrong, color: colors.textSecondary },
  next: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 18,
    borderRadius: radius.button,
    backgroundColor: colors.accent,
  },
  nextPressed: { backgroundColor: colors.accentPressed },
  nextText: { ...type.labelStrong, color: '#FFFFFF' },
  pressed: { opacity: 0.6 },
});
