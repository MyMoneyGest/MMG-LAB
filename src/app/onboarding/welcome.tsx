import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Card, Screen } from '@/components/ui';
import { colors, fonts, radius, type } from '@/constants/theme';
import { accountAvailable } from '@/lib/account-client';
import { trackOnboardingStep } from '@/lib/analytics';

// Le premier écran du premier lancement, et le seul avant le choix du pays
// (accord de Patrick, 28/12/2026). L'app demandait un pays puis ouvrait un
// formulaire, sans avoir dit à quoi elle sert : au relevé du 19/12, 39 personnes
// sur 62 étaient reparties sans créer de projet.
//
// Un écran, pas une visite : une phrase, deux boutons. Il revient tant que le
// pays n'est pas choisi, puis plus jamais.
export default function WelcomeScreen() {
  const router = useRouter();
  useEffect(() => trackOnboardingStep('welcome'), []);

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

        {/* `replace` : rien ne doit rester sous la création, sinon le retour du
            téléphone ramènerait ici depuis la fiche du projet. */}
        <Button label="Commencer" onPress={() => router.replace('/onboarding/country')} />
        <Button
          variant="secondary"
          label="Voir un exemple"
          onPress={() => router.push({ pathname: '/example', params: { from: 'welcome' } })}
          style={styles.second}
        />
        {accountAvailable ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => router.push('/account')}
            style={({ pressed }) => [styles.account, pressed && styles.pressed]}>
            <Text style={styles.accountLabel}>J&apos;ai déjà un compte</Text>
          </Pressable>
        ) : null}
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
  spacer: { flex: 1, minHeight: 40 },
  second: { marginTop: 10 },
  account: { alignSelf: 'center', paddingVertical: 12, marginTop: 4 },
  accountLabel: { ...type.bodyStrong, color: colors.accent },
  pressed: { opacity: 0.6 },
});
