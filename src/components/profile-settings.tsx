import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, type } from '@/constants/theme';
import { COUNTRIES, CURRENCIES } from '@/lib/currency';
import { useStore } from '@/lib/store';
import { NameModal } from './name-modal';
import { Card, Eyebrow } from './ui';

// « Moi » (Patrick, 29/12/2026) : le prénom, le pays et la devise se règlent derrière le rond
// de l'en-tête, avec le compte, et plus dans le menu. Le rond, c'est la personne ; le menu,
// c'est l'app.
export function ProfileSettings() {
  const router = useRouter();
  const userName = useStore((s) => s.userName);
  const setUserName = useStore((s) => s.setUserName);
  const country = useStore((s) => s.country);
  const currencyCode = useStore((s) => s.currencyCode);
  const [nameOpen, setNameOpen] = useState(false);
  const countryName = COUNTRIES.find((item) => item.code === country)?.name ?? country;

  const row = (label: string, value: string, onPress: () => void, last = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} : ${value}. Modifier`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, last && styles.rowLast, pressed && styles.pressed]}>
      <Text style={styles.label}>{label}</Text>
      <Text numberOfLines={1} style={styles.value}>
        {value}
      </Text>
      <Text style={styles.arrow}>›</Text>
    </Pressable>
  );

  return (
    <Card>
      <Eyebrow>Moi</Eyebrow>
      <View>
        {row('Mon prénom', userName ?? 'Non renseigné', () => setNameOpen(true))}
        {row(
          'Pays et devise',
          [countryName, CURRENCIES[currencyCode]?.symbol ?? currencyCode].filter(Boolean).join(' · '),
          () => router.push({ pathname: '/onboarding/country', params: { settings: '1' } }),
          true
        )}
      </View>
      <NameModal
        visible={nameOpen}
        currentName={userName}
        onConfirm={(name) => {
          setUserName(name);
          setNameOpen(false);
        }}
        onClose={() => setNameOpen(false)}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowLast: { borderBottomWidth: 0, paddingBottom: 4 },
  label: { ...type.bodyStrong, color: colors.text },
  value: { ...type.body, color: colors.textSecondary, flex: 1, textAlign: 'right' },
  arrow: { ...type.body, color: colors.textSecondary },
  pressed: { opacity: 0.6 },
});
