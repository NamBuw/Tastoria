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

describe('recipeNeeds with module A substitutions', () => {
  const egg = { ingredient_id: 'egg', name_vi: 'trứng gà', grams: 150, is_staple: false, is_optional: false, role: 'main' as const };
  const mince = { ingredient_id: 'mince', name_vi: 'thịt băm', grams: 150, is_staple: false, is_optional: false, role: 'main' as const };
  const subs = { mince: { id: 'pork', name: 'thịt lợn xay tươi' } };

  it('counts a missing ingredient as had when its substitute is in the fridge', () => {
    const fridge = new Map([['egg', 300], ['pork', 200]]);
    const r = recipeNeeds([egg, mince], 1, fridge, {}, subs);
    expect(r.canCook).toBe(true);
    expect(r.rows.find((x) => x.ingredient_id === 'mince')).toMatchObject({ has: true, substitute: 'thịt lợn xay tươi', low: false });
  });

  it('does not use the substitute when it is gone or the cook unticked the ingredient', () => {
    expect(recipeNeeds([egg, mince], 1, new Map([['egg', 300]]), {}, subs).canCook).toBe(false);
    const unticked = recipeNeeds([egg, mince], 1, new Map([['egg', 300], ['pork', 200]]), { mince: false }, subs);
    expect(unticked.canCook).toBe(false);
    expect(unticked.rows.find((x) => x.ingredient_id === 'mince')?.substitute).toBeUndefined();
  });
});
