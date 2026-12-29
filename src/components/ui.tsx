import {
  Children,
  Fragment,
  MutableRefObject,
  ReactElement,
  ReactNode,
  RefObject,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  ScrollViewProps,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  StyleProp,
  ViewStyle,
  useWindowDimensions,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { SafeAreaView } from 'react-native-safe-area-context';

import Animated, {
  FadeIn,
  ReduceMotion,
  SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { colors, fonts, progressColor, radius, spacing } from '@/constants/theme';
import { fitFontSize, formatDate } from '@/lib/format';
import { useRingProgress } from './ring-progress';
import { PencilIcon } from './tab-icons';

const KeyboardScrollContext = createContext<(target: number) => void>(() => {});
const KEYBOARD_FIELD_GAP = 64;

/**
 * Le geste d'une feuille de fenêtre qui porte un champ : elle retient le
 * toucher pour ne pas se fermer, et termine la saisie, comme la surface des
 * écrans. Un bouton muet (`() => {}`) laissait la barre clignotante.
 */
export const dismissKeyboard = () => Keyboard.dismiss();
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const RING_TEXT_IN = FadeIn.duration(500).reduceMotion(ReduceMotion.Never);

/**
 * ScrollView qui révèle le champ dès le focus, puis une seconde fois à la fin
 * de l'animation du clavier. Le second passage évite d'attendre la première
 * frappe sur Android pour obtenir la bonne hauteur visible.
 *
 * Toucher ailleurs que dans un champ termine la saisie. Le défilement ne le
 * faisait pas de lui-même sur iPhone : la barre clignotante restait après un
 * toucher sur le texte ou dans le vide (constaté le 26/12/2026 sur « Mon
 * budget »). Le contenu est donc posé sur une surface qui rend le clavier et
 * retire le focus ; les boutons et les champs qu'elle contient prennent le
 * toucher avant elle, et le défilement l'interrompt comme n'importe quel
 * appui. Elle s'efface pour VoiceOver, qui lit ses enfants un à un. Le style
 * du contenu lui est transmis tel quel, pour que les écrans qui centrent ou
 * étirent leur contenu gardent la même mise en page.
 */
export function KeyboardSafeScrollView({
  scrollRef: externalRef,
  contentContainerStyle,
  children,
  pinnedHeader,
  style,
  onPullRefresh,
  ...props
}: ScrollViewProps & {
  scrollRef?: MutableRefObject<ScrollView | null>;
  /** Tirer la page vers le bas : ce qui est fait, et la ligne à dire ensuite. */
  onPullRefresh?: () => Promise<string>;
  /** Reste en haut pendant le défilement, la page floutée dessous. */
  pinnedHeader?: ReactNode;
}) {
  const scrollRef = useRef<ScrollView>(null);
  const focusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revealFocusedField = useCallback((target: number) => {
    const reveal = () =>
      scrollRef.current?.scrollResponderScrollNativeHandleToKeyboard(
        target,
        KEYBOARD_FIELD_GAP,
        true
      );
    requestAnimationFrame(reveal);
    if (focusTimer.current) clearTimeout(focusTimer.current);
    focusTimer.current = setTimeout(reveal, 320);
  }, []);

  useEffect(
    () => () => {
      if (focusTimer.current) clearTimeout(focusTimer.current);
    },
    []
  );

  // L'en-tête épinglé est posé PAR-DESSUS la page, qui défile dessous et s'y floute
  // (Patrick, 28/12/2026 : « ça ne coupe pas, ça floute »). La page lui laisse sa hauteur.
  const compact = useContext(FootCompactContext);
  const lastY = useRef(0);
  const compactTarget = useRef(0);
  const { onScroll } = props;
  const followScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    onScroll?.(event);
    // Une fenêtre ouverte depuis la page a son propre défilement : il ne pilote pas la barre.
    if (!compact || !pinnedHeader) return;
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const y = contentOffset.y;
    const delta = y - lastY.current;
    lastY.current = y;
    // Le rebond en bout de page n'est pas un geste : il ne compte pas.
    if (y > contentSize.height - layoutMeasurement.height) return;
    const target = y <= 8 ? 0 : delta > 3 && y > 48 ? 1 : delta < -3 ? 0 : null;
    // Une seule consigne par changement : la redonner à chaque image relancerait l'animation.
    // La barre a pu reprendre sa taille d'elle-même (changement de page) : on repart de son état.
    if (compact.value === 0 || compact.value === 1) compactTarget.current = compact.value;
    if (target === null || target === compactTarget.current) return;
    compactTarget.current = target;
    compact.value = withTiming(target, { duration: 220 });
  };
  const [headerHeight, setHeaderHeight] = useState(PINNED_HEADER_GUESS);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshed, setRefreshed] = useState<string | null>(null);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
    },
    []
  );
  const pullRefresh = async () => {
    if (!onPullRefresh || refreshing) return;
    setRefreshing(true);
    setRefreshed(null);
    try {
      setRefreshed(await onPullRefresh());
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(() => setRefreshed(null), 3200);
    } finally {
      setRefreshing(false);
    }
  };
  const scroll = (
    <ScrollView
      {...props}
      style={pinnedHeader ? styles.scroll : style}
      contentContainerStyle={styles.dismissContainer}
      onScroll={followScroll}
      scrollEventThrottle={16}
      refreshControl={
        onPullRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void pullRefresh()}
            tintColor={colors.accent}
            colors={[colors.accent]}
            progressViewOffset={pinnedHeader ? headerHeight : 0}
          />
        ) : undefined
      }
      ref={(node) => {
        scrollRef.current = node;
        if (externalRef) externalRef.current = node;
      }}>
      <Pressable
        accessible={false}
        onPress={() => Keyboard.dismiss()}
        style={[
          styles.dismissArea,
          contentContainerStyle,
          pinnedHeader ? { paddingTop: headerHeight } : null,
        ]}>
        {refreshed ? (
          <Text accessibilityLiveRegion="polite" style={styles.refreshed}>
            {refreshed}
          </Text>
        ) : null}
        {children}
      </Pressable>
    </ScrollView>
  );

  return (
    <KeyboardScrollContext.Provider value={revealFocusedField}>
      {pinnedHeader ? (
        <View style={style ?? styles.scroll}>
          <View style={styles.scroll}>{scroll}</View>
          <View
            // Seuls ses boutons prennent le toucher : entre eux, on atteint la page dessous.
            pointerEvents="box-none"
            onLayout={(event) => setHeaderHeight(Math.ceil(event.nativeEvent.layout.height) - MIST_TAIL)}
            style={styles.pinnedHeader}>
            {/* Pas de ligne où le flou commence : il se renforce par couches vers le haut, sous
                un voile qui s'estompe. On « entre » dedans (Patrick, 28/12/2026). */}
            {process.env.EXPO_OS === 'ios'
              ? MIST_LAYERS.map((bottom) => (
                  <BlurView
                    key={bottom}
                    pointerEvents="none"
                    intensity={7}
                    tint="light"
                    style={[styles.mist, { bottom }]}
                  />
                ))
              : null}
            {/* Android n'a pas le flou (il y rendait un bandeau gris) : il garde le fondu, par un
                voile plus dense, pour que la page s'efface sous l'en-tête au lieu d'être coupée. */}
            {(
              <View pointerEvents="none" style={[styles.mist, { bottom: MIST_TAIL }]}>
                <Svg width="100%" height="100%" preserveAspectRatio="none">
                  <Defs>
                    <LinearGradient id="mist" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={colors.background} stopOpacity={BLUR_AVAILABLE ? 0.9 : 1} />
                      <Stop
                        offset={BLUR_AVAILABLE ? 0.55 : 0.62}
                        stopColor={colors.background}
                        stopOpacity={BLUR_AVAILABLE ? 0.45 : 0.92}
                      />
                      <Stop offset="1" stopColor={colors.background} stopOpacity={0} />
                    </LinearGradient>
                  </Defs>
                  <Rect width="100%" height="100%" fill="url(#mist)" />
                </Svg>
              </View>
            )}
            {pinnedHeader}
          </View>
        </View>
      ) : (
        scroll
      )}
    </KeyboardScrollContext.Provider>
  );
}

/**
 * La barre du bas se resserre quand on descend dans la page et reprend sa taille quand on
 * remonte (Patrick, 28/12/2026). 0 : entière, avec ses noms. 1 : resserrée, icônes seules.
 */
export const FootCompactContext = createContext<SharedValue<number> | null>(null);

/** La place que la page laisse à la barre flottante du bas. */
export const FOOT_ROOM = 104;
/** Jusqu'où descend chaque couche de flou, de la plus basse (sous l'en-tête) à la plus haute. */
const MIST_TAIL = -14;
const MIST_LAYERS = [MIST_TAIL, -2, 12, 28, 48] as const;
/** Avant la première mesure : la hauteur d'un en-tête ordinaire, pour que rien ne saute. */
const PINNED_HEADER_GUESS = 100;
// Sur Android, le flou et le voile rendaient un bandeau gris (vu sur le téléphone de Patrick le
// 29/12/2026) : l'en-tête y est fixé sur fond plein, sans effet.
const BLUR_AVAILABLE = process.env.EXPO_OS === 'ios';

type Pinning = { pinsToTop?: boolean };
const pins = (node: unknown): node is ReactElement =>
  isValidElement(node) && (node.type as Pinning).pinsToTop === true;

/**
 * Sépare l'en-tête du reste d'une page : le premier élément, ou le premier d'un fragment.
 * L'en-tête se signale lui-même (`pinsToTop`) : l'importer ici ferait une boucle.
 */
export function takePinnedHeader(children: ReactNode): [ReactNode, ReactNode] {
  const all = Children.toArray(children);
  const first = all[0];
  if (pins(first)) return [first, all.slice(1)];
  if (isValidElement<{ children?: ReactNode }>(first) && first.type === Fragment) {
    const inner = Children.toArray(first.props.children);
    if (pins(inner[0])) return [inner[0], [...inner.slice(1), ...all.slice(1)]];
  }
  return [null, children];
}

export function Screen({
  children,
  footer,
  floatingFooter = false,
  notice,
  contentContainerStyle,
  scrollRef,
  onPullRefresh,
}: {
  /** Tirer la page vers le bas la rafraîchit. Réservé aux pages principales. */
  onPullRefresh?: () => Promise<string>;
  children: ReactNode;
  footer?: ReactNode;
  /** Le pied est la barre d'onglets : il flotte et se resserre. Sinon, un pied d'action fixe. */
  floatingFooter?: boolean;
  /** Un message posé au-dessus du pied, toujours visible où qu'on soit dans la page. */
  notice?: ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  /** Pour amener l'utilisateur sur une section qui vient d'apparaître. */
  scrollRef?: MutableRefObject<ScrollView | null>;
}) {
  // Le titre, la flèche de retour, la salutation, la cloche et le menu restent en haut quand
  // la page défile (Patrick, 28/12/2026).
  const [header, body] = takePinnedHeader(children);
  const compact = useSharedValue(0);
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
      <FootCompactContext.Provider value={footer && floatingFooter ? compact : null}>
      <KeyboardAvoidingView
        style={styles.keyboardAvoider}
        behavior={process.env.EXPO_OS === 'ios' ? 'padding' : 'height'}>
        <KeyboardSafeScrollView
          scrollRef={scrollRef}
          onPullRefresh={onPullRefresh}
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            contentContainerStyle,
            footer && floatingFooter ? styles.underFoot : null,
          ]}
          contentInsetAdjustmentBehavior="automatic"
          automaticallyAdjustKeyboardInsets={process.env.EXPO_OS === 'ios'}
          keyboardDismissMode={process.env.EXPO_OS === 'ios' ? 'interactive' : 'on-drag'}
          keyboardShouldPersistTaps="handled"
          pinnedHeader={header}
          showsVerticalScrollIndicator={false}>
          {body}
        </KeyboardSafeScrollView>
        <View pointerEvents="box-none" style={floatingFooter ? styles.floatingFoot : null}>
          {notice ? (
            <View pointerEvents="box-none" style={styles.screenNotice}>
              {notice}
            </View>
          ) : null}
          {footer ? <ScreenFooter floating={floatingFooter}>{footer}</ScreenFooter> : null}
        </View>
      </KeyboardAvoidingView>
      </FootCompactContext.Provider>
    </SafeAreaView>
  );
}

/**
 * Le pied d'un écran : la barre d'onglets, en pastille qui flotte au-dessus de la page.
 * La page passe dessous, floutée (Patrick, 28/12/2026 : avant, elle semblait « plaquée » en bas).
 */
export function ScreenFooter({
  children,
  floating = false,
}: {
  children: ReactNode;
  /** La barre d'onglets flotte ; un bouton d'action reste un pied plein, posé sous la page. */
  floating?: boolean;
}) {
  const compact = useContext(FootCompactContext);
  const squeeze = useAnimatedStyle(() => ({
    marginHorizontal: spacing.screen + (compact ? compact.value * 52 : 0),
  }));
  if (!floating) return <View style={styles.actionFooter}>{children}</View>;
  return (
    <Animated.View style={squeeze}>
      <BlurView
        intensity={process.env.EXPO_OS === 'ios' ? 50 : 0}
        tint="light"
        style={[
          styles.screenFooter,
          process.env.EXPO_OS === 'ios' ? null : styles.screenFooterOpaque,
        ]}>
        {children}
      </BlurView>
    </Animated.View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <Text style={styles.eyebrow}>{children}</Text>;
}

type ButtonVariant = 'primary' | 'secondary' | 'dark' | 'light-on-dark';

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  loading = false,
  loadingLabel,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  loadingLabel?: string;
  style?: ViewStyle;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        variant === 'primary' && { backgroundColor: pressed ? colors.accentPressed : colors.accent },
        variant === 'secondary' && [styles.buttonSecondary, pressed && { opacity: 0.7 }],
        variant === 'dark' && { backgroundColor: pressed ? '#3D3128' : colors.dark },
        variant === 'light-on-dark' && [styles.buttonLightOnDark, pressed && { opacity: 0.85 }],
        (disabled || loading) && { opacity: 0.55 },
        style,
      ]}>
      {loading ? (
        <View style={styles.buttonLoadingContent}>
          <ActivityIndicator
            color={variant === 'secondary' || variant === 'light-on-dark' ? colors.text : '#FFFFFF'}
          />
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.82}
            style={[
              styles.buttonLabel,
              variant === 'secondary' && { color: colors.text },
              variant === 'light-on-dark' && { color: colors.dark },
            ]}>
            {loadingLabel ?? label}
          </Text>
        </View>
      ) : (
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.82}
          style={[
            styles.buttonLabel,
            variant === 'secondary' && { color: colors.text },
            variant === 'light-on-dark' && { color: colors.dark },
          ]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

export function StepIndicator({
  current,
  labels = ['Projet', 'Rythme'],
}: {
  current: number;
  labels?: string[];
}) {
  const total = labels.length;
  return (
    <View style={styles.steps} accessibilityLabel={`Étape ${current} sur ${total}`}>
      <View style={styles.stepLabels}>
        {labels.map((label, index) => (
          <Text key={label} style={[styles.stepLabel, index + 1 <= current && styles.stepLabelActive]}>
            {label}
          </Text>
        ))}
      </View>
      <View style={styles.stepTracks}>
        {labels.map((label, index) => (
          <View key={label} style={[styles.stepTrack, index + 1 <= current && styles.stepTrackActive]} />
        ))}
      </View>
    </View>
  );
}

export function Field({
  label,
  labelAccessory,
  suffix,
  error,
  onBlur,
  onFocus,
  style,
  placeholder,
  freeText = false,
  wrapStyle,
  inputRef,
  trailing,
  ...inputProps
}: TextInputProps & {
  /** Pour passer d'un champ au suivant avec la touche « Suivant » du clavier. */
  inputRef?: RefObject<TextInput | null>;
  /** Un bouton dans le champ, à droite : l'œil d'un mot de passe. */
  trailing?: ReactNode;
  label?: string;
  /** Posé à droite du libellé — une bulle d'aide, par exemple. */
  labelAccessory?: ReactNode;
  suffix?: string;
  error?: string | null;
  /**
   * Un mot libre et facultatif : un crayon et un exemple léger, pour qu'on voie
   * qu'on peut écrire et que rien n'est encore écrit (Patrick, 28/12/2026).
   */
  freeText?: boolean;
  /** Le cadre du champ, par exemple en blanc quand la carte est déjà teintée. */
  wrapStyle?: StyleProp<ViewStyle>;
}) {
  const [focused, setFocused] = useState(false);
  const revealFocusedField = useContext(KeyboardScrollContext);
  // L'exemple d'un champ vide est dessiné par nous, pas par iPhone : son
  // placeholder natif se posait plus bas que le texte, et un champ vidé
  // grandissait, la barre clignotante en haut et l'exemple en bas (constaté
  // le 26/12/2026 sur « Mon budget »). Le texte posé par-dessus, hors
  // toucher, suit exactement la police et la hauteur du champ.
  // Champ touché : l'exemple s'efface tout de suite (Patrick, 29/12/2026). On vient écrire,
  // Un montant se lit en gras ; une adresse ou un prénom, non : en gras, c'est appuyé (Patrick, 29/12/2026).
  const written = !['decimal-pad', 'number-pad', 'numeric'].includes(inputProps.keyboardType ?? 'default');
  // pas relire une suggestion ; elle revient si on quitte le champ sans rien taper.
  const showPlaceholder = Boolean(placeholder) && inputProps.value === '' && !focused;
  return (
    <View style={styles.field}>
      {label ? (
        labelAccessory ? (
          <View style={styles.fieldLabelRow}>
            <Text style={[styles.fieldLabel, styles.fieldLabelInRow]}>{label}</Text>
            {labelAccessory}
          </View>
        ) : (
          <Text style={styles.fieldLabel}>{label}</Text>
        )
      ) : null}
      <View
        style={[
          styles.fieldWrap,
          wrapStyle,
          focused && styles.fieldWrapFocused,
          Boolean(error) && styles.fieldWrapError,
        ]}>
        <TextInput
          ref={inputRef}
          placeholder={inputProps.value === undefined && !focused ? placeholder : undefined}
          placeholderTextColor={colors.textSecondary}
          selectionColor={colors.accent}
          style={[styles.fieldInput, written && styles.fieldInputWritten, freeText && styles.fieldInputFree, style]}
          onFocus={(event) => {
            setFocused(true);
            revealFocusedField(event.nativeEvent.target);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          {...inputProps}
        />
        {trailing}
        {showPlaceholder ? (
          // Hors toucher et hors lecteur d'écran : VoiceOver lit le champ, pas
          // un « 2 000 » posé à côté.
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.fieldPlaceholderWrap}>
            <Text
              style={[
                styles.fieldInput,
                styles.fieldPlaceholder,
                written && styles.fieldInputWritten,
                freeText && styles.fieldInputFree,
                freeText && styles.fieldPlaceholderFree,
                style,
              ]}
              numberOfLines={1}>
              {placeholder}
            </Text>
          </View>
        ) : null}
        {freeText ? (
          // Posé sur le champ, hors toucher : le crayon aussi ouvre le clavier.
          <View pointerEvents="none" style={styles.fieldPencil}>
            <PencilIcon color={colors.accent} />
          </View>
        ) : null}
        {suffix ? <Text style={styles.fieldSuffix}>{suffix}</Text> : null}
      </View>
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

/**
 * Déclencheur de calendrier : affiche la date retenue en clair et laisse
 * l'écran hôte ouvrir un CalendarModal. Remplace la saisie JJ/MM/AAAA — plus
 * rien à formater ni à valider côté frappe, et aucune date impossible.
 */
export function DatePickerField({
  label,
  value,
  placeholder = 'Choisir une date',
  error,
  onPress,
}: {
  label?: string;
  value: Date | null;
  placeholder?: string;
  error?: string | null;
  onPress: () => void;
}) {
  return (
    <View style={styles.field}>
      {label ? <Text style={styles.fieldLabel}>{label}</Text> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={value ? `${label ?? 'Date'} : ${formatDate(value)}. Modifier` : label}
        onPress={onPress}
        style={({ pressed }) => [
          styles.fieldWrap,
          styles.dateTrigger,
          pressed && styles.fieldWrapFocused,
          Boolean(error) && styles.fieldWrapError,
        ]}>
        <Text style={[styles.dateTriggerValue, !value && styles.dateTriggerPlaceholder]}>
          {value ? formatDate(value) : placeholder}
        </Text>
        <Text style={styles.dateTriggerIcon}>📅</Text>
      </Pressable>
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

/**
 * Anneau de progression : le montant s'affiche en son centre, avec la taille
 * dynamique de `fitFontSize` pour qu'un très gros montant (FCFA) reste sur une
 * ligne sans déborder de l'anneau. Remplace ProgressBar sur l'écran projet.
 */
/** Jusqu'où l'anneau grandit avec l'écriture, et la place que la carte lui laisse. */
const RING_MAX_SCALE = 1.5;
const RING_SIDE_ROOM = 90;

export function ProgressRing({
  pct,
  pctText,
  amount,
  amountLabel = 'mis de côté',
  gain,
  refill,
  paused,
  size: baseSize = 180,
  strokeWidth = 14,
}: {
  pct: number;
  /** Ce qui s'écrit au centre, quand il diffère du nombre (« < 1 »). */
  pctText?: string;
  amount: string;
  amountLabel?: string;
  /**
   * Juste après un versement : « + 100 € » prend un instant la place du libellé, et la
   * part ajoutée depuis `from` se dessine en vert. De 33 à 38 %, l'avancée seule passait
   * inaperçue. Après un imprévu, le même mouvement dans l'autre sens, sans vert ni rouge :
   * « le but n'est pas de culpabiliser » (Patrick, 28/12/2026).
   */
  gain?: { from: number; text?: string };
  /** cf. useDailyRefill */
  refill?: number;
  /** L'écran est caché : l'anneau attend le retour pour avancer. */
  paused?: boolean;
  size?: number;
  strokeWidth?: number;
}) {
  // L'anneau grandit avec l'écriture du téléphone, et ses textes pas plus que lui : à taille
  // fixe, le montant se coupait (« 42… ») et « ATTEINT » passait sur le tracé (28/12/2026).
  const { width: screenWidth, fontScale } = useWindowDimensions();
  const scale = Math.max(
    1,
    Math.min(fontScale, RING_MAX_SCALE, (screenWidth - RING_SIDE_ROOM) / baseSize)
  );
  const size = Math.round(baseSize * scale);
  const target = Math.min(100, Math.max(0, pct));
  const radiusPx = (size - strokeWidth) / 2;
  // Diamètre intérieur de l'anneau, moins une marge pour que le texte ne
  // vienne pas lécher le tracé.
  const innerWidth = size - strokeWidth * 2 - 16;
  const circumference = radiusPx * 2 * Math.PI;
  const progress = useRingProgress(target, { refill, paused });

  // L'anneau change de teinte en avançant, comme le faisait la barre qu'il
  // remplace : brun discret au départ, terracotta en rythme de croisière, ocre
  // en approche, vert une fois l'objectif financé.
  //
  // La teinte suit la valeur cible et ne s'interpole pas pendant le remplissage.
  // Un `stroke` passé en `animatedProps` n'est appliqué qu'à sa valeur initiale
  // par react-native-svg : l'anneau restait brun à 100 %.
  const ringColor = progressColor(target);

  const animatedCircleProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference - (progress.value / 100) * circumference,
  }));
  // La part ajoutée : l'anneau d'avant garde sa teinte, le nouveau morceau est vert.
  // Les deux s'effacent ensemble et découvrent l'anneau du nouveau niveau, au lieu de
  // changer de couleur d'un coup.
  const gainFrom = gain?.from;
  const [from, setFrom] = useState(0);
  const cover = useSharedValue(0);
  useEffect(() => {
    if (gainFrom === undefined) {
      cover.value = withTiming(0, { duration: 700, reduceMotion: ReduceMotion.Never });
      return;
    }
    setFrom(gainFrom);
    cover.value = 1;
  }, [gainFrom]);
  const animatedGainProps = useAnimatedProps(() => ({
    opacity: cover.value,
    strokeDashoffset: circumference - (Math.max(0, progress.value - from) / 100) * circumference,
  }));
  const animatedBeforeProps = useAnimatedProps(() => ({
    opacity: cover.value,
    strokeDashoffset: circumference - (Math.min(progress.value, from) / 100) * circumference,
  }));

  // La part retirée : un rosé posé sous l'anneau, qu'il découvre en reculant.
  const animatedLeftProps = useAnimatedProps(() => ({ opacity: cover.value * 0.45 }));

  return (
    <View style={[styles.ringContainer, { width: size, height: size }]}>
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radiusPx}
          stroke={colors.border}
          strokeWidth={strokeWidth}
          fill="none"
        />
        {target < from ? (
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={radiusPx}
            stroke={colors.cardSoftBorder}
            strokeWidth={strokeWidth}
            fill="none"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - from / 100)}
            animatedProps={animatedLeftProps}
            strokeLinecap="round"
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        ) : null}
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={radiusPx}
          stroke={ringColor}
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={circumference}
          animatedProps={animatedCircleProps}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
        {target > from && target < 100 ? (
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={radiusPx}
            stroke={colors.success}
            strokeWidth={strokeWidth}
            fill="none"
            strokeDasharray={circumference}
            animatedProps={animatedGainProps}
            strokeLinecap="round"
            transform={`rotate(${from * 3.6 - 90} ${size / 2} ${size / 2})`}
          />
        ) : null}
        {from > 0 && target < 100 ? (
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={radiusPx}
            stroke={progressColor(from)}
            strokeWidth={strokeWidth}
            fill="none"
            strokeDasharray={circumference}
            animatedProps={animatedBeforeProps}
            strokeLinecap="round"
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        ) : null}
      </Svg>
      {/* Le texte est BORNÉ par le diamètre intérieur de l'anneau, moins une
          marge. Sans cette largeur, le conteneur absolu ne contraint rien et un
          montant en FCFA déborde du cercle — constaté à l'écran le 02/12 sur
          « 4 999 999 999 FCFA ». C'est elle qui rend `fitFontSize` juste. */}
      <View
        style={[styles.ringTextContainer, { width: innerWidth }]}
        pointerEvents="none">
        {/* La clé suit le texte : un chiffre qui change arrive en fondu. */}
        <Animated.Text
          key={`amount-${amount}`}
          entering={RING_TEXT_IN}
          numberOfLines={1}
          maxFontSizeMultiplier={scale}
          style={[styles.ringAmount, { fontSize: fitFontSize(amount, 26, innerWidth / scale) }]}>
          {amount}
        </Animated.Text>
        <Animated.Text
          key={`label-${gain?.text ?? amountLabel}`}
          entering={RING_TEXT_IN}
          numberOfLines={1}
          maxFontSizeMultiplier={scale}
          style={[styles.ringAmountLabel, gain?.text ? (gain.from > target ? styles.ringLeft : styles.ringGain) : null]}>
          {gain?.text ?? amountLabel}
        </Animated.Text>
        <Animated.Text
          key={`pct-${pctText ?? target}`}
          entering={RING_TEXT_IN}
          maxFontSizeMultiplier={scale}
          style={[styles.ringPercentage, { color: ringColor }]}>
          {pctText ?? Math.round(target)}%
        </Animated.Text>
        <Text maxFontSizeMultiplier={scale} style={styles.ringAttain}>
          ATTEINT
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  keyboardAvoider: { flex: 1 },
  scroll: { flex: 1 },
  // La surface qui termine la saisie remplit au moins la zone visible : un
  // toucher sous le contenu compte aussi.
  dismissContainer: { flexGrow: 1 },
  dismissArea: { flexGrow: 1 },
  scrollContent: { padding: spacing.screen, paddingBottom: 40 },
  refreshed: { fontFamily: fonts.sansRegular, fontSize: 14, lineHeight: 20, color: colors.textSecondary, textAlign: 'center', marginBottom: 12 },
  pinnedHeader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.screen,
    // Pas de fond : on ne doit pas voir un bandeau, seulement le flou à cette hauteur
    // (Patrick, 28/12/2026). La salutation, la cloche et le M restent chacun posés seuls.
  },
  mist: { position: 'absolute', top: 0, left: 0, right: 0 },
  screenNotice: {
    position: 'absolute',
    bottom: '100%',
    left: 0,
    right: 0,
    zIndex: 1,
    paddingHorizontal: spacing.screen,
    paddingBottom: 10,
  },
  screenFooter: {
    marginBottom: 6,
    borderRadius: 30,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  actionFooter: {
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.screen,
    paddingTop: 8,
    paddingBottom: 4,
  },
  screenFooterOpaque: { backgroundColor: colors.card },
  /** Le pied flotte : il ne prend pas de place, la page lui laisse la sienne en bas. */
  floatingFoot: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  underFoot: { paddingBottom: FOOT_ROOM },
  // La carte a le même blanc que la page : son contour est donc la SEULE chose
  // qui la délimite. D'où 1 px plein et non `hairlineWidth` — qui vaut 0,33 px
  // sur un écran 3x, rend de façon irrégulière et peut disparaître selon la
  // luminosité. Un filet plutôt qu'une ombre reste le vocabulaire du premium
  // sobre ; ici c'est aussi le seul repère de structure, il doit tenir.
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.card,
    marginBottom: 12,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.accent,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  button: {
    borderRadius: radius.button,
    minHeight: 44,
    paddingVertical: 12,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonSecondary: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  buttonLightOnDark: { backgroundColor: colors.textOnDark },
  buttonLabel: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
  buttonLoadingContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  field: { marginBottom: 10 },
  fieldLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  // Dans une rangée, la marge basse est portée par la rangée elle-même : la
  // garder ici décalerait la pastille d'aide vers le haut du libellé.
  fieldLabelInRow: { marginBottom: 0 },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  fieldWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.field,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.field,
    paddingHorizontal: 12,
  },
  fieldWrapFocused: { borderColor: colors.accent, backgroundColor: colors.card },
  fieldWrapError: { borderColor: colors.accent },
  // La police du champ est nommée, pas déduite d'une graisse : avec la police
  // système en graisse 600, iPhone mesurait un champ vidé plus haut que les
  // autres, la barre clignotante en haut et l'exemple en bas (26/12/2026).
  fieldInput: {
    flex: 1,
    fontFamily: fonts.sansSemiBold,
    fontSize: 16,
    color: colors.text,
    paddingVertical: 10,
  },
  fieldPlaceholderWrap: {
    position: 'absolute',
    left: 12,
    right: 12,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  fieldPlaceholder: { flex: 0, color: colors.textSecondary },
  fieldInputWritten: { fontFamily: fonts.sansRegular },
  fieldInputFree: { paddingLeft: 24 },
  fieldPlaceholderFree: { fontFamily: fonts.sansRegular },
  fieldPencil: { position: 'absolute', left: 12, top: 0, bottom: 0, justifyContent: 'center' },
  fieldSuffix: { fontSize: 13, fontWeight: '800', color: colors.textSecondary, marginLeft: 8 },
  fieldError: { color: colors.accent, fontSize: 13, marginTop: 5, fontWeight: '600' },
  dateTrigger: { justifyContent: 'space-between', paddingVertical: 12 },
  dateTriggerValue: { fontSize: 16, fontWeight: '600', color: colors.text },
  dateTriggerPlaceholder: { color: colors.textSecondary, fontWeight: '500' },
  dateTriggerIcon: { fontSize: 15 },
  steps: { gap: 7, marginBottom: 15 },
  stepLabels: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  stepLabel: { flex: 1, fontSize: 12, fontWeight: '700', color: colors.textSecondary },
  stepLabelActive: { color: colors.accent },
  stepTracks: { flexDirection: 'row', gap: 6 },
  stepTrack: { flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.border },
  stepTrackActive: { backgroundColor: colors.accent },
  ringContainer: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 12,
  },
  ringTextContainer: { position: 'absolute', alignItems: 'center' },
  // Chiffres tabulaires : le montant et le pourcentage changent sous les yeux,
  // et des largeurs de chiffres variables les feraient sautiller.
  ringAmount: {
    fontFamily: fonts.sansBold,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  ringGain: { fontFamily: fonts.sansBold, color: colors.success },
  ringLeft: { fontFamily: fonts.sansBold, color: colors.textSecondary },
  ringAmountLabel: {
    fontFamily: fonts.sansRegular,
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: -2,
  },
  ringPercentage: {
    fontFamily: fonts.sansBold,
    fontSize: 22,
    marginTop: 10,
    fontVariant: ['tabular-nums'],
  },
  ringAttain: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 10,
    color: colors.textSecondary,
    letterSpacing: 1,
  },
});
