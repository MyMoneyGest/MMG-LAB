import { useIsFocused, useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { useContext, useEffect, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '@/constants/theme';
import { accountAvailable } from '@/lib/account-client';
import { useStore } from '@/lib/store';
import { BarMenuContext } from '@/lib/bar-menu';
import { MenuModal } from './menu-modal';
import { NoticeBell } from './notice-bell';
import { TipTarget } from './screen-tips';

export function AppHeader({
  showBack,
  currentGoalId,
  title = 'MMG',
  titleSerif = false,
  subtitle,
  showMark = !showBack,
  fallbackHref = '/',
  onBack,
  greeting = false,
  menuKey,
}: {
  showBack?: boolean;
  currentGoalId?: string;
  title?: string;
  /** Titre en serif éditorial : réservé au nom du projet sur sa fiche. */
  titleSerif?: boolean;
  subtitle?: string;
  /** Le M de la marque, à gauche quand il n'y a pas de retour. */
  showMark?: boolean;
  /** Destination du retour quand il n'y a pas d'historique de navigation
   * (écran atteint par un `replace`, ex. premier lancement). */
  fallbackHref?: Href;
  /** Remplace la navigation arrière : pour un écran à étapes internes, où
   * « retour » veut dire revenir à l'étape précédente, pas quitter l'écran. */
  onBack?: () => void;
  /** Salutation à gauche, marque à droite : réservé à la fiche projet. */
  greeting?: boolean;
  /** L'entrée du menu qui correspond à cette page, quand le chemin ne le dit pas : un onglet. */
  menuKey?: string;
}) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  // La barre du bas porte déjà « Menu » : on ne le répète pas en haut.
  const menuBelow = useContext(BarMenuContext);
  // L'exemple s'ouvre aussi depuis l'accueil, avant le choix du pays : le menu y
  // mènerait à une création sans devise. Il apparaît une fois le pays choisi.
  const hasCountry = useStore((s) => Boolean(s.country));
  const userName = useStore((s) => s.userName);
  const accountEmail = useStore((s) => s.account?.email);
  const initial = (userName?.trim() || accountEmail || '').charAt(0).toUpperCase();

  // Le bouton retour d'Android suit la flèche de l'en-tête (Patrick, 29/12/2026) : quand il n'y a
  // rien derrière (après une connexion, la pile est vidée), il ramène à l'accueil au lieu de
  // fermer l'app.
  const focused = useIsFocused();
  useEffect(() => {
    if (!showBack || onBack || !focused) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (router.canGoBack()) return false;
      router.replace(fallbackHref);
      return true;
    });
    return () => subscription.remove();
  }, [showBack, onBack, focused, router, fallbackHref]);

  // Variante « accueil » (fiche projet) : une salutation à gauche, la marque
  // à droite en guise d'accès au menu. Pas de flèche retour — c'est l'écran
  // d'arrivée de l'app, il n'y a rien derrière.
  if (greeting) {
    return (
      <View pointerEvents="box-none" style={styles.greetingRow}>
        {/* Plus de « Bonjour » ici : on le lit tous les jours et il ne dit rien (Patrick,
            29/12/2026). À sa place, la personne : son initiale dans un rond, qui mène à son
            compte. Le bonjour se dit à la porte, sur « Bon retour ». */}
        {accountAvailable ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={userName ? `Mon compte, ${userName}` : 'Mon compte'}
            hitSlop={6}
            onPress={() => router.push('/account')}
            style={({ pressed }) => [styles.profile, pressed && styles.profilePressed]}>
            <View style={styles.avatar}>
              {initial ? (
                <Text style={styles.avatarLetter}>{initial}</Text>
              ) : (
                // Ni prénom ni compte : une silhouette dessinée, pas une émoticône.
                <View style={styles.person}>
                  <View style={styles.personHead} />
                  <View style={styles.personBody} />
                </View>
              )}
            </View>
          </Pressable>
        ) : null}
        <View style={styles.greetingCopy} />
        <NoticeBell />
        {menuBelow ? null : (
        <TipTarget tip="menu">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ouvrir le menu"
            onPress={() => setMenuOpen(true)}
            style={styles.greetingBadge}>
            <Text style={styles.greetingBadgeLetter}>M</Text>
          </Pressable>
        </TipTarget>
        )}
        <MenuModal
          visible={menuOpen}
          onClose={() => setMenuOpen(false)}
          onReopen={() => setMenuOpen(true)}
          currentGoalId={currentGoalId}
        />
      </View>
    );
  }

  return (
    <View pointerEvents="box-none" style={styles.row}>
    {showBack ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Retour"
        style={styles.iconButton}
        onPress={() =>
          onBack
            ? onBack()
            : router.canGoBack()
              ? router.back()
              : router.replace(fallbackHref)
        }>
        <Text style={styles.iconLabel}>‹</Text>
      </Pressable>
    ) : showMark ? (
      // Un simple élément de marque : le M ne cache aucun geste (28/12/2026).
      <View style={styles.logo}>
        <Text style={styles.logoLetter}>M</Text>
      </View>
    ) : (
      <View style={styles.iconPlaceholder} />
    )}
    <View style={styles.heading}>
      <Text numberOfLines={1} style={[styles.title, titleSerif && styles.titleSerif]}>
        {title}
      </Text>
      {subtitle ? <Text numberOfLines={1} style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
    {hasCountry && !menuBelow ? (
      <TipTarget tip="menu">
        <Pressable accessibilityRole="button" accessibilityLabel="Ouvrir le menu" style={styles.iconButton} onPress={() => setMenuOpen(true)}>
          <Text style={[styles.iconLabel, { letterSpacing: 1, fontSize: 20 }]}>⋯</Text>
        </Pressable>
      </TipTarget>
    ) : (
      <View style={styles.iconPlaceholder} />
    )}
      <MenuModal
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        onReopen={() => setMenuOpen(true)}
        currentGoalId={currentGoalId}
        here={menuKey}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
    marginBottom: 12,
  },
  logo: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoLetter: { color: '#FFFFFF', fontSize: 21, fontWeight: '800' },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  greetingCopy: { flex: 1 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  profilePressed: { opacity: 0.6 },
  // Rond et plein, pour ne pas se confondre avec le M carré de la marque à droite.
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  person: { alignItems: 'center', gap: 2, marginTop: 6, overflow: 'hidden', height: 26 },
  personHead: { width: 11, height: 11, borderRadius: 6, backgroundColor: '#FFFFFF' },
  personBody: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF' },
  avatarLetter: { fontFamily: fonts.sansBold, fontSize: 17, lineHeight: 22, color: '#FFFFFF' },
  greetingHello: { fontSize: 15, color: colors.textSecondary },
  greetingName: {
    fontFamily: fonts.serifItalic,
    fontSize: 26,
    lineHeight: 33,
    color: colors.text,
  },
  greetingBadge: {
    width: 46,
    height: 46,
    borderRadius: 16,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  greetingBadgeLetter: { fontFamily: fonts.serifBold, fontSize: 22, color: colors.accent },
  heading: { flex: 1 },
  title: { fontSize: 18, fontWeight: '800', color: colors.text },
  titleSerif: { fontFamily: fonts.serifBold, fontSize: 20, fontWeight: '400' },
  subtitle: { fontSize: 12, fontWeight: '600', color: colors.textSecondary, marginTop: 1 },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPlaceholder: { width: 40, height: 40 },
  iconLabel: { fontSize: 24, fontWeight: '700', color: colors.text, marginTop: -2 },
});

/** Lu par `Screen` : cet en-tête reste en haut de la page qui défile. */
AppHeader.pinsToTop = true;
