import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { memo, useEffect, useMemo, useState } from 'react';
import { FlatList, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, type TextStyle, View } from 'react-native';

import { api, ApiError, call, type Schemas } from '@/api/client';
import { errorText } from '@/api/errors';
import { useSession } from '@/auth/session';
import { recipePhotoFor } from '@/components/Brand';
import { Icon, SLOT_LABEL } from '@/components/domain';
import { RecipePhoto } from '@/components/RecipePhoto';
import { Button, Card, Chip, Empty, ErrorBox, Loading, Notice, Row, Screen, T } from '@/components/ui';
import { useCatalog } from '@/lib/catalog';
import { qk, useLots, useReference } from '@/lib/queries';
import { FONT, radius, SHADOW, space, TOUCH, TYPE, useLayout, useScaled, useTheme } from '@/theme';

type RecipeSummary = Schemas['RecipeSummary'];
type SlotFilter = 'all' | 'man' | 'rau' | 'canh';

function norm(s: string) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

const RecipeCard = memo(function RecipeCard({
  recipe,
  methodName,
  multiCol,
  onPress,
}: {
  recipe: RecipeSummary;
  methodName: string;
  multiCol: boolean;
  onPress: () => void;
}) {
  const { c, scheme } = useTheme();
  const k = useScaled();
  const ratio = recipe.pantry_match_ratio;
  const fullMatch = ratio != null && ratio >= 1;
  const hasPhoto = Boolean(recipePhotoFor(recipe.name_vi, recipe.slot, recipe.method_code));
  const slotIcon = recipe.slot === 'rau' ? 'leaf' : recipe.slot === 'canh' ? 'pot' : 'meat';

  const matchPill =
    ratio != null ? (
      <View
        style={{
          backgroundColor: fullMatch ? c.herbSoft : c.warnSoft,
          borderRadius: radius.pill,
          paddingHorizontal: k(10),
          paddingVertical: 3,
        }}>
        <Text style={{ ...FONT.semibold, fontSize: k(11), lineHeight: k(15), color: fullMatch ? c.herb : c.warn, fontVariant: ['tabular-nums'] }}>
          {fullMatch ? 'Đủ đồ' : `${Math.round(ratio * 100)}% đồ`}
        </Text>
      </View>
    ) : null;

  return (
    <Pressable
      testID="explore-recipe-card"
      accessibilityRole="button"
      accessibilityLabel={`Xem món ${recipe.name_vi}`}
      onPress={onPress}
      style={({ pressed }) => [
        multiCol ? { flex: 1, minWidth: 0 } : undefined,
        { minHeight: TOUCH, opacity: pressed ? 0.92 : 1 },
      ]}>
      <Card
        style={{
          borderRadius: k(20),
          padding: 0,
          overflow: 'hidden',
          gap: 0,
          flex: multiCol ? 1 : undefined,
          justifyContent: 'space-between',
          boxShadow: scheme === 'light' ? SHADOW.card : 'none',
        }}>
        {hasPhoto ? (
          <View style={{ position: 'relative' }}>
            <RecipePhoto
              name={recipe.name_vi}
              slot={recipe.slot}
              methodCode={recipe.method_code}
              style={{ width: '100%', height: k(148), backgroundColor: c.surfaceAlt }}
              accessibilityLabel={recipe.name_vi}
            />
            <View
              style={{
                position: 'absolute',
                top: k(10),
                left: k(10),
                borderRadius: radius.pill,
                paddingHorizontal: k(10),
                paddingVertical: 3,
                backgroundColor: scheme === 'light' ? 'rgba(255, 253, 249, 0.92)' : 'rgba(28, 22, 18, 0.88)',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
              }}>
              <Icon name={slotIcon} size={12} color={c.accent} />
              <Text style={{ ...FONT.semibold, fontSize: k(11), lineHeight: k(15), color: c.accent }}>
                {SLOT_LABEL[recipe.slot]}
              </Text>
            </View>
            {matchPill ? <View style={{ position: 'absolute', top: k(10), right: k(10) }}>{matchPill}</View> : null}
          </View>
        ) : (
          <View
            style={{
              paddingHorizontal: k(14),
              paddingTop: k(14),
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: k(8),
            }}>
            <View
              style={{
                borderRadius: radius.pill,
                paddingHorizontal: k(10),
                paddingVertical: 3,
                backgroundColor: c.accentSoft,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
              }}>
              <Icon name={slotIcon} size={12} color={c.accent} />
              <Text style={{ ...FONT.semibold, fontSize: k(11), lineHeight: k(15), color: c.accent }}>
                {SLOT_LABEL[recipe.slot]}
              </Text>
            </View>
            {matchPill}
          </View>
        )}
        <View style={{ padding: k(14), gap: k(6) }}>
          <Text numberOfLines={2} style={{ ...FONT.semibold, fontSize: k(16), lineHeight: k(22), color: c.text }}>
            {recipe.name_vi}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Icon name="clock" size={13} color={c.muted} />
            <Text style={{ ...FONT.regular, fontSize: k(13), lineHeight: k(18), color: c.muted, fontVariant: ['tabular-nums'], flexShrink: 1 }}>
              {methodName}, {recipe.total_minutes} phút
              {recipe.kcal_per_serving != null ? `, ${Math.round(recipe.kcal_per_serving)} kcal` : ''}
            </Text>
          </View>
        </View>
        {(recipe.protein_g != null || recipe.carbs_g != null || recipe.fat_g != null || recipe.fiber_g != null) ? (
          <Row
            gap={k(10)}
            style={{
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: c.hairline,
              paddingHorizontal: k(14),
              paddingVertical: k(9),
              backgroundColor: c.surfaceAlt,
            }}>
            {recipe.protein_g != null ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.macro.protein }} />
                <Text style={{ ...FONT.medium, fontSize: k(12), lineHeight: k(16), color: c.macro.protein, fontVariant: ['tabular-nums'] }}>
                  Đạm {Math.round(recipe.protein_g)}g
                </Text>
              </View>
            ) : null}
            {recipe.carbs_g != null ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.macro.carb }} />
                <Text style={{ ...FONT.medium, fontSize: k(12), lineHeight: k(16), color: c.macro.carb, fontVariant: ['tabular-nums'] }}>
                  Tinh bột {Math.round(recipe.carbs_g)}g
                </Text>
              </View>
            ) : null}
            {recipe.fat_g != null ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.macro.fat }} />
                <Text style={{ ...FONT.medium, fontSize: k(12), lineHeight: k(16), color: c.macro.fat, fontVariant: ['tabular-nums'] }}>
                  Béo {Math.round(recipe.fat_g)}g
                </Text>
              </View>
            ) : null}
            {recipe.fiber_g != null ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.macro.fiber }} />
                <Text style={{ ...FONT.medium, fontSize: k(12), lineHeight: k(16), color: c.macro.fiber, fontVariant: ['tabular-nums'] }}>
                  Xơ {Math.round(recipe.fiber_g)}g
                </Text>
              </View>
            ) : null}
          </Row>
        ) : null}
      </Card>
    </Pressable>
  );
});

/** Khám phá món Việt (/kham-pha): search, filter, macros, pantry match, offline catalog fallback. */
export default function ExploreRecipes() {
  const { c, scheme } = useTheme();
  const k = useScaled();
  const { status } = useSession();
  const router = useRouter();
  const { recipeCols: cols } = useLayout();
  const [searchFocused, setSearchFocused] = useState(false);
  const tapHaptic = () => {
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
  };
  const webReset = Platform.OS === 'web' ? ({ outlineStyle: 'none', outlineWidth: 0 } as unknown as TextStyle) : null;

  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [slot, setSlot] = useState<SlotFilter>('all');
  const [maxMinutes, setMaxMinutes] = useState<number | undefined>(undefined);
  const [methodCode, setMethodCode] = useState<string | undefined>(undefined);
  const [pantryMatch, setPantryMatch] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const ref = useReference();
  const catalog = useCatalog();
  const lots = useLots();

  const filters = useMemo(
    () => ({
      q: debounced || undefined,
      slot: slot === 'all' ? undefined : slot,
      max_minutes: maxMinutes,
      method_code: methodCode,
      pantry_match: pantryMatch || undefined,
    }),
    [debounced, slot, maxMinutes, methodCode, pantryMatch],
  );

  const q = useInfiniteQuery({
    queryKey: qk.recipes(filters),
    enabled: status === 'signedIn',
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(
        api.GET('/recipes', {
          params: { query: { ...filters, cursor: pageParam, limit: 20 } },
        }),
      ),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });

  const qc = useQueryClient();
  const anyRecipeOffline = qc
    .getQueryCache()
    .findAll({ queryKey: ['recipes'] })
    .some((entry) => entry.state.status === 'error' && entry.state.error instanceof ApiError && entry.state.error.status === 0);
  const isOffline = ((q.isError && q.error instanceof ApiError && q.error.status === 0) || (anyRecipeOffline && !q.data)) && !!catalog.data;

  const methodMap = useMemo(() => {
    const m = new Map<string, string>();
    (ref.data?.cooking_methods ?? []).forEach((cm) => m.set(cm.code, cm.name_vi));
    return m;
  }, [ref.data]);

  const pantryTotals = useMemo(() => {
    const m = new Map<string, number>();
    (lots.data?.items ?? []).forEach((l) => {
      if (l.available) m.set(l.ingredient_id, (m.get(l.ingredient_id) ?? 0) + l.balance_g_min);
    });
    return m;
  }, [lots.data]);

  const items: RecipeSummary[] = useMemo(() => {
    if (!isOffline && q.data) {
      return q.data.pages.flatMap((p) => p.items);
    }
    if (isOffline && catalog.data) {
      const nq = norm(debounced);
      return catalog.data.recipes
        .filter((r) => r.status === 'published')
        .map((r): RecipeSummary => {
          const mains = r.ingredients.filter((i) => i.role === 'main' && !i.is_optional);
          const matched = mains.filter((i) => (pantryTotals.get(i.ingredient_id) ?? 0) >= i.grams).length;
          const ratio = mains.length ? matched / mains.length : 1;
          return { ...r, pantry_match_ratio: ratio };
        })
        .filter((r) => {
          if (slot !== 'all' && r.slot !== slot) return false;
          if (maxMinutes != null && r.total_minutes > maxMinutes) return false;
          if (methodCode && r.method_code !== methodCode) return false;
          if (pantryMatch && (r.pantry_match_ratio ?? 0) < 1) return false;
          if (nq && !norm(r.name_vi).includes(nq)) return false;
          return true;
        });
    }
    return [];
  }, [isOffline, q.data, catalog.data, debounced, slot, maxMinutes, methodCode, pantryMatch, pantryTotals]);

  const clearFilters = () => {
    setSearch('');
    setDebounced('');
    setSlot('all');
    setMaxMinutes(undefined);
    setMethodCode(undefined);
    setPantryMatch(false);
  };

  const hasFilters = !!(debounced || slot !== 'all' || maxMinutes != null || methodCode || pantryMatch);

  const header = (
    <View style={{ gap: k(space.md), marginBottom: k(space.sm) }}>
      <View style={{ gap: 2 }}>
        <T v="huge" accessibilityRole="header">
          Khám phá món Việt
        </T>
        <T v="small" tone="muted">
          Tìm công thức theo nguyên liệu sẵn có trong tủ lạnh, thời gian nấu và bảng dinh dưỡng từng phần.
        </T>
      </View>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: k(10),
          minHeight: k(46),
          borderRadius: k(14),
          paddingHorizontal: k(12),
          backgroundColor: c.surfaceCard,
          borderWidth: searchFocused ? 1.5 : 1,
          borderColor: searchFocused ? c.focus : c.hairline,
          boxShadow: scheme === 'light' ? SHADOW.card : 'none',
        }}>
        <Icon name="search" size={18} color={searchFocused ? c.accent : c.muted} />
        <TextInput
          testID="explore-search"
          accessibilityLabel="Tìm món"
          value={search}
          onChangeText={setSearch}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
          placeholder="Tìm món: cá kho, rau muống, canh chua…"
          placeholderTextColor={c.muted}
          autoCapitalize="none"
          returnKeyType="search"
          style={[
            { flex: 1, minWidth: 0, ...FONT.regular, fontSize: k(TYPE.body.fontSize), lineHeight: k(20), color: c.text, paddingVertical: k(8) },
            webReset,
          ]}
        />
        {search.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Xoá từ khoá tìm kiếm"
            onPress={() => setSearch('')}
            hitSlop={8}
            style={{ width: k(28), height: k(28), borderRadius: 999, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="close" size={14} color={c.muted} />
          </Pressable>
        ) : null}
      </View>

      <View style={{ gap: k(8) }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: k(8), paddingVertical: 2 }}>
          {([
            ['all', 'Tất cả'],
            ['man', 'Mặn'],
            ['rau', 'Rau'],
            ['canh', 'Canh'],
          ] as const).map(([val, lbl]) => (
            <Chip
              key={val}
              label={lbl}
              selected={slot === val}
              onPress={() => {
                tapHaptic();
                setSlot(val);
              }}
            />
          ))}
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: k(8), paddingVertical: 2 }}>
          <Chip
            label="Đủ đồ trong kho"
            selected={pantryMatch}
            left={<Icon name="sliders" size={15} color={pantryMatch ? c.accent : c.muted} />}
            onPress={() => {
              tapHaptic();
              setPantryMatch((v) => !v);
            }}
          />
          {[20, 30, 45].map((m) => (
            <Chip
              key={m}
              label={`Tối đa ${m} phút`}
              selected={maxMinutes === m}
              onPress={() => {
                tapHaptic();
                setMaxMinutes((cur) => (cur === m ? undefined : m));
              }}
            />
          ))}
        </ScrollView>

        {ref.data?.cooking_methods?.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: k(8), paddingVertical: 2 }}>
            <Chip
              label="Mọi cách nấu"
              selected={!methodCode}
              onPress={() => {
                tapHaptic();
                setMethodCode(undefined);
              }}
            />
            {ref.data.cooking_methods.slice(0, 6).map((cm) => (
              <Chip
                key={cm.code}
                label={cm.name_vi}
                selected={methodCode === cm.code}
                onPress={() => {
                  tapHaptic();
                  setMethodCode((cur) => (cur === cm.code ? undefined : cm.code));
                }}
              />
            ))}
          </ScrollView>
        ) : null}
      </View>

      {!q.isLoading || isOffline ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: k(8) }}>
          <Text style={{ ...FONT.medium, fontSize: k(13), lineHeight: k(17), color: c.muted, fontVariant: ['tabular-nums'] }}>
            {items.length} món phù hợp
          </Text>
          {hasFilters ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Bỏ lọc"
              onPress={() => {
                tapHaptic();
                clearFilters();
              }}
              hitSlop={6}
              style={({ pressed }) => ({
                paddingHorizontal: k(10),
                paddingVertical: 4,
                borderRadius: radius.pill,
                backgroundColor: pressed ? c.surfaceAlt : c.accentSoft,
              })}>
              <Text style={{ ...FONT.semibold, fontSize: k(12), lineHeight: k(16), color: c.accent }}>Bỏ lọc</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {isOffline ? (
        <Notice tone="info">
          <T>Đang xem ngoại tuyến (chưa có mạng).</T>
        </Notice>
      ) : null}

      {q.isLoading && !isOffline ? <Loading rows={4} /> : null}
      {q.isError && !isOffline ? <ErrorBox message={errorText(q.error)} onRetry={() => q.refetch()} /> : null}
    </View>
  );

  const emptyEl =
    q.isLoading || (q.isError && !isOffline) ? null : items.length === 0 ? (
      <Empty
        title="Không tìm thấy món phù hợp"
        body="Thử bỏ bớt bộ lọc hoặc đổi từ khoá tìm kiếm."
        action={hasFilters ? <Button label="Xoá bộ lọc" kind="secondary" onPress={clearFilters} /> : undefined}
      />
    ) : null;

  const footerEl =
    !isOffline && q.hasNextPage ? (
      <View style={{ paddingTop: space.md, alignItems: 'center' }}>
        <Button
          label="Tải thêm"
          kind="secondary"
          onPress={() => q.fetchNextPage()}
          loading={q.isFetchingNextPage}
        />
      </View>
    ) : null;

  return (
    <Screen testID="screen-explore" scroll={false}>
      <FlatList
        key={cols}
        data={items}
        numColumns={cols}
        keyExtractor={(r) => r.id}
        windowSize={5}
        initialNumToRender={12}
        ListHeaderComponent={header}
        ListEmptyComponent={emptyEl ?? undefined}
        ListFooterComponent={footerEl ?? undefined}
        columnWrapperStyle={cols > 1 ? { gap: k(12) } : undefined}
        contentContainerStyle={{ gap: k(12), paddingBottom: space.xxl }}
        renderItem={({ item }) => (
          <RecipeCard
            recipe={item}
            methodName={methodMap.get(item.method_code) ?? item.method_code}
            multiCol={cols > 1}
            onPress={() => router.push({ pathname: '/mon/[id]', params: { id: item.id } })}
          />
        )}
      />
    </Screen>
  );
}
