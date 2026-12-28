import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { BUILD_CHANNEL, IS_TEST_BUILD } from './build-info';
import { useStore } from './store';
import { supabase } from './supabase';

// Nomenclature reprise de l'ancienne table events et étendue à la boucle réelle :
// ouverture, projet, contribution, rappels, confirmation de solde et décision
// de réajustement. AUCUNE donnée liée au montant n'est transmise (ni exact, ni
// tranche) : seul le fait qu'un versement a eu lieu compte pour la rétention.

export type EventType =
  | 'app_open'
  | 'goal_created'
  | 'contribution_logged'
  | 'balance_confirmed'
  | 'rebalance_decided'
  | 'reminder_opened'
  | 'reminder_postponed'
  // Petit point affiché (déclencheur en metadata). JAMAIS un signal de
  // rétention/engagement : à exclure des mesures d'activité (cf. retention-queries.sql).
  | 'nudge_shown'
  // Étape du parcours de création atteinte. Même statut que `nudge_shown` : c'est
  // de l'EXPOSITION, jamais de l'engagement, et ça doit être exclu de toute mesure
  // d'activité — sinon ouvrir un écran compterait comme revenir dans l'app.
  | 'onboarding_step'
  // L'app s'est fermée sur une erreur à l'ouverture PRÉCÉDENTE. Un diagnostic,
  // jamais de l'activité. Ne part que par `sendAppError`.
  | 'app_error'
  | 'goal_deleted';

/**
 * Ligne prête à insérer. Mise en file quand l'envoi échoue, donc elle doit
 * rester sérialisable en JSON — pas de Date, pas de fonction.
 */
export interface EventRow {
  install_id: string;
  event_type: EventType;
  goal_id: string | null;
  metadata: Record<string, unknown> | null;
  platform: string;
  app_version: string | null;
}

function buildRow(
  eventType: EventType,
  params?: { goalId?: string; metadata?: Record<string, unknown> }
): EventRow {
  return {
    install_id: useStore.getState().installId,
    event_type: eventType,
    goal_id: params?.goalId ?? null,
    // `occurred_at` est l'heure RÉELLE de l'événement, côté appareil. La colonne
    // `created_at` de la table vaut `now()` à la réception : pour un événement
    // rejoué après une panne de plusieurs jours, elle daterait du rejeu et
    // fausserait toute lecture de rétention. On ne l'envoie pas explicitement —
    // l'insertion actuelle est la seule forme éprouvée (201), et on ne sait pas
    // si `anon` a le droit d'écrire cette colonne. En analyse, préférer
    // `metadata->>'occurred_at'` quand il est présent.
    // `build` : canal de distribution, pour savoir d'où vient la ligne sans
    // tenir un inventaire d'install_id à la main. `test_build` n'est posé QUE
    // s'il est vrai : sa présence suffit à écarter la ligne, et les lignes
    // d'avant la 2.3.0 ne l'ont pas (cf. retention-queries.sql).
    metadata: {
      ...params?.metadata,
      occurred_at: new Date().toISOString(),
      build: BUILD_CHANNEL,
      ...(IS_TEST_BUILD ? { test_build: true } : null),
    },
    platform: Platform.OS,
    app_version: Constants.expoConfig?.version ?? null,
  };
}

/** Envoie un lot. Retourne le message d'erreur, ou null si tout est passé. */
async function send(rows: EventRow[]): Promise<string | null> {
  if (!supabase) return 'Supabase non configuré';
  try {
    const { error } = await supabase.from('events').insert(rows);
    return error ? error.message : null;
  } catch (cause) {
    // Hôte injoignable (projet en pause, avion, DNS) : `insert` rejette au lieu
    // de renvoyer une erreur applicative.
    return cause instanceof Error ? cause.message : 'Envoi impossible';
  }
}

/**
 * Trace un événement. Jamais bloquant : un échec de mesure ne doit pas gêner
 * l'utilisateur. Mais il n'est plus silencieux non plus — l'événement part en
 * file d'attente locale et la panne est consignée dans le store.
 *
 * Deux pannes de mesure (août et septembre 2026) sont passées inaperçues
 * plusieurs semaines parce que l'échec n'était tracé que sous `__DEV__`, donc
 * jamais en production. Les événements émis pendant ces périodes n'existent
 * nulle part : ils n'étaient ni réessayés, ni conservés.
 *
 * Seul point de sortie de la mesure, avec `flushPendingEvents` et `sendAppError` :
 * c'est donc ici que l'opposition s'applique. Coupée, rien n'est construit, envoyé ni gardé.
 */
export function track(
  eventType: EventType,
  params?: { goalId?: string; metadata?: Record<string, unknown> }
): void {
  if (!useStore.getState().measureUsage) return;
  const row = buildRow(eventType, params);
  void send([row]).then((error) => {
    if (!error) return;
    useStore.getState().queueEvents([row], error);
  });
}

/**
 * Transmet la note d'une panne (`crash-report.ts`). Vrai si elle est partie.
 * Seule, et sans passer par la file en cas d'échec : c'est la note elle-même qui
 * attend, sur le téléphone.
 */
export async function sendAppError(metadata: Record<string, unknown>): Promise<boolean> {
  if (!useStore.getState().measureUsage) return false;
  return (await send([buildRow('app_error', { metadata })])) === null;
}

/**
 * Étapes du parcours de création, dans l'ordre où on les franchit.
 *
 * `budget` est à part : c'est un DÉTOUR depuis le formulaire, pas une étape
 * obligatoire. Le distinguer permet de voir si ce détour ramène les gens ou les
 * perd — on ne peut pas le savoir si on le compte comme les autres.
 */
export type OnboardingStep = 'welcome' | 'country' | 'goal_form' | 'budget' | 'goal_plan';

/**
 * Une étape franchie, une fois par session.
 *
 * Pourquoi ce chantier existe : entre `app_open` et `goal_created` il n'y avait
 * RIEN. Le relevé du 19/12 montre 62 personnes entrées et 23 projets créés —
 * trente-neuf parties en chemin, sans qu'aucune donnée ne dise où. Un abandon au
 * choix du pays, un au budget et un devant le formulaire produisaient exactement
 * la même absence, et on ne peut pas choisir un remède sans connaître l'endroit.
 *
 * Et il y avait un angle mort au tout début : `app_open` n'est tracé qu'une fois
 * le pays choisi (pour ne pas classer la ligne en « pays inconnu »). Quelqu'un qui
 * renonce sur le premier écran n'existait donc dans AUCUNE mesure. Les étapes
 * `welcome` (l'accueil, depuis le 28/12/2026) et `country` sont les seules choses
 * qui le rendent visible : attendre d'avoir son pays pour le compter revenait à
 * ne compter que ceux qui sont restés.
 *
 * Dédupliqué pour la session en cours, pas pour l'installation : revenir à
 * l'étape 1 puis repartir ne doit pas gonfler le compte, mais rouvrir l'app le
 * lendemain et retenter est une information réelle. Le dénominateur d'un
 * entonnoir se lit donc en `count(distinct install_id)`, jamais en `count(*)`.
 */
const stepsSeenThisSession = new Set<OnboardingStep>();

export function trackOnboardingStep(step: OnboardingStep): void {
  if (stepsSeenThisSession.has(step)) return;
  stepsSeenThisSession.add(step);
  track('onboarding_step', { metadata: { step } });
}

/**
 * Rejoue les événements mis en file. Appelé à chaque passage au premier plan :
 * c'est le moment où le réseau est le plus souvent revenu.
 *
 * Tout part en une seule insertion — la table l'accepte comme tableau, et un
 * lot évite de marteler un serveur qui vient de se réveiller. En cas d'échec
 * la file est conservée telle quelle, donc rien n'est perdu ; en cas de succès
 * seules les lignes envoyées sont retirées, pour ne pas effacer un événement
 * arrivé entre-temps.
 */
export async function flushPendingEvents(): Promise<void> {
  const { measureUsage, pendingEvents } = useStore.getState();
  if (!measureUsage || !pendingEvents.length) return;
  const batch = pendingEvents;
  const error = await send(batch);
  if (error) {
    useStore.getState().recordTrackFailure(error);
    return;
  }
  useStore.getState().clearQueuedEvents(batch.length);
}
