import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { api, call, isCode, type Schemas } from '@/api/client';
import { errorText } from '@/api/errors';
import { useSession } from '@/auth/session';
import { capitalizeVi, Icon } from '@/components/domain';
import { IngredientArt, ingredientStageTone, resolveIngredientKind } from '@/components/IngredientArt';
import { AddLotSheet, IngredientSearch } from '@/components/pantryForms';
import { Button, Chip, Columns, Empty, ErrorBox, Field, Loading, Notice, Row, Screen, Sheet, T } from '@/components/ui';
import { useCatalog } from '@/lib/catalog';
import { fetchAllPages, qk, useReference } from '@/lib/queries';
import { FONT, radius, SHADOW, space, TYPE, useScaled, useTheme } from '@/theme';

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
  const { c, scheme } = useTheme();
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
    [i.qty_g ? `~${Math.round(i.qty_g)} g` : null, i.note, i.source_meal_plan_item_id ? 'cho mâm' : null].filter(Boolean).join(', ');

  const row = (i: ShoppingItem, done: boolean) => {
    const ing = i.ingredient_id ? catalog.ingredients.get(i.ingredient_id) : undefined;
    const artStage = ingredientStageTone(resolveIngredientKind(i.ingredient_name_vi, ing?.food_group_code), scheme);
    return (
      <View
        key={i.id}
        style={[
          styles.row,
          {
            borderRadius: k(16),
            padding: k(10),
            gap: k(8),
            backgroundColor: c.surfaceCard,
            borderColor: c.hairline,
            boxShadow: scheme === 'light' ? SHADOW.card : 'none',
          },
        ]}>
        <Pressable
          testID={done ? undefined : `shop-item-${i.ingredient_name_vi}`}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: done }}
          accessibilityLabel={done ? `Bỏ đánh dấu đã mua ${i.ingredient_name_vi}` : `Đánh dấu đã mua ${i.ingredient_name_vi}`}
          onPress={() => {
            if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
            patch.mutate({ id: i.id, body: { status: done ? 'open' : 'bought' } });
          }}
          hitSlop={6}
          style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: k(8) }}>
          <View
            style={[
              styles.tick,
              { width: k(24), height: k(24), borderColor: done ? c.herb : c.border, backgroundColor: done ? c.herb : 'transparent', flexShrink: 0 },
            ]}>
            {done ? <Icon name="check" size={14} color={c.onLime} /> : null}
          </View>
          <View
            style={{
              width: k(38),
              height: k(38),
              borderRadius: k(11),
              backgroundColor: artStage.bg,
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              opacity: done ? 0.55 : 1,
            }}>
            <IngredientArt name={i.ingredient_name_vi} foodGroupCode={ing?.food_group_code} size={k(28)} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text
              numberOfLines={2}
              style={{
                ...FONT.semibold,
                fontSize: k(TYPE.body.fontSize),
                lineHeight: k(21),
                color: done ? c.muted : c.text,
                textDecorationLine: done ? 'line-through' : 'none',
              }}>
              {capitalizeVi(i.ingredient_name_vi)}
            </Text>
            {qtyLine(i) ? (
              <Text
                numberOfLines={1}
                style={{ ...FONT.regular, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.muted, fontVariant: ['tabular-nums'] }}>
                {qtyLine(i)}
              </Text>
            ) : null}
          </View>
        </Pressable>
      <Pressable
        testID={`shop-to-pantry-${i.ingredient_name_vi}`}
        accessibilityRole="button"
        accessibilityLabel={`Cất ${i.ingredient_name_vi} vào tủ`}
        onPress={() => void handleToPantryPress(i)}
        disabled={busyId === i.id && toPantry.isPending}
        hitSlop={5}
        style={({ pressed }) => [
          styles.pill,
          {
            minHeight: k(34),
            paddingHorizontal: k(10),
            flexShrink: 0,
            backgroundColor: done ? c.herbSoft : pressed ? c.surfaceAlt : c.bg,
            borderColor: done ? c.herbSoft : c.hairline,
            opacity: pressed ? 0.72 : 1,
          },
        ]}>
        <Icon name="box" size={14} color={done ? c.herb : c.text} />
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={1.15}
          style={{ ...FONT.semibold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: done ? c.herb : c.text }}>
          Vào tủ
        </Text>
      </Pressable>
      {!done ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Bỏ ${i.ingredient_name_vi} khỏi danh sách`}
          onPress={() => patch.mutate({ id: i.id, body: { status: 'dropped' } })}
          hitSlop={6}
          style={({ pressed }) => [
            styles.pill,
            { width: k(32), height: k(32), flexShrink: 0, backgroundColor: pressed ? c.surfaceAlt : 'transparent', borderColor: 'transparent' },
          ]}>
          <Icon name="trash" size={16} color={c.muted} />
        </Pressable>
      ) : null}
      </View>
    );
  };

  const openSection = open.length ? (
    <View style={{ gap: k(10) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(8) }}>
        <Text accessibilityRole="header" style={{ ...FONT.display, fontSize: k(TYPE.h2.fontSize), lineHeight: k(TYPE.h2.lineHeight), color: c.text }}>
          Cần mua
        </Text>
        <View style={{ minWidth: k(24), height: k(22), borderRadius: k(11), paddingHorizontal: k(7), backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ ...FONT.bold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.accent, fontVariant: ['tabular-nums'] }}>
            {open.length}
          </Text>
        </View>
      </View>
      {open.map((i) => row(i, false))}
    </View>
  ) : null;

  const boughtSection = bought.length ? (
    <View style={{ gap: k(10) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: k(8) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(8) }}>
          <Text accessibilityRole="header" style={{ ...FONT.display, fontSize: k(TYPE.h2.fontSize), lineHeight: k(TYPE.h2.lineHeight), color: c.text }}>
            Đã mua
          </Text>
          <View style={{ minWidth: k(24), height: k(22), borderRadius: k(11), paddingHorizontal: k(7), backgroundColor: c.herbSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ ...FONT.bold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.herb, fontVariant: ['tabular-nums'] }}>
              {bought.length}
            </Text>
          </View>
        </View>
        {batchable.length > 1 ? (
          <Button
            label="Cất tất cả vào tủ"
            kind="secondary"
            compact
            icon={<Icon name="box" size={15} color={c.herb} />}
            loading={batchBusy}
            onPress={() => void handleBatch()}
            style={{ backgroundColor: c.herbSoft, borderColor: c.herb }}
            labelStyle={{ color: c.herb }}
          />
        ) : null}
      </View>
      {bought.map((i) => row(i, true))}
    </View>
  ) : null;

  return (
    <View style={{ gap: k(space.md) }}>
      {items.length > 0 ? (
        <View
          style={{
            borderRadius: k(16),
            padding: k(12),
            backgroundColor: c.surfaceCard,
            borderWidth: 1,
            borderColor: c.hairline,
            boxShadow: scheme === 'light' ? SHADOW.card : 'none',
            flexDirection: 'row',
            alignItems: 'center',
            gap: k(12),
          }}>
          <View style={{ flex: 1, minWidth: 0, gap: k(6) }}>
            <Text numberOfLines={1} style={{ ...FONT.semibold, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.text, fontVariant: ['tabular-nums'] }}>
              Đã mua {bought.length}/{items.length} món
            </Text>
            <View style={{ height: k(6), borderRadius: 3, backgroundColor: c.surfaceAlt, overflow: 'hidden' }}>
              <View style={{ width: `${Math.round((bought.length / items.length) * 100)}%`, height: '100%', borderRadius: 3, backgroundColor: c.herb }} />
            </View>
          </View>
          <Button
            label="Thêm món"
            testID="shop-add"
            compact
            icon={<Icon name="plus" size={15} color={c.onAccent} />}
            onPress={() => setAdding(true)}
            style={{ flexShrink: 0 }}
          />
        </View>
      ) : (
        <Button
          label="Thêm đồ cần mua"
          testID="shop-add"
          icon={<Icon name="plus" size={18} color={c.onAccent} />}
          onPress={() => setAdding(true)}
          style={{ minHeight: k(48), borderRadius: 14 }}
        />
      )}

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
          body="Thêm nguyên liệu cần mua tại đây, hoặc chạm nút Đi chợ trên trang chi tiết món ăn."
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
  pill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: radius.pill, borderWidth: 1 },
});
