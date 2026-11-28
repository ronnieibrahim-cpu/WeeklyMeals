import { isMain, PlannedMeal, Recipe } from '@/domain/models';

import { dishKey } from '../dishKey';
import { composeSides } from '../mealComposition';
import { passesHardFilters } from './filters';
import { scoreRecipe } from './scoring';
import { GenerateContext, RecommendationProvider } from './types';

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * How evenly the weekly lottery spreads its tickets (see `pickByLottery`),
 * set by the "How adventurous?" answer: "Play it safe" (0) keeps picks close
 * to the top scorers, "Adventurous" (1) spreads them across far more of the
 * library. Linear in between. In score points: a dish this far behind the
 * best gets about a third as many tickets (1/e).
 */
export const LOTTERY_SPREAD_SAFE = 0.1;
export const LOTTERY_SPREAD_ADVENTUROUS = 0.3;

export function lotterySpread(adventurousness: number): number {
  const a = Math.max(0, Math.min(1, adventurousness));
  return LOTTERY_SPREAD_SAFE + a * (LOTTERY_SPREAD_ADVENTUROUS - LOTTERY_SPREAD_SAFE);
}

/**
 * Weighted lottery: every candidate gets tickets in proportion to
 * exp((score - best) / spread), so better fits come up more often but any
 * dish that passed the hard filters has a real chance.
 *
 * November 2026 (ADVISOR-HANDOFF decision 48) — this REPLACES "pick at random
 * among dishes within ~2% of the best score". That band was ~0.13 points, and
 * a household's standing preferences alone put the same ~60 dishes more than
 * 0.5 ahead of the rest, so those 60 won every week and ~430 eligible mains
 * never appeared in 26 simulated weeks. A lottery keeps the ordering (a dish
 * 1.0 behind at the "Some variety" spread gets ~1% of the best one's tickets)
 * without letting a fixed top group monopolize the menu.
 *
 * Only ever draws from what it is given — hard filters (allergy, diet, time,
 * dislikes) and blocking run before this, so it can never pick a dish those
 * excluded. Iterates in input order, so `Math.random() → 0.999` lands on the
 * last candidate among equals (tests rely on that to pin outcomes).
 */
function pickByLottery(scored: { r: Recipe; score: number }[], spread: number): Recipe {
  const maxScore = Math.max(...scored.map((s) => s.score));
  const tickets = scored.map((s) => Math.exp((s.score - maxScore) / spread));
  const total = tickets.reduce((a, b) => a + b, 0);
  let draw = Math.random() * total;
  for (let i = 0; i < scored.length; i++) {
    draw -= tickets[i];
    if (draw < 0) return scored[i].r;
  }
  return scored[scored.length - 1].r;
}

/**
 * The candidates that have gone longest without being planned (absent from
 * the recency map = longest of all). Used for Instant Pot nights only: that
 * pool is tiny (6 recipes at a 45-minute limit), so the soft repeat penalty
 * could not stop one strong fit from winning every week — a household that
 * asked for two Instant Pot nights got the same tikka masala on 25 of 26
 * weekly plans (CONTENT-REVIEW.md R1). Choosing among the most-rested first
 * makes the Instant Pot nights a round-robin over everything that fits; the
 * score still picks within that tier, so the first week is unchanged.
 */
export function mostRested(candidates: Recipe[], ctx: GenerateContext): Recipe[] {
  const rest = (r: Recipe) => ctx.recencyByRecipeId?.[dishKey(r)] ?? Number.POSITIVE_INFINITY;
  const best = Math.max(...candidates.map(rest));
  return candidates.filter((r) => rest(r) === best);
}

/** Does this recipe genuinely require an Instant Pot? Matches the exact label
 * from `EQUIPMENT` (src/domain/constants/equipment.ts) that the curated
 * Instant Pot recipes declare, case-insensitively. */
export function usesInstantPot(recipe: Recipe): boolean {
  return (recipe.equipment ?? []).some((e) => e.trim().toLowerCase() === 'instant pot');
}

/**
 * On-device, deterministic-ish greedy engine: filter to a valid pool, then
 * repeatedly pick among the highest-scoring recipes given what's already
 * chosen (see `pickByLottery`), so variety/rotation update as the week fills
 * in. Locked recipes are kept up front.
 *
 * `recipes` is the FULL pool (mains, sides, imported — `RECIPES` now
 * contains all of it, M4.2 part 2). Mains and sides are split once here via
 * `isMain()`, never assumed by the caller: every candidate this picks as a
 * day's dish is a main, and a side is composed for it (`composeSides`) from
 * the same pool's non-main entries. This is also what protects every other
 * caller of `generate()` (planStore, checkKidApprovedWeighting.ts,
 * checkCuratedWeighting.ts) — none of them need their own main/side filter.
 */
export class LocalRecommendationEngine implements RecommendationProvider {
  generate(ctx: GenerateContext, recipes: Recipe[]): PlannedMeal[] {
    const blocked = new Set(ctx.preferences?.blockedRecipeIds ?? []);
    const lockedIds = new Set(ctx.lockedRecipeIds ?? []);
    const mains = recipes.filter(isMain);
    const sidesPool = recipes.filter((r) => !isMain(r));

    const basePool = mains.filter(
      (r) => !blocked.has(r.id) && passesHardFilters(r, ctx.intake, ctx.profile),
    );

    const selected: Recipe[] = [];

    // Keep locked recipes first.
    for (const r of mains) {
      if (lockedIds.has(r.id) && !selected.includes(r)) selected.push(r);
    }
    // One dish per week: a recipe whose twin is already on the week is out
    // (CONTENT-REVIEW.md R5). Checked against `selected` as it grows.
    const sameDishChosen = (r: Recipe) => selected.some((s) => s === r || dishKey(s) === dishKey(r));

    // `avoidRecipeIds` (regenerate): drop the outgoing picks so the re-pick
    // is genuinely different, but only while enough candidates remain to
    // still fill the week — a preference, never a filter (see types.ts). The
    // comparison is against the number of slots left to fill, so a locked
    // week needs correspondingly fewer spare candidates.
    const avoid = new Set(ctx.avoidRecipeIds ?? []);
    const slotsToFill = Math.max(0, ctx.intake.dinners - selected.length);
    const trimmedPool = avoid.size > 0 ? basePool.filter((r) => !avoid.has(r.id)) : basePool;
    const pool = trimmedPool.length >= slotsToFill ? trimmedPool : basePool;

    const target = Math.min(ctx.intake.dinners, Math.max(pool.length, selected.length));
    const spread = lotterySpread(ctx.intake.adventurousness);

    // Instant Pot nights are RESERVED FIRST, before the general fill, so the
    // answer to "how many Instant Pot dinners this week?" is always actually
    // delivered rather than left to chance in the ordinary scoring race
    // (Law #3: never ask a question the code doesn't act on). Recipes are
    // still chosen by the same `scoreRecipe`/`pickByLottery` among Instant Pot
    // candidates, so the reserved nights are the BEST Instant Pot fits, not
    // arbitrary ones — and anything already locked that uses the machine
    // counts toward the quota rather than being double-booked.
    const wantedInstantPot = ctx.intake.instantPotNights ?? 0;
    if (wantedInstantPot > 0) {
      const lockedInstantPot = selected.filter(usesInstantPot).length;
      const stillWanted = Math.min(wantedInstantPot, target) - lockedInstantPot;
      for (let i = 0; i < stillWanted; i++) {
        if (selected.length >= target) break;
        const remaining = pool.filter((r) => usesInstantPot(r) && !sameDishChosen(r));
        // Fewer Instant Pot recipes available than asked for (a tight time
        // limit can filter most of them out): fill what exists and let the
        // rest of the week fill normally rather than leaving a day empty.
        if (remaining.length === 0) break;
        const rested = mostRested(remaining, ctx);
        selected.push(pickByLottery(rested.map((r) => ({ r, score: scoreRecipe(r, ctx, selected) })), spread));
      }
    }

    while (selected.length < target) {
      const remaining = pool.filter((r) => !sameDishChosen(r));
      if (remaining.length === 0) break;
      const scored = remaining.map((r) => ({ r, score: scoreRecipe(r, ctx, selected) }));
      selected.push(pickByLottery(scored, spread));
    }

    const sideById = new Map(sidesPool.map((s) => [s.id, s]));
    // Sides chosen on earlier plates this week, so later plates can see
    // (and avoid piling onto) them — `sideRepeatPenalty` in scoring.ts.
    const weekSides: Recipe[] = [];
    return selected.slice(0, ctx.intake.dinners).map((r, index) => {
      // M4.3: the whole week's mains are the waste-fit comparison pool for
      // each plate's sides — a side that mops up a half-unit any other main
      // this week already forces buying scores a small bonus. `selected`
      // already contains `r` itself at this point (it was pushed above, and
      // this `.map` runs over that same array) — exclude it here so
      // `scoreSide`'s own `[main, ...weekRecipes]` prepend (mealComposition
      // -> scoring.ts scoreSide) doesn't count `r`'s ingredients twice
      // (F7: a lone 0.5-unit ingredient would otherwise self-sum to 1.0,
      // reading as "no leftover" and zeroing the exact bonus this is for).
      // November 2026: earlier plates' sides join the pool too, the same
      // shape swap/re-roll already pass (`otherWeekRecipes`).
      const sideRecipeIds = composeSides(r, sidesPool, {
        ...ctx,
        weekRecipes: [...selected.filter((s) => s.id !== r.id), ...weekSides],
      });
      for (const id of sideRecipeIds) {
        const side = sideById.get(id);
        if (side) weekSides.push(side);
      }
      return {
        recipeId: r.id,
        servings: ctx.intake.servingsPerMeal,
        dayIndex: index,
        locked: lockedIds.has(r.id),
        sideRecipeIds,
      };
    });
  }
}

export const localRecommendationEngine = new LocalRecommendationEngine();

/**
 * Rank candidates for a one-off replacement (e.g. swapping a single meal)
 * and return the top `count` — but prefer at most one pick per cuisine
 * first, backfilling with the next-best remaining candidates only if there
 * aren't enough distinct cuisines to fill every slot. Without this, "3
 * alternatives" can otherwise mean 3 near-identical dishes whenever one
 * cuisine's pool happens to dominate the raw score (e.g. `American`, the
 * single largest cuisine in the library) — showing a choice that isn't
 * actually a choice. Shuffled once so repeated swaps of the same day can
 * land on different tie-breaks, same as `generate()`.
 */
export function rankReplacements(
  candidates: Recipe[],
  ctx: GenerateContext,
  selected: Recipe[],
  count: number,
): Recipe[] {
  const scored = shuffle(candidates)
    .map((r) => ({ r, score: scoreRecipe(r, ctx, selected) }))
    .sort((a, b) => b.score - a.score);

  const picks: Recipe[] = [];
  const usedCuisines = new Set<Recipe['cuisine']>();
  for (const { r } of scored) {
    if (picks.length >= count) break;
    if (usedCuisines.has(r.cuisine)) continue;
    picks.push(r);
    usedCuisines.add(r.cuisine);
  }
  if (picks.length < count) {
    const pickedIds = new Set(picks.map((r) => r.id));
    for (const { r } of scored) {
      if (picks.length >= count) break;
      if (pickedIds.has(r.id)) continue;
      picks.push(r);
      pickedIds.add(r.id);
    }
  }
  return picks;
}
