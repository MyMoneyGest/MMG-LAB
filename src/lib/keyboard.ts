import { Keyboard } from 'react-native';

/**
 * Range le clavier et attend qu'il soit vraiment parti.
 *
 * À utiliser avant de QUITTER un écran qui porte un champ. Les quatre pannes
 * iPhone du 23/12/2026 montrent toutes le même instant : un champ de saisie
 * retiré de l'écran pendant que le clavier travaillait encore dessus. Changer
 * d'écran sans attendre reproduit exactement cette situation.
 *
 * Ne rejette jamais, et n'attend jamais plus de `timeoutMs` : un clavier qui ne
 * répond pas ne doit pas retenir la personne sur l'écran.
 */
export function closeKeyboard(timeoutMs = 500): Promise<void> {
  // Clavier physique ou champ déjà quitté : rien à attendre, mais on retire
  // quand même le focus.
  if (!Keyboard.isVisible()) {
    Keyboard.dismiss();
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      subscription.remove();
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    const subscription = Keyboard.addListener('keyboardDidHide', done);
    Keyboard.dismiss();
  });
}
