import { useCallback, useState } from 'react';

/** The fields of a recipe ingredient these rules read. */
type Ingredient = {
  ingredient_id: string;
  name_vi: string;
  grams: number;
  is_staple: boolean;
  is_optional: boolean;
  /** Recipe data: `main` carries the dish, `side` and `seasoning` do not. */
  role?: 'main' | 'side' | 'seasoning';
};

export type NeedRow<I extends Ingredient = Ingredient> = I & {
  /** Grams for the chosen head-count. */
  scaledGrams: number;
  /** `main`: the dish is not possible without it (eggs in trứng ốp la). `extra`: seasoning or a minor part (pepper, garlic). */
  need: 'main' | 'extra';
  /** The cook has it, by their tick or, untouched, by the fridge (any amount counts). */
  has: boolean;
  /** In the fridge but less than the recipe wants: cook a smaller batch, no need to shop. */
  low: boolean;
  /** What a shopping entry should ask for. */
  shortG: number;
  /** Not in the fridge, but this fridge item stands in for it (substitution table, module A). */
  substitute?: string;
};

/** Original ingredient id → the fridge item that replaces it (from GET /quick-cook `substituted`). */
export type RecipeSubs = Readonly<Record<string, { id: string; name: string }>>;

/**
 * Main ingredients carry the dish: the recipe marks them `main` (and they are neither staple nor
 * optional). A recipe with nothing marked falls back to size: at least 40 g, or a quarter of the
 * largest ingredient. Everything else is an extra: missing it changes the taste, not whether you can cook.
 */
export function ingredientNeed(i: Ingredient, all: readonly Ingredient[]): 'main' | 'extra' {
  if (i.is_staple || i.is_optional) return 'extra';
  if (all.some((x) => x.role === 'main' && !x.is_staple && !x.is_optional)) return i.role === 'main' ? 'main' : 'extra';
  const largest = Math.max(0, ...all.filter((x) => !x.is_staple && !x.is_optional).map((x) => x.grams));
  return i.grams >= Math.min(40, largest * 0.25) ? 'main' : 'extra';
}

/**
 * Splits a recipe into what you have and what you lack. Ticks (from the dish card) win over the fridge;
 * an untouched ingredient counts as had when it is a staple or the fridge holds any of it. The dish can
 * be cooked when every main ingredient is had, whatever extras are missing or short.
 */
export function recipeNeeds<I extends Ingredient>(
  ingredients: readonly I[],
  scale: number,
  fridge: ReadonlyMap<string, number> | null,
  ticks: Readonly<Record<string, boolean>>,
  subs: RecipeSubs = {},
) {
  const rows: NeedRow<I>[] = ingredients.map((i) => {
    const scaledGrams = Math.round(i.grams * scale);
    const inFridge = fridge?.get(i.ingredient_id) ?? 0;
    const ticked = ticks[i.ingredient_id];
    // Untouched, missing, and the fridge holds its substitute: counts as had ("thịt băm" ← "thịt lợn xay tươi").
    const sub = subs[i.ingredient_id];
    const subInFridge = sub ? (fridge?.get(sub.id) ?? 0) : 0;
    const usesSub = ticked === undefined && !i.is_staple && inFridge <= 0 && !!sub && (fridge === null || subInFridge > 0);
    const has = ticked ?? (i.is_staple || inFridge > 0 || usesSub);
    const stock = usesSub ? subInFridge : inFridge;
    const low = has && ticked === undefined && !i.is_staple && stock > 0 && stock < scaledGrams;
    return {
      ...i,
      scaledGrams,
      need: ingredientNeed(i, ingredients),
      has,
      low,
      shortG: Math.max(1, Math.round(scaledGrams - (ticked === false ? 0 : inFridge))),
      ...(usesSub ? { substitute: sub.name } : null),
    };
  });
  const missingMain = rows.filter((r) => r.need === 'main' && !r.has);
  const missingExtra = rows.filter((r) => r.need === 'extra' && !r.has && !r.is_staple && !r.is_optional);
  return { rows, missingMain, missingExtra, canCook: missingMain.length === 0 };
}

// What the cook ticked on a dish card, kept for the session so the recipe page shows the same thing.
const ticksByRecipe = new Map<string, Record<string, boolean>>();

// Substitutions Nấu nhanh found for a dish, kept for the session so the recipe page agrees with the card.
const subsByRecipe = new Map<string, RecipeSubs>();

export function rememberRecipeSubs(recipeId: string, subs: RecipeSubs): void {
  subsByRecipe.set(recipeId, subs);
}

export function recipeSubs(recipeId: string): RecipeSubs {
  return subsByRecipe.get(recipeId) ?? {};
}

/** Ticks for one recipe, shared between the dish card and the recipe page. */
export function useRecipeTicks(recipeId: string) {
  const [ticks, setTicks] = useState<Record<string, boolean>>(() => ticksByRecipe.get(recipeId) ?? {});
  const toggle = useCallback(
    (ingredientId: string, has: boolean) => {
      setTicks((t) => {
        const next = { ...t, [ingredientId]: !has };
        ticksByRecipe.set(recipeId, next);
        return next;
      });
    },
    [recipeId],
  );
  return [ticks, toggle] as const;
}
