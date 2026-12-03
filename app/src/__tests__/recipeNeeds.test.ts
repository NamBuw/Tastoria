import { ingredientNeed, recipeNeeds } from '@/lib/recipeNeeds';

const egg = { ingredient_id: 'egg', name_vi: 'trứng', grams: 110, is_staple: false, is_optional: false, role: 'main' as const };
const pepper = { ingredient_id: 'pepper', name_vi: 'tiêu', grams: 1, is_staple: false, is_optional: false, role: 'seasoning' as const };
const soy = { ingredient_id: 'soy', name_vi: 'nước tương', grams: 10, is_staple: false, is_optional: false, role: 'seasoning' as const };
const oil = { ingredient_id: 'oil', name_vi: 'dầu ăn', grams: 5, is_staple: true, is_optional: false, role: 'seasoning' as const };
const OP_LA = [egg, pepper, soy, oil];

describe('recipeNeeds', () => {
  it('cooks trứng ốp la with eggs even without pepper or soy sauce', () => {
    const n = recipeNeeds(OP_LA, 1, new Map([['egg', 110]]), {});
    expect(n.canCook).toBe(true);
    expect(n.missingMain).toEqual([]);
    expect(n.missingExtra.map((x) => x.ingredient_id)).toEqual(['pepper', 'soy']);
  });

  it('cannot cook without eggs', () => {
    const n = recipeNeeds(OP_LA, 1, new Map(), {});
    expect(n.canCook).toBe(false);
    expect(n.missingMain.map((x) => x.ingredient_id)).toEqual(['egg']);
  });

  it('counts a few eggs as having them: cook a smaller batch, nothing to shop', () => {
    const n = recipeNeeds(OP_LA, 2, new Map([['egg', 60]]), {});
    const row = n.rows.find((x) => x.ingredient_id === 'egg');
    expect(row).toMatchObject({ has: true, low: true });
    expect(n.canCook).toBe(true);
  });

  it('lets the tick win over the fridge', () => {
    expect(recipeNeeds(OP_LA, 1, new Map(), { egg: true }).canCook).toBe(true);
    expect(recipeNeeds(OP_LA, 1, new Map([['egg', 500]]), { egg: false }).canCook).toBe(false);
  });

  it('falls back to size when a recipe marks nothing as main', () => {
    const plain = OP_LA.map(({ role: _role, ...rest }) => rest);
    expect(ingredientNeed(plain[0], plain)).toBe('main');
    expect(ingredientNeed(plain[1], plain)).toBe('extra');
  });
});
