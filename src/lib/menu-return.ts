// Revenir au menu (Patrick, 28/12/2026) : « peut-être que je suis rentré dans le menu, mais
// je voulais rentrer dans autre chose, je fais retour, et je veux tout de suite retrouver le
// menu ». Le menu se ferme avant d'ouvrir une page ; il retient ici qu'il l'a ouverte, et se
// rouvre au retour.
//
// Seulement quand rien n'a changé. Après un enregistrement, la personne a fini : elle doit
// voir le résultat à l'écran, pas un menu par-dessus.
//
// En mémoire seulement : au lancement suivant, aucun menu n'attend.

const waiting = new Set<string>();

/** Ce menu vient d'ouvrir une page : il se rouvrira si on en revient. */
export function awaitMenuReturn(menuId: string): void {
  waiting.add(menuId);
}

/** Quelque chose a été enregistré : aucun menu ne se rouvre. */
export function forgetMenuReturns(): void {
  waiting.clear();
}

/** L'écran de ce menu est de nouveau là : se rouvre-t-il ? Une seule fois par page ouverte. */
export function takeMenuReturn(menuId: string): boolean {
  return waiting.delete(menuId);
}

/** La flèche, le glissement et le bouton « Retour » du téléphone. */
const BACK_ACTIONS = ['GO_BACK', 'POP'];

/**
 * Une page se ferme. Un vrai retour ne change rien ici ; tout le reste (projet créé, plan
 * ajusté, projet supprimé, « Voir tous mes projets ») mène quelque part, et oublie le menu.
 */
export function pageRemoved(actionType: string): void {
  if (!BACK_ACTIONS.includes(actionType)) forgetMenuReturns();
}
