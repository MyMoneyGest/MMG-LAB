// Deux apps côte à côte sur le même téléphone (Patrick, 29/12/2026) : « MMG », la vraie,
// et « MMG essai », celle qu'on remplace à chaque build de test. La variante se choisit
// par APP_VARIANT, posé par le profil « essai » de eas.json. Sans lui, rien ne change :
// app.json reste la référence des builds des boutiques.
const essai = process.env.APP_VARIANT === 'essai';

export default ({ config }) =>
  essai
    ? {
        ...config,
        name: 'MMG essai',
        // Son propre schéma de lien : « mmg:// » ouvrirait l'autre app.
        scheme: 'mmgessai',
        android: { ...config.android, package: 'com.mymoneygest.mmglab.essai' },
      }
    : config;
