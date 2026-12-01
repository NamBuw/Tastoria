import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { memo, useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { api, call, type Schemas } from '@/api/client';
import { errorText } from '@/api/errors';
import { useSession } from '@/auth/session';
import { DetailModal, DetailRow } from '@/components/DetailModal';
import { BADGE_LABEL, FreshBadge, Icon } from '@/components/domain';
import { AddLotSheet, daysAgoIso, PurchaseDate, QuantityEditor } from '@/components/pantryForms';
import { Button, Chip, Empty, ErrorBox, Loading, Notice, Row, Screen, Section, Sheet, T, UnderlineTabs } from '@/components/ui';
import { useCatalog } from '@/lib/catalog';
import { formatFriendlyQty, groupLotsByIngredient, type GroupedPantryItem, type Ingredient, type Lot } from '@/lib/pantryDisplay';
import { fetchAllPages, qk, useLots } from '@/lib/queries';
import { font, gridColumns, space, useLayout, useScaled, useTheme } from '@/theme';

import { ShoppingListBody } from './di-cho';

type Qty = Schemas['QuantityInput'];
type FilterKey = 'all' | 'dung_ngay' | 'dung_som' | 'tuoi' | 'kiem_tra' | 'not_seen';

const MERGE = { headers: { 'Content-Type': 'application/merge-patch+json' } };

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
  const { c } = useTheme();
  const k = useScaled();
  const qtyText = formatFriendlyQty(item.balance_g_min, item.balance_g_max, ingredient);
  const check = item.freshness_label === 'kiem_tra' || item.hasNotSeen;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.ingredient_name_vi}, ${qtyText}, ${BADGE_LABEL[item.freshness_label]}. Xem chi tiết`}
      onPress={() => onPress(item)}
      testID={`lot-${item.ingredient_name_vi}`}
      style={({ pressed }) => [
        styles.tile,
        { width, padding: k(14), borderRadius: k(20), backgroundColor: c.surfaceCard, borderColor: c.hairline, transform: [{ scale: pressed ? 0.97 : 1 }] },
      ]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={[styles.dotDisc, { width: k(30), height: k(30), backgroundColor: c.freshSoft[item.freshness_label] }]}>
          <View style={{ width: k(10), height: k(10), borderRadius: 99, backgroundColor: c.fresh[item.freshness_label] }} />
        </View>
        {check ? <Icon name="alert-triangle" size={16} color={c.warn} /> : null}
      </View>
      <Text numberOfLines={1} style={{ fontFamily: font.semibold, fontSize: k(16), lineHeight: k(22), color: c.text, marginTop: k(8) }}>
        {item.ingredient_name_vi}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: k(6) }}>
        <Text numberOfLines={1} style={{ fontFamily: font.medium, fontSize: k(13), color: c.muted, flexShrink: 1 }}>
          {qtyText}
        </Text>
        <Text numberOfLines={1} style={{ fontFamily: font.semibold, fontSize: k(12), color: c.fresh[item.freshness_label] }}>
          {BADGE_LABEL[item.freshness_label]}
        </Text>
      </View>
    </Pressable>
  );
});

/** Tủ lạnh & Đi chợ (UC14 + UC18): nguyên liệu gộp gọn theo tên, đơn vị đời thường, và danh sách đi chợ cùng chỗ. */
export default function Pantry() {
  const router = useRouter();
  const { status } = useSession();
  const catalog = useCatalog();
  const { columnWidth } = useLayout();
  const k = useScaled();
  const { c } = useTheme();
  // As many ~150-pt tiles as fit: 2 upright on a phone, more on its side or on a tablet.
  const cols = gridColumns(columnWidth, k(150), k(12), 2, 5);
  const tileW = Math.floor((columnWidth - k(12) * (cols - 1)) / cols);
  const [detail, setDetail] = useState<GroupedPantryItem | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [subTab, setSubTab] = useState<'fridge' | 'shopping'>('fridge');
  const [sort, setSort] = useState<'urgency' | 'created_at'>('urgency');
  const lots = useLots(sort);
  const shopping = useQuery({
    queryKey: qk.shopping,
    enabled: status === 'signedIn',
    queryFn: () =>
      fetchAllPages((cursor) =>
        call(api.GET('/shopping-items', { params: { query: { status: ['open', 'bought'], cursor, limit: 100 } } })),
      ),
  });
  const [filter, setFilter] = useState<FilterKey>('all');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<GroupedPantryItem | null>(null);

  const items = useMemo(() => lots.data?.items ?? [], [lots.data]);
  const grouped = useMemo(() => groupLotsByIngredient(items), [items]);
  const openShopCount = useMemo(
    () => (shopping.data?.items ?? []).filter((s) => s.status === 'open').length,
    [shopping.data],
  );
  const checkCount = useMemo(() => grouped.filter((g) => g.freshness_label === 'kiem_tra').length, [grouped]);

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

  const header = (
    <View style={{ gap: k(space.md), marginBottom: k(space.md) }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: k(10) }}>
        <T v="huge" accessibilityRole="header">
          Tủ lạnh
        </T>
        {lots.data ? (
          <Text style={{ fontFamily: font.semibold, fontSize: k(15), color: c.muted }}>{grouped.length} món</Text>
        ) : null}
      </View>
      <Row gap={space.sm} style={{ flexWrap: 'nowrap' }}>
        <Button
          label="Quét ảnh"
          kind="secondary"
          testID="pantry-scan"
          icon={<Icon name="camera" size={18} color={c.text} />}
          onPress={() => router.push({ pathname: '/quet', params: { mode: 'haul' } })}
          style={{ flex: 1 }}
        />
        <Button
          label="Thêm đồ"
          kind="primary"
          testID="pantry-add"
          icon={<Icon name="plus" size={18} color={c.onAccent} />}
          onPress={() => setAdding(true)}
          style={{ flex: 1 }}
        />
      </Row>

      <UnderlineTabs
        label="Chế độ xem"
        options={[
          ['fridge', `Trong tủ (${grouped.length})`, 'pantry-tab-fridge'],
          ['shopping', `Cần đi chợ${openShopCount ? ` (${openShopCount})` : ''}`, 'pantry-tab-shopping'],
        ]}
        value={subTab}
        onChange={setSubTab}
      />

      <View style={[styles.search, { height: k(48), borderRadius: k(16), backgroundColor: c.surfaceCard, borderColor: c.hairline, paddingHorizontal: k(14) }]}>
        <Icon name="search" size={18} color={c.muted} />
        <TextInput
          testID="pantry-search"
          accessibilityLabel="Tìm nguyên liệu trong tủ"
          value={search}
          onChangeText={setSearch}
          placeholder="Tìm trong tủ…"
          placeholderTextColor={c.muted}
          autoCapitalize="none"
          style={{ flex: 1, minWidth: 0, height: '100%', fontFamily: font.regular, fontSize: k(16), color: c.text }}
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, alignItems: 'center' }}>
        <Chip
          testID="pantry-sort"
          label={sort === 'urgency' ? '↕ Sắp hỏng' : '↕ Mới thêm'}
          onPress={() => setSort((v) => (v === 'urgency' ? 'created_at' : 'urgency'))}
        />
        <View style={{ width: 1, height: k(24), backgroundColor: c.hairline }} />
        {FILTERS.map((f) => (
          <Chip key={f.key} testID={f.testID} label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
        ))}
      </ScrollView>

      {checkCount ? (
        <Pressable
          testID="pantry-check-banner"
          accessibilityRole="button"
          onPress={() => setCheckOpen(true)}
          style={({ pressed }) => [styles.banner, { borderRadius: k(14), padding: k(12), backgroundColor: c.warnSoft, opacity: pressed ? 0.8 : 1 }]}>
          <Icon name="alert-triangle" size={18} color={c.warn} />
          <Text style={{ flex: 1, fontFamily: font.semibold, fontSize: k(14), color: c.warn }}>{checkCount} món cần kiểm tra</Text>
          <Icon name="chevron-right" size={18} color={c.warn} />
        </Pressable>
      ) : null}

      {lots.isLoading ? <Loading rows={4} /> : null}
      {lots.error ? <ErrorBox message={errorText(lots.error)} onRetry={() => lots.refetch()} /> : null}
    </View>
  );

  const emptyEl = lots.isLoading ? null : lots.data && grouped.length === 0 ? (
    <Empty
      title="Tủ lạnh đang trống"
      body="Chụp nhanh thực phẩm vừa mua hoặc chọn tay những món thường có sẵn để bắt đầu nhận gợi ý nấu ăn."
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

  if (subTab === 'shopping') {
    return (
      <Screen testID="screen-pantry">
        <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flexShrink: 1, gap: 2 }}>
            <T v="huge" accessibilityRole="header">
              Tủ lạnh &amp; Đi chợ
            </T>
            <T v="small" tone="muted" tabular>
              {openShopCount ? `Còn ${openShopCount} món cần mua` : 'Danh sách đi chợ'}
            </T>
          </View>
          <Button
            label="Quay lại Tủ lạnh"
            kind="secondary"
            onPress={() => setSubTab('fridge')}
          />
        </Row>
        <UnderlineTabs
          label="Chế độ xem"
          options={[
            ['fridge', `Trong tủ (${grouped.length})`, 'pantry-tab-fridge'],
            ['shopping', `Cần đi chợ${openShopCount ? ` (${openShopCount})` : ''}`, 'pantry-tab-shopping'],
          ]}
          value={subTab}
          onChange={setSubTab}
        />
        <ShoppingListBody showPageTitle={false} />
      </Screen>
    );
  }

  return (
    <Screen testID="screen-pantry" scroll={false}>
      <FlatList
        key={cols}
        data={gridData}
        numColumns={cols}
        keyExtractor={(l) => ('kind' in l ? l.id : l.ingredient_id)}
        windowSize={5}
        initialNumToRender={12}
        ListHeaderComponent={header}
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
              onPress={setDetail}
              width={tileW}
            />
          )
        }
      />
      <AddLotSheet visible={adding} onClose={() => setAdding(false)} />
      <DetailModal
        visible={detail !== null}
        onClose={() => setDetail(null)}
        kicker={detail ? BADGE_LABEL[detail.freshness_label] : undefined}
        title={detail?.ingredient_name_vi ?? ''}
        testID="pantry-detail"
        actions={
          detail ? (
            <Button
              label="Sửa / dùng bớt"
              testID="pantry-detail-edit"
              onPress={() => {
                const g = detail;
                setDetail(null);
                setEditing(g);
              }}
            />
          ) : null
        }>
        {detail ? (
          <View>
            <DetailRow label="Còn lại" value={formatFriendlyQty(detail.balance_g_min, detail.balance_g_max, catalog.ingredients.get(detail.ingredient_id))} />
            <DetailRow label={detail.acquired_basis === 'purchase_date_entered' ? 'Ngày mua' : 'Thấy lần đầu'} value={fmtDate(detail.acquired_at)} />
            <DetailRow label="Số lần mua" value={String(detail.lots.length)} />
            {detail.hasNotSeen ? <DetailRow label="Kiểm kê gần nhất" value="Chưa thấy" /> : null}
            {detail.freshness_label === 'kiem_tra' ? <DetailRow label="Gợi ý món" value="Tạm ẩn tới khi xác nhận" /> : null}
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
                <DetailRow label={g.ingredient_name_vi} value="Xác nhận →" />
              </Pressable>
            ))}
        </View>
      </DetailModal>
      {editing ? <EditGroupSheet group={editing} onClose={() => setEditing(null)} /> : null}
    </Screen>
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
    <Sheet visible onClose={onClose} title={group.ingredient_name_vi} testID="sheet-edit-lot">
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
      <Row>
        <Button
          label="Đã dùng hết"
          kind="secondary"
          onPress={() => patchTargets.mutate({ targets: group.lots, body: { status: 'used_up' } })}
        />
        <Button
          label="Vứt bỏ (đã hỏng)"
          kind="danger"
          testID="lot-discard"
          onPress={() => discardAll.mutate()}
          loading={discardAll.isPending}
        />
      </Row>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  tile: { borderWidth: 1, gap: 2 },
  dotDisc: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
