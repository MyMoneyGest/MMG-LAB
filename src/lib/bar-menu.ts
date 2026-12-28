import { createContext } from 'react';

// Vrai quand la barre du bas porte déjà « Menu » : l'en-tête ne le répète pas.
export const BarMenuContext = createContext(false);
