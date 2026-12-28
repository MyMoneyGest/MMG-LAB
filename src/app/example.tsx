import { useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, Text } from 'react-native';

import { AppHeader } from '@/components/app-header';
import { PlanSummaryDark } from '@/components/plan-summary';
import { Button, Card, Eyebrow, Screen } from '@/components/ui';
import { fonts, colors } from '@/constants/theme';
import { COUNTRIES, formatMoney } from '@/lib/currency';
import type { CurrencyCode } from '@/lib/currency';
import { formatDate } from '@/lib/format';
import { useStore } from '@/lib/store';
import { suggestedCountryCode } from '@/lib/suggested-country';
import { useMoney } from '@/lib/use-money';

// Exemple statique de plan, pour montrer la méthode sans rien saisir.
// Les montants sont adaptés à la devise active : des chiffres en euros
// relabellés en FCFA (« 600 FCFA » ≈ 1 €) paraîtraient irréalistes pour un
// public d'Afrique centrale/de l'Ouest. Chaque jeu reste cohérent :
// cible − déjà = restant ; mensualité × 5 mois = restant ; mensualité ≤ capacité.
// Et chaque jeu reste modeste (Patrick, 28/12/2026) : c'est l'un des premiers
// écrans qu'on ouvre, un effort de 220 000 FCFA par mois y décourageait.

interface ExampleFigures {
  target: number;
  available: number;
  capacity: number;
  monthly: number;
  remaining: number;
}

const EUR_FIGURES: ExampleFigures = {
  target: 600,
  available: 100,
  capacity: 130,
  monthly: 100,
  remaining: 500,
};

// FCFA : un effort du même ordre, en chiffres ronds, pas une conversion au centime.
const FCFA_FIGURES: ExampleFigures = {
  target: 300000,
  available: 50000,
  capacity: 65000,
  monthly: 50000,
  remaining: 250000,
};

const EXAMPLE_FIGURES: Record<CurrencyCode, ExampleFigures> = {
  EUR: EUR_FIGURES,
  USD: EUR_FIGURES,
  XAF: FCFA_FIGURES,
  XOF: FCFA_FIGURES,
};

export default function ExampleScreen() {
  // Depuis l'accueil, aucun pays n'est encore choisi : l'exemple prend la devise
  // du pays que l'écran suivant va proposer. Des euros montrés à quelqu'un
  // qui compte en FCFA diraient tout de suite que l'app n'est pas faite pour lui.
  const { currencyCode: savedCurrency } = useMoney();
  const country = useStore((s) => s.country);
  const suggested = COUNTRIES.find((item) => item.code === suggestedCountryCode())?.currency;
  const currencyCode = country ? savedCurrency : (suggested ?? savedCurrency);
  const money = (amount: number) => formatMoney(amount, currencyCode);
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const ex = EXAMPLE_FIGURES[currencyCode] ?? EUR_FIGURES;
  // Cinq mois à partir d'aujourd'hui, à la fin du mois : une date écrite en dur
  // finissait par être passée (« 31/12/2026 » pour un plan de cinq mois).
  const today = new Date();
  const targetDate = new Date(today.getFullYear(), today.getMonth() + 6, 0);

  return (
    <Screen>
      <AppHeader showBack />
      <Card>
        <Eyebrow>Exemple</Eyebrow>
        <Text style={styles.title}>Un fonds d'urgence, concrètement</Text>
        <Text style={styles.body}>
          Objectif : {money(ex.target)}, dont {money(ex.available)} déjà de côté. Voici le plan
          que MMG proposerait à quelqu'un qui peut mettre {money(ex.capacity)} de côté par mois sans
          se serrer.
        </Text>
      </Card>

      <PlanSummaryDark
        description="Avoir une marge de sécurité."
        monthly={`${money(ex.monthly)} / mois`}
        targetDate={formatDate(targetDate)}
        months="5 mois"
        remaining={money(ex.remaining)}
        diagnostic="Confortable"
        reminderDay={1}
      />

      <Card>
        <Text style={styles.how}>Ensuite, chaque mois :</Text>
        <Text style={styles.step}>1. Un rappel arrive le jour choisi, avec le montant conseillé.</Text>
        <Text style={styles.step}>2. Tu mets cette somme de côté avec ton moyen habituel.</Text>
        <Text style={styles.step}>3. Un tap pour confirmer. Même moins que prévu, c'est déjà bien.</Text>
        <Text style={styles.step}>4. Le plan se recalcule tout seul, sans pénalité.</Text>
      </Card>

      {/* Cet écran a TROIS portes d'entrée : le menu, le lien discret sous le
          formulaire de création (11/11) et l'accueil (28/12). Le bouton mène donc
          à trois endroits différents.
          Venu de la création, on revient en arrière — sinon on empile un second
          formulaire par-dessus le premier, et le bouton « Retour » du téléphone
          renvoie à l'exemple au lieu de sortir. Vérifié à l'écran : `navigate`
          ne suffit PAS ici, malgré la doc qui annonce qu'il remonte à une route
          déjà empilée (deux formulaires montés après l'aller-retour).
          Venu du menu, il n'y a aucun formulaire derrière : on y va. */}
      <Button
        label={from === 'welcome' ? "J'ai compris" : 'Créer mon projet'}
        onPress={() => {
          if (from === 'new-goal' && router.canGoBack()) router.back();
          else if (!country) {
            // Depuis l'accueil : le pays d'abord, et plus rien derrière lui.
            if (router.canDismiss()) router.dismissAll();
            router.replace('/onboarding/country');
          } else router.navigate('/onboarding/new-goal');
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.serifBold, fontSize: 28, color: colors.text, lineHeight: 35, marginBottom: 10 },
  body: { fontSize: 16, color: colors.textSecondary, lineHeight: 24 },
  how: { fontSize: 20, fontWeight: '800', color: colors.text, marginBottom: 12 },
  step: { fontSize: 16, color: colors.textSecondary, lineHeight: 24, marginBottom: 8 },
});
