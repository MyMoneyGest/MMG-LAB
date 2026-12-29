import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppHeader } from '@/components/app-header';
import { CountryList } from '@/components/country-list';
import { CountryPickerModal } from '@/components/country-picker-modal';
import { Button, Card, Field, Screen } from '@/components/ui';
import { colors, fonts, radius, type } from '@/constants/theme';
import { changeLocale } from '@/lib/actions';
import { trackOnboardingStep } from '@/lib/analytics';
import { COUNTRIES, CURRENCIES, formatMoney, roundProposal } from '@/lib/currency';
import {
  fetchSuggestedExchangeRate,
  formatExchangeRateInput,
  parseExchangeRateInput,
} from '@/lib/exchange-rate';
import { hapticSettingApplied } from '@/lib/haptics';
import { closeKeyboard } from '@/lib/keyboard';
import { forgetMenuReturns } from '@/lib/menu-return';
import { useStore } from '@/lib/store';
import { suggestedCountryCode } from '@/lib/suggested-country';

export default function CountryScreen() {
  const router = useRouter();
  const { settings } = useLocalSearchParams<{ settings?: string }>();
  const savedCountry = useStore((state) => state.country);
  const currentCurrency = useStore((state) => state.currencyCode);
  const budget = useStore((state) => state.budget);
  const goals = useStore((state) => state.goals);
  const monthlyAmount = useStore((state) => state.monthlyAmount);
  const hasFinancialData = useStore(
    // « Mon mois » compte aussi : seul, il changeait d'unité sans un mot.
    (state) => Boolean(state.budget) || Boolean(state.monthlyAmount) || state.goals.length > 0
  );
  // Deuxième écran du premier lancement, après l'accueil, et encore AVANT
  // `app_open` (lui attend le pays). Sans cette ligne, quelqu'un qui renonce ici
  // n'apparaît dans aucune mesure. Une visite depuis les réglages n'est pas un
  // premier pas : elle ne compte pas.
  useEffect(() => {
    if (settings !== '1') trackOnboardingStep('country');
  }, [settings]);

  const [selectedCode, setSelectedCode] = useState(() => suggestedCountryCode(savedCountry));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [conversionChoice, setConversionChoice] = useState<'convert' | 'keep'>('convert');
  const [rateText, setRateText] = useState('');
  const [rateSource, setRateSource] = useState<string | null>(null);
  const [rateLoading, setRateLoading] = useState(false);
  const [rateError, setRateError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Prénom facultatif, saisi ici (à côté de « Bienvenue ») plutôt qu'à la
  // création d'un projet : c'est une info sur la personne, pas sur le projet.
  const userName = useStore((state) => state.userName);
  const setUserName = useStore((state) => state.setUserName);
  // Défilement vers le bloc de conversion dès qu'il apparaît (mode réglages).
  // Le déclencheur est son onLayout : au moment du tap, le bloc n'est pas
  // encore monté, donc sa position n'est pas connue.
  const settingsScrollRef = useRef<ScrollView | null>(null);
  const scrollToConversion = useRef(false);
  const conversionTop = useRef(0);
  const [knownName] = useState(userName);
  const [nameEditing, setNameEditing] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const nameInputRef = useRef<TextInput | null>(null);
  const commitName = () => {
    setUserName(nameDraft);
    setNameEditing(false);
  };
  // Le champ est déjà monté, seulement mis de côté (voir `nameField`) :
  // `autoFocus` ne joue qu'au montage, on lui donne donc le focus ici.
  useEffect(() => {
    if (nameEditing) nameInputRef.current?.focus();
  }, [nameEditing]);
  const selectedCountry = useMemo(
    () => COUNTRIES.find((country) => country.code === selectedCode) ?? COUNTRIES[0],
    [selectedCode]
  );
  const changingExistingCurrency =
    settings === '1' && hasFinancialData && selectedCountry.currency !== currentCurrency;
  const parsedRate = parseExchangeRateInput(rateText);
  const exampleAmount = budget?.income ?? goals[0]?.targetAmount ?? monthlyAmount ?? 100;
  // « Mon mois » se convertit en montant rond : l'aperçu annonce ce qui sera enregistré.
  const exampleIsMonthly = !budget && goals.length === 0 && Boolean(monthlyAmount);

  useEffect(() => {
    if (!changingExistingCurrency) {
      setRateText('');
      setRateSource(null);
      setRateError(null);
      setRateLoading(false);
      return;
    }

    let active = true;
    setConversionChoice('convert');
    setRateText('');
    setRateSource(null);
    setRateError(null);
    setSaveError(null);
    setRateLoading(true);
    void fetchSuggestedExchangeRate(currentCurrency, selectedCountry.currency)
      .then((suggestion) => {
        if (!active) return;
        setRateText(formatExchangeRateInput(suggestion.rate));
        setRateSource(`${suggestion.source} · ${suggestion.date}`);
      })
      .catch(() => {
        if (!active) return;
        setRateError(
          'Taux automatique indisponible. Vérifie un taux récent, puis saisis-le manuellement.'
        );
      })
      .finally(() => {
        if (active) setRateLoading(false);
      });
    return () => {
      active = false;
    };
  }, [changingExistingCurrency, currentCurrency, selectedCountry.currency]);

  const save = async () => {
    if (saving) return;
    // Le prénom peut être encore en cours de saisie. L'écran défile dans un
    // ScrollView en `keyboardShouldPersistTaps="handled"` : le tap sur le
    // bouton est consommé sans retirer le focus au champ, donc `onBlur` ne se
    // déclenche pas et le brouillon serait perdu en quittant l'écran. C'est
    // exactement ce qui se passait au premier lancement — le prénom saisi
    // n'apparaissait pas, et il fallait le ressaisir depuis le menu.
    if (nameEditing) commitName();
    const conversionRate =
      changingExistingCurrency && conversionChoice === 'convert'
        ? (parsedRate ?? undefined)
        : undefined;
    if (changingExistingCurrency && conversionChoice === 'convert' && !conversionRate) {
      setSaveError('Entre un taux de conversion valide avant de continuer.');
      return;
    }
    setSaving(true);
    try {
      // On ne quitte pas l'écran avec un champ encore actif sous le clavier.
      const keyboardClosed = closeKeyboard();
      await changeLocale(selectedCountry.code, selectedCountry.currency, conversionRate);
      await keyboardClosed;
      // Seulement depuis les réglages : au PREMIER LANCEMENT, choisir son pays
      // n'engage aucune donnée du plan — il n'y a pas encore de plan. Vibrer là
      // serait un retour de navigation, exactement ce que la règle écarte.
      if (settings === '1') hapticSettingApplied();
      forgetMenuReturns();
      if (settings === '1' && router.canGoBack()) router.back();
      // Premier lancement : on va droit à la création du projet, sans écran
      // d'accueil ni de choix de mode intermédiaire — le mode se choisit
      // désormais via le bascule « Épargne libre » sur l'écran de création.
      else router.replace('/onboarding/new-goal');
    } finally {
      setSaving(false);
    }
  };

  // Le champ reste monté du début à la fin, et se met de côté quand on ne s'en
  // sert pas. Il disparaissait auparavant à l'instant même où il perdait le
  // focus, pendant que le clavier se repliait : c'est le geste que montrent les
  // quatre pannes iPhone du 23/12/2026 (panne non reproduite, geste supprimé).
  // Sans correction automatique non plus, comme le prénom du menu : un prénom
  // n'est pas un mot du dictionnaire, et rien ne reste en attente au clavier.
  const nameField = (
    <>
      <TextInput
        ref={nameInputRef}
        selectTextOnFocus
        value={nameDraft}
        onChangeText={setNameDraft}
        onBlur={commitName}
        onSubmitEditing={commitName}
        returnKeyType="done"
        autoCapitalize="words"
        autoCorrect={false}
        placeholder="Ton prénom"
        placeholderTextColor={colors.textSecondary}
        selectionColor={colors.accent}
        maxLength={24}
        accessible={nameEditing}
        importantForAccessibility={nameEditing ? 'auto' : 'no-hide-descendants'}
        pointerEvents={nameEditing ? 'auto' : 'none'}
        style={[styles.nameInput, !nameEditing && styles.nameInputAside]}
      />
      {nameEditing ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={userName ? `Prénom : ${userName}. Modifier` : 'Ajouter ton prénom'}
          hitSlop={8}
          onPress={() => {
            setNameDraft(userName ?? '');
            setNameEditing(true);
          }}
          style={userName ? styles.nameSet : styles.namePill}>
          <Text style={userName ? styles.nameSetValue : styles.nameValue}>
            {userName ?? 'Ton prénom'}
          </Text>
          {userName ? null : <Text style={styles.namePencil}>✎</Text>}
        </Pressable>
      )}
    </>
  );

  const conversionBlock = (
    <View style={styles.conversionCard}>
              <Text style={styles.conversionTitle}>Que faire de tes montants actuels ?</Text>
              <Text style={styles.conversionBody}>
                Le changement de devise ne sera appliqué qu'après ton choix et ta validation.
              </Text>
    
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: conversionChoice === 'convert' }}
                onPress={() => {
                  setConversionChoice('convert');
                  setSaveError(null);
                }}
                style={[
                  styles.conversionOption,
                  conversionChoice === 'convert' && styles.conversionOptionSelected,
                ]}>
                <View
                  style={[styles.radio, conversionChoice === 'convert' && styles.radioSelected]}>
                  {conversionChoice === 'convert' ? <View style={styles.radioDot} /> : null}
                </View>
                <View style={styles.conversionOptionCopy}>
                  <Text style={styles.conversionOptionTitle}>Convertir mes montants</Text>
                  <Text style={styles.conversionOptionBody}>
                    Budget, projets, mensualités, versements et soldes seront recalculés
                    ensemble.
                  </Text>
                </View>
              </Pressable>
    
              {conversionChoice === 'convert' ? (
                <View style={styles.rateBlock}>
                  {rateLoading ? (
                    <Text style={styles.rateLoading}>Recherche du taux indicatif…</Text>
                  ) : null}
                  <Field
                    label={`Taux proposé ou vérifié · 1 ${currentCurrency} =`}
                    value={rateText}
                    onChangeText={(value) => {
                      setRateText(value.replace(/[^\d.,\s]/g, ''));
                      setRateSource('Taux saisi ou ajusté manuellement');
                      setRateError(null);
                      setSaveError(null);
                    }}
                    keyboardType="decimal-pad"
                    placeholder="À renseigner"
                    suffix={selectedCountry.currency}
                    editable={!rateLoading}
                  />
                  {rateSource ? <Text style={styles.rateSource}>{rateSource}</Text> : null}
                  {rateError ? <Text style={styles.rateError}>{rateError}</Text> : null}
                  {parsedRate ? (
                    <View style={styles.previewCard}>
                      <Text style={styles.previewLabel}>Aperçu avant validation</Text>
                      <Text style={styles.previewValue}>
                        {formatMoney(exampleAmount, currentCurrency)} →{' '}
                        {formatMoney(
                          exampleIsMonthly
                            ? roundProposal(
                                exampleAmount * parsedRate,
                                selectedCountry.currency,
                                'up'
                              )
                            : exampleAmount * parsedRate,
                          selectedCountry.currency
                        )}
                      </Text>
                    </View>
                  ) : null}
                  <Text style={styles.rateDisclaimer}>
                    Le taux reste indicatif. Aucun montant personnel n'est envoyé pour le récupérer.
                  </Text>
                </View>
              ) : null}
    
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: conversionChoice === 'keep' }}
                onPress={() => {
                  setConversionChoice('keep');
                  setSaveError(null);
                }}
                style={[
                  styles.conversionOption,
                  conversionChoice === 'keep' && styles.conversionOptionSelected,
                ]}>
                <View style={[styles.radio, conversionChoice === 'keep' && styles.radioSelected]}>
                  {conversionChoice === 'keep' ? <View style={styles.radioDot} /> : null}
                </View>
                <View style={styles.conversionOptionCopy}>
                  <Text style={styles.conversionOptionTitle}>Garder les mêmes valeurs</Text>
                  <Text style={styles.conversionOptionBody}>
                    Seule l'unité change. Tu vérifieras ensuite les montants un par un.
                  </Text>
                </View>
              </Pressable>
            </View>
  );

  // En réglages, choisir un pays l'applique directement — sauf si la devise
  // change alors que des montants existent : il faut alors décider quoi en
  // faire (convertir / garder), ce qui demande une validation explicite.
  const selectInSettings = async (code: string) => {
    const country = COUNTRIES.find((c) => c.code === code) ?? COUNTRIES[0];
    setSelectedCode(code);
    setSaveError(null);
    if (hasFinancialData && country.currency !== currentCurrency) {
      // Ce bloc apparaît sous la liste, hors écran : sans ce défilement, le
      // tap semble sans effet et on repart en arrière sans avoir validé.
      // S'il est déjà à l'écran (changement de pays suivant), son onLayout ne
      // se redéclenche pas : on défile tout de suite, avec la position déjà
      // mesurée. Sinon on attend qu'il soit monté pour connaître la sienne.
      if (changingExistingCurrency) {
        requestAnimationFrame(() =>
          settingsScrollRef.current?.scrollTo({ y: conversionTop.current, animated: true })
        );
      } else {
        scrollToConversion.current = true;
      }
      return;
    }
    setSaving(true);
    try {
      await changeLocale(country.code, country.currency);
      hapticSettingApplied();
      forgetMenuReturns();
      if (router.canGoBack()) router.back();
    } finally {
      setSaving(false);
    }
  };

  if (settings === '1') {
    return (
      <Screen contentContainerStyle={styles.settingsScrollContent} scrollRef={settingsScrollRef}>
        <AppHeader showBack title="Pays et devise" showMark={false} />
        <Card style={styles.settingsCard}>
          <CountryList
            embedded
            selectedCode={selectedCode}
            onSelect={(code) => void selectInSettings(code)}
          />
          {changingExistingCurrency ? (
            <View
              onLayout={(event) => {
                conversionTop.current = event.nativeEvent.layout.y;
                if (!scrollToConversion.current) return;
                scrollToConversion.current = false;
                settingsScrollRef.current?.scrollTo({
                  y: conversionTop.current,
                  animated: true,
                });
              }}>
              {conversionBlock}
            </View>
          ) : null}
          {saveError ? <Text style={styles.warning}>{saveError}</Text> : null}
          {changingExistingCurrency ? (
            <Button
              label="Continuer"
              onPress={() => void save()}
              loading={saving}
              loadingLabel="Mise à jour…"
              style={styles.button}
            />
          ) : null}
        </Card>
      </Screen>
    );
  }

  return (
    <Screen contentContainerStyle={styles.heroScrollContent}>
      <View style={styles.brand}>
        <View style={styles.logo}>
          <Text style={styles.logoLetter}>M</Text>
        </View>
        <Text style={styles.brandName}>MMG</Text>
      </View>

      <Card style={styles.heroCard}>
        <View style={styles.eyebrowRow}>
          <Text style={styles.eyebrow}>Bienvenue</Text>
          {/* Prénom déjà donné (à la création du compte) : on le salue, on ne le redemande pas
              (Patrick, 29/12/2026). Il se change derrière le rond de l'en-tête. */}
          {knownName ? <Text style={styles.nameSetValue}>{knownName}</Text> : nameField}
        </View>
        {/* Sans libellé, la pastille se lisait comme une décoration : un
            développeur attentif est passé devant sans la voir et a cliqué
            « Continuer ». L'invite ne s'affiche que tant que le prénom est vide,
            pour préserver l'intention d'origine — une fois renseigné, il se lit
            comme un mot de la phrase d'accueil, plus comme un champ. */}
        {userName ? null : (
          <Text style={styles.nameInvite}>
            Touche « Ton prénom » pour personnaliser l'app. Facultatif.
          </Text>
        )}
        {/* Ce que fait MMG, dit ici et plus sur la page de connexion (Patrick, 29/12/2026). */}
        <Text style={styles.pitchTitle}>Un projet, un geste par mois.</Text>
        <Text style={styles.pitch}>
          Tu mets l'argent de côté toi-même, là où tu veux. MMG te dit combien, te le rappelle et
          garde le fil.
        </Text>
        <Text style={styles.title}>Où épargnes-tu ?</Text>
        <Text style={styles.body}>
          MMG adapte automatiquement l'application à ta devise locale.
        </Text>

        <View style={styles.heroSpacer} />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Changer le pays, actuellement ${selectedCountry.name}`}
          onPress={() => setPickerOpen(true)}
          style={({ pressed }) => [styles.selectionSummary, pressed && styles.selectionPressed]}>
          <Text style={styles.selectionValue}>
            {selectedCountry.flag} {selectedCountry.name} · {CURRENCIES[selectedCountry.currency].symbol}
          </Text>
          <Text style={styles.changeChevron}>⌄</Text>
        </Pressable>

        <CountryPickerModal
          visible={pickerOpen}
          selectedCode={selectedCode}
          onClose={() => setPickerOpen(false)}
          onConfirm={(code) => {
            setSelectedCode(code);
            setSaveError(null);
            setPickerOpen(false);
          }}
        />

        {changingExistingCurrency ? conversionBlock : null}

        {saveError ? <Text style={styles.warning}>{saveError}</Text> : null}

        <Button
          label="Continuer"
          onPress={() => void save()}
          loading={saving}
          loadingLabel="Mise à jour…"
          style={styles.button}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pitchTitle: { fontFamily: fonts.serifBold, color: colors.text, fontSize: 24, lineHeight: 31, marginTop: 4 },
  pitch: { ...type.body, color: colors.textSecondary, marginTop: 6, marginBottom: 18 },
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
    borderRadius: 12,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoLetter: { color: '#FFFFFF', fontSize: 21, fontWeight: '800' },
  brandName: { color: colors.text, fontSize: 19, fontWeight: '800' },
  // Alignement sur la ligne de base : l'eyebrow (12 px capitales) et le
  // prénom (serif italique, plus grand) doivent poser sur la même ligne, pas
  // être centrés l'un par rapport à l'autre. Les variantes encadrées (pill
  // vide, champ en édition) repassent en centrage via alignSelf.
  eyebrowRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 6 },
  nameInvite: { color: colors.textSecondary, fontSize: 13, lineHeight: 18, marginBottom: 10 },
  eyebrow: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  namePill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    paddingVertical: 3,
    paddingHorizontal: 9,
    backgroundColor: colors.field,
  },
  nameValue: { fontFamily: fonts.serifItalic, fontSize: 14, color: colors.text },
  namePencil: { fontSize: 11, color: colors.textSecondary },
  // Une fois renseigné, le prénom se lit comme un mot de la phrase d'accueil
  // et non comme un champ : plus de cadre ni de crayon, il reste modifiable
  // au tap (l'affordance revient dès qu'on l'efface).
  // Pas de padding vertical : il décalerait la ligne de base du prénom par
  // rapport à l'eyebrow. La zone tactile est élargie par hitSlop.
  nameSet: {},
  nameSetValue: { fontFamily: fonts.serifItalic, fontSize: 15, color: colors.text },
  nameInput: {
    alignSelf: 'center',
    flex: 1,
    fontFamily: fonts.serifItalic,
    fontSize: 14,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: 20,
    paddingVertical: 3,
    paddingHorizontal: 10,
    backgroundColor: colors.card,
  },
  // Hors de la mise en page et invisible, mais toujours là : ni `display: none`
  // ni retrait, qui déferaient le champ sous le clavier.
  nameInputAside: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  title: { fontFamily: fonts.serifBold, color: colors.text, fontSize: 30, lineHeight: 36 },
  body: { fontFamily: fonts.sansRegular, color: colors.textSecondary, fontSize: 15, lineHeight: 22, marginTop: 10 },
  // Écran d'accueil (hors réglages) : le pill et le bouton restent ancrés en
  // bas d'un grand espace respirant, comme dans la maquette. En réglages, la
  // carte garde sa hauteur naturelle, plus compacte.
  heroScrollContent: { flexGrow: 1 },
  heroCard: { flex: 1 },
  heroSpacer: { flex: 1, minHeight: 40 },
  // Réglages : la liste occupe l'écran, pas de zone vide à combler.
  settingsScrollContent: { flexGrow: 1 },
  settingsCard: { flex: 1 },
  radio: {
    width: 21,
    height: 21,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: colors.accent },
  radioDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.accent },
  selectionSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.card,
    borderRadius: radius.field,
    paddingVertical: 16,
    paddingHorizontal: 16,
    marginTop: 20,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  selectionPressed: { opacity: 0.8 },
  selectionValue: { flex: 1, fontFamily: fonts.sansSemiBold, color: colors.text, fontSize: 15 },
  changeChevron: { fontFamily: fonts.sansBold, color: colors.textSecondary, fontSize: 18 },
  conversionCard: {
    marginTop: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.field,
    padding: 13,
    gap: 10,
  },
  conversionTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  conversionBody: { color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
  conversionOption: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.field,
    padding: 11,
  },
  conversionOptionSelected: { borderColor: colors.accent, backgroundColor: colors.cardSoft },
  conversionOptionCopy: { flex: 1 },
  conversionOptionTitle: { color: colors.text, fontSize: 14, fontWeight: '800' },
  conversionOptionBody: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  rateBlock: { gap: 8, paddingHorizontal: 2 },
  rateLoading: { color: colors.textSecondary, fontSize: 13, fontWeight: '700' },
  rateSource: { color: colors.textSecondary, fontSize: 11, lineHeight: 16 },
  rateError: { color: colors.accent, fontSize: 12, lineHeight: 17, fontWeight: '700' },
  previewCard: { backgroundColor: colors.cardSoft, borderRadius: radius.field, padding: 11 },
  previewLabel: { color: colors.textSecondary, fontSize: 11, fontWeight: '700' },
  previewValue: { color: colors.text, fontSize: 14, fontWeight: '800', marginTop: 3 },
  rateDisclaimer: { color: colors.textSecondary, fontSize: 11, lineHeight: 16 },
  warning: {
    color: colors.accent,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '700',
    marginTop: 12,
  },
  button: { marginTop: 18 },
});
