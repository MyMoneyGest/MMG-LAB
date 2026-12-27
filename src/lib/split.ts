// Moteur de répartition, 100 % pur (ni store, ni IO, ni date) pour rester testable.
//
// Il partage une somme entre plusieurs projets dans les deux sens : un versement
// que la personne note une fois pour tous ses projets, ou un imprévu (une
// dépense prise sur l'argent déjà mis de côté). Il vient de la maquette web de
// ChatGPT du 26 décembre 2026 (V02, `split.js` et `engine.js`), relue dans
// `mmg-campagne/out/textes/revue-maquette-mes-projets-v02-claude-code-2026-12-26.md`,
// avec les deux règles tranchées par Patrick le 26 décembre 2026 :
//
// - D1 · une part inférieure au prévu du mois reste un surplus, le rappel tient
//   (`cycleOutcome`). Seule une part qui couvre le prévu solde le mois.
// - D2 · finir d'abord ce qui peut l'être. Un projet dont le reste à atteindre
//   tient dans la part qu'il aurait reçue le reçoit en premier, et le prorata
//   joue sur ce qui reste (`splitDeposit`, première étape). Avec 20 € et une
//   voiture à 5 € de la fin : 5 € puis 15 € au logement, pas 0,91 € et 19,09 €.
//
// Tout est en unités entières : centimes pour l'euro, francs pour le FCFA
// (`toUnits` et `fromUnits`). Jamais de flottant dans un partage : c'est ce qui
// garantit que la somme des parts est exactement le total saisi, à l'unité près.
// Les égalités se départagent par l'ordre des lignes : l'écran qui appelle le
// moteur choisit donc cet ordre (projet actif d'abord, ou date cible la plus
// proche), le moteur ne connaît ni les noms ni les dates.

/** Reste à atteindre d'un projet sans cible : aucun plafond. */
export const NO_CAP = Number.MAX_SAFE_INTEGER;

/** Un montant en unités entières : entier sûr, jamais négatif. */
const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** Montant de l'app (décimal arrondi à la devise) → unités entières. */
export function toUnits(amount: number, decimals = 2): number {
  return Math.round(amount * 10 ** decimals);
}

/** Unités entières → montant de l'app. */
export function fromUnits(units: number, decimals = 2): number {
  return units / 10 ** decimals;
}

/**
 * Partage `total` entre des lignes au prorata de `weights`, sans dépasser
 * `caps`, en respectant `locks` : un verrou positif fixe la part d'une ligne,
 * un verrou à 0 l'exclut aussi strictement.
 *
 * Méthode des plus forts restes, en entiers (BigInt) : les parts sont exactes,
 * les égalités de reste se départagent par l'ordre des lignes, et la somme des
 * parts vaut toujours `total`. Une ligne saturée (sa part dépasserait son
 * plafond) est fixée à son plafond avant tout arrondi, et le reste est
 * redistribué aux autres lignes, tour après tour. Quand tous les poids actifs
 * sont nuls, les lignes se partagent le total à parts égales.
 *
 * Retourne `null` si l'entrée est incohérente ou si le total ne peut pas être
 * absorbé (plafonds trop bas, verrous au-dessus du total ou d'un plafond).
 */
export function allocate(
  total: number,
  weights: readonly number[],
  caps: readonly number[],
  locks: readonly (number | null | undefined)[] = []
): number[] | null {
  if (!isAmount(total) || weights.length !== caps.length || locks.length > weights.length) {
    return null;
  }
  const result: number[] = Array(weights.length).fill(0);
  let remaining = BigInt(total);
  let active: number[] = [];
  for (let i = 0; i < weights.length; i++) {
    if (!isAmount(weights[i]) || !isAmount(caps[i])) return null;
    const fixed = locks[i];
    if (fixed != null) {
      if (!isAmount(fixed) || fixed > caps[i] || BigInt(fixed) > remaining) return null;
      result[i] = fixed;
      remaining -= BigInt(fixed);
    } else if (caps[i] > 0) {
      active.push(i);
    }
  }
  if (remaining === 0n) return result;
  const units = weights.map((weight) => BigInt(weight));

  while (active.length) {
    const sum = active.reduce((acc, i) => acc + units[i], 0n);
    const divisor = sum || BigInt(active.length);
    const rows = active.map((i) => ({
      i,
      numerator: remaining * (sum ? units[i] : 1n),
      remainder: 0n,
    }));

    // Les lignes saturées sont fixées avant tout arrondi ; chaque tour ne
    // redistribue que le reste entre les lignes encore libres.
    const free: number[] = [];
    for (const row of rows) {
      if (row.numerator >= BigInt(caps[row.i]) * divisor) {
        result[row.i] = caps[row.i];
        remaining -= BigInt(caps[row.i]);
      } else {
        free.push(row.i);
      }
    }
    if (remaining === 0n) return result;
    if (free.length !== active.length) {
      active = free;
      continue;
    }

    for (const row of rows) {
      const share = row.numerator / divisor;
      result[row.i] = Number(share);
      remaining -= share;
      row.remainder = row.numerator % divisor;
    }
    rows.sort((a, b) =>
      a.remainder === b.remainder ? a.i - b.i : a.remainder > b.remainder ? -1 : 1
    );
    for (let j = 0; j < Number(remaining); j++) result[rows[j].i]++;
    return result;
  }
  return null;
}

/** Une part calculée, avec ce qu'on n'a pas le droit de lui faire. */
export type RoundableShare = {
  part: number;
  cap: number;
  /** Fixée par la personne : on n'y touche pas. */
  locked: boolean;
  /** Ce que l'échéance attend : une part qui la couvre continue de la couvrir. */
  due?: number;
};

/**
 * Rend rondes les parts que l'app propose, par multiples de `unit`, sans changer
 * leur somme : 24 463 et 110 537 deviennent 24 000 et 111 000. Restent telles
 * quelles une part fixée, une part qui finit un projet, et une part qui ne
 * couvrirait plus son échéance. Ce qui ne tombe pas juste (un total qui n'est
 * pas rond) va à la plus grosse part qui a la place.
 */
export function roundShares(shares: readonly RoundableShare[], unit: number): number[] {
  const parts = shares.map((share) => share.part);
  if (!(unit > 1)) return parts;
  const free: { i: number; lost: number }[] = [];
  let left = 0;
  shares.forEach(({ part, cap, locked, due = 0 }, i) => {
    if (locked || part <= 0 || part >= cap) return;
    const down = part - (part % unit);
    if (part >= due && down < due) return;
    parts[i] = down;
    left += part - down;
    free.push({ i, lost: part - down });
  });
  free.sort((a, b) => b.lost - a.lost || a.i - b.i);
  const room = (i: number, extra: number) => parts[i] + extra <= shares[i].cap;
  for (const { i } of free) {
    if (left < unit) break;
    if (!room(i, unit)) continue;
    parts[i] += unit;
    left -= unit;
  }
  if (left > 0) {
    const target = [...free].sort((a, b) => parts[b.i] - parts[a.i]).find(({ i }) => room(i, left));
    // Aucune part n'a la place du reste : les parts exactes valent mieux.
    if (!target) return shares.map((share) => share.part);
    parts[target.i] += left;
  }
  return parts;
}

/** Un projet vu par le moteur de versement. */
export type DepositRow = {
  /** Mensualité prévue, 0 pour un projet libre. */
  plan: number;
  /**
   * Ce qui reste à verser ce mois-ci sur cette mensualité (prévu moins déjà
   * noté dans le cycle). Par défaut, la mensualité entière.
   */
  outstanding?: number;
  /** Reste à atteindre de la cible, `NO_CAP` sans cible. */
  cap: number;
  /** Montant imposé par la personne ; 0 exclut le projet de ce versement. */
  lock?: number | null;
};

/**
 * Répartit un versement entre des projets. Les montants imposés passent
 * d'abord, zéro compris. Puis, pour les autres lignes, trois étapes :
 *
 * 1. Le mois : au prorata du prévu restant ce mois-ci, sans dépasser ni ce
 *    prévu ni le reste à atteindre. D2 : le poids d'une ligne est son prévu,
 *    pas son reste à atteindre, si bien qu'un projet presque fini reçoit son
 *    reste en premier et le prorata joue sur ce qui demeure.
 * 2. Le surplus va à parts égales aux projets libres, dans la limite de leurs
 *    cibles éventuelles.
 * 3. Sans projet libre, l'excédent suit les mensualités, dans la limite des
 *    cibles.
 *
 * Retourne `null` si l'entrée est incohérente ou si les projets choisis ne
 * peuvent pas absorber le total : l'écran doit alors bloquer, jamais arrondir.
 */
export function splitDeposit(total: number, rows: readonly DepositRow[]): number[] | null {
  if (!isAmount(total)) return null;
  const result: number[] = Array(rows.length).fill(0);
  let rest = total;
  for (let i = 0; i < rows.length; i++) {
    const { plan, cap, lock } = rows[i];
    const outstanding = rows[i].outstanding ?? plan;
    if (!isAmount(plan) || !isAmount(cap) || !isAmount(outstanding)) return null;
    const fixed = lock ?? 0;
    if (!isAmount(fixed) || fixed > cap || fixed > rest) return null;
    result[i] = fixed;
    rest -= fixed;
  }

  const available = rows.map((row) => (row.lock == null ? row.cap : 0));
  const month = rows.map((row) => Math.min(row.plan, row.outstanding ?? row.plan));
  const due = month.map((amount, i) => Math.min(amount, available[i]));

  const distribute = (weights: number[], limits: number[]) => {
    // Ne pas additionner des plafonds libres immenses : on s'arrête au reste.
    const part = limits.reduce((acc, limit) => Math.min(rest, acc + limit), 0);
    if (part === 0) return;
    const shares = allocate(part, weights, limits);
    if (!shares) return;
    shares.forEach((value, i) => {
      result[i] += value;
    });
    rest -= part;
  };

  distribute(month, due);
  if (rest) {
    distribute(
      rows.map(() => 1),
      rows.map((row, i) => (row.plan ? 0 : available[i]))
    );
  }
  if (rest) {
    distribute(
      rows.map((row) => row.plan),
      rows.map((row, i) => (row.plan ? available[i] - due[i] : 0))
    );
  }
  return rest === 0 ? result : null;
}

/**
 * Répartit un imprévu (une dépense déjà faite) entre des projets, au prorata
 * de ce que chacun a mis de côté : l'encours sert à la fois de poids et de
 * plafond. Un verrou permet « tout sur ce projet » ou un montant par projet.
 */
export function splitWithdrawal(
  total: number,
  saved: readonly number[],
  locks: readonly (number | null | undefined)[] = []
): number[] | null {
  return allocate(total, saved, saved, locks);
}

/** Effet d'un imprévu sur le rythme d'un projet planifié. */
export type WithdrawalImpact = {
  /** Nouvelle mensualité pour garder la date de fin. */
  monthlyToKeepDate: number;
  /** Nombre d'échéances pour garder la mensualité. */
  monthsToKeepMonthly: number;
};

/**
 * Après un imprévu de `withdrawn`, calcule les deux façons de rattraper :
 * garder la date (`months` échéances restantes, la mensualité monte) ou garder
 * la mensualité (`monthly`, le nombre d'échéances augmente). Arrondis au-dessus,
 * la dernière échéance absorbant la différence. Un projet sans mensualité n'a
 * pas d'échéancier : `null`.
 */
export function withdrawalImpact(
  remaining: number,
  monthly: number,
  withdrawn: number,
  months: number
): WithdrawalImpact | null {
  if (
    !isAmount(remaining) ||
    !isAmount(monthly) ||
    monthly === 0 ||
    !isAmount(withdrawn) ||
    !Number.isSafeInteger(months)
  ) {
    return null;
  }
  const after = BigInt(remaining) + BigInt(withdrawn);
  const ceil = (divisor: number) => Number((after + BigInt(divisor) - 1n) / BigInt(divisor));
  const monthlyToKeepDate = ceil(Math.max(1, months));
  const monthsToKeepMonthly = ceil(monthly);
  if (!isAmount(monthlyToKeepDate) || !isAmount(monthsToKeepMonthly)) return null;
  return { monthlyToKeepDate, monthsToKeepMonthly };
}

/** Ce qu'une part fait au cycle du mois de son projet. */
export type CycleOutcome = 'settle' | 'surplus' | 'none';

/**
 * D1 : une part solde le mois seulement si elle couvre ce qui restait prévu
 * (`due`). En dessous, c'est un surplus : le rappel tient, et la fiche dit
 * « 9 € notés sur 135 € ». Sans prévu restant (cycle déjà soldé, projet libre),
 * toute part est un surplus. Une part nulle ne touche à rien.
 */
export function cycleOutcome(part: number, due: number): CycleOutcome {
  if (!isAmount(part) || part === 0) return 'none';
  return isAmount(due) && due > 0 && part >= due ? 'settle' : 'surplus';
}
