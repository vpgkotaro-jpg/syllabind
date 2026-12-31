// What-if grade math.
//
// Model: each item contributes weight% * score / 100 to the final grade, where
// weights are shares of the final grade (they normally add up to 100).
//   earned     = points banked from finished items
//   remaining  = total weight of items without a score yet
//   floor      = earned                 (score 0 on everything still open)
//   ceiling    = earned + remaining     (score 100 on everything still open)
//   needed     = (target - earned) / remaining * 100   (average needed on open items)

const EPS = 1e-9;

export function isScore(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * items: [{ weight: number|null, score: number|null }]
 * target: number|null (final grade wanted, in percent)
 */
export function whatIf(items, target = null) {
  const counted = items.filter((i) => isScore(i.weight) && i.weight > 0);
  const done = counted.filter((i) => isScore(i.score));
  const open = counted.filter((i) => !isScore(i.score));

  const gradedWeight = sum(done.map((i) => i.weight));
  const earned = sum(done.map((i) => (i.weight * i.score) / 100));
  const remaining = sum(open.map((i) => i.weight));
  const totalWeight = gradedWeight + remaining;
  const floor = earned;
  const ceiling = earned + remaining;
  const currentAverage = gradedWeight > EPS ? (earned / gradedWeight) * 100 : null;
  const unweighted = items.length - counted.length;

  const base = {
    earned,
    gradedWeight,
    remainingWeight: remaining,
    totalWeight,
    currentAverage,
    floor,
    ceiling,
    neededAverage: null,
    unweighted,
    target: isScore(target) ? target : null,
  };

  if (!isScore(target)) {
    return Object.assign(base, { status: 'no-target', message: 'Enter a target grade to see what you need.' });
  }
  if (earned >= target - EPS) {
    return Object.assign(base, {
      status: 'secured',
      neededAverage: 0,
      message: `Already secured: ${round1(earned)} points are banked, which meets ${target}% even if every open item scores 0.`,
    });
  }
  if (ceiling < target - EPS) {
    return Object.assign(base, {
      status: 'impossible',
      message: `Not reachable: even a perfect score on every open item gives at most ${round1(ceiling)}%.`,
    });
  }
  // remaining > 0 here, because ceiling >= target > earned.
  const needed = ((target - earned) / remaining) * 100;
  return Object.assign(base, {
    status: 'possible',
    neededAverage: needed,
    message: `You need an average of ${round1(needed)}% on the remaining ${round1(remaining)}% of the grade.`,
  });
}

function sum(xs) {
  return xs.reduce((s, x) => s + x, 0);
}

export function round1(n) {
  return Math.round(n * 10) / 10;
}
