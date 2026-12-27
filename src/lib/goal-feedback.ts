// Le message en haut de la fiche après une création ou un changement de nom. Il
// ne promet un rappel que si le téléphone peut en envoyer : sans permission, la
// fiche affichait à la fois « Le premier rappel a été programmé » et « Rappels
// impossibles » (constaté le 28/12/2026).

export interface GoalFeedback {
  title: string;
  detail: string;
}

/** `startsOn` : la date de démarrage, déjà écrite, d'un projet qui commence plus tard. */
export function createdMessage(remindersOn: boolean, startsOn?: string): GoalFeedback {
  const title = 'Ton projet est prêt';
  if (startsOn) {
    return {
      title,
      detail: remindersOn
        ? `Il démarrera le ${startsOn}. Aucun rappel ne partira avant.`
        : `Il démarrera le ${startsOn}.`,
    };
  }
  return {
    title,
    detail: remindersOn
      ? 'Le premier rappel a été programmé.'
      : 'Tu peux déjà noter ce que tu mets de côté.',
  };
}

export function renamedMessage(remindersOn: boolean): GoalFeedback {
  return {
    title: 'Nom modifié',
    detail: remindersOn
      ? 'Tes prochains rappels porteront ce nom.'
      : "Il apparaît maintenant partout dans l'app.",
  };
}
