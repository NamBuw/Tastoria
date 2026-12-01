import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { api, call, isCode, type Schemas } from '@/api/client';
import { errorText } from '@/api/errors';
import { useSession } from '@/auth/session';
import { Icon } from '@/components/domain';
import { AddLotSheet, IngredientSearch } from '@/components/pantryForms';
import { Button, Chip, Columns, Empty, ErrorBox, Field, Loading, Notice, Row, Screen, Sheet, T } from '@/components/ui';
import { useCatalog } from '@/lib/catalog';
import { fetchAllPages, qk, useReference } from '@/lib/queries';
import { font, space, useScaled, useTheme } from '@/theme';

type ShoppingItem = Schemas['ShoppingItem'];
const MERGE = { headers: { 'Content-Type': 'application/merge-patch+json' } };

function quantityToGrams(
  qty: Schemas['QuantityInput'],
  ing: Schemas['Ingredient'],
  ref?: Schemas['ReferenceData'],
): number {
  if ('g_min' in qty) return Math.max(1, Math.round(qty.g_min));
  if ('count' in qty) {
    const unit = ing.units.find((u) => u.unit_code === qty.unit_code);
    return Math.max(1, Math.round(qty.count * (unit?.grams_per_unit ?? 50)));
  }
  const lv = ref?.qty_levels.find((l) => l.food_group_code === ing.food_group_code && l.level === qty.qty_level);
  if (lv) return Math.max(1, Math.round((lv.g_min + lv.g_max) / 2));
  return qty.qty_level === 'it' ? 100 : qty.qty_level === 'nhieu' ? 400 : 200;
}

/** Shared body for Đi chợ (usable standalone at /di-cho and inline inside Tủ lạnh). */
/** Shopping list: items to buy, items bought, and moving them into the fridge. */
export function ShoppingListBody() {
  const { c } = useTheme();
  const k = useScaled();
  const qc = useQueryClient();
  const { status } = useSession();
  const catalog = useCatalog();
  const ref = useReference();

  const list = useQuery({
    queryKey: qk.shopping,
    enabled: status === 'signedIn',
    queryFn: () =>
      fetchAllPages((cursor) =>
        call(api.GET('/shopping-items', { params: { query: { status: ['open', 'bought'], cursor, limit: 100 } } })),
      ),
  });

  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [fallback, setFallback] = useState<{ item: ShoppingItem; ingredient: Schemas['Ingredient'] } | null>(null);

  const patch = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Schemas['ShoppingItemPatch'] }) =>
      call(api.PATCH('/shopping-items/{id}', { params: { path: { id } }, body, ...MERGE })),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.shopping }),
  });

  const toPantry = useMutation({
    mutationFn: async ({ item, body }: { item: ShoppingItem; body: Schemas['ShoppingItemToPantryRequest'] }) => {
      setBusyId(item.id);
      return call(api.POST('/shopping-items/{id}/to-pantry', { params: { path: { id: item.id } }, body }));
    },
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: qk.shopping });
      qc.invalidateQueries({ queryKey: ['lots'] });
      setToast(`Đã cho ${vars.item.ingredient_name_vi} vào Tủ lạnh`);
    },
    onSettled: () => setBusyId(null),
  });

  const resolveIngredientForItem = async (item: ShoppingItem): Promise<Schemas['Ingredient']> => {
    const cached = catalog.ingredients.get(item.ingredient_id);
    if (cached) return cached;
    try {
      const r = await call(api.GET('/ingredients', { params: { query: { q: item.ingredient_name_vi, limit: 12 } } }));
      const found = r.items.find((x) => x.id === item.ingredient_id) ?? r.items[0];
      if (found) return found;
    } catch {
      // fall through
    }
    return {
      id: item.ingredient_id,
      name_vi: item.ingredient_name_vi,
      food_group_code: 'khac',
      is_staple: false,
      countable: false,
      shelf_life_days: null,
      allergen_codes: [],
      units: [],
      synonyms: [],
    };
  };

  const openFallbackSheet = async (item: ShoppingItem) => {
    toPantry.reset();
    const ing = await resolveIngredientForItem(item);
    setFallback({ item, ingredient: ing });
  };

  const handleToPantryPress = async (item: ShoppingItem) => {
    if (item.qty_g == null) {
      await openFallbackSheet(item);
      return;
    }
    try {
      await toPantry.mutateAsync({ item, body: {} });
    } catch (e) {
      if (isCode(e, 'validation_error') || isCode(e, 'qty_required')) {
        await openFallbackSheet(item);
      }
    }
  };

  const items = list.data?.items ?? [];
  const open = items.filter((i) => i.status === 'open');
  const bought = items.filter((i) => i.status === 'bought');
  const batchable = bought.filter((i) => i.qty_g != null);

  const handleBatch = async () => {
    if (!batchable.length) return;
    setBatchBusy(true);
    try {
      let ok = 0;
      let fail = 0;
      for (const item of batchable) {
        try {
          await call(api.POST('/shopping-items/{id}/to-pantry', { params: { path: { id: item.id } }, body: {} }));
          ok += 1;
        } catch {
          fail += 1;
        }
      }
      qc.invalidateQueries({ queryKey: qk.shopping });
      qc.invalidateQueries({ queryKey: ['lots'] });
      setToast(
        fail > 0
          ? `Đã cho ${ok} món vào Tủ lạnh, ${fail} món chưa chuyển được.`
          : `Đã cho tất cả ${ok} món vào Tủ lạnh.`,
      );
    } finally {
      setBatchBusy(false);
    }
  };

  const qtyLine = (i: ShoppingItem) =>
    [i.qty_g ? `~${Math.round(i.qty_g)} g` : null, i.note, i.source_meal_plan_item_id ? 'cho mâm' : null].filter(Boolean).join(' · ');

  const row = (i: ShoppingItem, done: boolean) => (
    <View key={i.id} style={[styles.row, { borderRadius: k(18), padding: k(12), gap: k(12), backgroundColor: c.surfaceCard, borderColor: c.hairline }]}>
      <Pressable
        testID={done ? undefined : `shop-item-${i.ingredient_name_vi}`}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={done ? `Bỏ đánh dấu đã mua ${i.ingredient_name_vi}` : `Đánh dấu đã mua ${i.ingredient_name_vi}`}
        onPress={() => patch.mutate({ id: i.id, body: { status: done ? 'open' : 'bought' } })}
        hitSlop={6}
        style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: k(12) }}>
        <View
          style={[
            styles.tick,
            { width: k(30), height: k(30), borderColor: done ? c.herb : c.border, backgroundColor: done ? c.herb : 'transparent' },
          ]}>
          {done ? <Icon name="check" size={18} color="#FFFFFF" /> : null}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            numberOfLines={1}
            style={{
              fontFamily: font.semibold,
              fontSize: k(18),
              lineHeight: k(24),
              color: done ? c.muted : c.text,
              textDecorationLine: done ? 'line-through' : 'none',
            }}>
            {i.ingredient_name_vi}
          </Text>
          {qtyLine(i) ? <Text style={{ fontFamily: font.regular, fontSize: k(14), color: c.muted }}>{qtyLine(i)}</Text> : null}
        </View>
      </Pressable>
      <Pressable
        testID={`shop-to-pantry-${i.ingredient_name_vi}`}
        accessibilityRole="button"
        accessibilityLabel={`Cất ${i.ingredient_name_vi} vào tủ`}
        onPress={() => void handleToPantryPress(i)}
        disabled={busyId === i.id && toPantry.isPending}
        style={({ pressed }) => [
          styles.pill,
          { height: k(36), paddingHorizontal: k(12), backgroundColor: done ? (pressed ? c.herb : c.herbSoft) : pressed ? c.surfaceAlt : 'transparent', borderColor: done ? c.herbSoft : c.hairline },
        ]}>
        <Icon name="box" size={16} color={done ? c.herb : c.muted} />
        <Text style={{ fontFamily: font.semibold, fontSize: k(13), color: done ? c.herb : c.muted }}>Vào tủ</Text>
      </Pressable>
      {!done ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Bỏ ${i.ingredient_name_vi} khỏi danh sách`}
          onPress={() => patch.mutate({ id: i.id, body: { status: 'dropped' } })}
          hitSlop={6}
          style={({ pressed }) => [styles.pill, { width: k(36), height: k(36), backgroundColor: pressed ? c.surfaceAlt : 'transparent', borderColor: 'transparent' }]}>
          <Icon name="trash" size={18} color={c.muted} />
        </Pressable>
      ) : null}
    </View>
  );

  const openSection = open.length ? (
    <View style={{ gap: k(10) }}>
      <Text accessibilityRole="header" style={{ fontFamily: font.displaySemibold, fontSize: k(22), color: c.text }}>
        Cần mua <Text style={{ color: c.accent }}>{open.length}</Text>
      </Text>
      {open.map((i) => row(i, false))}
    </View>
  ) : null;

  const boughtSection = bought.length ? (
    <View style={{ gap: k(10) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: k(8) }}>
        <Text accessibilityRole="header" style={{ fontFamily: font.displaySemibold, fontSize: k(22), color: c.text }}>
          Đã mua <Text style={{ color: c.herb }}>{bought.length}</Text>
        </Text>
        {batchable.length > 1 ? (
          <Button label="Cất tất cả vào tủ" kind="secondary" compact loading={batchBusy} onPress={() => void handleBatch()} />
        ) : null}
      </View>
      {bought.map((i) => row(i, true))}
    </View>
  ) : null;

  return (
    <View style={{ gap: space.lg }}>
      <Button
        label="Thêm đồ cần mua"
        testID="shop-add"
        icon={<Icon name="plus" size={18} color={c.onAccent} />}
        onPress={() => setAdding(true)}
        style={{ minHeight: k(52), borderRadius: k(16) }}
      />

      <View accessibilityLiveRegion="polite">
        {toast ? (
          <Notice tone="ok">
            <T>{toast}</T>
          </Notice>
        ) : null}
      </View>

      {list.isLoading ? <Loading /> : null}
      {list.error ? <ErrorBox message={errorText(list.error)} onRetry={() => list.refetch()} /> : null}
      {patch.error ? <ErrorBox message={errorText(patch.error)} /> : null}
      {toPantry.error && !isCode(toPantry.error, 'validation_error', 'qty_required') ? <ErrorBox message={errorText(toPantry.error)} /> : null}

      {list.data && !items.length ? (
        <Empty
          title="Danh sách đi chợ đang trống"
          body="Thêm nguyên liệu cần mua tại đây, hoặc bấm + Đi chợ trực tiếp trên trang chi tiết món ăn."
          action={<Button label="Thêm đồ cần mua" onPress={() => setAdding(true)} />}
        />
      ) : null}

      <Columns split={[1, 1]} left={openSection} right={boughtSection} />

      <AddSheet visible={adding} onClose={() => setAdding(false)} />

      {fallback ? (
        <AddLotSheet
          visible
          title={`Cho ${fallback.item.ingredient_name_vi} vào Tủ lạnh`}
          initialIngredient={fallback.ingredient}
          onClose={() => setFallback(null)}
          onCustomSubmit={async (body) => {
            const qty_g = quantityToGrams(body.quantity, fallback.ingredient, ref.data);
            await call(
              api.POST('/shopping-items/{id}/to-pantry', {
                params: { path: { id: fallback.item.id } },
                body: { qty_g: qty_g || 200, acquired_at: body.acquired_at ?? null },
              }),
            );
            qc.invalidateQueries({ queryKey: qk.shopping });
            qc.invalidateQueries({ queryKey: ['lots'] });
            setToast(`Đã cho ${fallback.item.ingredient_name_vi} vào Tủ lạnh`);
            setFallback(null);
          }}
        />
      ) : null}
    </View>
  );
}

/** Danh sách đi chợ (/di-cho): a page pushed over the tabs, titled and with back by the stack header. */
export default function Shopping() {
  return (
    <Screen testID="screen-shopping">
      <ShoppingListBody />
    </Screen>
  );
}

function AddSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [ing, setIng] = useState<Schemas['Ingredient'] | null>(null);
  const [grams, setGrams] = useState('');
  const [note, setNote] = useState('');
  const trimmedGrams = grams.trim();
  const parsedGrams = trimmedGrams ? Number(trimmedGrams) : null;
  const invalidGrams = trimmedGrams !== '' && (parsedGrams === null || !Number.isFinite(parsedGrams) || parsedGrams <= 0);
  const add = useMutation({
    mutationFn: () =>
      call(
        api.POST('/shopping-items', {
          body: { ingredient_id: ing!.id, qty_g: parsedGrams && parsedGrams > 0 ? parsedGrams : null, note: note.trim() || null },
        }),
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.shopping });
      setIng(null);
      setGrams('');
      setNote('');
      onClose();
    },
  });
  return (
    <Sheet visible={visible} onClose={onClose} title="Thêm đồ cần mua">
      <IngredientSearch onPick={setIng} picked={ing} />
      <Field
        label="Khoảng bao nhiêu gam (không bắt buộc)"
        value={grams}
        onChangeText={(v) => setGrams(v.replace(/[^0-9]/g, ''))}
        keyboardType="number-pad"
        inputMode="numeric"
        error={invalidGrams ? 'Khối lượng phải lớn hơn 0 gam.' : undefined}
      />
      <Row gap={space.xs}>
        {(['100', '250', '500', '1000'] as const).map((preset) => (
          <Chip
            key={preset}
            label={preset === '1000' ? '1 kg' : `${preset} g`}
            selected={grams === preset}
            onPress={() => setGrams(preset)}
          />
        ))}
      </Row>
      <Field label="Ghi chú (không bắt buộc)" value={note} onChangeText={setNote} maxLength={500} placeholder="VD: 1 bó nhỏ, loại ngon…" />
      {add.error ? <ErrorBox message={errorText(add.error)} /> : null}
      <Button label="Thêm" onPress={() => add.mutate()} disabled={!ing || invalidGrams} loading={add.isPending} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: 1 },
  tick: { borderRadius: 999, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 999, borderWidth: 1 },
});
