import { FOOD_PHOTOS, recipePhotoFor } from '@/components/Brand';
import { ingredientIcon } from '@/components/domain';
import { resolveIngredientKind } from '@/components/IngredientArt';

declare const __dirname: string;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as {
  existsSync(p: string): boolean;
  readdirSync(p: string): string[];
  readFileSync(p: string, enc: 'utf8'): string;
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as {
  join(...parts: string[]): string;
  resolve(...parts: string[]): string;
};

const KB_DIR = path.resolve(__dirname, '../../../data/kb');
const RECIPES_DIR = path.join(KB_DIR, 'recipes');
const INGREDIENTS_YAML = path.join(KB_DIR, 'ingredients.yaml');

const CANH_PHOTOS = new Set<unknown>([
  FOOD_PHOTOS.canhChua,
  FOOD_PHOTOS.canhRauXanh,
  FOOD_PHOTOS.canhCua,
  FOOD_PHOTOS.canhKhoQua,
  FOOD_PHOTOS.canhBiDo,
  FOOD_PHOTOS.canhBiDao,
  FOOD_PHOTOS.canhHamXuong,
  FOOD_PHOTOS.canhTrungCaChua,
  FOOD_PHOTOS.canhDauPhuNam,
]);

const MEAT_FISH_PHOTOS = new Set<unknown>([
  FOOD_PHOTOS.caramelPork,
  FOOD_PHOTOS.caramelTrout,
  FOOD_PHOTOS.seabassGinger,
  FOOD_PHOTOS.caHapGung,
  FOOD_PHOTOS.gaLuoc,
  FOOD_PHOTOS.gaKhoGung,
  FOOD_PHOTOS.gaChienNuong,
  FOOD_PHOTOS.vitKhoOm,
  FOOD_PHOTOS.boXao,
  FOOD_PHOTOS.boKho,
  FOOD_PHOTOS.boLucLac,
  FOOD_PHOTOS.boLuoc,
  FOOD_PHOTOS.thitLuoc,
  FOOD_PHOTOS.thitNuongChien,
  FOOD_PHOTOS.suonXaoKho,
  FOOD_PHOTOS.tomRim,
  FOOD_PHOTOS.mucXao,
  FOOD_PHOTOS.haiSanHap,
]);

function stripYamlScalar(raw: string): string {
  const s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  return s;
}

function loadKbRecipes(): { file: string; name_vi: string; slot: string; method: string }[] {
  const out: { file: string; name_vi: string; slot: string; method: string }[] = [];
  for (const slotDir of ['man', 'rau', 'canh']) {
    const dir = path.join(RECIPES_DIR, slotDir);
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir).sort()) {
      if (!file.endsWith('.yaml')) continue;
      const text = fs.readFileSync(path.join(dir, file), 'utf8');
      const nameMatch = text.match(/^name_vi:\s*(.+)$/m);
      const slotMatch = text.match(/^slot:\s*(.+)$/m);
      const methodMatch = text.match(/^method:\s*(.+)$/m);
      if (!nameMatch) continue;
      out.push({
        file: `${slotDir}/${file}`,
        name_vi: stripYamlScalar(nameMatch[1]),
        slot: slotMatch ? stripYamlScalar(slotMatch[1]) : slotDir,
        method: methodMatch ? stripYamlScalar(methodMatch[1]) : '',
      });
    }
  }
  return out;
}

function loadKbIngredients(): { name_vi: string; food_group: string }[] {
  const text = fs.readFileSync(INGREDIENTS_YAML, 'utf8');
  const out: { name_vi: string; food_group: string }[] = [];
  let curName = '';
  for (const line of text.split(/\r?\n/)) {
    const n = line.match(/^- name_vi:\s*(.+)$/);
    if (n) {
      curName = stripYamlScalar(n[1]);
      continue;
    }
    const g = line.match(/^  food_group:\s*(.+)$/);
    if (g && curName) {
      out.push({ name_vi: curName, food_group: stripYamlScalar(g[1]) });
      curName = '';
    }
  }
  return out;
}

describe('Full KB media mapping invariants', () => {
  const recipes = loadKbRecipes();
  const ingredients = loadKbIngredients();

  it('covers 100% of KB recipes with slot-safe, honest dish photos', () => {
    expect(recipes.length).toBeGreaterThanOrEqual(560);

    const missing: string[] = [];
    const wrongCanh: string[] = [];
    const wrongRau: string[] = [];
    const badCaramelPork: string[] = [];
    const badVegetarian: string[] = [];

    for (const r of recipes) {
      const photo = recipePhotoFor(r.name_vi, r.slot, r.method);
      if (!photo) {
        missing.push(`${r.file}: ${r.name_vi}`);
        continue;
      }
      if (r.slot === 'canh' && !CANH_PHOTOS.has(photo)) {
        wrongCanh.push(`${r.file}: ${r.name_vi}`);
      }
      if (r.slot === 'rau' && MEAT_FISH_PHOTOS.has(photo)) {
        wrongRau.push(`${r.file}: ${r.name_vi}`);
      }
      const lower = r.name_vi.toLowerCase();
      if (/\bchay\b/i.test(lower) && (MEAT_FISH_PHOTOS.has(photo) || photo === FOOD_PHOTOS.supLoXao)) {
        badVegetarian.push(`${r.file}: ${r.name_vi}`);
      }
      const hasPork = /(thịt|ba chỉ|chân giò|lưỡi lợn|kho quẹt|giả cầy|lợn|heo)/i.test(lower);
      const isNonPorkMain = /(gà|vịt|bò|cá|tôm|mực|chay|nấm đùi gà|trứng gà)/i.test(lower);
      if (photo === FOOD_PHOTOS.caramelPork && isNonPorkMain && !hasPork) {
        badCaramelPork.push(`${r.file}: ${r.name_vi}`);
      }
    }

    expect(missing).toEqual([]);
    expect(wrongCanh).toEqual([]);
    expect(wrongRau).toEqual([]);
    expect(badVegetarian).toEqual([]);
    expect(badCaramelPork).toEqual([]);

    // Regression checks for mắm tép dishes (must map to pork photos, not shrimp tomRim)
    expect(recipePhotoFor('Thịt ba chỉ xào mắm tép', 'man')).toBe(FOOD_PHOTOS.thitNuongChien);
    expect(recipePhotoFor('Thịt ba chỉ xào mắm tép', 'man')).not.toBe(FOOD_PHOTOS.tomRim);
    expect(recipePhotoFor('Chân giò luộc chấm mắm tép', 'man')).toBe(FOOD_PHOTOS.thitLuoc);
    expect(recipePhotoFor('Chân giò luộc chấm mắm tép', 'man')).not.toBe(FOOD_PHOTOS.tomRim);
    expect(recipePhotoFor('Mắm tép chưng thịt', 'man')).toBe(FOOD_PHOTOS.caramelPork);
    expect(recipePhotoFor('Mắm tép chưng thịt', 'man')).not.toBe(FOOD_PHOTOS.tomRim);
  });

  it('keeps IngredientArt and ingredientIcon free of diacritic and cross-group mismatches', () => {
    expect(ingredients.length).toBeGreaterThanOrEqual(1000);

    const artMismatches: string[] = [];
    const iconMismatches: string[] = [];
    for (const ing of ingredients) {
      const kind = resolveIngredientKind(ing.name_vi, ing.food_group);
      const icon = ingredientIcon(ing.name_vi, ing.food_group);
      const fg = ing.food_group;

      const artOk =
        (fg === 'trai_cay' && kind === 'fruit') ||
        (fg === 'sua' && kind === 'dairy') ||
        (fg === 'thit' && kind === 'pork') ||
        (fg === 'gia_cam' && kind === 'poultry') ||
        (fg === 'ca' && kind === 'fish') ||
        (fg === 'hai_san' && kind === 'seafood') ||
        (fg === 'nam' && kind === 'mushroom') ||
        (fg === 'trung' && kind === 'egg') ||
        ((fg === 'ngu_coc' || fg === 'hat') && kind === 'grain') ||
        (fg === 'dau_do' && (kind === 'grain' || kind === 'tofu' || kind === 'dairy')) ||
        ((fg === 'rau_la' || fg === 'rau_thom') && (kind === 'leafy' || kind === 'cabbage' || kind === 'scallion')) ||
        ((fg === 'rau_cu_qua' || fg === 'cu_khoai') && (kind === 'carrot' || kind === 'tomato' || kind === 'cabbage' || kind === 'garlic')) ||
        ((fg === 'gia_vi' || fg === 'dau_mo' || fg === 'gia_vi_dong_vat' || fg === 'do_an_vat') &&
          (kind === 'seasoning' || kind === 'garlic' || kind === 'scallion'));

      if (!artOk) artMismatches.push(`${ing.name_vi} (${fg}) -> ${kind}`);

      const iconOk =
        (fg === 'trung' && icon === 'egg') ||
        ((fg === 'ca' || fg === 'hai_san') && icon === 'fish') ||
        ((fg === 'thit' || fg === 'gia_cam') && icon === 'meat') ||
        ((fg === 'rau_la' || fg === 'rau_thom') && icon === 'leaf') ||
        ((fg === 'rau_cu_qua' || fg === 'cu_khoai' || fg === 'nam') && icon === 'carrot') ||
        (fg === 'dau_do' && (icon === 'meat' || icon === 'pot')) ||
        (['trai_cay', 'sua', 'ngu_coc', 'hat', 'gia_vi', 'dau_mo', 'gia_vi_dong_vat', 'do_an_vat'].includes(fg) && icon === 'pot');

      if (!iconOk) iconMismatches.push(`${ing.name_vi} (${fg}) -> ${icon}`);
    }

    expect(artMismatches).toEqual([]);
    expect(iconMismatches).toEqual([]);

    // Regression checks when food_group_code is absent
    expect(resolveIngredientKind('mồng tơi')).toBe('leafy');
    expect(resolveIngredientKind('sầu riêng')).toBe('fruit');
    expect(resolveIngredientKind('tỏi gà')).toBe('poultry');
    expect(resolveIngredientKind('dưa hấu')).toBe('fruit');
    expect(resolveIngredientKind('óc bò')).toBe('pork');
    expect(resolveIngredientKind('tương cà')).toBe('seasoning');
    expect(resolveIngredientKind('bột cà ri')).toBe('seasoning');
    expect(resolveIngredientKind('bột ngọt')).toBe('seasoning');
    expect(resolveIngredientKind('mẻ')).toBe('seasoning');
    expect(resolveIngredientKind('rau chân vịt')).toBe('leafy');
    expect(resolveIngredientKind('đậu gà')).toBe('grain');
    expect(resolveIngredientKind('sữa dê tươi tiệt trùng')).toBe('dairy');
    expect(resolveIngredientKind('gầu nạm bò')).toBe('pork');
    expect(resolveIngredientKind('nam việt quất')).toBe('fruit');
    expect(resolveIngredientKind('gạo đen cẩm')).toBe('grain');
    expect(resolveIngredientKind('bột mì nguyên cám')).toBe('grain');
  });
});
