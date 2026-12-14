import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { memo, type ReactNode, useCallback, useMemo, useState } from 'react';
import { FlatList, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextStyle } from 'react-native';

import { api, call, type Schemas } from '@/api/client';
import { errorText } from '@/api/errors';
import { ShoppingListBody } from '@/app/di-cho';
import { DetailModal, DetailRow } from '@/components/DetailModal';
import { BADGE_LABEL, capitalizeVi, FreshBadge, Icon } from '@/components/domain';
import { IngredientArt, ingredientStageTone, resolveIngredientKind } from '@/components/IngredientArt';
import { AddLotSheet, daysAgoIso, PurchaseDate, QuantityEditor } from '@/components/pantryForms';
import { Button, Chip, Empty, ErrorBox, Loading, Notice, PillTabs, Rise, Row, Section, Sheet, Skeleton, T } from '@/components/ui';
import { useCatalog } from '@/lib/catalog';
import { formatFriendlyQty, groupLotsByIngredient, type GroupedPantryItem, type Ingredient, type Lot } from '@/lib/pantryDisplay';
import { useLots, useShoppingItems } from '@/lib/queries';
import { FONT, gridColumns, radius, SHADOW, space, TYPE, useLayout, useScaled, useTheme } from '@/theme';

type Qty = Schemas['QuantityInput'];
type FilterKey = 'all' | 'dung_ngay' | 'dung_som' | 'tuoi' | 'kiem_tra' | 'not_seen';

const MERGE = { headers: { 'Content-Type': 'application/merge-patch+json' } };

const SHORT_BADGE: Record<GroupedPantryItem['freshness_label'], string> = {
  tuoi: 'Tươi',
  dung_som: 'Dùng sớm',
  dung_ngay: 'Dùng ngay',
  kiem_tra: 'Kiểm tra',
  chua_ro: 'Chưa rõ',
};

function PantryArtStage({
  name,
  foodGroupCode,
  height,
  artSize,
  glowSize,
  borderRadius,
  children,
}: {
  name: string;
  foodGroupCode?: string | null;
  height: number;
  artSize: number;
  glowSize: number;
  borderRadius?: number;
  children?: ReactNode;
}) {
  const { scheme } = useTheme();
  const stage = ingredientStageTone(resolveIngredientKind(name, foodGroupCode), scheme);
  return (
    <View
      style={{
        height,
        borderRadius,
        backgroundColor: stage.bg,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}>
      <View
        style={{
          position: 'absolute',
          width: glowSize,
          height: glowSize,
          borderRadius: 999,
          backgroundColor: stage.glow,
        }}
      />
      <IngredientArt name={name} foodGroupCode={foodGroupCode} size={artSize} />
      {children}
    </View>
  );
}

const FILTERS: { key: FilterKey; label: string; testID: string }[] = [
  { key: 'all', label: 'Tất cả', testID: 'pantry-filter-all' },
  { key: 'dung_ngay', label: 'Dùng ngay', testID: 'pantry-filter-dung-ngay' },
  { key: 'dung_som', label: 'Nên dùng sớm', testID: 'pantry-filter-dung-som' },
  { key: 'tuoi', label: 'Tươi', testID: 'pantry-filter-tuoi' },
  { key: 'kiem_tra', label: 'Cần kiểm tra', testID: 'pantry-filter-kiem-tra' },
  { key: 'not_seen', label: 'Chưa thấy gần đây', testID: 'pantry-filter-not-seen' },
];

function fmtDate(iso: string) {
  const d = new Date(iso);
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

function norm(s: string) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

const GroupCard = memo(function GroupCard({
  item,
  ingredient,
  onPress,
  width,
}: {
  item: GroupedPantryItem;
  ingredient?: Ingredient;
  onPress: (group: GroupedPantryItem) => void;
  width: number;
}) {
  const { c, scheme } = useTheme();
  const k = useScaled();
  const qtyText = formatFriendlyQty(item.balance_g_min, item.balance_g_max, ingredient, { compact: true });
  const check = item.freshness_label === 'kiem_tra' || item.hasNotSeen;
  const freshColor = c.fresh[item.freshness_label];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.ingredient_name_vi}, ${qtyText}, ${BADGE_LABEL[item.freshness_label]}. Xem chi tiết`}
      onPress={() => onPress(item)}
      testID={`lot-${item.ingredient_name_vi}`}
      style={({ pressed }) => [
        styles.tile,
        {
          width,
          borderRadius: k(20),
          backgroundColor: pressed ? c.surfaceAlt : c.surfaceCard,
          borderColor: pressed ? c.border : c.hairline,
          overflow: 'hidden',
          boxShadow: scheme === 'light' ? SHADOW.card : 'none',
        },
      ]}>
      <PantryArtStage
        name={item.ingredient_name_vi}
        foodGroupCode={ingredient?.food_group_code}
        height={k(88)}
        glowSize={k(68)}
        artSize={k(58)}>
        {item.lots.length > 1 ? (
          <View
            style={{
              position: 'absolute',
              top: k(8),
              left: k(8),
              paddingHorizontal: k(6),
              paddingVertical: 2,
              borderRadius: radius.pill,
              backgroundColor: scheme === 'light' ? 'rgba(42, 27, 20, 0.72)' : 'rgba(255, 248, 238, 0.18)',
            }}>
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.1}
              style={{
                ...FONT.semibold,
                fontSize: k(10),
                lineHeight: k(13),
                color: scheme === 'light' ? '#FFFDF9' : c.text,
                fontVariant: ['tabular-nums'],
              }}>
              {`${item.lots.length} lô`}
            </Text>
          </View>
        ) : null}
        <View
          style={{
            position: 'absolute',
            top: k(8),
            right: k(8),
            maxWidth: item.lots.length > 1 ? '62%' : '82%',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            paddingHorizontal: k(7),
            paddingVertical: 3,
            borderRadius: radius.pill,
            backgroundColor: scheme === 'light' ? 'rgba(255, 253, 249, 0.94)' : 'rgba(28, 22, 18, 0.90)',
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: c.hairline,
          }}>
          {check ? (
            <Icon name="alert-triangle" size={11} color={c.warn} />
          ) : (
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: freshColor, flexShrink: 0 }} />
          )}
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
            maxFontSizeMultiplier={1.15}
            style={{ ...FONT.semibold, fontSize: k(11), lineHeight: k(14), color: freshColor, flexShrink: 1 }}>
            {SHORT_BADGE[item.freshness_label]}
          </Text>
        </View>
      </PantryArtStage>
      <View style={{ padding: k(11), paddingTop: k(10), gap: k(4) }}>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.86}
          style={{ ...FONT.semibold, fontSize: k(TYPE.body.fontSize), lineHeight: k(20), color: c.text }}>
          {capitalizeVi(item.ingredient_name_vi)}
        </Text>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.88}
          maxFontSizeMultiplier={1.15}
          style={{ ...FONT.medium, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.muted, fontVariant: ['tabular-nums'] }}>
          {qtyText}
        </Text>
      </View>
    </Pressable>
  );
});

/**
 * Tủ lạnh & Đi chợ (UC14 + UC18): kho nguyên liệu theo lô và danh sách đi chợ cùng chỗ.
 * Shown as the "Tủ lạnh" tab of Nấu ăn; `top` (page title and tabs) scrolls with the list. Fill a screen that does
 * not scroll itself (the list scrolls).
 */
export function PantryPanel({ top }: { top?: ReactNode }) {
  const router = useRouter();
  const qc = useQueryClient();
  const catalog = useCatalog();
  const { columnWidth } = useLayout();
  const k = useScaled();
  const { c, scheme } = useTheme();
  const cols = gridColumns(columnWidth, k(156), k(12), 2, 5);
  const tileW = Math.floor((columnWidth - k(12) * (cols - 1)) / cols);
  const [tab, setTab] = useState<'lots' | 'shopping'>('lots');
  const [detail, setDetail] = useState<GroupedPantryItem | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [sort, setSort] = useState<'urgency' | 'created_at'>('urgency');
  const lots = useLots(sort);
  const shopping = useShoppingItems();
  const [filter, setFilter] = useState<FilterKey>('all');
  const [search, setSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<GroupedPantryItem | null>(null);

  const items = useMemo(() => lots.data?.items ?? [], [lots.data]);
  const grouped = useMemo(() => groupLotsByIngredient(items), [items]);
  const openShopCount = useMemo(
    () => (shopping.data?.items ?? []).filter((s) => s.status === 'open').length,
    [shopping.data],
  );
  const urgentCount = useMemo(() => grouped.filter((g) => g.freshness_label === 'dung_ngay').length, [grouped]);
  const soonCount = useMemo(() => grouped.filter((g) => g.freshness_label === 'dung_som').length, [grouped]);
  const freshCount = useMemo(() => grouped.filter((g) => g.freshness_label === 'tuoi').length, [grouped]);
  const checkCount = useMemo(() => grouped.filter((g) => g.freshness_label === 'kiem_tra').length, [grouped]);

  const markUsedUp = useMutation({
    mutationFn: async (group: GroupedPantryItem) => {
      await Promise.all(
        group.lots.map((l) =>
          call(api.PATCH('/pantry/lots/{id}', { params: { path: { id: l.id } }, body: { status: 'used_up' }, ...MERGE })),
        ),
      );
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lots'] });
      setDetail(null);
    },
  });

  const tapHaptic = () => {
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
  };

  const filtered = useMemo(() => {
    const q = norm(search.trim());
    return grouped.filter((g) => {
      if (filter === 'not_seen' && !g.hasNotSeen) return false;
      if (filter !== 'all' && filter !== 'not_seen' && g.freshness_label !== filter) return false;
      if (q && !norm(g.ingredient_name_vi).includes(q)) return false;
      return true;
    });
  }, [grouped, filter, search]);

  const gridData = useMemo<(GroupedPantryItem | { kind: 'spacer'; id: string })[]>(() => {
    if (cols <= 1 || filtered.length === 0) return filtered;
    const rem = filtered.length % cols;
    if (rem === 0) return filtered;
    const spacers = Array.from({ length: cols - rem }, (_, idx) => ({ kind: 'spacer' as const, id: `spacer-${idx}` }));
    return [...filtered, ...spacers];
  }, [filtered, cols]);

  const webInputReset = Platform.OS === 'web' ? ({ outlineStyle: 'none', outlineWidth: 0 } as unknown as TextStyle) : null;
  const hasActiveFilter = filter !== 'all' || search.trim().length > 0;

  const topShell = (
    <View style={{ gap: k(space.md) }}>
      {top}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: k(10) }}>
        <T v="title" accessibilityRole="header" style={{ flex: 1, minWidth: 0 }}>
          Tủ lạnh
        </T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(8), flexShrink: 0 }}>
          <Pressable
            testID="pantry-scan"
            accessibilityRole="button"
            accessibilityLabel="Quét ảnh đồ mới mua"
            onPress={() => router.push({ pathname: '/quet', params: { mode: 'haul' } })}
            hitSlop={4}
            style={({ pressed }) => ({
              width: k(40),
              height: k(40),
              borderRadius: radius.pill,
              backgroundColor: pressed ? c.surfaceAlt : c.surfaceCard,
              borderWidth: 1,
              borderColor: c.hairline,
              boxShadow: scheme === 'light' ? '0px 2px 8px rgba(59, 42, 32, 0.05)' : 'none',
              alignItems: 'center',
              justifyContent: 'center',
            })}>
            <Icon name="camera" size={18} color={c.text} />
          </Pressable>
          <Pressable
            testID="pantry-add"
            accessibilityRole="button"
            accessibilityLabel="Thêm đồ vào tủ"
            onPress={() => setAdding(true)}
            hitSlop={4}
            style={({ pressed }) => ({
              minHeight: k(40),
              paddingHorizontal: k(13),
              borderRadius: radius.pill,
              backgroundColor: pressed && scheme === 'light' ? c.accentDisplay : c.accent,
              opacity: pressed && scheme === 'dark' ? 0.88 : 1,
              boxShadow: scheme === 'light' ? '0px 4px 12px rgba(181, 56, 39, 0.22)' : 'none',
              flexDirection: 'row',
              alignItems: 'center',
              gap: k(5),
            })}>
            <Icon name="plus" size={16} color={c.onAccent} />
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.15}
              style={{ ...FONT.semibold, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.onAccent }}>
              Thêm
            </Text>
          </Pressable>
        </View>
      </View>

      <PillTabs
        label="Ngăn tủ lạnh"
        options={[
          ['lots', `Trong tủ (${grouped.length})`, 'pantry-tab-lots'],
          ['shopping', `Đi chợ (${openShopCount})`, 'pantry-open-shopping'],
        ]}
        value={tab}
        onChange={setTab}
      />
    </View>
  );

  const summaryStrip =
    grouped.length > 0 ? (
      <View style={{ flexDirection: 'row', gap: k(8) }}>
        {(
          [
            { key: 'dung_ngay' as FilterKey, label: 'Dùng ngay', count: urgentCount, fg: c.fresh.dung_ngay, soft: c.freshSoft.dung_ngay },
            { key: 'dung_som' as FilterKey, label: 'Dùng sớm', count: soonCount, fg: c.fresh.dung_som, soft: c.freshSoft.dung_som },
            { key: 'tuoi' as FilterKey, label: 'Đang tươi', count: freshCount, fg: c.fresh.tuoi, soft: c.freshSoft.tuoi },
          ] as const
        ).map((item) => {
          const active = filter === item.key;
          return (
            <Pressable
              key={item.key}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${item.label}: ${item.count} món`}
              onPress={() => {
                tapHaptic();
                setFilter((cur) => (cur === item.key ? 'all' : item.key));
              }}
              style={({ pressed }) => ({
                flex: 1,
                minWidth: 0,
                borderRadius: k(14),
                paddingVertical: k(10),
                paddingHorizontal: k(9),
                borderWidth: active ? 1.5 : 1,
                borderColor: active ? item.fg : c.hairline,
                backgroundColor: active ? item.soft : pressed ? c.surfaceAlt : c.surfaceCard,
                boxShadow: scheme === 'light' ? SHADOW.card : 'none',
                gap: k(2),
              })}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(6) }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: item.fg }} />
                <Text
                  maxFontSizeMultiplier={1.15}
                  style={{
                    ...FONT.bold,
                    fontSize: k(20),
                    lineHeight: k(24),
                    color: item.count > 0 ? item.fg : c.muted,
                    fontVariant: ['tabular-nums'],
                  }}>
                  {item.count}
                </Text>
              </View>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.82}
                maxFontSizeMultiplier={1.15}
                style={{
                  ...FONT.semibold,
                  fontSize: k(TYPE.caption.fontSize),
                  lineHeight: k(TYPE.caption.lineHeight),
                  color: active ? item.fg : c.muted,
                }}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    ) : null;

  const lotsControls = (
    <View style={{ gap: k(space.md), marginBottom: k(space.xs) }}>
      {summaryStrip}

      <View
        style={[
          styles.search,
          {
            minHeight: k(44),
            borderRadius: k(12),
            backgroundColor: c.surfaceCard,
            borderColor: searchFocused ? c.focus : c.inputLine,
            borderWidth: searchFocused ? 1.5 : 1,
            paddingHorizontal: k(12),
            boxShadow: scheme === 'light' ? SHADOW.card : 'none',
          },
        ]}>
        <Icon name="search" size={17} color={searchFocused ? c.focus : c.muted} />
        <TextInput
          testID="pantry-search"
          accessibilityLabel="Tìm nguyên liệu trong tủ"
          value={search}
          onChangeText={setSearch}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
          placeholder="Tìm nguyên liệu trong tủ…"
          placeholderTextColor={c.muted}
          autoCapitalize="none"
          style={[{ flex: 1, minWidth: 0, height: k(42), ...FONT.regular, fontSize: k(TYPE.body.fontSize), lineHeight: k(20), color: c.text }, webInputReset]}
        />
        {search.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Xoá tìm kiếm"
            onPress={() => setSearch('')}
            hitSlop={8}
            style={{ width: k(28), height: k(28), alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="close" size={16} color={c.muted} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: k(8), alignItems: 'center' }}>
        {FILTERS.map((f) => (
          <Chip
            key={f.key}
            testID={f.testID}
            label={f.label}
            selected={filter === f.key}
            onPress={() => {
              tapHaptic();
              setFilter(f.key);
            }}
          />
        ))}
      </ScrollView>

      {grouped.length > 0 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: k(8) }}>
          <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: k(8) }}>
            <Text
              numberOfLines={1}
              style={{ ...FONT.medium, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.muted, fontVariant: ['tabular-nums'], flexShrink: 1 }}>
              {filtered.length} nguyên liệu
            </Text>
            {hasActiveFilter ? (
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => {
                  tapHaptic();
                  setFilter('all');
                  setSearch('');
                }}>
                <Text style={{ ...FONT.semibold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.accent }}>
                  Bỏ lọc
                </Text>
              </Pressable>
            ) : null}
          </View>
          <Pressable
            testID="pantry-sort"
            accessibilityRole="button"
            accessibilityLabel={sort === 'urgency' ? 'Đang sắp xếp: Sắp hỏng trước. Chạm để đổi' : 'Đang sắp xếp: Mới thêm. Chạm để đổi'}
            onPress={() => {
              tapHaptic();
              setSort((v) => (v === 'urgency' ? 'created_at' : 'urgency'));
            }}
            hitSlop={8}
            style={({ pressed }) => ({
              flexShrink: 0,
              minHeight: k(32),
              paddingHorizontal: k(10),
              borderRadius: radius.pill,
              backgroundColor: pressed ? c.surfaceAlt : c.surfaceCard,
              borderWidth: 1,
              borderColor: c.hairline,
              flexDirection: 'row',
              alignItems: 'center',
              gap: k(5),
            })}>
            <Icon name="sliders" size={13} color={c.accent} />
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.15}
              style={{ ...FONT.semibold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.text }}>
              {sort === 'urgency' ? 'Sắp hỏng trước' : 'Mới thêm'}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {checkCount ? (
        <Pressable
          testID="pantry-check-banner"
          accessibilityRole="button"
          onPress={() => setCheckOpen(true)}
          style={({ pressed }) => [
            styles.banner,
            {
              borderRadius: k(14),
              padding: k(12),
              backgroundColor: c.warnSoft,
              borderWidth: 1,
              borderColor: c.hairline,
              borderLeftWidth: 3,
              borderLeftColor: c.warn,
              opacity: pressed ? 0.85 : 1,
            },
          ]}>
          <Icon name="alert-triangle" size={18} color={c.warn} />
          <Text style={{ flex: 1, minWidth: 0, ...FONT.semibold, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.warn }}>
            {checkCount} món cần kiểm tra trước khi nấu
          </Text>
          <Icon name="chevron-right" size={18} color={c.warn} />
        </Pressable>
      ) : null}

      {lots.isLoading ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: k(12) }} accessibilityRole="progressbar" accessibilityLabel="Đang tải tủ lạnh">
          {Array.from({ length: cols * 2 }, (_, idx) => (
            <Skeleton key={idx} width={tileW} height={k(152)} r={k(20)} />
          ))}
        </View>
      ) : null}
      {lots.error ? <ErrorBox message={errorText(lots.error)} onRetry={() => lots.refetch()} /> : null}
    </View>
  );

  const emptyEl = lots.isLoading ? null : lots.data && grouped.length === 0 ? (
    <Empty
      title="Tủ lạnh đang trống"
      body="Chụp nhanh thực phẩm vừa mua hoặc thêm tay những nguyên liệu sẵn có để bắt đầu nhận gợi ý nấu ăn."
      action={
        <Row gap={space.sm}>
          <Button label="Chụp đồ trong tủ" onPress={() => router.push({ pathname: '/quet', params: { mode: 'haul' } })} />
          <Button label="Thêm bằng tay" kind="secondary" onPress={() => setAdding(true)} />
        </Row>
      }
    />
  ) : lots.data && filtered.length === 0 ? (
    <Empty
      title="Không có nguyên liệu nào phù hợp"
      body="Thử xoá từ khoá tìm kiếm hoặc chuyển bộ lọc về Tất cả."
      action={
        <Button
          label="Xoá bộ lọc"
          kind="secondary"
          onPress={() => {
            setFilter('all');
            setSearch('');
          }}
        />
      }
    />
  ) : null;

  return (
    <View testID="screen-pantry" style={{ flex: 1 }}>
      {tab === 'shopping' ? (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: k(space.lg), paddingBottom: space.xxl }}>
          {topShell}
          <Rise key="tab-shopping">
            <ShoppingListBody />
          </Rise>
        </ScrollView>
      ) : (
        <FlatList
          key={cols}
          data={gridData}
          numColumns={cols}
          keyExtractor={(l) => ('kind' in l ? l.id : l.ingredient_id)}
          windowSize={5}
          initialNumToRender={12}
          ListHeaderComponent={
            <View style={{ gap: k(space.md) }}>
              {topShell}
              {lotsControls}
            </View>
          }
          ListEmptyComponent={emptyEl ?? undefined}
          columnWrapperStyle={cols > 1 ? { gap: k(12) } : undefined}
          contentContainerStyle={{ gap: k(12), paddingBottom: space.xxl }}
          renderItem={({ item }) =>
            'kind' in item && item.kind === 'spacer' ? (
              <View style={{ flex: 1, minWidth: 0 }} pointerEvents="none" />
            ) : (
              <GroupCard
                item={item as GroupedPantryItem}
                ingredient={catalog.ingredients.get((item as GroupedPantryItem).ingredient_id)}
                onPress={(g) => {
                  markUsedUp.reset();
                  setDetail(g);
                }}
                width={tileW}
              />
            )
          }
        />
      )}

      <AddLotSheet visible={adding} onClose={() => setAdding(false)} />
      <DetailModal
        visible={detail !== null}
        onClose={() => {
          markUsedUp.reset();
          setDetail(null);
        }}
        kicker={detail ? BADGE_LABEL[detail.freshness_label] : undefined}
        title={detail ? capitalizeVi(detail.ingredient_name_vi) : ''}
        testID="pantry-detail"
        actions={
          detail ? (
            <>
              <Button
                label="Sửa / dùng bớt"
                testID="pantry-detail-edit"
                onPress={() => {
                  const g = detail;
                  markUsedUp.reset();
                  setDetail(null);
                  setEditing(g);
                }}
              />
              <Button
                label="Đã dùng hết"
                kind="secondary"
                loading={markUsedUp.isPending}
                onPress={() => markUsedUp.mutate(detail)}
              />
            </>
          ) : null
        }>
        {detail ? (
          <View style={{ gap: k(space.sm) }}>
            <PantryArtStage
              name={detail.ingredient_name_vi}
              foodGroupCode={catalog.ingredients.get(detail.ingredient_id)?.food_group_code}
              height={k(108)}
              glowSize={k(84)}
              artSize={k(76)}
              borderRadius={k(16)}
            />
            <View>
              <DetailRow label="Còn lại" value={formatFriendlyQty(detail.balance_g_min, detail.balance_g_max, catalog.ingredients.get(detail.ingredient_id))} />
              <DetailRow label={detail.acquired_basis === 'purchase_date_entered' ? 'Ngày mua' : 'Thấy lần đầu'} value={fmtDate(detail.acquired_at)} />
              <DetailRow label="Số lần mua" value={String(detail.lots.length)} />
              {detail.hasNotSeen ? <DetailRow label="Kiểm kê gần nhất" value="Chưa thấy" /> : null}
              {detail.freshness_label === 'kiem_tra' ? <DetailRow label="Gợi ý món" value="Tạm ẩn tới khi xác nhận" /> : null}
            </View>
            {markUsedUp.error ? <ErrorBox message={errorText(markUsedUp.error)} /> : null}
          </View>
        ) : null}
      </DetailModal>

      <DetailModal
        visible={checkOpen}
        onClose={() => setCheckOpen(false)}
        kicker="Tạm không gợi ý món"
        title={`${checkCount} món cần kiểm tra`}
        testID="pantry-check-detail">
        <View>
          {grouped
            .filter((g) => g.freshness_label === 'kiem_tra')
            .map((g) => (
              <Pressable
                key={g.ingredient_id}
                accessibilityRole="button"
                onPress={() => {
                  setCheckOpen(false);
                  setEditing(g);
                }}>
                <DetailRow label={capitalizeVi(g.ingredient_name_vi)} value="Xác nhận" />
              </Pressable>
            ))}
        </View>
      </DetailModal>
      {editing ? <EditGroupSheet group={editing} onClose={() => setEditing(null)} /> : null}
    </View>
  );
}

function EditGroupSheet({ group, onClose }: { group: GroupedPantryItem; onClose: () => void }) {
  const qc = useQueryClient();
  const catalog = useCatalog();
  const primary = group.primaryLot;
  const cachedIng = catalog.ingredients.get(group.ingredient_id);
  const ing = useQuery({
    queryKey: ['ingredient-of', group.ingredient_id],
    enabled: !cachedIng,
    queryFn: async () => {
      const r = await call(api.GET('/ingredients', { params: { query: { q: group.ingredient_name_vi, limit: 20 } } }));
      return r.items.find((i) => i.id === group.ingredient_id) ?? null;
    },
  });
  const resolvedIng = cachedIng ?? ing.data ?? null;
  const [qty, setQty] = useState<Qty | null>(null);
  const [days, setDays] = useState<number | null | undefined>(undefined);
  const onQty = useCallback((q: Qty | null) => setQty(q), []);
  const done = () => {
    qc.invalidateQueries({ queryKey: ['lots'] });
    onClose();
  };

  const patchOne = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Schemas['PantryLotPatch'] }) =>
      call(api.PATCH('/pantry/lots/{id}', { params: { path: { id } }, body, ...MERGE })),
    onSuccess: done,
  });

  const patchTargets = useMutation({
    mutationFn: async ({ targets, body }: { targets: Lot[]; body: Schemas['PantryLotPatch'] }) => {
      await Promise.all(
        targets.map((l) => call(api.PATCH('/pantry/lots/{id}', { params: { path: { id: l.id } }, body, ...MERGE }))),
      );
    },
    onSuccess: done,
  });

  const discardAll = useMutation({
    mutationFn: async () => {
      await Promise.all(group.lots.map((l) => call(api.POST('/pantry/lots/{id}/discard', { params: { path: { id: l.id } } }))));
    },
    onSuccess: done,
  });

  const err = patchOne.error ?? patchTargets.error ?? discardAll.error;
  const friendlyTotal = formatFriendlyQty(group.balance_g_min, group.balance_g_max, resolvedIng);

  return (
    <Sheet visible onClose={onClose} title={capitalizeVi(group.ingredient_name_vi)} testID="sheet-edit-lot">
      <Row style={{ justifyContent: 'space-between' }}>
        <FreshBadge value={group.freshness_label} />
        <T tabular>Hiện còn {friendlyTotal}</T>
      </Row>
      {group.lots.length > 1 ? (
        <Notice tone="info">
          <T v="small">
            Đang gộp từ {group.lots.length} lần thêm vào tủ ({group.lots.map((l) => `${fmtDate(l.acquired_at)}`).join(', ')}).
          </T>
        </Notice>
      ) : null}
      {group.freshness_label === 'kiem_tra' ? (
        <Notice tone="warn">
          <T>Xem, ngửi thử. Nếu vẫn dùng được, xác nhận để hệ thống đưa vào gợi ý nấu ăn.</T>
          <Button
            label="Xác nhận còn tươi / dùng được"
            kind="secondary"
            testID="lot-confirm-fresh"
            onPress={() =>
              patchTargets.mutate({
                targets: group.lots.filter((l) => l.freshness_label === 'kiem_tra'),
                body: { user_checked: true },
              })
            }
            loading={patchTargets.isPending}
          />
        </Notice>
      ) : null}
      {group.hasNotSeen ? (
        <Notice tone="warn">
          <T>Nguyên liệu này không thấy trong lần chụp kiểm kê gần nhất.</T>
          <Button
            label="Xác nhận vẫn còn trong tủ"
            kind="secondary"
            testID="lot-confirm-seen"
            onPress={() =>
              patchTargets.mutate({
                targets: group.lots.filter((l) => l.status === 'not_seen'),
                body: { status: 'in_stock' },
              })
            }
            loading={patchTargets.isPending}
          />
        </Notice>
      ) : null}
      <Section title="Cập nhật lượng còn lại">
        {!cachedIng && ing.isLoading ? <Loading /> : resolvedIng ? <QuantityEditor ingredient={resolvedIng} onChange={onQty} /> : null}
        <Button label="Lưu lượng" kind="secondary" disabled={!qty} onPress={() => qty && patchOne.mutate({ id: primary.id, body: { balance: qty } })} />
      </Section>
      <PurchaseDate value={days ?? null} onChange={setDays} />
      <Button
        label="Lưu ngày mua"
        kind="secondary"
        disabled={days === undefined || days === null}
        onPress={() =>
          typeof days === 'number' &&
          patchOne.mutate({ id: primary.id, body: { acquired_at: daysAgoIso(days), acquired_basis: 'purchase_date_entered' } })
        }
      />
      {err ? <ErrorBox message={errorText(err)} /> : null}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button
          label="Đã dùng hết"
          kind="secondary"
          compact
          onPress={() => patchTargets.mutate({ targets: group.lots, body: { status: 'used_up' } })}
          style={{ flex: 1 }}
        />
        <Button
          label="Vứt bỏ"
          accessibilityLabel="Vứt bỏ (đã hỏng)"
          kind="danger"
          compact
          testID="lot-discard"
          onPress={() => discardAll.mutate()}
          loading={discardAll.isPending}
          style={{ flex: 1 }}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  tile: { borderWidth: 1 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
