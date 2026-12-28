// Outils de test réservés au développement et aux builds de test explicites,
// JAMAIS présents en distribution : l'aperçu d'un petit point (« Voir un
// aperçu ») et l'état de la mesure au pied du menu.
//
// Le rappel de test (appui long sur le M) a été retiré le 28/12/2026 à la demande
// de Patrick : un geste caché sur le bouton du menu, dont les actions Fait,
// Modifier et Reporter changeaient le vrai plan.
//
// Activé par `__DEV__` (dev local) ou par la variable d'environnement
// EXPO_PUBLIC_MMG_TEST_TOOLS=1, positionnée uniquement par le profil de build
// « preview-test » (cf. eas.json). Les profils `preview` et `production` de
// distribution ne la définissent pas → ces outils y sont absents.
export const TEST_TOOLS_ENABLED =
  __DEV__ || process.env.EXPO_PUBLIC_MMG_TEST_TOOLS === '1';
