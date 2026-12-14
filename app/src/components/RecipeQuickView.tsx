import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { api, call } from '@/api/client';
import { errorText } from '@/api/errors';
import { useSession } from '@/auth/session';
import { qk, useLots, useSettings } from '@/lib/queries';
import { type NeedRow, recipeNeeds, recipeSubs, useRecipeTicks } from '@/lib/recipeNeeds';
import { FONT, TYPE, useScaled, useTheme } from '@/theme';

import { Icon } from './domain';
import { ErrorBox, Skeleton, Stepper } from './ui';

/**
 * A recipe inside the detail card: pick how many people, tick the ingredients you already have (the
 * fridge pre-ticks what it covers) and send the rest to Đi chợ in one tap. The steps live on the
 * recipe page, opened at the same head-count.
 * Uses the same cache key as the recipe page, so opening that page afterwards loads nothing again.
 */
export function RecipeQuickView({
  recipeId,
  baseServings,
  onPersonsChange,
}: {
  recipeId: string;
  baseServings: number;
  /** Told the head-count in use, so "Xem cách làm" can open the recipe page at the same size. */
  onPersonsChange?: (n: number) => void;
}) {
  const { c } = useTheme();
  const k = useScaled();
  const qc = useQueryClient();
  const { status } = useSession();
  const settings = useSettings();
  const lots = useLots();
  const [persons, setPersons] = useState<number | null>(null);
  const [added, setAdded] = useState(false);
  // What the cook says they have (their ticks win over the fridge), shared with the recipe page.
  const [ticks, toggleTick] = useRecipeTicks(recipeId);

  const q = useQuery({
    queryKey: qk.recipe(recipeId),
    enabled: status === 'signedIn',
    queryFn: () => call(api.GET('/recipes/{id}', { params: { path: { id: recipeId } } })),
  });

  const have = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of lots.data?.items ?? []) m.set(l.ingredient_id, (m.get(l.ingredient_id) ?? 0) + l.balance_g_max);
    return m;
  }, [lots.data]);

  const r = q.data;
  const servings = r?.servings ?? baseServings;
  const n = persons ?? settings.data?.default_persons ?? servings;
  const scale = n / Math.max(1, servings);
  const { rows, missingMain, missingExtra, canCook } = recipeNeeds(
    r?.ingredients ?? [],
    scale,
    lots.data ? have : null,
    ticks,
    recipeSubs(recipeId),
  );
  const missing = [...missingMain, ...missingExtra];
  useEffect(() => {
    onPersonsChange?.(n);
  }, [n, onPersonsChange]);
  const toggle = (id: string, has: boolean) => {
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
    setAdded(false);
    toggleTick(id, has);
  };

  const shop = useMutation({
    mutationFn: () =>
      Promise.all(
        missing.map((x) => call(api.POST('/shopping-items', { body: { ingredient_id: x.ingredient_id, qty_g: x.shortG } }))),
      ),
    onSuccess: () => {
      setAdded(true);
      qc.invalidateQueries({ queryKey: qk.shopping });
    },
  });

  if (q.isLoading) {
    return (
      <View style={{ gap: k(10) }}>
        <Skeleton height={k(56)} r={16} />
        <Skeleton height={k(160)} r={16} />
      </View>
    );
  }
  if (q.error || !r) return <ErrorBox message={errorText(q.error)} onRetry={() => q.refetch()} />;

  return (
    <View style={{ gap: k(16) }} testID="recipe-quick-view">
      <View style={[styles.persons, { borderRadius: k(16), paddingLeft: k(14), paddingRight: k(4), paddingVertical: k(4), backgroundColor: c.bg, borderWidth: 1, borderColor: c.hairline }]}>
        <Text numberOfLines={1} style={{ flex: 1, minWidth: 0, ...FONT.semibold, fontSize: k(TYPE.body.fontSize), lineHeight: k(21), color: c.text }}>Số người</Text>
        <Stepper label="Số người ăn" hideLabel value={n} onChange={setPersons} min={1} max={10} testID="quick-persons" />
      </View>

      <View style={{ gap: k(2) }}>
        <Text accessibilityRole="header" style={{ ...FONT.display, fontSize: k(TYPE.h2.fontSize), lineHeight: k(TYPE.h2.lineHeight), color: c.text }}>
          Bạn đang có gì?
        </Text>
        <Text style={{ ...FONT.regular, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.muted }}>
          Tích vào nguyên liệu nhà đang có sẵn.
        </Text>
        <Group title="Nguyên liệu chính" rows={rows.filter((x) => x.need === 'main')} onToggle={toggle} />
        <Group title="Gia vị & phụ (thiếu vẫn nấu được)" rows={rows.filter((x) => x.need === 'extra')} onToggle={toggle} />
      </View>

      <View
        testID="quick-verdict"
        style={[styles.shop, { borderRadius: k(14), padding: k(12), backgroundColor: canCook ? c.herbSoft : c.warnSoft }]}>
        <Icon name={canCook ? 'check' : 'alert-triangle'} size={18} color={canCook ? c.herb : c.warn} />
        <Text style={{ flex: 1, ...FONT.semibold, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: canCook ? c.herb : c.warn }}>
          {canCook
            ? missingExtra.length
              ? `Nấu được rồi, thiếu ${names(missingExtra)} cũng không sao`
              : 'Nấu được rồi'
            : `Cần có ${names(missingMain)} mới nấu được`}
        </Text>
      </View>
      {missing.length ? (
        <Pressable
          testID="quick-shop-missing"
          accessibilityRole="button"
          disabled={added || shop.isPending}
          onPress={() => shop.mutate()}
          style={({ pressed }) => [styles.shop, { marginTop: -k(6), borderRadius: k(14), padding: k(12), borderWidth: 1, borderColor: c.hairline, backgroundColor: pressed ? c.surfaceAlt : c.surfaceCard }]}>
          <Icon name={added ? 'check' : 'cart'} size={18} color={added ? c.herb : c.text} />
          <Text style={{ flex: 1, ...FONT.semibold, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: added ? c.herb : c.text }}>
            {added ? `Đã thêm ${missing.length} món vào Đi chợ` : `Thêm ${missing.length} món còn thiếu vào Đi chợ`}
          </Text>
        </Pressable>
      ) : null}
      {shop.error ? <ErrorBox message={errorText(shop.error)} /> : null}
    </View>
  );
}

/** "đậu phụ, cà chua và 1 món khác" */
function names(rows: readonly { name_vi: string }[]) {
  const shown = rows.slice(0, 2).map((x) => x.name_vi);
  return rows.length > 2 ? `${shown.join(', ')} và ${rows.length - 2} món khác` : shown.join(' và ');
}

/** One block of tickable ingredients with a small heading. */
function Group({ title, rows, onToggle }: { title: string; rows: readonly NeedRow[]; onToggle: (id: string, has: boolean) => void }) {
  const { c } = useTheme();
  const k = useScaled();
  if (!rows.length) return null;
  return (
    <View style={{ marginTop: k(12) }}>
      <Text style={{ ...FONT.semibold, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.muted, marginBottom: k(4) }}>{title}</Text>
      {rows.map((i, idx) => (
        <Pressable
          key={i.ingredient_id}
          testID={`quick-have-${i.ingredient_id}`}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: i.has }}
          accessibilityLabel={`${i.name_vi}, ${i.is_staple ? 'vừa đủ' : `${i.scaledGrams} gam`}`}
          onPress={() => onToggle(i.ingredient_id, i.has)}
          style={({ pressed }) => [styles.ing, { paddingVertical: k(10), borderTopWidth: idx ? 1 : 0, borderTopColor: c.hairline, opacity: pressed ? 0.7 : 1 }]}>
          <View
            style={[
              styles.tick,
              { width: k(26), height: k(26), borderRadius: k(8), borderColor: i.has ? c.herb : c.border, backgroundColor: i.has ? c.herb : 'transparent' },
            ]}>
            {i.has ? <Icon name="check" size={16} color={c.onLime} /> : null}
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={{ ...FONT.medium, fontSize: k(TYPE.body.fontSize), lineHeight: k(21), color: c.text }}>
              {i.name_vi}
              {i.is_optional ? <Text style={{ color: c.muted }}> (tuỳ chọn)</Text> : null}
            </Text>
            {i.substitute ? (
              <Text testID={`quick-sub-${i.ingredient_id}`} style={{ ...FONT.medium, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.info }}>
                Dùng {i.substitute} trong tủ thay
              </Text>
            ) : null}
            {i.low ? <Text style={{ ...FONT.regular, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.muted }}>Tủ còn ít, nấu ít hơn cũng được</Text> : null}
          </View>
          <Text style={{ ...FONT.semibold, fontSize: k(TYPE.body.fontSize), lineHeight: k(21), color: c.muted, fontVariant: ['tabular-nums'] }}>
            {i.is_staple ? 'vừa đủ' : `${i.scaledGrams} g`}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  persons: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ing: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tick: { borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  shop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
