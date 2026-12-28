import { getLocales } from 'expo-localization';

import { COUNTRIES } from './currency';

/** Le pays enregistré, sinon celui du téléphone s'il est dans la liste, sinon la France. */
export function suggestedCountryCode(savedCountry?: string): string {
  if (savedCountry && COUNTRIES.some((country) => country.code === savedCountry)) {
    return savedCountry;
  }
  const region = getLocales()[0]?.regionCode?.toUpperCase();
  return COUNTRIES.some((country) => country.code === region) ? region! : 'FR';
}
