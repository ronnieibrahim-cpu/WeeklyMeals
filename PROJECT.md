# PROJECT.md — Weekly Meals

> **The canonical reference for every development session (human or AI).**
> Read this before touching code. It describes how the app *actually* works,
> verified by reading the implementation. Where `docs/ARCHITECTURE.md` disagrees
> with reality, **this file wins** (that file is stale and partly fictional).
> If reality and this file disagree, **fix this file in the same change.**
>
> **State: Milestone 4 COMPLETE; Milestone 5 partly shipped (PARKED July 2026).**
> **M4** ("Real Dinners, Right-Sized" — see `MILESTONE-4.md`): M4.0 (fixes +
> virtualized browse), M4.1 (household composition → adult-equivalent servings),
> M4.2 (a dinner is a plate, not a dish — composed main + sides), M4.3
> (waste-fit scoring + `checkWasteFit.ts` + "used in N meals" caption), M4.4
> (per-recipe family notes, synced), M4.5 (component re-roll — keep a plate
> part), M4.6 (rearrange the approved week — swipe "Move to…" swap; drag
> deferred), M4.7 (bugfixes: syncNow pull-before-push, shopping-list dedup by
> ingredient identity) — all shipped and deployed.
> **M5** ("Look Back, Look Better" — see `MILESTONE-5.md`): M5.0 (rolling
> 6-week "Past weeks" archive, per-device), M5.2 (adversarial bug sweep — no
> P0s, all P1/P2 fixed), M5.3 (Vercel branch previews; production stays on
> GitHub Pages) shipped; **M5.1 (recipe photos) live but partial** — 55
> vision-screened exact matches wired, plus 11 Ronnie-approved (66 total); the
> remaining 9 "plausible" are held on the tile (`PHOTO-REVIEW-2.md`); **M5.4
> (household-synced user recipes) shipped 2026-07-23** (sync merge; advisor
> gate waived — see decision 36; owes the independent audit). A four-phase visual **redesign** (Basil green retheme →
> photo-forward cards → chrome unification → Phase 4 IA consolidation) is
> complete and merged: the app is now **4 tabs** (This Week · Recipes ·
> Shopping · Profile), This Week is a single always-visible full-week view with
> a collapsed "Past weeks" section, app Settings sit behind a gear on Profile,
> and web ≥1024px renders a left sidebar instead of bottom tabs.
> **Open priority is process, not a feature: the independent advisor close-out
> audit of M4.3–M4.7 + M5.0–M5.1** (see `ADVISOR-HANDOFF.md` Part 6) — that
> range self-reviewed; the M5.2 sweep is not a substitute.
> **September 2026 — recipe expansion + accuracy pass** (branch
> `claude/recipe-expansion-accuracy-ths4k0`, NOT yet on the deploy branch; see
> `MILESTONE-5.md` M5.7 and `ADVISOR-HANDOFF.md` decision 41): +65 hand-authored
> mains (batches 9–11, incl. beef stroganoff) → 310 curated mains; every existing
> curated recipe reviewed and corrected for flavor/technique/timing/food safety;
> the vegetarian/pescatarian diet filters now trust `dietTags` instead of
> `primaryProtein`; import allergen keywords broadened; cook-mode timer parses
> fractional durations. Touches diet filtering → owes the advisor review.
> **Last verified:** September 2026 · typecheck clean · 545 tests green ·
> 310/310 curated recipes + 50/50 sides/sauces pass content validation,
> 716/716 recipes use canonical allergen labels and plausible `provides` ·
> `checkWasteFit`/`checkIngredientConsistency`/`checkCuratedWeighting`/
> `checkKidApprovedWeighting`/`checkRotation`/`checkRerollPool`/
> `checkInstantPot` all PASS.
>
> **Advisor context, decision rationale, and current open items live in
> `ADVISOR-HANDOFF.md`. Read that too.**

---

## 1. What this app is

A meal-planning app for one family (2 adults, 2 young kids, Houston TX, shops at
H-E-B). Each week it asks a short questionnaire (or a one-tap "same as last week"),
generates a week of dinners from a ~666-main library, composes each main with 0–2
sides/sauces from a 50-recipe sides library (M4.2 — a dinner is a plate, not a
dish), and produces one consolidated H-E-B shopping list with estimated prices. The
family cooks from the app, re-rolls meals mid-week from ingredients already bought
(evaluated on the whole plate, not just the main), rates as they go, and those
ratings nudge future recommendations.

**Product owner is a non-programmer** (an anesthesiologist, engineer-minded).
Communicate in plain English; make routine engineering decisions autonomously
(simplest maintainable option); involve him only for product vision, UX, feature
behavior, privacy, or significant architectural tradeoffs — and then recommend one
option with reasons.

**Mission (the test for every feature):** does it meaningfully reduce decision
fatigue for a busy family? Remove clicks rather than add settings.

## 2. Technology stack

- **Expo SDK 56 / React Native 0.85 / React 19** — one codebase; delivered as a
  **web app** (installed on iPhones via Safari → Add to Home Screen)
- **expo-router** — file-based navigation (`app/` = screens; typed routes on)
- **TypeScript (strict)** — path alias `@/*` → `src/*`; `npm run typecheck` must stay green
- **Zustand** — state management (`src/stores/`)
- **AsyncStorage** — local persistence (localStorage/IndexedDB on web)
- **Supabase REST (raw fetch, no SDK)** — optional "household sync" between two
  phones; publishable key committed by design, **RLS is a permanent, informed
  accepted risk, not a fix in progress** (see §8)
- **Jest / jest-expo** — engine + `src/data/import` test suite, plus one deliberate
  store-level exception (`src/stores/syncStore.test.ts`, M4.7 — see `jest.config.js`)
  (**545 tests**); `npx jest` must stay green
- **expo-keep-awake** — cook mode only (sanctioned dependency)
- **GitHub Pages** — web deploy via `.github/workflows/deploy-web.yml`, fires on
  every push to `claude/weekly-meals-app-eyowlr`. **Every push is a deploy.**

## 3. Layered architecture (actual, verified)

```
app/ (screens, thin)  →  src/stores/ (Zustand: orchestration + persistence calls)
                          →  src/engine/ (pure logic — no React, no I/O)
                          →  src/domain/ (pure types + constants; depends on nothing)
src/data/ (edges): repositories (AsyncStorage), H-E-B price table, seed recipes,
                   Supabase sync, recipe/photo importers
src/ui/   (theme tokens light/dark + reusable presentational components)
```

**Rules that must hold:**
- `engine/` and `domain/` contain **no React and no I/O**; pure functions take
  everything as arguments. This purity is what makes the test suite possible — protect it.
- All persistence flows through a repository; never call AsyncStorage directly
  (only `kvStore.ts` touches storage).
- Grocery pricing behind `GroceryProvider`; recommendations behind
  `RecommendationProvider`. Swap implementations at the edges, never touch UI.
- No native-only API without a web fallback (web is the delivery platform).
- Theme values only via `useTheme()` — no hardcoded colors/spacing; light + dark both work.

## 4. Repository map

```
app/(tabs)/       index (This Week — single full-week view + collapsible "Past weeks") · recipes · shopping · profile + custom tab bar (4 tabs; on web ≥1024px the tab bar renders as a left sidebar). schedule.tsx survives only as a legacy redirect → This Week
app/plan/         intake wizard (with "same as last week" fast path) → review.tsx
app/review/       weekly ratings wizard (now a catch-up for unrated meals only)
app/cook/         full-screen guided cook mode (steps, timers, keep-awake)
app/meal/ recipe/ pin/ reroll/   detail, pin-to-week, re-roll flows
app/household.tsx sync setup · app/settings.tsx app settings/theme (opened via a gear in Profile's NavHeader)

src/domain/       models (Recipe — `role`/`provides` + `isMain()`, M4.2;
                  PlannedMeal — `sideRecipeIds`/`sidesChangedAtISO`, M4.2 part 2 —
                  Profile, IntakeAnswers, WeeklyPlan, ShoppingList, ManualItem,
                  RatingEvent, PreferenceProfile) + constants (cuisines, H-E-B
                  dept order, canonical allergen list, chips)
src/engine/       recommendation/ (filters · scoring [scoreRecipe + M4.2's
                  scoreSide] · LocalRecommendationEngine) · mealComposition
                  (M4.2 part 2: composeSides, pure, best-effort) · shoppingList ·
                  cost · learning · season · schedule · reroll · rating ·
                  syncMerge · manualItems · pantryMatch (M5.8: the one
                  "is it on hand?" rule) · recipeSearch · cookMode (M4.2:
                  composeCookSteps/cookModePlateKey) · userRecipes · portions
                  (M4.1: household → adult-equivalent servings) · planHistory
                  (M5.0: archivePlan — dedupe/sort/cap for the rolling
                  per-device archive: keeps 13 weeks, shows 6 — decision 48)    (+ a .test.ts beside almost every module)
src/data/seed/    310 hand-curated mains (batches 1–11, cookbook-grade content,
                  plus recipeInstantPot.ts — 15 mains written FOR the pressure
                  cooker, real pressure times and release methods) +
                  recipeImported.ts (356 TheMealDB imports, GENERATED — never
                  hand-edit) + recipeSides.ts (50 hand-curated sides/sauces,
                  M4.2). All are merged into one `RECIPES` pool
                  (recipes.ts) — anything picking "a main" (generation, re-roll,
                  swap, the Recipes browse tab) filters through `isMain()`;
                  nothing else needs to, since `getAnyRecipe`/shopping
                  list/cook mode/meal detail resolve a side id exactly like a
                  main id.
src/data/import/  normalize.ts (import heuristics incl. M4.2's `inferProvides`/
                  `unsupportedProvides`) + themealdb-raw.json (a frozen
                  snapshot of TheMealDB's raw API response; scripts/
                  importRecipes.ts regenerates recipeImported.ts from this
                  fixture, not a live fetch — see §10)
src/data/grocery/heb   curated price table, per-lb conversion, dept fallbacks
src/data/repositories/local   kvStore (AsyncStorage JSON) + one repo per aggregate
src/data/sync/    config.ts (URL/key/kill-switch) · householdApi.ts (row by 6-char code)
src/stores/       planStore · profileStore · pantryStore · learningStore ·
                  settingsStore · syncStore · manualItemsStore · cookModeStore ·
                  userRecipesStore · recipeNotesStore (M4.4) · planHistoryStore
                  (M5.0, per-device — not household-synced, same class as
                  cookModeStore)
scripts/          validateRecipes · importRecipes · importPhotos ·
                  checkCuratedWeighting · checkKidApprovedWeighting
```

## 5. Key data flow (the weekly loop)

1. **Intake** (`plan/index`): full wizard, or a one-tap **"same as last week"** fast
   path (proteins + what's in the fridge only) → `generate()` → **draft** plan.
   A new draft never destroys the live approved plan until approval.
2. **Review** (`plan/review`): lock / swap / regenerate / **pin a favorite** / adjust
   any draft meal's **servings** (a −/+ stepper, no confirmation needed pre-approval) →
   `approve()` → status `approved`; shopping list built (scaled by servings, pantry
   staples + on-hand items excluded, priced by the H-E-B provider) and persisted.
   **What "on hand" covers (M5.8):** one shared rule, `covers()` in
   `engine/pantryMatch.ts`, used by the list, the servings prompt, strict
   re-roll and the pantry score. An on-hand item covers an ingredient only when
   they are the same item after folding plurals and stripping an allow-listed
   descriptor ("yellow onion", "jasmine rice", "garlic cloves"), or one is the
   generic of the other ("Chicken" ↔ chicken thighs/breasts/wings;
   "Canned tomatoes" ↔ crushed/diced/fire-roasted). Anything not allow-listed is a
   different item and stays on the list — green onions, sweet potatoes, rice
   vinegar, garlic powder, chicken broth, fresh tomatoes, and varieties like
   feta vs "Cheese" or black beans vs "Beans" (Ronnie, Sept 2026).
   **Deduped by ingredient identity, not exact string match (M4.7):** two lines merge
   when they share a `canonicalIngredientName` (trims/lowercases, folds a simple
   trailing plural — "carrots"/"carrot" are the same ingredient) AND a unit family —
   mass (`g`/`kg`/`oz`/`lb`), volume (`ml`/`l`/`tsp`/`tbsp`/`cup`), or, for anything
   else (`piece`/`clove`/`can`/`bunch`/`pinch`), the exact unit itself, since those
   never convert. A cross-unit merge (e.g. curated `1 lb` + a user-added recipe's
   `700 g` ground beef — `g`/`kg`/`ml`/`l` stay selectable when hand-adding a recipe,
   even though every curated/imported recipe in the library itself is customary-only,
   see below) sums in the base unit and displays in whichever of the two units
   actually in play has the larger conversion factor — see `src/engine/ingredientKey.ts`.
   This is why the same real-world ingredient from a curated main, an imported side,
   and a composed side all land on one line instead of three. **Cost shown at
   approval equals the shopping tab's total** (single source of truth).
   - **All library recipes use customary units** (lb/oz, cup/tbsp/tsp, not
     g/ml/kg/l) — including the 356 TheMealDB imports (`recipeImported.ts`), which
     source metric measures; `src/data/import/normalize.ts`'s `parseMeasure`
     converts g/kg → oz/lb and ml/l → tsp/tbsp/cup at import time (mass→mass,
     volume→volume only — no density-based mass→volume conversion).
   - **Servings (M4.1):** `IntakeAnswers.servingsPerMeal` (not a flat headcount) drives
     generation — `src/engine/portions.ts`'s `adultEquivalents(members)` converts
     `Profile.members` (each `{ name?, ageYears?, isChild, eatsLikeAdult? }`) into a
     fractional adult-equivalent number (rounded to the nearest 0.5, floored at 2.0 —
     but the floor only applies once there are 2+ members, so a genuine single adult
     reads as 1.0, not 2.0; the floor exists to stop a real couple/family rounding
     down below 2, not to inflate one person). `ageYears` is a plain number the user
     types in and updates by hand as a child grows (no birthdate, no date parsing —
     kept deliberately simple). `familySize` is an **invisible migration-only
     fallback**: read in exactly one place, `servingsPerMeal()`, when `members` is
     empty (so a profile saved before M4.1 still computes a sane number on first
     load) — there is no visible "Family size" control on the Profile screen anymore,
     and once a household has any members, `familySize` is never read again.
     `usePlanStore.generate()` re-reads the live profile immediately before generating
     (never trusts stale wizard state). `PlannedMeal.servings` can also be adjusted
     per-meal (a stepper on the meal card / meal detail, plus a "Cook extra for lunches
     (+2)" shortcut).
   - **Composed plates (M4.2 part 2):** every main gets 0–2 sides/sauces composed
     onto it — `LocalRecommendationEngine.generate()` calls `composeSides(main,
     sidesPool, ctx)` for each selected main, same at a draft `swapMealTo`. Pure,
     best-effort, capped at 2: fills the hard minimum (protein + vegetable/starch)
     first, then the full target (protein + vegetable + starch), only considering a
     sauce once the hard minimum is already met, never adding a side that duplicates
     what's already on the plate. **Sauce pairing (M5.6):** a sauce must additionally
     clear `saucePairsWithMain` — the main must not already carry a sauce of its own
     (`mainIsAlreadySauced`, derived from the main's `techniques`/`categories`) AND
     the main's cuisine must appear on the sauce's required `pairsWith` allowlist.
     A sauce with no allowlist fails closed. When nothing pairs, the slot is left
     empty rather than filled: before this gate the free second slot fell through to
     the best-scoring sauce regardless of fit, putting a sauce on 431 of 601 plates
     (274 of them two sauces and no real side) — tahini on Thai curries, gremolata
     on chicken piccata. Now 82 and 21. `reroll.ts` applies the identical gate to a
     KEPT sauce when the main is re-rolled out from under it. **Side pairing
     (M5.8):** a SIDE may also declare `pairsWith`; if it does, `sidePairsWithMain`
     only places it beside mains of those cuisines (naan, tortillas, elote, bok
     choy, cucumber salads, cornbread…). Sides without it stay universal (roasted
     broccoli, sweet potatoes). Same gate for a kept side in re-roll. Before it,
     street corn alone sat beside 98 non-Mexican/BBQ/American mains. **Combined time
     (M5.6):** prep is summed but cook is the MAXIMUM of main and side — sides cook
     alongside the main, they don't queue behind it. Summing cook time meant a
     45-minute main against a 45-minute budget rejected every side with any cook
     time, which is what made sauces the only eligible candidate on those plates;
     the fix raised plates carrying a vegetable from 547 to 577. Every side candidate passes the exact same hard
     filters a main does (allergies, diet, dislikes, blocked, combined time budget)
     — a side is food, it can hurt someone just as badly as a main. Scored with
     `scoreSide` — every `scoreRecipe` signal except `varietyBonus` (which is
     main-vs-week-scoped and inverts into the wrong signal at plate scope), plus a
     small cuisine-fit bonus against the main. **Side variety (Nov 2026,
     CONTENT-REVIEW.md R3/R4):** `scoreSide` no longer judges a side's own cuisine
     tag against the family's favorite cuisines (preference and adventurousness are
     neutral for sides — that bias put kale and egg noodles beside everything for an
     American-leaning family and left 43 of 62 sides unused); near-tied sides (within
     `SIDE_NEAR_TIE_BAND = 0.2`, kept below one waste-fit match) are picked at random;
     a side already on other plates this week loses `WEIGHTS.sideRepeat = 1.0` × (½
     per repeat, max 1) — `generate()` threads earlier plates' sides into
     `weekRecipes`; and a plate carries **at most one sauce**. Result over 26
     simulated weeks: 13 → 28 distinct sides for the default family, 7 → 19 for a
     vegetarian one; two-sauce plates 82 → 0. `sideRecipeIds` flows into
     `buildShoppingList`/cost through the exact same per-recipe path as the main —
     one source of truth, unchanged. Some curated mains (a frozen, reviewed
     allowlist in `scripts/validateRecipes.ts`) are honestly protein-light and stay
     that way if nothing in the sides pool can close the gap that week — no error
     state, no nagging copy.
   - **Waste-fit scoring (M4.3, fully landed):** `src/engine/wasteFit.ts` adds
     a small, capped scoring bonus (`WEIGHTS.wasteFit = 0.5`, chosen by an
     evidence-based sweep against `checkWasteFit.ts` — see below — and kept
     under half of `variety`'s 1.3) when a candidate main or side reuses a
     **whole-unit perishable** (Produce/Meat/Seafood/Dairy/Bakery, bought as an indivisible
     piece/bunch/can, or under 1 lb/kg/l) that another meal already fixed for
     the week has forced onto the shopping list without consuming the whole
     unit — the "half a cabbage goes to waste" problem. `generate()`,
     `rerollCandidates`, and every `composeSides` call site in `planStore.ts`
     pass `weekRecipes` (the week's other fixed mains/sides) through
     `GenerateContext` for this comparison. A tie/near-tie breaker only —
     never enough to bury a better dish or beat variety.
     `scripts/checkWasteFit.ts` measures it the same way `checkCuratedWeighting
     .ts`/`checkKidApprovedWeighting.ts` measure their bonuses: 100 simulated
     weeks, twice each (bonus on vs. `weightOverrides: { wasteFit: 0 }`,
     random draws seeded identically per pair so the comparison isolates the
     weight's effect from the engine's own near-tie randomness), reporting the
     average count of whole-unit perishables used by only one day that week
     — reliably shows a measurable reduction. On the shopping list, any
     plan-derived (not manual) whole-unit item shared by 2+ meals gets a
     quiet "used in N meals" caption under its quantity line — display only,
     never touches the list (Product Law #1); see `app/(tabs)/shopping.tsx`'s
     `PlannedRow`.
3. **During the week:** meals map to **real calendar dates** ("Tonight" means
   tonight). Cook mode (composed steps: the main's, then each side's, each side's
   first step carrying a "Side: X"/"Sauce: X" section label; cook-mode progress is
   keyed by a content-addressed `cookModePlateKey`, so a side removed, swapped, or
   changed via sync resets progress to the start instead of landing on a different
   dish's step), cooked toggles, shopping check-offs, **rate-as-you-go** (stars on
   any meal any time, visible on cards), **strict mid-week re-roll** (evaluated on
   the WHOLE PLATE, M4.2 part 2 — a candidate main's composed sides are checked
   against pantry + this week's list + staples too, and the exact plate shown as a
   candidate is the exact plate committed, never recomposed at commit time; **M4.5
   component re-roll** adds a Keep lock toggle per plate part on the re-roll screen —
   keep nothing for the unchanged whole-plate re-roll just described; keep the main to
   re-roll only the sides (commits via `rerollSidesOnly`: sides + `sidesChangedAtISO`
   only, `cooked`/`rating` untouched since the dish itself didn't change); or keep a
   side/sauce to re-roll only the main (commits via `commitComponentReroll`: a new
   dish, full body stamp, `cooked`/`rating` cleared). Both M4.5 commit paths
   **re-apply the allergy guard at the point of replacement** (Law #5) rather than
   trusting the screen's held candidate is still safe, rejecting the whole commit —
   never a partial substitution — if anything fails; coverage still applies to the
   WHOLE PLATE either way. Cook-mode progress invalidates automatically with no
   special-casing: `cookModePlateKey` is content-addressed over the main id + sorted
   side ids, so any sides change already yields a different key),
   **manual grocery items**, favorites, kids-approved badges. A servings change on an
   **approved** plan (Law #1) never touches the shopping list by itself — it shows the
   exact delta ("you'll need 0.4 lb more chicken thighs") behind an explicit "Update
   shopping list" / "Reduce shopping list" button; declining leaves the list untouched
   — a side can also be removed from the plate ("no sides tonight" is a real, explicit
   choice) with the same explicit-button pattern before the shopping list is touched.
   **Recipe notes (M4.4):** one free-text note per recipe (not per cooking),
   household-synced, display only — never feeds scoring. Edited inline on the
   recipe/meal detail screen (`app/meal/[id].tsx`, a "Family notes" section under
   Steps — "+ Add a note" / Edit / Save / Cancel; saving empty text clears it), and
   flagged with a small quiet glyph next to the recipe name on `MealCard` and
   `RecipeResultCard` wherever those are shown (This Week, Recipes browse,
   plan review). Belongs to the recipe, not the plan, so it survives re-rolls, plan
   changes, and week rollovers untouched.
   **Rearranging the week (M4.6, fully shipped):** an approved week's not-yet-cooked
   days can be swapped via `usePlanStore.moveMeal(fromDay, toDay)` — the ENTIRE meal
   body (recipe, sides, servings, rating, cooked flag, locked) travels with the dish
   to its new day, never the shopping list (same food, different night). A cooked
   day can never be moved into or out of. UI: swiping a not-yet-cooked meal card on
   This Week (`SwipeableMealRow`, mirroring the shopping tab's
   swipe-to-delete gesture on manual items) reveals a "Move to…" action that opens a
   bottom sheet (`MoveMealSheet`, structured like the plan-review "Swap in…" sheet)
   listing every other not-yet-cooked day with its real date and what's currently on
   it ("Swap with: {dish}") — choosing a row is the confirmation. `eligibleMoveTargets`
   (`src/engine/rearrange.ts`) computes that list using the exact same guards
   `moveMeal` enforces, so the UI never offers a day the store would reject, and the
   swipe action itself doesn't render at all when no eligible day exists. Drag-and-drop
   was considered and explicitly deferred (Product Owner's call, `MILESTONE-4.md`
   §M4.6) — swipe "Move to…" is the only rearrange gesture that shipped.
4. **Learning:** ratings are the source of truth and the `PreferenceProfile` is
   **recomputed from the full rating history** on every change (structurally
   immune to double-counting). Cuisine/protein/technique/vegetable affinities and
   the learned dials (spice, complexity, budget, leftovers) all feed scoring with
   capped weights; hard filters always win. Those **positive** learned signals are
   additionally scaled by how much has actually been rated
   (`learningConfidence`, full strength at 12 rated meals), so one week of data
   nudges the next week instead of steering it. Deliberately asymmetric:
   `ratingsPenalty` and recipe blocking are **not** damped — a family that
   disliked a dish is believed immediately, while "you love Thai" has to earn
   its standing.
4a. **Instant Pot nights (July 2026):** the weekly questionnaire asks how many
   dinners should be Instant Pot recipes (0/1/2), and `generate()` **reserves
   those nights first**, before the general fill, so the answer is always acted
   on (Law #3). Backed by 15 hand-authored mains in `recipeInstantPot.ts` that
   are genuinely written for the machine — real pressure times, stated release
   method, real liquid volumes — carrying the new `Recipe.equipment` field
   (`['Instant Pot']`, labels from `EQUIPMENT`). Nothing is relabeled: a
   stovetop braise never claims the machine. Reserved picks still come from the
   same scoring, still pass every hard filter (allergy included), and a request
   the library can't fill (a tight time limit filters most of them out) fills
   what it can rather than leaving a day empty. Instant Pot dishes show a badge
   on meal cards and the equipment on the recipe detail. **Round-robin (Nov 2026):**
   the reserved nights pick among the most-rested Instant Pot candidates first
   (`mostRested`), score deciding within that tier — the pool is small enough that
   the soft repeat penalty alone let one strong fit win 25 of 26 weeks. 25
   Instant Pot mains now (16 fit a 45-minute limit). Verified by
   `scripts/checkInstantPot.ts` (48 varied weeks per request level, time limits
   swept 30-90 min: delivered in 48/48 at every level, no short weeks, and every
   tagged recipe really does describe pressure cooking).
4b. **Cross-week rotation (`src/engine/rotation.ts`):** the engine remembers what
   it planned. `recencyByRecipe` folds the active plan plus the rolling
   per-device archive into `recipeId -> whole weeks since last planned`
   (`GenerateContext.recencyByRecipeId`), which drives three things: the
   **favorite bonus is now genuinely periodic** (a favorite planned last week
   earns almost none of `WEIGHTS.favorite = 0.8`, one rested 3+ weeks earns all
   of it), a **per-week crowding taper** (the 2nd favorite gets half, the 3rd
   none — a week of hearted re-runs is not a menu), and a **repeat penalty**
   (`WEIGHTS.repeat = 1.0`, fading to nothing over **12 weeks** — 4 until
   decision 48; hearted favorites keep the 4-week fade,
   `FAVORITE_REPEAT_FADE_WEEKS`). The per-device archive now keeps 13 weeks
   (`ARCHIVE_KEEP_WEEKS`) so the memory has history to read; "Past weeks" still
   shows 6 (`PAST_WEEKS_SHOWN`). Mains only —
   sides have their own within-week repeat penalty (see Composed plates above).
   **Twins (Nov 2026):** 21 dishes exist under two ids (an import beside the
   curated original, an Instant Pot version beside the stovetop one); the table
   in `src/data/seed/dishTwins.ts` stamps `sameDishAs`, and `dishKey()` makes
   recency, same-week selection, swap and re-roll treat them as one dish. All soft: pantry (3.0) still outweighs
   rotation, so a repeat that's genuinely the best use of what's on hand still
   wins, and no week is ever left short. Measured by `scripts/checkRotation.ts`
   (100 two-week scenarios): favorites returning to the very next week fell
   2.56 -> 0.01 of 3, week-over-week repeats 3.49 -> 0.01 of 5, while rested
   favorites still return more than un-hearted dishes (2.56 vs 1.65) — pacing,
   not suppression. **Note this makes the M5.0 archive a scoring input**, which
   M5.0 originally excluded; reversed deliberately with Ronnie's approval (it is
   the only multi-week memory that exists — ratings aren't synced). Rotation
   memory is therefore per-device, and empty on a fresh install, in which case
   everything reads as rested.
4c. **Menu breadth — weighting and the weekly lottery (M5.10, Nov 2026,
   decision 48):** a 26-week simulation found only ~70 of ~490 eligible mains
   ever served, whatever the "How adventurous?" answer. Three fixes, all in
   `src/engine/recommendation/`:
   - **Preferences count once.** `preferenceMatch` gives +0.25 for a wanted
     cuisine and +0.25 for a wanted protein, whether the wish comes from the
     Profile, this week's questions, or both (they used to stack, and the weekly
     questions are pre-filled from the Profile, so nearly everyone hit both).
   - **High protein is a slide, not a cliff.** `highProteinCredit`: nothing at
     ≤25 g, full at ≥40 g, linear between (was all-or-nothing at 35 g).
   - **Picks are a weighted lottery** (`pickByLottery`), not "random among dishes
     within ~2% of the best". Each candidate gets tickets ∝
     exp((score − best) / spread); `spread` comes from the adventurous answer —
     0.1 for "Play it safe" (close to the old behavior), 0.3 for "Adventurous"
     (`lotterySpread`). Instant Pot reservations use the same lottery within the
     most-rested tier. Draws only from the hard-filtered pool, so allergy,
     diet, time and dislike filters are untouched. Sides (`composeSides`, their
     own 0.2 near-tie band) and swap alternatives (`rankReplacements`) unchanged.
   Measured (26 weeks × 7 dinners, 4 seeds): default household at "Some variety"
   72 → 138 different mains, worst repeat 7× → 6×, favorites still lean (73% of
   dinners match a favorite cuisine or protein vs 53% of the library); nut
   allergy 65 → 128; vegetarian 50 → 94; "Play it safe" ~unchanged (71 → 76);
   no short weeks. Then the repeat memory went 4 → 12 weeks (see 4b): default
   household 153 different mains, worst repeat 3×; nut allergy 142;
   vegetarian 111; "Play it safe" 104. Shipped live 2026-11-29.
5. **Sync (optional):** plan, shopping list, manual items, favorites, kid-approved
   flags, recipe notes, and **user recipes (M5.4)** sync between two phones (~20s poll, 600ms debounced push)
   with **per-item / per-meal deterministic merging** (see §6).
6. **Past weeks (M5.0):** on approval, or on adopting a genuine week-replacement
   synced from the other phone, the outgoing week joins a rolling per-device
   archive (keeps 13 weeks for the planner's 12-week repeat memory; "Past weeks"
   shows the latest 6 — decision 48) (`usePlanHistoryStore`, NOT synced — same class as cook-mode
   progress), browsable read-only as a collapsible "Past weeks" section at the
   bottom of the This Week screen (collapsed by default).
7. **Stale / planned-ahead weeks:** a week is "complete" only when **every meal is
   cooked**, not when the calendar passes the last planned day. If a plan's dates have
   elapsed with meals still uncooked (e.g. a week generated ahead of actually cooking),
   This Week shows a "This week's dates have passed" banner offering **"Pick up from
   today"** — `pickUpFromToday` (`planStore`, approved-plan only) re-anchors
   `weekStartISO` so the first still-uncooked meal lands today; it changes only the
   anchor date, never the shopping list, cooked flags, servings, sides, or ratings, and
   nothing happens without the tap. See §6 for how the re-anchored `weekStartISO` merges.
8. **H-E-B list email (Nov 2026, optional):** Settings > H-E-B list holds an email
   address (this device only, never synced, never in code; blank = off). After
   **Approve this week**, if an address is set, the app opens a ready email
   (`mailto:`) of the week's unchecked list items, grouped by store department with
   H-E-B product names, plus unchecked hand-added items (`engine/listEmail.ts`).
   Read-only: the list itself is never changed, and nothing sends until the user taps
   Send in their mail app. Used to hand the week's list to whoever fills the H-E-B
   delivery cart.

## 6. The sync merge contract (the most dangerous code in the app)

Merging is **deterministic, commutative, and idempotent** — both phones must compute
the identical result regardless of order, or they ping-pong forever.

- **Per-field newer-timestamp-wins**; a missing timestamp = epoch 0; ties resolve
  deterministically (a real toggle is never silently lost).
- **`recipeChangedAtISO` gates meal-body divergence:** if two devices hold different
  recipes for the same day, the newer stamp wins the **entire meal body** — a rating,
  cooked flag, servings value, or `sideRecipeIds` must never attach to a dish that was
  replaced by a re-roll or a pin. `servings` (M4.1) merges the same way `rating` does
  — its own `servingsChangedAtISO` stamp, newer-wins, independent of `cooked`/`rating`.
  `sideRecipeIds` (M4.2 part 2) merges the identical way via its own
  `sidesChangedAtISO` stamp — one phone swapping a side while the other re-rolls the
  same day still converges: the re-roll's `recipeChangedAtISO` wins the whole meal
  body (sides included), regardless of how fresh the losing side's
  `sidesChangedAtISO` happens to be. **M4.5's `rerollSidesOnly`** (the keep-the-main
  commit path) never touches `recipeId`/`recipeChangedAtISO`, so a sides-only change
  from it merges as an ordinary field edit — independent of `rating`/`servings`,
  both survive a race against either — and loses cleanly to a real re-roll on the
  other phone via the same `recipeChangedAtISO` gate as any other sides edit.
- **Shopping-list sync merging (`mergeShoppingLists`'s `itemKey`) is still exact
  `ingredientName|unit`, unchanged by M4.7's build-time dedup.** That's fine, not a
  gap: both phones build a list from the identical `buildShoppingList` code against
  the identical plan data, so they always arrive at the same already-merged lines
  (same canonical name, same elected display unit) before sync ever compares them —
  `itemKey` only ever needs to match two copies of the SAME line. The one edge case
  this doesn't smooth over is a household mid-upgrade (one phone on the old
  per-exact-unit build, one on the new one) producing differently-shaped lines for
  the same plan; sync's existing union-of-keys fallback treats that exactly like any
  other one-sided item today — an accepted, temporary rough edge until both phones
  are current, not a new risk.
- **User recipes (M5.4)** merge per-recipe via `mergeUserRecipes` — newest
  `updatedAtISO` wins the body, `deleted`/`deletedAtISO` is an independent
  tombstone axis (structurally identical to `mergeManualItems`); `userRecipes`
  is optional on the wire and defaults to `{}`, so an old client never breaks
  the merge or drops recipes.
- **Manual items** are keyed by **normalized name** (two people adding "milk"
  converge to one row) and deleted via **tombstones** (a delete is never resurrected
  by a phone that hasn't caught up). They are **not plan-scoped**: on approving a new
  week, checked items clear (bought) and unchecked items carry over. **Reviving a
  tombstoned key (re-adding a cleared item) stamps `checkedAtISO` with the current
  time, not `null`** — a null timestamp reads as older than any real one, so a stale
  remote `checked: true` from before the delete would otherwise win the merge and
  resurrect the item pre-checked (M4.7).
- **`syncNow()` pulls before it pushes.** Push unconditionally overwrites the remote
  row and records that write's own `updated_at` as "last synced," so pushing first
  makes the very next pull see itself as already caught up and skip merging the
  partner's state — exactly the reconcile `app/plan/review.tsx`'s approve flow depends
  on before `clearChecked()` runs (M4.7 — previously `syncNow()` pushed first and
  silently dropped the partner's still-unmerged check-offs).
- **Recipe notes (M4.4)** merge per `recipeId`, newer `updatedAtISO` wins, same pattern
  as favorites/kidApproved; not plan-scoped, so they merge unconditionally regardless
  of which plan branch fires. A cleared note is saved as an empty-text record, not a
  deleted key — emptiness is its own tombstone, so a clear beats a stale non-empty copy
  whenever it's newer. Two people editing the same note in the same poll window: the
  later save wins the whole text, no merge-of-text (accepted limitation).
- **Rearranging the week (M4.6 part 1):** `moveMeal` (`src/engine/rearrange.ts`) stamps
  `recipeChangedAtISO` on BOTH affected meals with the same swap timestamp, so a remote
  device adopts both whole bodies together via `resolveDivergedRecipe` instead of
  mixing halves of two different swaps; a cross-day rating race (one phone swaps while
  the other rates the pre-swap dish on one of the two days) resolves deterministically
  in both merge orders, with the rating dropped — same accepted class as the existing
  re-roll-vs-rate race — since the merge resolves per `dayIndex`, not per dish.
- Plan-level `intake` stays whole-payload last-write-wins. `weekStartISO` became
  mutable via `pickUpFromToday` (the "stale week" re-anchor), so within a shared plan
  id `mergePlanMeals` now takes the **later** of the two dates — a forward-only ratchet
  (re-anchoring only ever moves the start toward today), which is commutative and
  idempotent; a genuinely different week (new plan id) is still resolved upstream by
  `createdAtISO`.
- Every sync change ships with assertions for both merge orders, idempotence, and the
  specific race the feature introduces.

## 7. Product laws (violating these is a bug, even if the code "works")

1. **Never silently modify the shopping list.** Features may say "you'll need X, Y"
   and offer an **explicit** add button. Nothing adds/removes items unasked. (Applies
   to re-roll, pin-to-week, and everything after.)
2. **Strict re-roll:** a mid-week re-roll's *fully-cookable* offers are meals cookable
   from pantry + this week's list + staples. No surprise store trips. **Near-misses
   (missing 1-2 items, each labeled with exactly what's missing) now appear ALONGSIDE
   a thin strict list** — below it, in a separate labeled section — not only when
   nothing qualifies at all; a change of shape approved by Ronnie (July 2026) after
   `scripts/checkRerollPool.ts` measured the fully-cookable pool at well under one
   plate per mid-week scenario. The substance is unchanged and non-negotiable:
   cookable-now options always come first, anything needing a shop is labeled as
   such, and choosing one never edits the shopping list by itself (law #1). Sides are
   composed from **on-hand sides only**, so a cookable main is never disqualified by a
   side pick you can't make. **Since M4.2 part 2, this applies
   to the WHOLE PLATE** — main and composed sides together, not the main alone; a
   candidate's sides are checked for coverage too, and the plate offered as a
   candidate is exactly the plate committed (never recomposed at commit time).
   **M4.5 component re-roll (keep a plate part) is still whole-plate coverage** — only
   the part(s) not kept are re-rolled, but the kept part(s) plus every candidate are
   still checked against pantry + this week's list + staples exactly as before; keeping
   something never loosens the strictness.
3. **Never ask a question the code doesn't act on** — and never promise a capability
   in UI copy that doesn't exist.
4. **Allergy filtering is deterministic and safety-critical.** Never delegate it to a
   model. Any change ships with tests in the same commit. Imported (`mealdb-`)
   recipes are **excluded entirely** whenever any profile allergy is set (their
   allergen data is keyword-guessed), and always carry an "allergen info estimated"
   note on their detail screen. A side is food; it can hurt someone just as badly as
   a main — every side candidate passes the exact same hard filters a main does
   (M4.2 part 2, `composeSides`). **Diet restrictions (Sept 2026):** "vegetarian"
   is decided by the recipe's `vegetarian` diet tag alone, and "pescatarian" by a
   fish/shellfish `primaryProtein` or a `vegetarian`/`pescatarian` tag — never by a
   vegetarian-sounding `primaryProtein` (Quiche Lorraine is an Eggs dish with
   bacon). Curated tags are hand-checked, and `validateRecipes.ts` fails any
   hand-authored recipe whose vegan/vegetarian/dairy-free/gluten-free tag is
   contradicted by an ingredient — *optional ones included, since optional items
   still go on the shopping list* — or by a declared allergen (M5.8 task 2); imported/user-recipe tags come from
   ingredient inference, which excludes duck, lard, broth, Worcestershire, dashi,
   etc. `filters.test.ts` asserts library-wide that nothing passing "vegetarian"
   lists meat or fish.
5. **Pinning bypasses candidate generation** — so the pin action itself must enforce
   the allergy guard. (Reusing a code path silently reuses its assumptions.) **M4.2
   part 2 extends this to sides:** pinning a main composes fresh sides the same way
   generation does, then re-checks `passesAllergySafety` on every composed side
   explicitly — defense in depth, never trusting that `composeSides`' internal
   filtering alone was enough. Also store-level, not just an absent UI button: a
   side/sauce is never independently pinnable as a whole dinner (`pinRecipeToWeek`/
   `pinRecipeToDraft` reject a non-main `recipeId` outright). **M4.5 extends this to
   component re-roll:** reusing `rerollMeal`'s commit path for a candidate the screen
   has been holding since preview taught us the same lesson again. `commitComponentReroll`
   (keep-the-sides, or no-keep, commit path) re-checks `passesAllergySafety` + `isMain`
   on the candidate's main and `passesAllergySafety` + `!isMain` on every one of its
   sides, and rejects the WHOLE commit — never a partial substitution — if anything
   fails, so the plate committed is always exactly the plate the screen showed.
   `rerollSidesOnly` (keep-the-main commit path) does the identical
   `passesAllergySafety`/`!isMain` re-check on every incoming side id, but drops any
   failing or unresolvable id instead (the main isn't changing, so there's no "whole
   plate" to reject — only the ids arriving are ever suspect).
6. **Bug-free beats feature-rich. Always.**

## 8. Known issues

**CLOSED (M5.8) — pantry matching on the shopping list.** The two-way
substring (`pantryHas`) that let "Onions" drop green onions, "Rice" drop rice
vinegar, "Chicken" drop chicken broth and "Canned tomatoes" drop fresh tomatoes
— and re-roll's one-way substring that counted sausage as sage and egg noodles
as eggs — are replaced by the shared allow-list rule described in §5. Old vs new
decisions for every pantry name: `PANTRY-MATCH-REVIEW.md`
(`scripts/pantryMatchTable.ts`).

**`DEBUG-SWEEP.md`'s P0-1, P1-1, P1-2, P2-1, P2-2, P2-3 are all closed** (tree-nut
allergen mismatch, missing allergen validator, stale schedule-screen copy, cook-mode
wake lock, `weekStartISO` UTC bug, `kvStore` shape guard — see that file for detail
and `git log` for the fixing commits). P3 items remain parked (dead `reset`/`clear`
store actions with no UI · no keyboard-avoidance around the inline manual-item editor
· `docs/ARCHITECTURE.md` drift).

**Accepted risk (permanent — not open, not "in progress", not to be re-flagged)**

1. **Supabase `households` has no Row-Level Security.** Confirmed live: an anonymous
   client using the bundled publishable key can enumerate every household code —
   equivalent to full read/write of every family's plan and dietary data. **This is
   declined as a standing, informed choice by the Product Owner (Ronnie, July 2026),
   not a bug to be fixed or a risk to be periodically reassessed.**
   **Rationale (verbatim):** "the only data in household sync is one family's meal
   plan, shopping list, manual items, favorites and kid-approved flags; the owner
   judges the exposure of that data — and the vandalism risk from anonymous write
   access — to be beneath the cost of acting on it. The app is used by two phones in
   one household and is not shared."
   **Profile-sync is a planned, knowingly-accepted extension of this same exposure,
   not a new decision point:** when household composition (members' abbreviated names
   and ages) starts syncing, that data lands on the same unsecured database under the
   same rationale. There is no reopen trigger tied to that milestone — this is the
   standing decision.

**Live sync notes (M4.1)**

2. **Household composition does not sync.** `Profile.members` (M4.1) is local-only —
   `SyncPayload` (`src/data/sync/householdApi.ts`) carries `plan`/`shoppingList`/
   `favorites`/`kidApproved`/`manualItems` only. Profile-sync (see the accepted-risk
   note above) is the planned next step for this.
3. **A newly-approved plan sometimes doesn't appear on the second phone** — resolved
   after the M4.1 updates. If it recurs, investigate as a merge race.

**Accepted edges (July 2026 adversarial sweep of M4.3–M4.7).** The sweep found
no P0s; its three P1s (F1 disclosure layer, F6 stale servings prompt, F7
waste-fit self-double-count) and two P2s (F4 rename revive-stamp, F8a archive
hydration race) are FIXED. These remaining edges are knowingly accepted, not
open bugs:
1. **Sub-0.01-display-unit co-contributor swallow (F2).** A merged shopping
   line whose two sources differ by less than the display unit's rounding
   floor (≈2 g on a pounds-displayed line) can be zeroed out by removing the
   larger source. Contrived magnitudes; real recipes don't sit there.
2. **Approve while offline/unsyncable (F3).** `onApprove` reconciles via
   `syncNow()` before `clearChecked()`; if that pull fails (offline, Supabase
   hiccup, or the partner simply hasn't pushed yet), checked items clear
   against local-only state and the partner's un-pulled check-offs survive
   until the next successful approval-time sync. Narrow window; the fix would
   be a "couldn't reach the other phone" notice, deferred.
3. **Double-approval archives a never-cooked week (F8b).** In a two-phones-
   approve-at-once race, the losing phone archives its own just-approved,
   never-cooked plan as a "past week." Cosmetic on a read-only surface.
4. **recipeNotes tombstones accumulate.** A cleared note keeps an empty-text
   entry forever; the map grows unbounded. Trivial at family scale.
Also fixed after the initial sweep pass: F5 (`rerollMeal`/`rerollSidesOnly`/
`commitComponentReroll` now no-op on a cooked target, and the two
component-reroll paths take an `expectedRecipeId` so a preview raced by a
synced change commits nothing) and the name-fold audit gap
(`checkIngredientConsistency.ts` now performs the collision check
`ingredientKey.ts` references). The whole M4.3–M4.7 sweep is closed except
the four accepted edges above.

## 9. Roadmap

**Milestone 5 — "Look Back, Look Better"** (`MILESTONE-5.md`) is the current
milestone, PARKED mid-flight (July 2026):
- **M5.0** — rolling 6-week per-device "Past weeks" archive, now a collapsible
  section at the bottom of This Week (moved off the retired Schedule tab in
  Phase 4). ✅ Shipped (`src/engine/planHistory.ts`, `planHistoryStore`).
- **M5.1** — recipe photos at scale. 🚧 Live but partial: 66 wired into
  `recipeImages.ts` (55 vision-screened exact + 11 Ronnie-approved this round);
  9 "plausible" held and the unmatched keep the cuisine tile (`PHOTO-REVIEW-2.md`).
- **M5.2** — adversarial parking-lot bug sweep of M4.3–M4.7. ✅ Done (no P0s;
  F1/F6/F7 P1s + F4/F8a/F5 P2s + the name-fold audit gap all fixed; four edges
  accepted, see §8).
- **M5.3** — Vercel branch preview deploys (production stays on GitHub Pages).
  ✅ Shipped (`vercel.json`; repo connected in Ronnie's dashboard).
- **M5.4** — household-synced user recipes. ✅ Shipped 2026-07-23
  (`mergeUserRecipes`, enveloped sync map, soft-delete tombstones,
  backward-compatible migration; advisor gate waived — see
  `ADVISOR-HANDOFF.md` decision 36).
- **Do first, not a feature:** the independent advisor close-out audit of the
  whole M4.3–M4.7 + M5.0–M5.1 range (that range self-reviewed — see
  `ADVISOR-HANDOFF.md` Part 6).

**Milestone 4 — "Real Dinners, Right-Sized"** (`MILESTONE-4.md`) is complete
history, all shipped and deployed:

- **M4.0** — three bug fixes + virtualized recipe browse list. ✅ Shipped.
- **M4.1** — household composition → adult-equivalent servings. ✅ Shipped, revised
  (plain editable age, no birthdate; `familySize` demoted to invisible fallback).
- **M4.2** — a dinner is a plate, not a dish (main + sides composition). ✅ Shipped,
  both parts: the data model (`Recipe.role`/`Recipe.provides`, curated `provides`,
  `recipeSides.ts`, validator gates) and actually composing plates at generation
  time (`mealComposition.ts`, shopping list, cost, cook mode, meal detail UI,
  whole-plate strict re-roll, sync).
- **M4.3** — waste-fit scoring bonus (use the whole cabbage). ✅ Shipped: scoring
  bonus, `checkWasteFit.ts` harness, shopping-list "used in N meals" caption.
- **M4.4** — per-recipe notes, household-synced. ✅ Shipped: data + sync layer,
  the "Family notes" editor on meal detail, and the card glyph on This
  Week/Recipes/plan review.
- **M4.5** — component re-roll (keep a side/sauce, regenerate the rest). ✅ Shipped:
  `rerollCandidates`' `keep?: RerollKeepOptions` engine mode, `previewComponentReroll`/
  `rerollSidesOnly`/`commitComponentReroll` store actions (both commit paths re-apply
  the allergy guard, Law #5), Keep lock toggles on the re-roll screen, and sync
  assertions for the sides-vs-rating and sides-vs-full-re-roll races.
- **M4.6** — rearrange the week after approval. ✅ Shipped: engine
  (`moveMeal`/`eligibleMoveTargets` in `src/engine/rearrange.ts`) + store
  (`usePlanStore.moveMeal`, approved-only, cook-mode progress swap) + swipe
  "Move to…" UI (`SwipeableMealRow`, `MoveMealSheet`) on This Week.
  Hold-to-drag was considered and deferred by the Product Owner —
  not built.

- **Photos:** M5.1 wired 66 (55 vision-screened exact + 11 Ronnie-approved); the
  old `M3.6` "verify every photo depicts its dish" QA is now largely folded into
  M5.1's screening. `PHOTO-REVIEW-2.md` is the record: 66 wired, 9 held, 13 rejected.
- **Parked candidates (do not start without an explicit go-ahead; full list in
  `MILESTONE-5.md`):** leftovers-aware planning · thaw-tonight reminders/
  notifications (needs an iOS web-push feasibility check first) · quantity-aware
  re-roll · H-E-B Curbside / Instacart export · other stores · **calendar-aware
  planning (explicitly deferred on privacy grounds)** · an optional TestFlight
  native build (EAS cloud build; **not** a rewrite). Note: **household-synced
  user recipes shipped as M5.4 (2026-07-23).**

## 10. Operational notes for future sessions

- `npm install`, then **`npx tsc --noEmit` + `npx jest` + `npx tsx scripts/validateRecipes.ts`
  must all be green before any commit.** Update this file in the same change when
  behavior or architecture changes.
- `src/data/seed/recipeImported.ts` is **generated** — never hand-edit; change
  `normalize.ts` / `scripts/importRecipes.ts` and re-run. As of M4.2,
  `scripts/importRecipes.ts` regenerates from the **committed fixture**
  `src/data/import/themealdb-raw.json`, not a live fetch — this makes
  regeneration deterministic (a normalize.ts change only changes what that
  change actually changed, not also whatever shifted upstream on TheMealDB
  meanwhile). Refreshing the library with genuinely new upstream recipes is a
  deliberate, separate task: re-fetch, overwrite the fixture, re-run.
- Imported ingredient names and step text are translated British → US
  (courgette → zucchini, spring onion → green onions, bare coriander →
  cilantro, stock → broth, …; `usIngredientName`/`usStepText` in
  `normalize.ts`, M5.8 task 3). The rename is applied to the output only;
  every inference (allergens, diet tags, protein, department, spice) still
  reads the original TheMealDB words, so it cannot change what a recipe is.
  Recipe titles are left as published.
- **Nov 2026 import inference fixes (CONTENT-REVIEW.md C1/C2/C4):** protein
  inference strips broth/stock/bouillon, goat's cheese, fish/oyster sauce and
  eggplant before matching, and trusts TheMealDB's meat category only when the
  ingredients confirm it or name no other meat (Irish stew is Lamb, not Beef).
  Broth/stock/bouillon file under DryGoods, goat's cheese under Dairy. A triage
  fix may override `protein` or `area`. Cuisines: Jamaican → **Caribbean**;
  Argentine/Uruguayan/Venezuelan → **LatinAmerican**; Vietnamese/Filipino/
  Malaysian/Cambodian → **SoutheastAsian** (three new `Cuisine` values, with
  labels, tile colors and emoji; side/sauce `pairsWith` extended to them).
- Import triage (M5.8 3c) lives in `src/data/import/importOverrides.ts`:
  `IMPORT_FIXES` patch the raw TheMealDB text (steps, added/replaced
  ingredients, times) BEFORE inference, so allergens/diet tags re-derive from
  the fixed text; fixes apply after the per-cuisine selection, so a fix never
  bumps another recipe out. `IMPORT_DROPS` leave the pool before the cap and
  are emitted as `recipeImportedRetired` — resolvable by id (`getRecipe`,
  `useRecipesById`) so a saved plan keeps its dinner and shopping list, but
  never in `RECIPES`, so never planned, re-rolled, searched or browsed. Ids
  are never reused. The fixture holds exactly 356 meals, all used, so there
  is no spare candidate to refill a dropped slot (decision 45: no refill;
  hand-written recipes replace the lost variety later).
  Triage is complete (M5.8 3c): all 356 reviewed — 277 fixed, 8 kept
  (`IMPORT_KEPT`), 71 dropped; 285 live. A test fails if any live import is
  neither fixed nor kept, so a fixture refresh forces a review. Note that
  `splitSteps` in normalize.ts keeps at most 14 lines: every live import that
  hit the cap now carries a full rewrite, but a refreshed fixture would need
  the same check.
- Every push to `claude/weekly-meals-app-eyowlr` deploys the web build.
- Keep changes small and grouped by task; isolate anything touching the plan lifecycle,
  allergy filtering, sync, or seed data.
- **Photos:** openly-licensed sources only (TheMealDB, Wikimedia/Openverse), never
  scraped. Below a confident match, keep the cuisine-tile fallback.
