export type GoalCategory =
  | 'emergency'
  | 'car'
  | 'moving'
  | 'travel'
  | 'housing'
  | 'wedding'
  | 'birthday'
  | 'school'
  | 'other';

/**
 * Longueur maximale du nom d'un projet. L'en-tête de la fiche projet réduit
 * déjà la police pour faire tenir les longs noms (`fitFontSize`), mais sans
 * borne il finit par devenir illisible. La création et « Ajuster » partagent
 * cette limite : un nom accepté d'un côté doit l'être de l'autre.
 */
export const MAX_GOAL_NAME_LENGTH = 32;

export type SavingsRhythm = 'stable' | 'progressive' | 'regressive';

export type SavingsMode = 'guided' | 'free';

export type ContributionType = 'deposit' | 'withdrawal';

export type ContributionAllocation = 'cycle' | 'surplus';

/**
 * Les deux champs qui font le régime d'un plan : la date cible, et le montant
 * fixé quand c'est lui qui borne (absent = classique, c'est la date qui borne).
 */
export interface PlanFields {
  targetDate: string;
  plannedMonthly?: number;
}

export interface ReminderCycle {
  /** Identifiant stable : date d'ancre ISO de création du cycle. */
  id: string;
  /** Échéance mensuelle de ce cycle, à 9 h. */
  anchorAt: string;
  /** Report ponctuel éventuel de ce cycle. */
  postponedTo?: string;
  /** Un cycle soldé ne doit plus produire aucune notification. */
  settledAt?: string;
  settledByContributionId?: string;
  /** Identifiants natifs, renouvelés à chaque reprogrammation. */
  anchorNotificationId?: string;
  postponedNotificationId?: string;
  /** Message facultatif et non interactif placé à mi-chemin du cycle. */
  midCycleNotificationId?: string;
}

export interface Contribution {
  id: string;
  type: ContributionType;
  amount: number;
  /** ISO datetime du geste */
  date: string;
  /** Rattachement explicite : un versement solde un cycle ou reste un surplus. */
  allocation?: ContributionAllocation;
  cycleId?: string;
  /**
   * Identifiant du geste quand une somme a été répartie entre plusieurs projets
   * (versement réparti, imprévu) : toutes les parts du même geste le portent.
   * Absent pour un geste sur un seul projet, et sur tout l'historique d'avant.
   * Il sert à l'historique (une ligne par geste, le détail des parts au toucher),
   * à l'annulation (toutes les parts d'un coup, jamais une seule) et à la mesure
   * (un geste compte une fois, pas une fois par projet). Facultatif : une
   * sauvegarde qui le porte reste lisible par un build qui l'ignore.
   */
  splitId?: string;
  /**
   * Posé quand un imprévu a changé le régime du projet (« Garder la date » sur
   * un montant fixé, « Garder la mensualité » ou un autre montant sur un
   * classique) : le plan d'avant et le plan posé. L'annulation rend l'avant, à
   * condition que l'après soit encore le plan du projet : un réglage fait
   * depuis garde le dernier mot. Facultatif, comme `splitId`.
   */
  planChange?: { before: PlanFields; after: PlanFields };
  /**
   * Le nom du projet supprimé dont vient cette somme (27/12/2026). Ce n'est pas
   * un versement : l'argent était déjà de côté, il a changé de projet. Il compte
   * dans le solde, jamais dans ce qui a été ajouté ce mois-ci, ni dans le
   * montant d'un rappel, ni comme un versement récent. Facultatif, comme
   * `splitId`.
   */
  carriedFrom?: string;
  /**
   * La petite note d'un imprévu, en texte libre (28/12/2026). Toutes les parts
   * d'un même geste la portent. Elle reste sur le téléphone et dans la
   * sauvegarde : jamais dans la mesure, les notifications ou une note de panne.
   * Facultatif, comme `splitId`.
   */
  note?: string;
}

export interface BalanceSnapshot {
  id: string;
  /**
   * La somme de `allocations`. Depuis le 28/12/2026, un solde réel se met à jour projet
   * par projet ; avant, c'était un total déclaré pour tous, partagé entre eux. La
   * suppression d'un projet en retire sa part (`snapshotsWithoutGoal`).
   */
  amount: number;
  date: string;
  /** Le montant de chaque projet concerné ; un projet absent n'a pas bougé. */
  allocations: Record<string, number>;
  /**
   * Part du solde dépassant les cibles de tous les projets. Toujours 0 depuis le
   * 28/12/2026 : l'argent en plus reste compté sur les projets.
   */
  unallocatedAmount: number;
  /**
   * Les échéanciers changés à cause de ce solde (« Appliquer ») : le plan d'avant et
   * le plan posé, pour que l'annulation du solde rende l'avant.
   */
  plans?: Record<string, { before: PlanFields; after: PlanFields }>;
}

export type RebalanceReason = 'budget' | 'balance';

export interface RebalanceReview {
  reason: RebalanceReason;
  deferredAt: string;
  nextReviewAt: string;
}

export interface Goal {
  id: string;
  name: string;
  category: GoalCategory;
  targetAmount: number;
  /** Somme déjà de côté au moment de la création du plan */
  alreadyAvailable: number;
  /** Le dernier solde réel confirmé pour ce projet. */
  confirmedBalance?: number;
  balanceConfirmedAt?: string;
  /** ISO date de la cible */
  targetDate: string;
  /** Jour du mois du rappel (1..28) */
  reminderDay: number;
  /**
   * Heure du rappel (0..23). Absente sur les projets créés avant le réglage :
   * ils restent à `REMINDER_HOUR`, qui était leur comportement.
   *
   * ⚠️ Ce champ ne suffit PAS à déplacer un rappel. L'heure est gravée dans
   * l'`anchorAt` de chaque cycle au moment où il est créé : la changer impose
   * de reconstruire les ancres à venir, pas seulement d'écrire ici.
   */
  reminderHour?: number;
  /** Rythme d'épargne. Absent sur les anciens projets, qui restent stables. */
  rhythm?: SavingsRhythm;
  /**
   * Montant mensuel FIXÉ par la personne, au lieu d'être déduit de la date
   * cible. Présent = c'est le montant qui est l'engagement, pas la date : un
   * mois creux allonge le plan, il n'augmente jamais l'effort du mois suivant.
   *
   * Le dernier versement est le reste, forcément plus petit. Et `rhythm` est
   * ignoré dans ce régime : « je mets 200 € par mois » ne veut rien dire
   * d'autre que 200 € chaque mois.
   */
  plannedMonthly?: number;
  /** Mode libre sans montant conseillé. Absent sur les anciens projets, qui restent guidés. */
  savingsMode?: SavingsMode;
  /**
   * Date locale à partir de laquelle le plan et ses rappels deviennent actifs.
   * Absente sur les anciens projets et les démarrages immédiats.
   */
  startDate?: string;
  /**
   * Repère facultatif indiquant où l'épargne du projet est conservée.
   * Cette valeur libre reste locale et n'est jamais envoyée aux analytics.
   */
  savingsLocation?: string;
  /**
   * Petits points entre deux rappels, pour CE projet. **Actifs par défaut depuis
   * la 2.3.0** ; leur rythme se choisit pour toute l'app (`nudgeRhythm`). Ne jamais
   * lire ce champ directement, passer par `nudgeEnabled()`, qui seul connaît le
   * sens de son absence.
   *
   * Trois états, et c'est voulu : `true` = allumé à la main, `false` = ÉTEINT à
   * la main, `undefined` = jamais touché, donc allumé. Un refus explicite se
   * distingue ainsi d'une absence de choix, et bascule le défaut sans écraser la
   * décision de personne.
   */
  midCycleNudgeEnabled?: boolean;
  /** ISO datetime de la prochaine action attendue (rappel à 9h) */
  nextReminderAt: string;
  /** Identifiant de la notification locale programmée */
  notificationId?: string;
  /** Cycles mensuels et reports ponctuels (source de vérité des rappels). */
  reminderCycles?: ReminderCycle[];
  /** Anciens champs conservés uniquement pour migrer les projets locaux existants. */
  followingReminderAt?: string;
  followingNotificationId?: string;
  canIgnoreCurrentReminder?: boolean;
  skippedRegularReminderAt?: string;
  createdAt: string;
  contributions: Contribution[];
}

export interface Budget {
  income: number;
  fixedCharges: number;
  variableExpenses: number;
}

/** À quelle fréquence la personne veut un petit point entre deux rappels du mois. */
export type NudgeRhythm = 'weekly' | 'three_days' | 'monthly_only';

/** La petite chose proposée par un message, et par la carte qui l'attend dans l'app. */
export type NudgeStep =
  | 'first_amount'
  | 'small_amount'
  | 'where'
  | 'budget'
  | 'progress'
  | SeasonStep;

/** Un mot aux grandes dates, connues d'avance : le téléphone le programme seul. */
export type SeasonStep = 'holidays' | 'new_year' | 'back_to_school';

export type NudgeTrigger = 'first_weeks' | 'three_days' | 'weekly' | 'season';

/** Dernier message arrivé : la fiche du projet propose la même chose en haut. */
export interface OpenNudge {
  goalId: string;
  step: NudgeStep;
  /** ISO datetime à laquelle l'app l'a relevé : la carte ne reste qu'un jour. */
  at: string;
}

/**
 * Un message programmé (planificateur global). Persisté pour pouvoir l'annuler
 * à la prochaine reprogrammation et tracer (une seule fois) ceux dont l'heure
 * est passée.
 */
export interface ScheduledNudge {
  id: string;
  /** ISO datetime de déclenchement. */
  at: string;
  /** Les deux derniers ne viennent plus que d'un plan posé par une version ≤ 2.3.0. */
  trigger: NudgeTrigger | 'mid_cycle' | 'inactivity';
  /** Absente sur un plan posé par une version ≤ 2.3.0. */
  step?: NudgeStep;
  goalId: string;
  /** Texte envoyé, que la cloche remontre tel quel. Absent avant le 28/12/2026. */
  body?: string;
}

/** Un petit point déjà arrivé, gardé pour la cloche. Ne quitte pas le téléphone. */
export type PastNudge = Pick<ScheduledNudge, 'id' | 'at' | 'step' | 'goalId' | 'body'>;

export const CATEGORY_LABELS: Record<GoalCategory, string> = {
  emergency: "Fonds d'urgence",
  car: 'Voiture',
  moving: 'Déménagement',
  travel: 'Vacances',
  housing: 'Immobilier',
  wedding: 'Mariage',
  birthday: 'Anniversaire',
  school: 'Rentrée des enfants',
  other: 'Autre projet',
};

/** Pastille illustrative du projet, à côté de son objectif mensuel. */
export const CATEGORY_EMOJI: Record<GoalCategory, string> = {
  emergency: '🛟',
  car: '🚗',
  moving: '🏠',
  travel: '✈️',
  housing: '🏡',
  wedding: '💍',
  birthday: '🎂',
  school: '🎒',
  other: '🎯',
};

export const CATEGORY_DESCRIPTIONS: Record<GoalCategory, string> = {
  emergency: 'Construire une réserve de sécurité avant les grands projets.',
  car: 'Financer la voiture sans passer par le crédit.',
  moving: 'Préparer le déménagement sereinement.',
  travel: 'Préparer le départ sans toucher au reste.',
  housing: 'Avancer vers ton projet immobilier, à ton rythme.',
  wedding: "Préparer le grand jour, un mois après l'autre.",
  birthday: 'Préparer la fête sans tout payer le même mois.',
  school: 'Répartir les achats de la rentrée sur plusieurs mois.',
  other: 'Avancer vers ton objectif, à ton rythme.',
};

/** Ce que le téléphone sait de la sauvegarde rangée dans le compte. */
export interface AccountLink {
  userId: string;
  email: string;
  /** La version du compte d'où partent ces données ; `null` : pas encore comparées. */
  revision: number | null;
  /** Empreinte des données déjà dans le compte : identique, il n'y a rien à envoyer. */
  saved?: string;
  /** Empreintes parties sans réponse reçue : le serveur les a peut-être enregistrées. */
  sending?: string[];
  savedAt?: string;
}
