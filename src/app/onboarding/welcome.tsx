import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AccountPasswordForm } from '@/components/account-password-form';
import { Button, Screen } from '@/components/ui';
import { colors, fonts, radius, type } from '@/constants/theme';
import { accountAvailable } from '@/lib/account-client';
import { trackOnboardingStep } from '@/lib/analytics';
import { useStore } from '@/lib/store';
import { passWelcome } from '@/lib/welcome-gate';

// Le premier écran du premier lancement, et le seul avant le choix du pays
// (accord de Patrick, 28/12/2026). L'app demandait un pays puis ouvrait un
// formulaire, sans avoir dit à quoi elle sert : au relevé du 19/12, 39 personnes
// sur 62 étaient reparties sans créer de projet.
//
// Un écran, pas une visite : une phrase, la connexion, et la suite sans compte. Il revient à
// chaque ouverture tant qu'aucun compte n'est lié (Patrick, 29/12/2026) : « Continuer sans
// compte » ramène alors droit à ses projets, sans repasser par l'exemple ni par le pays.
export default function WelcomeScreen() {
  const router = useRouter();
  const returning = useStore((s) => Boolean(s.country));
  const [creating, setCreating] = useState(false);
  // Une seule fois dans l'entonnoir : pas à chaque retour de quelqu'un déjà installé.
  useEffect(() => {
    if (!returning) trackOnboardingStep('welcome');
  }, []);
  // Revenu du lien sans pays choisi : on ne redemande pas l'adresse.
  const connected = useStore((s) => s.account?.email);

  return (
    <Screen contentContainerStyle={styles.content}>
      {/* La marque au milieu de l'espace libre, pas collée en haut au-dessus d'un vide. */}
      <View style={styles.reach} />
      <View style={styles.brand}>
        <View style={styles.logo}>
          <Text style={styles.logoLetter}>M</Text>
        </View>
        <Text style={styles.brandName}>MyMoneyGest</Text>
      </View>
      {/* Une ligne, en petit : la page reste une page de connexion. */}
      <Text style={styles.tagline}>Un projet, un geste par mois.</Text>
      {/* Le formulaire en bas de l'écran, là où le pouce arrive sans effort (Patrick,
          29/12/2026) : le haut ne porte que la marque. */}
      <View style={styles.reach} />

      {/* Pas de cadre autour (Patrick, 29/12/2026) : les champs sont posés sur la page, un
          niveau de traits en moins, et de la place gagnée sur un petit écran. */}
      <View style={styles.card}>
        {/* La page de connexion ne porte que la connexion (Patrick, 29/12/2026) : ce que fait
            MMG est dit sur la page suivante, avec le pays. Sans compte possible, la page
            serait vide : la phrase reste. */}
        {accountAvailable ? null : (
          <>
            <Text style={styles.title}>Un projet,{'\n'}un geste par mois.</Text>
            <View style={styles.spacer} />
          </>
        )}

        {/* Comme sur les autres applications (Patrick, 28/12/2026) : la connexion d'abord,
            « Continuer sans compte » juste dessous. Le compte reste facultatif. */}
        {accountAvailable && !connected ? (
          <View style={styles.login}>
            <AccountPasswordForm onCreatingChange={setCreating} />
          </View>
        ) : null}
        {connected ? <Text style={styles.connected}>Connecté : {connected}</Text> : null}

        {/* La suite est la même pour tout le monde : l'exemple, montré une seule fois
            (Patrick, 28/12/2026), puis le pays et le premier projet. */}
        {/* Sur la page de création, ce bouton sort : « Déjà un compte ? Me connecter »
            ramène à la page où il se trouve. */}
        {creating ? null : (
          <Button
            variant={accountAvailable && !connected ? 'secondary' : 'primary'}
            label={accountAvailable && !connected ? 'Continuer sans compte' : 'Commencer'}
            onPress={() => {
              passWelcome();
              if (returning) router.replace('/');
              else router.push({ pathname: '/example', params: { from: 'welcome' } });
            }}
            style={styles.second}
          />
        )}
      </View>
      {/* Dès la porte d'entrée (Patrick, 29/12/2026) : on sait à quoi on s'engage avant de
          donner une adresse. La même ligne qu'en bas du menu. */}
      <Pressable
        accessibilityRole="link"
        hitSlop={8}
        onPress={() => router.push('/legal')}
        style={({ pressed }) => [styles.legal, pressed && styles.pressed]}>
        <Text style={styles.legalLabel}>Mentions légales · Confidentialité</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Moins de marge en bas : sur un écran court, cette hauteur revient à la marque, qui étouffait en haut.
  content: { flexGrow: 1, paddingBottom: 12 },
  // La marque porte la page : assez grande pour habiter l'espace au-dessus du formulaire.
  brand: { alignItems: 'center', gap: 14 },
  logo: {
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
  logoLetter: { fontFamily: fonts.serifBold, color: '#FFFFFF', fontSize: 46, lineHeight: 56 },
  brandName: { fontFamily: fonts.sansBold, color: colors.text, fontSize: 22, lineHeight: 28, letterSpacing: 0.4 },
  tagline: {
    fontFamily: fonts.serifItalic,
    color: colors.textSecondary,
    fontSize: 21,
    lineHeight: 28,
    textAlign: 'center',
    marginTop: 8,
  },
  card: {},
  reach: { flex: 1, minHeight: 12 },
  title: { fontFamily: fonts.serifBold, color: colors.text, fontSize: 32, lineHeight: 40, marginBottom: 6 },
  body: { fontFamily: fonts.sansRegular, color: colors.textSecondary, fontSize: 17, lineHeight: 26, marginTop: 12 },
  spacer: { flex: 1, minHeight: 24 },
  login: { marginBottom: 4 },
  loginTitle: { ...type.heading, color: colors.text, marginBottom: 10 },
  connected: { ...type.body, color: colors.textSecondary, marginBottom: 4 },
  second: { marginTop: 10 },
  legal: { alignSelf: 'center', paddingVertical: 12, marginTop: 4 },
  legalLabel: { ...type.label, color: colors.textSecondary, textDecorationLine: 'underline' },
  pressed: { opacity: 0.6 },
});
