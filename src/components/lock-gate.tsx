import { useSegments } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  AppState,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, radius, spacing, type } from '@/constants/theme';
import { AccountError, sendPasswordReset } from '@/lib/account-client';
import { LINK_FAILURE } from '@/lib/account-copy';
import {
  biometricsName,
  biometricsReady,
  closeApp,
  forgetLock,
  loadLock,
  openApp,
  openWithBiometrics,
  passwordOpens,
  useAppLock,
} from '@/lib/app-lock';
import { useStore } from '@/lib/store';
import { Button, Field, dismissKeyboard } from './ui';

// La porte de l'app (Patrick, 29/12/2026) : compte lié, le mot de passe est demandé à chaque
// ouverture, et au retour après une longue absence. Posée PAR-DESSUS la navigation : un
// rappel touché ou un lien ouvrent l'app sur n'importe quelle page, la porte reste devant.

/** Sortir répondre à un message ne referme pas l'app ; partir plus longtemps, si. */
const RELOCK_MS = 5 * 60_000;

export function LockGate() {
  const insets = useSafeAreaInsets();
  const state = useAppLock((s) => s.state);
  const biometrics = useAppLock((s) => s.biometrics);
  const [hydrated, setHydrated] = useState(useStore.persist.hasHydrated());
  const email = useStore((s) => s.account?.email);
  const userName = useStore((s) => s.userName);
  const hour = new Date().getHours();
  const hello = hour >= 18 || hour < 5 ? 'Bonsoir' : 'Bonjour';
  // Le lien du mot de passe oublié doit pouvoir passer : il arrive sur « connexion ».
  const onLink = useSegments()[0] === 'connexion';
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  // Clavier sorti : la grande marque s'efface, pour que le champ et « Ouvrir » tiennent
  // au-dessus du clavier même sur un petit téléphone.
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  const [finger, setFinger] = useState<string | null>(null);
  const leftAt = useRef<number | null>(null);

  useEffect(() => useStore.persist.onFinishHydration(() => setHydrated(true)), []);
  useEffect(() => void loadLock(), []);
  // Un verrou sans compte ne protège rien : sur iPhone, le coffre survit à la désinstallation.
  useEffect(() => {
    if (hydrated && !email && state === 'locked') void forgetLock();
  }, [hydrated, email, state]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'background') leftAt.current = Date.now();
      if (next === 'active' && leftAt.current !== null) {
        if (Date.now() - leftAt.current > RELOCK_MS) closeApp();
        leftAt.current = null;
      }
    });
    return () => subscription.remove();
  }, []);

  const closed = Boolean(email) && state === 'locked' && !onLink;
  // L'empreinte ou le visage d'abord, sans rien toucher ; le mot de passe reste dessous.
  useEffect(() => {
    if (!closed) return;
    setPassword('');
    setError(null);
    setSent(false);
    if (!biometrics) return setFinger(null);
    void (async () => {
      if (!(await biometricsReady())) return;
      setFinger(await biometricsName());
      await openWithBiometrics();
    })();
  }, [closed, biometrics]);

  // Tant qu'on ne sait pas, on ne montre pas les projets d'un compte peut-être fermé.
  if (!hydrated || (email && state === 'unknown' && !onLink)) return <View style={styles.cover} />;
  if (!closed) return null;

  const open = async () => {
    dismissKeyboard();
    setBusy(true);
    try {
      if (await passwordOpens(password)) openApp();
      else setError('Ce n’est pas le bon mot de passe.');
    } finally {
      setBusy(false);
    }
  };

  const forgot = async () => {
    setError(null);
    setBusy(true);
    try {
      await sendPasswordReset(email!);
      setSent(true);
    } catch (cause) {
      setError(LINK_FAILURE[cause instanceof AccountError ? cause.kind : 'other']);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View
      accessibilityViewIsModal
      style={[styles.cover, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 16 }]}>
      {/* Même porte que la page de connexion (Patrick, 29/12/2026) : la marque au milieu de
          l'espace libre, et de quoi ouvrir en bas, sous le pouce. Le clavier pousse le bas
          vers le haut : le champ ne passe jamais dessous. */}
      <KeyboardAvoidingView
        style={styles.avoider}
        behavior={process.env.EXPO_OS === 'ios' ? 'padding' : 'height'}>
      <Pressable accessible={false} onPress={dismissKeyboard} style={styles.page}>
        {/* Le mot d'accueil en haut, au-dessus de la marque (Patrick, 29/12/2026) : la
            fenêtre Face ID du téléphone s'ouvre au milieu de l'écran, elle ne doit rien
            recouvrir. Le haut salue, le milieu reste libre, le bas ouvre. */}
        {finger ? (
          <>
            {/* La marque en petit, tout en haut : ce n'est pas elle qui accueille, et le
                milieu doit rester libre pour la fenêtre d'empreinte ou de visage. */}
            <View style={styles.brand}>
              <View style={styles.logo}>
                <Text style={styles.logoLetter}>M</Text>
              </View>
              <Text style={styles.brandName}>MyMoneyGest</Text>
            </View>
            <View style={styles.above} />
          </>
        ) : (
          <>
            {/* Sans cette fenêtre, le haut serait un grand vide : la marque l'habite, au
                milieu de l'espace libre, comme sur la page de connexion. */}
            <View style={styles.above} />
            {typing ? null : (
              <>
                <View style={styles.bigLogo}>
                  <Text style={styles.bigLogoLetter}>M</Text>
                </View>
                <Text style={styles.bigName}>MyMoneyGest</Text>
                <View style={styles.above} />
              </>
            )}
          </>
        )}
        {/* On salue quelqu'un, pas un écran (Patrick, 29/12/2026) : l'heure qu'il est, son
            prénom dans l'écriture de ses projets, et une phrase qu'on dirait à un ami. */}
        <Text style={styles.hello}>
          {hello}
          {userName ? ',' : '.'}
        </Text>
        {userName ? (
          <Text numberOfLines={1} adjustsFontSizeToFit style={styles.name}>
            {userName}.
          </Text>
        ) : null}
        <Text style={styles.warm}>Ça fait plaisir de te revoir. Tes projets t'attendent.</Text>
        {/* Le vide du milieu n'existe que pour la fenêtre d'empreinte ou de visage. Sans elle,
            le salut descend se poser juste au-dessus du mot de passe : un seul bloc, en bas. */}
        <View style={finger ? styles.below : styles.close} />
        {/* On n'appelle personne par son adresse : sans prénom, elle reste en petit, près du
            mot de passe qu'elle accompagne. */}
        {userName ? null : <Text style={styles.email}>{email}</Text>}
        {sent ? (
          <>
            <Text accessibilityLiveRegion="polite" style={styles.body}>
              Un lien vient de partir à cette adresse. Ouvre-le sur ce téléphone : tu choisiras un
              nouveau mot de passe.
            </Text>
            {/* Un appui par erreur ne doit pas enfermer dehors : on revient au mot de passe. */}
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => setSent(false)}
              style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
              <Text style={styles.linkLabel}>Revenir au mot de passe</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Field
              label="Ton mot de passe"
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                setError(null);
              }}
              error={error}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="password"
              textContentType="password"
              maxLength={72}
              returnKeyType="go"
              onSubmitEditing={() => void open()}
            />
            <Button
              label="Ouvrir"
              disabled={!password}
              loading={busy}
              loadingLabel="Un instant…"
              onPress={() => void open()}
              style={styles.button}
            />
            {finger ? (
              <Button
                variant="secondary"
                label={`Ouvrir avec ${finger}`}
                onPress={() => void openWithBiometrics()}
                style={styles.second}
              />
            ) : null}
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              disabled={busy}
              onPress={() => void forgot()}
              style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
              <Text style={styles.linkLabel}>Mot de passe oublié ?</Text>
            </Pressable>
          </>
        )}
      </Pressable>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFill, backgroundColor: colors.background },
  page: { flex: 1, paddingHorizontal: spacing.screen + 8 },
  avoider: { flex: 1 },
  above: { flex: 1, minHeight: 12 },
  below: { flex: 4, minHeight: 20 },
  close: { height: 28 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoLetter: { fontFamily: fonts.serifBold, color: '#FFFFFF', fontSize: 20, lineHeight: 26 },
  brandName: { fontFamily: fonts.sansBold, color: colors.text, fontSize: 16, lineHeight: 22 },
  bigLogo: {
    alignSelf: 'center',
    width: 84,
    height: 84,
    borderRadius: 24,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.accent,
    shadowOpacity: 0.28,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  bigName: { fontFamily: fonts.sansBold, color: colors.text, fontSize: 22, lineHeight: 28, letterSpacing: 0.4, textAlign: 'center', marginTop: 14 },
  bigLogoLetter: { fontFamily: fonts.serifBold, color: '#FFFFFF', fontSize: 46, lineHeight: 56 },
  hello: { fontFamily: fonts.serifBold, color: colors.text, fontSize: 40, lineHeight: 48 },
  name: { fontFamily: fonts.serifItalic, color: colors.accent, fontSize: 44, lineHeight: 54 },
  warm: { ...type.body, color: colors.textSecondary, marginTop: 12 },
  email: { ...type.label, color: colors.textSecondary, marginBottom: 10 },
  body: { ...type.body, color: colors.textSecondary },
  button: { marginTop: 14 },
  second: { marginTop: 10 },
  link: { alignSelf: 'center', paddingVertical: 12, marginTop: 4, marginBottom: 8 },
  linkLabel: { ...type.bodyStrong, color: colors.accent },
  pressed: { opacity: 0.6 },
});
