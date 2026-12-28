import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AccountLinkForm } from '@/components/account-link-form';
import { Button, Card, Screen } from '@/components/ui';
import { colors, fonts, radius, type } from '@/constants/theme';
import { accountAvailable } from '@/lib/account-client';
import { trackOnboardingStep } from '@/lib/analytics';
import { useStore } from '@/lib/store';

// Le premier écran du premier lancement, et le seul avant le choix du pays
// (accord de Patrick, 28/12/2026). L'app demandait un pays puis ouvrait un
// formulaire, sans avoir dit à quoi elle sert : au relevé du 19/12, 39 personnes
// sur 62 étaient reparties sans créer de projet.
//
// Un écran, pas une visite : une phrase, la connexion, et la suite sans compte. Il revient tant que le
// pays n'est pas choisi, puis plus jamais.
export default function WelcomeScreen() {
  const router = useRouter();
  useEffect(() => trackOnboardingStep('welcome'), []);
  // Revenu du lien sans pays choisi : on ne redemande pas l'adresse.
  const connected = useStore((s) => s.account?.email);

  return (
    <Screen contentContainerStyle={styles.content}>
      <View style={styles.brand}>
        <View style={styles.logo}>
          <Text style={styles.logoLetter}>M</Text>
        </View>
        <Text style={styles.brandName}>MMG</Text>
      </View>

      <Card style={styles.card}>
        <Text style={styles.title}>Un projet,{'\n'}un geste par mois.</Text>
        <Text style={styles.body}>Tu mets l'argent de côté toi-même, là où tu veux.</Text>
        <Text style={styles.body}>MMG te dit combien, te le rappelle et garde le fil.</Text>

        <View style={styles.spacer} />

        {/* Comme sur les autres applications (Patrick, 28/12/2026) : la connexion d'abord,
            « Continuer sans compte » juste dessous. Le compte reste facultatif. */}
        {accountAvailable && !connected ? (
          <View style={styles.login}>
            <Text style={styles.loginTitle}>Connexion</Text>
            <AccountLinkForm />
          </View>
        ) : null}
        {connected ? <Text style={styles.connected}>Connecté : {connected}</Text> : null}

        {/* La suite est la même pour tout le monde : l'exemple, montré une seule fois
            (Patrick, 28/12/2026), puis le pays et le premier projet. */}
        <Button
          variant={accountAvailable && !connected ? 'secondary' : 'primary'}
          label={accountAvailable && !connected ? 'Continuer sans compte' : 'Commencer'}
          onPress={() => router.push({ pathname: '/example', params: { from: 'welcome' } })}
          style={styles.second}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1 },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 12,
  },
  logo: {
    width: 40,
    height: 40,
    borderRadius: radius.field,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoLetter: { fontFamily: fonts.sansBold, color: '#FFFFFF', fontSize: 20, lineHeight: 26 },
  brandName: { ...type.heading, color: colors.text },
  card: { flex: 1 },
  title: { fontFamily: fonts.serifBold, color: colors.text, fontSize: 32, lineHeight: 40, marginBottom: 6 },
  body: { fontFamily: fonts.sansRegular, color: colors.textSecondary, fontSize: 17, lineHeight: 26, marginTop: 12 },
  spacer: { flex: 1, minHeight: 24 },
  login: { marginBottom: 4 },
  loginTitle: { ...type.heading, color: colors.text, marginBottom: 10 },
  connected: { ...type.body, color: colors.textSecondary, marginBottom: 4 },
  second: { marginTop: 10 },
});
