import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { EventRow } from './analytics';
import type { BackupData } from './backup';
import { withoutBalance } from './balance';
import { CurrencyCode, DEFAULT_CURRENCY } from './currency';
import { convertFinancialData } from './currency-conversion';
import { withoutGoal } from './goal-money';
import { latestBalanceSnapshot } from './plan';
import {
  blockWrites,
  chooseCopy,
  safeStorage,
  startOver,
  useStorageHealth,
} from './safe-storage';
import { withSeenTips } from './tips';
import type { TipKey } from './tips';
import {
  AccountLink,
  Budget,
  BalanceSnapshot,
  Contribution,
  ContributionAllocation,
  ContributionType,
  Goal,
  RebalanceReview,
  NudgeRhythm,
  OpenNudge,
  PastNudge,
  ScheduledNudge,
} from './types';

// Le store est la seule source de vérité des données utilisateur, persistée
// en local (AsyncStorage). Supabase ne reçoit que des événements d'usage.

function makeInstallId(): string {
  return `install-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

interface MMGState {
  installId: string;
  /** V2 — Lot A : pays (ISO alpha-2) et devise choisis au premier lancement. */
  country?: string;
  currencyCode: CurrencyCode;
  budget?: Budget;
  /**
   * Mon mois (D7, 26/12/2026) : ce que la personne met de côté chaque mois,
   * saisi une fois. Pas une capacité calculée (ça, c'est le budget) : son
   * montant à elle. Il préremplit « Répartir un versement » et l'ensemble le
   * compare à ce que les projets attendent. Absent tant qu'elle ne l'a pas fixé.
   */
  monthlyAmount?: number;
  balanceSnapshots: BalanceSnapshot[];
  rebalanceReview?: RebalanceReview;
  goals: Goal[];
  lastViewedGoalId?: string;
  notifPermissionAsked: boolean;
  /** Prénom facultatif, saisi à la création d'un projet, pour personnaliser les salutations. */
  userName?: string;
  /** Dernière ouverture de l'app (ISO) : point de départ des petits points. */
  lastAppOpenAt?: string;
  /** Fréquence des petits points entre deux rappels du mois, pour tous les projets. */
  nudgeRhythm: NudgeRhythm;
  /** Petits points actuellement programmés (annulation + tracing). */
  nudgePlan?: ScheduledNudge[];
  /** Dernier mot de saison arrivé (« holidays-2026 ») : jamais deux fois le même. */
  lastSeason?: string;
  /** Dernier petit point arrivé, tant que sa carte est à montrer sur le projet. */
  openNudge?: OpenNudge;
  /** Petits points déjà arrivés, pour la cloche : les plus récents d'abord. */
  pastNudges?: PastNudge[];
  /** Messages déjà vus dans la cloche ou ouverts depuis le téléphone. */
  readNotices?: string[];
  /** La première ouverture de cette version sur ce téléphone : allume les messages d'accueil. */
  welcomedAt?: string;
  /**
   * Mesure d'usage autorisée sur ce téléphone. Vrai par défaut (intérêt légitime),
   * coupé depuis l'écran Confidentialité : l'opposition doit être aussi simple
   * que l'usage, pas une demande par e-mail. À faux, `track` n'envoie rien et ne
   * garde rien.
   */
  measureUsage: boolean;
  /**
   * Événements de mesure dont l'envoi a échoué, rejoués au prochain passage au
   * premier plan. Persistés : une panne de serveur dure parfois des semaines, et
   * sans cette file les événements de cette période n'existent nulle part.
   */
  pendingEvents: EventRow[];
  /**
   * Dernier échec d'envoi. Sert à RENDRE LA PANNE VISIBLE : deux pannes de
   * mesure sont passées inaperçues faute de signal. Affiché dans le menu sur un
   * build de test.
   */
  lastTrackFailure?: { at: string; message: string };
  /**
   * Masque les montants lisibles d'un coup d'œil (anneau, repères chiffrés,
   * liste des projets). Vrai par défaut, et le choix se retient — voir le
   * commentaire sur la valeur initiale.
   */
  hideAmounts: boolean;
  /**
   * La personne a caché ses montants ELLE-MÊME, par l'œil. À la première ouverture ils sont
   * masqués d'office : ce n'est pas un choix, et le rappel du mois garde son montant,
   * sinon presque personne ne saurait combien mettre de côté sans ouvrir l'app.
   */
  hideChosen?: boolean;
  /**
   * Le compte facultatif relié à ce téléphone. Rangé AVEC les projets, et c'est voulu : si
   * le téléphone retrouve des projets plus anciens, il retrouve aussi leur numéro de
   * version, et le serveur refuse qu'ils écrasent les plus récents. Hors sauvegarde.
   */
  account?: AccountLink;
  /** Les rappels posés sur ce téléphone taisent les montants. Suivi par `renewReminders`. */
  remindersMuted?: boolean;
  /**
   * Les étiquettes déjà vues (`tips.ts`) : chacune se montre une fois. Absent
   * chez qui avait l'app avant elles, qui les voit donc une fois aussi. Vide
   * quand la personne a demandé à les revoir. Réglage de ce téléphone, hors
   * sauvegarde.
   */
  seenTips?: TipKey[];

  setLocale: (locale: { country?: string; currencyCode: CurrencyCode }) => void;
  setHideAmounts: (hidden: boolean) => void;
  setRemindersMuted: (muted: boolean) => void;
  setAccount: (account?: AccountLink) => void;
  markTipsSeen: (tips: readonly TipKey[]) => void;
  replayTips: () => void;
  setMeasureUsage: (enabled: boolean) => void;
  convertLocale: (locale: {
    country?: string;
    currencyCode: CurrencyCode;
    rate: number;
  }) => void;
  setBudget: (budget: Budget) => void;
  /** `undefined` retire le montant : la personne ne veut plus d'un mois fixé. */
  setMonthlyAmount: (monthlyAmount?: number) => void;
  addBalanceSnapshot: (snapshot: BalanceSnapshot) => void;
  /** Annule le dernier solde réel ; sans effet s'il ne s'annule plus. */
  removeBalanceSnapshot: (id: string) => void;
  /** Note les échéanciers changés à cause du dernier solde, pour pouvoir les rendre. */
  setBalancePlans: (plans: NonNullable<BalanceSnapshot['plans']>) => void;
  setRebalanceReview: (review?: RebalanceReview) => void;
  addGoal: (goal: Goal) => void;
  /** Monte (-1) ou descend (+1) un projet dans l'ordre choisi par la personne. */
  moveGoal: (id: string, delta: -1 | 1) => void;
  updateGoal: (id: string, patch: Partial<Goal>) => void;
  /** `carry` : la somme du projet supprimé, reprise par un autre dans le même temps. */
  deleteGoal: (id: string, carry?: { goalId: string; contribution: Contribution }) => void;
  logContribution: (
    goalId: string,
    type: ContributionType,
    amount: number,
    allocation?: ContributionAllocation,
    cycleId?: string,
    /** Identifiant partagé par toutes les parts d'un même geste réparti. */
    splitId?: string
  ) => Contribution;
  // Pas d'action pour effacer un versement ici : retirer la ligne sans rouvrir
  // le cycle qu'elle avait soldé mentirait. Passer par `undoContribution` ou
  // `undoGesture` dans `actions.ts`, qui défont tout ce que le geste a changé.
  setLastViewed: (goalId: string) => void;
  setNotifPermissionAsked: () => void;
  setUserName: (userName?: string) => void;
  recordAppOpen: () => void;
  setNudgeRhythm: (rhythm: NudgeRhythm) => void;
  setNudgePlan: (plan: ScheduledNudge[]) => void;
  setOpenNudge: (nudge?: OpenNudge) => void;
  addPastNudges: (nudges: readonly PastNudge[]) => void;
  markNoticesRead: (ids: readonly string[]) => void;
  setWelcomedAt: (welcomedAt: string) => void;
  setLastSeason: (lastSeason: string) => void;
  /**
   * Remplace les données utilisateur par celles d'une sauvegarde.
   *
   * Ne touche PAS à `installId`, au réglage de la mesure ni à sa file : ils
   * décrivent cet appareil-ci, pas l'épargne restaurée. Restaurer ne doit jamais
   * rallumer une mesure que la personne a coupée. Un `installId` réimporté dédoublerait
   * un même appareil dans les statistiques de rétention.
   */
  restoreUserData: (data: BackupData) => void;
  queueEvents: (rows: EventRow[], failure: string) => void;
  clearQueuedEvents: (sentCount: number) => void;
  recordTrackFailure: (message: string) => void;
}

/**
 * Plafond de la file d'attente. Au-delà on jette les PLUS ANCIENS : sur une
 * panne longue, les événements récents disent mieux l'usage actuel, et une file
 * sans borne finirait par peser sur le stockage local d'un téléphone.
 */
const MAX_PENDING_EVENTS = 300;

/** Deux mois de petits points, même au rythme le plus serré. */
const MAX_PAST_NUDGES = 30;
/** Large : un identifiant oublié rallumerait la cloche pour un message déjà vu. */
const MAX_READ_NOTICES = 200;

const STORE_KEY = 'mmg-store-v1';

export const useStore = create<MMGState>()(
  persist(
    (set, get) => ({
      installId: makeInstallId(),
      currencyCode: DEFAULT_CURRENCY,
      goals: [],
      balanceSnapshots: [],
      notifPermissionAsked: false,
      nudgeRhythm: 'weekly',
      measureUsage: true,
      pendingEvents: [],
      // Visibles à la première ouverture (Patrick, 29/12/2026) : arriver sur une app où tout est
      // masqué, c'est ne pas voir ce qu'elle fait. Masquer est un choix, qui se retient ; le
      // guide montre l'œil, et le verrou à l'ouverture protège déjà qui a un compte.
      hideAmounts: false,

      // Les anciens utilisateurs (store persisté sans ces champs) retombent sur
      // EUR par défaut via le merge de zustand/persist — aucune migration requise.
      setLocale: ({ country, currencyCode }) => set({ country, currencyCode }),

      convertLocale: ({ country, currencyCode, rate }) =>
        set((state) => {
          const converted = convertFinancialData(state, rate, currencyCode);
          return {
            country,
            currencyCode,
            ...converted,
          };
        }),

      setBudget: (budget) => set({ budget }),

      setMonthlyAmount: (monthlyAmount) => set({ monthlyAmount }),

      // Qui a déjà touché l'œil sait où il est : son étiquette n'a plus rien à lui
      // apprendre, et surgirait sinon au moment même où il masque ses montants.
      setHideAmounts: (hideAmounts) =>
        set((s) => ({
          hideAmounts,
          hideChosen: hideAmounts,
          seenTips: withSeenTips(s.seenTips, ['amounts']),
        })),
      setRemindersMuted: (remindersMuted) => set({ remindersMuted }),
      setAccount: (account) => set({ account }),

      markTipsSeen: (tips) => set((s) => ({ seenTips: withSeenTips(s.seenTips, tips) })),

      replayTips: () => set({ seenTips: [] }),

      // Couper efface aussi la file : un événement en attente ne doit pas partir
      // après l'opposition, ni ressortir si la mesure est rallumée un jour.
      setMeasureUsage: (measureUsage) =>
        set(
          measureUsage
            ? { measureUsage }
            : { measureUsage, pendingEvents: [], lastTrackFailure: undefined }
        ),

      addBalanceSnapshot: (snapshot) =>
        set((state) => ({
          balanceSnapshots: [...(state.balanceSnapshots ?? []), snapshot],
        })),

      removeBalanceSnapshot: (id) =>
        set((s) => withoutBalance(s.goals, s.balanceSnapshots ?? [], id) ?? {}),

      setBalancePlans: (plans) =>
        set((s) => {
          const latest = latestBalanceSnapshot(s.balanceSnapshots);
          if (!latest) return {};
          const known = latest.plans ?? {};
          return {
            balanceSnapshots: s.balanceSnapshots.map((snapshot) =>
              snapshot.id === latest.id
                ? {
                    ...snapshot,
                    plans: {
                      ...known,
                      // Changé deux fois : c'est le tout premier « avant » qu'on rendra.
                      ...Object.fromEntries(
                        Object.entries(plans).map(([goalId, plan]) => [
                          goalId,
                          { before: known[goalId]?.before ?? plan.before, after: plan.after },
                        ])
                      ),
                    },
                  }
                : snapshot
            ),
          };
        }),

      setRebalanceReview: (rebalanceReview) => set({ rebalanceReview }),

      addGoal: (goal) => set((s) => ({ goals: [...s.goals, goal], lastViewedGoalId: goal.id })),
      // L'ordre des projets est celui de la liste : le ranger, c'est déplacer dans la liste.
      // Il suit donc la sauvegarde et le compte sans rien de plus.
      moveGoal: (id, delta) =>
        set((s) => {
          const from = s.goals.findIndex((goal) => goal.id === id);
          const to = from + delta;
          if (from < 0 || to < 0 || to >= s.goals.length) return s;
          const goals = [...s.goals];
          [goals[from], goals[to]] = [goals[to], goals[from]];
          return { goals };
        }),

      updateGoal: (id, patch) =>
        set((s) => ({
          goals: s.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)),
        })),

      deleteGoal: (id, carry) =>
        set((s) => ({
          ...withoutGoal(s.goals, s.balanceSnapshots ?? [], id, carry),
          lastViewedGoalId: s.lastViewedGoalId === id ? undefined : s.lastViewedGoalId,
        })),

      logContribution: (goalId, type, amount, allocation, cycleId, splitId) => {
        const contribution: Contribution = {
          id: `contrib-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          type,
          amount,
          date: new Date().toISOString(),
          allocation,
          cycleId,
          // Posé seulement quand il existe : un geste sur un seul projet n'en a
          // pas, et son historique reste identique à celui d'avant.
          ...(splitId ? { splitId } : {}),
        };
        set((s) => ({
          goals: s.goals.map((g) =>
            g.id === goalId ? { ...g, contributions: [...g.contributions, contribution] } : g
          ),
        }));
        return contribution;
      },

      setLastViewed: (goalId) => {
        if (get().lastViewedGoalId !== goalId) set({ lastViewedGoalId: goalId });
      },

      setNotifPermissionAsked: () => set({ notifPermissionAsked: true }),

      setUserName: (userName) => set({ userName: userName?.trim() || undefined }),

      recordAppOpen: () => set({ lastAppOpenAt: new Date().toISOString() }),

      setNudgeRhythm: (nudgeRhythm) => set({ nudgeRhythm }),

      setNudgePlan: (nudgePlan) => set({ nudgePlan }),

      setOpenNudge: (openNudge) => set({ openNudge }),

      addPastNudges: (nudges) => {
        const known = get().pastNudges ?? [];
        // Sans texte (posé par une version d'avant la cloche), rien à remontrer.
        const added = nudges
          .filter(({ id, body }) => body && !known.some((nudge) => nudge.id === id))
          .map(({ id, at, step, goalId, body }) => ({ id, at, step, goalId, body }));
        if (!added.length) return;
        set({
          pastNudges: [...added, ...known]
            .sort((a, b) => (a.at < b.at ? 1 : -1))
            .slice(0, MAX_PAST_NUDGES),
        });
      },

      setWelcomedAt: (welcomedAt) => set({ welcomedAt }),

      markNoticesRead: (ids) => {
        const read = get().readNotices ?? [];
        const added = ids.filter((id) => !read.includes(id));
        if (added.length) set({ readNotices: [...read, ...added].slice(-MAX_READ_NOTICES) });
      },

      setLastSeason: (lastSeason) => set({ lastSeason }),

      restoreUserData: (data) =>
        set({
          country: data.country,
          currencyCode: data.currencyCode,
          userName: data.userName,
          budget: data.budget,
          monthlyAmount: data.monthlyAmount,
          goals: data.goals,
          balanceSnapshots: data.balanceSnapshots ?? [],
          rebalanceReview: data.rebalanceReview,
          lastViewedGoalId: data.lastViewedGoalId,
          hideAmounts: data.hideAmounts ?? true,
          hideChosen: data.hideChosen,
          // Une sauvegarde d'avant ce réglage n'en dit rien : on garde celui de ce
          // téléphone, pour ne jamais rallumer des messages que la personne a coupés.
          ...(data.nudgeRhythm ? { nudgeRhythm: data.nudgeRhythm } : null),
          // Le plan des petits points référence des notifications de l'ancien
          // appareil : on repart de zéro, la reprogrammation le reconstruira.
          nudgePlan: undefined,
          openNudge: undefined,
          pastNudges: undefined,
          // Les messages d'accueil déjà lus le restent : ils ne se rallument pas à chaque
          // connexion ou reprise.
          readNotices: (get().readNotices ?? []).filter((id) => id.startsWith('accueil:')),
        }),

      // Mesure coupée pendant un envoi : l'échec arrive après, on ne le garde pas.
      queueEvents: (rows, failure) =>
        set((state) =>
          state.measureUsage
            ? {
                pendingEvents: [...state.pendingEvents, ...rows].slice(-MAX_PENDING_EVENTS),
                lastTrackFailure: { at: new Date().toISOString(), message: failure },
              }
            : state
        ),

      // On retire par le DÉBUT et seulement le nombre envoyé : un événement
      // tracé pendant le rejeu doit rester en file, pas disparaître avec le lot.
      clearQueuedEvents: (sentCount) =>
        set((state) => ({
          pendingEvents: state.pendingEvents.slice(sentCount),
          lastTrackFailure: undefined,
        })),

      recordTrackFailure: (message) =>
        set({ lastTrackFailure: { at: new Date().toISOString(), message } }),
    }),
    {
      name: STORE_KEY,
      storage: createJSONStorage(() => safeStorage),
      // Les données d'une autre version se gardent telles quelles, toujours. Sans cette
      // passerelle, changer un jour `version` repartirait d'un magasin VIDE, et la
      // première écriture effacerait l'épargne notée. Un champ qui change de forme se
      // convertit ici ; un champ ajouté n'a besoin de rien, il prend sa valeur par défaut.
      version: 0,
      migrate: (persisted) => persisted as MMGState,
      onRehydrateStorage: () => (_state, error) => {
        // Relu, mais impossible à reprendre : un message, jamais un écran vide.
        if (error && !useStorageHealth.getState().readProblem) {
          blockWrites();
          useStorageHealth.setState({ readProblem: 'unreadable' });
        }
      },
    }
  )
);

export function newGoalId(): string {
  // Même format que l'ancienne app (cf. export events : goal-<timestamp>).
  return `goal-${Date.now()}`;
}

/** Montants cachés par choix : ils se taisent aussi sur l'écran verrouillé. */
export function amountsMuted({ hideAmounts, hideChosen }: MMGState): boolean {
  return hideAmounts && hideChosen === true;
}

/**
 * Relit les données après un échec. `copy` : reprend celles de la dernière ouverture.
 * `fresh` : repart sans ce qu'on n'a pas su relire.
 */
export async function reopenStore(from?: 'copy' | 'fresh'): Promise<void> {
  if (from === 'copy') chooseCopy();
  if (from === 'fresh') await startOver(STORE_KEY);
  await useStore.persist.rehydrate();
}
