// Le schéma des liens qui ouvrent l'app. « MMG essai » a le sien (voir app.config.js) :
// installée à côté de la vraie, elle ne doit ni lui prendre ses liens ni lui en envoyer.
export const APP_SCHEME = process.env.EXPO_PUBLIC_MMG_SCHEME || 'mmg';
