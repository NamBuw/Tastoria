import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { api, ApiError, call, isCode, type Schemas } from '@/api/client';
import { errorText } from '@/api/errors';
import { useSession } from '@/auth/session';
import { recipePhotoFor } from '@/components/Brand';
import { DetailModal, DetailRow } from '@/components/DetailModal';
import { PantryPanel } from '@/components/PantryPanel';
import { RecipePhoto } from '@/components/RecipePhoto';
import { RecipeQuickView } from '@/components/RecipeQuickView';
import { fmtBowls, FreshBadge, Icon, type IconName, KcalBar, SLOT_LABEL } from '@/components/domain';
import {
  Button,
  Card,
  Chip,
  Columns,
  Empty,
  ErrorBox,
  Loading,
  Notice,
  PillTabs,
  Rise,
  Row,
  Screen,
  Section,
  Sheet,
  Skeleton,
  Stepper,
  T,
} from '@/components/ui';
import { useIdempotencyKey } from '@/lib/idempotency';
import { addQuickMealLog, defaultMealSlot } from '@/lib/mealLog';
import { quickBadge, quickHint } from '@/lib/quickCook';
import { rememberRecipeSubs } from '@/lib/recipeNeeds';
import { currentMeal, MEAL_LABEL, qk, useLatestPlan, useLots, useReference, useSettings } from '@/lib/queries';
import { useRecipePhoto } from '@/lib/recipeMedia';
import { FONT, gridColumns, radius, SHADOW, space, TYPE, useLayout, useScaled, useTheme } from '@/theme';

type Plan = Schemas['MealPlan'];
type Item = Schemas['MealPlanItem'];
type RecipeSummary = Schemas['RecipeSummary'];
type Meal = 'lunch' | 'dinner';
type Slot = 'man' | 'rau' | 'canh';

const SWAP_REASONS = [
  { v: 'khong_hop_gu', l: 'Không hợp khẩu vị' },
  { v: 'moi_an', l: 'Mới ăn gần đây' },
  { v: 'thieu_thoi_gian', l: 'Không đủ thời gian nấu' },
  { v: 'khac', l: 'Lý do khác' },
] as const;

const SLOT_ORDER = { man: 0, rau: 1, canh: 2 } as const;

function shouldResetIdemOnError(e: unknown): boolean {
  return e instanceof ApiError && e.status >= 400 && e.status < 500 && !isCode(e, 'idempotency_in_progress');
}

function useSlotVisual() {
  const { c } = useTheme();
  return (slot: Slot): { bg: string; fg: string; icon: IconName } => {
    if (slot === 'man') return { bg: c.accentSoft, fg: c.accent, icon: 'flame' };
    if (slot === 'rau') return { bg: c.herbSoft, fg: c.herb, icon: 'leaf' };
    return { bg: c.warnSoft, fg: c.warn, icon: 'pot' };
  };
}

type CookTab = 'pantry' | 'quick' | 'tray';
type QuickItem = Schemas['QuickCookItem'];
const TAB_PARAM: Record<string, CookTab> = { 'tu-lanh': 'pantry', 'nau-nhanh': 'quick', 'mam-com': 'tray' };
const QUICK_PAGE = 24;

/**
 * Nấu ăn (UC14–UC18): ba tab — Tủ lạnh (đồ đang có, đi chợ), Nấu nhanh 1–2 món (mô-đun học máy A xếp hạng món
 * từ tủ lạnh) và Mâm cơm 3 món cân đối. `?tab=tu-lanh|nau-nhanh|mam-com` mở thẳng một tab.
 */
export default function TrayScreen() {
  const router = useRouter();
  const { c, scheme } = useTheme();
  const k = useScaled();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [meal, setMeal] = useState<Meal>(currentMeal());
  const latest = useLatestPlan(meal);
  const [modePick, setModePick] = useState<CookTab | null>(null);
  const [composing, setComposing] = useState(false);
  const plan = latest.data;
  const cookMode: CookTab = modePick ?? (plan ? 'tray' : 'quick');

  // A link to a tab (bell, "Mở Tủ lạnh"…) picks it once, then the param is cleared so the next link works again.
  const [seenTab, setSeenTab] = useState<string | undefined>(undefined);
  if (params.tab !== seenTab) {
    setSeenTab(params.tab);
    const t = params.tab ? TAB_PARAM[params.tab] : undefined;
    if (t) setModePick(t);
  }
  useEffect(() => {
    if (params.tab) router.setParams({ tab: undefined });
  }, [params.tab, router]);

  const top = (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: k(12) }}>
        <T v="huge" accessibilityRole="header" style={{ flex: 1, minWidth: 0 }}>
          Nấu ăn
        </T>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Khám phá kho công thức"
          onPress={() => router.push('/kham-pha' as Href)}
          hitSlop={4}
          style={({ pressed }) => ({
            minHeight: k(40),
            flexShrink: 0,
            paddingHorizontal: k(12),
            borderRadius: radius.pill,
            backgroundColor: pressed ? c.surfaceAlt : c.surfaceCard,
            borderWidth: 1,
            borderColor: c.hairline,
            boxShadow: scheme === 'light' ? '0px 2px 8px rgba(59, 42, 32, 0.05)' : 'none',
            flexDirection: 'row',
            alignItems: 'center',
            gap: k(6),
          })}>
          <Icon name="compass" size={16} color={c.accent} />
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
            style={{ ...FONT.semibold, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.text }}>
            Khám phá
          </Text>
        </Pressable>
      </View>

      <PillTabs
        label="Nấu ăn"
        options={[
          ['pantry', 'Tủ lạnh', 'cook-mode-pantry'],
          ['tray', 'Mâm cơm', 'cook-mode-tray'],
          ['quick', 'Nấu nhanh', 'cook-mode-quick'],
        ]}
        value={cookMode}
        onChange={setModePick}
      />
    </>
  );

  if (cookMode === 'pantry') {
    return (
      <Screen testID="screen-tray" scroll={false}>
        <PantryPanel top={<View style={{ gap: space.xl }}>{top}</View>} />
      </Screen>
    );
  }

  return (
    <Screen testID="screen-tray" scrollKey={`${cookMode}-${plan && !composing ? plan.id : meal}`}>
      {top}

      {cookMode === 'quick' ? (
        <Rise key="mode-quick">
          <QuickCookPanel
            onOpenExplore={() => router.push('/kham-pha' as Href)}
            onSwitchTray={() => setModePick('tray')}
            onOpenPantry={() => setModePick('pantry')}
          />
        </Rise>
      ) : (
        <View style={{ gap: k(space.md) }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: k(10) }}>
            <MealSwitch meal={meal} onChange={setMeal} />
            {plan && !composing ? (
              plan.status === 'accepted' ? (
                <View style={{ maxWidth: '100%', flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: k(10), paddingVertical: k(4), borderRadius: radius.pill, backgroundColor: c.herbSoft }}>
                  <Icon name="check" size={12} color={c.herb} />
                  <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ ...FONT.semibold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.herb }}>Đã chọn</Text>
                </View>
              ) : (
                <View style={{ maxWidth: '100%', flexShrink: 0, paddingHorizontal: k(10), paddingVertical: k(4), borderRadius: radius.pill, backgroundColor: c.accentSoft }}>
                  <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ ...FONT.semibold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.accent }}>Gợi ý mới</Text>
                </View>
              )
            ) : null}
          </View>
          {latest.isLoading ? <TraySkeleton /> : null}
          {latest.error ? <ErrorBox message={errorText(latest.error)} onRetry={() => latest.refetch()} /> : null}
          {plan && !composing ? (
            <Rise key={`plan-${plan.id}`}>
              <PlanView key={plan.id} plan={plan} onNew={() => setComposing(true)} />
            </Rise>
          ) : latest.isSuccess ? (
            <Rise key={`compose-${meal}`}>
              <Composer
                key={meal}
                meal={meal}
                defaultPersons={plan?.persons}
                onDone={() => setComposing(false)}
                onCancel={plan ? () => setComposing(false) : undefined}
              />
            </Rise>
          ) : null}
        </View>
      )}
    </Screen>
  );
}

function TraySkeleton() {
  const k = useScaled();
  return (
    <View style={{ gap: k(10) }} accessibilityRole="progressbar" accessibilityLabel="Đang tải mâm cơm">
      <Skeleton height={k(98)} r={k(18)} />
      <Skeleton height={k(98)} r={k(18)} />
      <Skeleton height={k(98)} r={k(18)} />
      <Skeleton height={k(72)} r={k(18)} />
    </View>
  );
}

function QuickCookPanel({
  onOpenExplore,
  onSwitchTray,
  onOpenPantry,
}: {
  onOpenExplore: () => void;
  onSwitchTray: () => void;
  onOpenPantry: () => void;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const { user } = useSession();
  const { c, scheme } = useTheme();
  const slotVisual = useSlotVisual();
  const { columnWidth } = useLayout();
  const [slot, setSlot] = useState<'all' | Slot>('all');
  const [maxMin, setMaxMin] = useState<number | undefined>(30);
  const [onlyEnough, setOnlyEnough] = useState(false);
  const [limit, setLimit] = useState(QUICK_PAGE);
  const [loggedIds, setLoggedIds] = useState<Record<string, boolean>>({});
  // The ranking depends on the fridge: any change there (thêm đồ, quét, dùng bớt, nấu xong…) re-ranks the dishes.
  const lots = useLots();
  const fridge = useMemo(
    () =>
      (lots.data?.items ?? [])
        .map((l) => `${l.id}:${l.status}:${l.available ? 1 : 0}:${Math.round(l.balance_g_min)}`)
        .sort()
        .join('|'),
    [lots.data],
  );

  const quickQ = useQuery({
    queryKey: ['quick-cook', slot, maxMin ?? 'any', onlyEnough, limit, fridge],
    enabled: lots.isSuccess || lots.isError,
    placeholderData: (prev) => prev,
    queryFn: () =>
      call(
        api.GET('/quick-cook', {
          params: {
            query: {
              slot: slot === 'all' ? undefined : slot,
              max_minutes: maxMin,
              only_enough: onlyEnough || undefined,
              limit,
            },
          },
        }),
      ),
  });
  const items = quickQ.data?.items ?? [];

  const quickLogRecipe = async (r: RecipeSummary) => {
    await addQuickMealLog(
      {
        meal_slot: defaultMealSlot(),
        title_vi: r.name_vi,
        source_kind: 'recipe',
        source_ref_id: r.id,
        portion_label: '1 suất',
        modifiers_vi: [],
        kcal: Math.round(r.kcal_per_serving ?? 280),
        kcal_low: Math.round((r.kcal_per_serving ?? 280) * 0.85),
        kcal_high: Math.round((r.kcal_per_serving ?? 280) * 1.15),
        protein_g: r.protein_g ?? 0,
        carbs_g: r.carbs_g ?? 0,
        fat_g: r.fat_g ?? 0,
        fiber_g: r.fiber_g ?? 0,
        provenance_label_vi: 'Công thức cơm nhà Mỹ Vị',
      },
      user?.id,
    );
    setLoggedIds((prev) => ({ ...prev, [r.id]: true }));
    await Promise.all([qc.invalidateQueries({ queryKey: ['quick-logs'] }), qc.invalidateQueries({ queryKey: ['journal'] })]);
  };

  const [open, setOpen] = useState<QuickItem | null>(null);
  const openPhoto = useRecipePhoto(open?.recipe.name_vi, open?.recipe.slot, open?.recipe.method_code);
  const [cookFor, setCookFor] = useState<number | null>(null);
  const k = useScaled();
  const gap = k(12);
  const cols = gridColumns(columnWidth, k(170), gap);
  const tileW = Math.floor((columnWidth - gap * (cols - 1)) / cols);
  const resetLimit = <A,>(f: (a: A) => void) => (a: A) => {
    setLimit(QUICK_PAGE);
    f(a);
  };
  const pickTime = resetLimit(setMaxMin);
  const pickEnough = resetLimit(setOnlyEnough);
  const pickSlot = resetLimit(setSlot);
  const tapHaptic = () => {
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
  };
  const timeFilters: { key: string; label: string; on: boolean; press: () => void }[] = [
    { key: 't15', label: '≤ 15 phút', on: maxMin === 15, press: () => { tapHaptic(); pickTime(15); } },
    { key: 't30', label: '≤ 30 phút', on: maxMin === 30, press: () => { tapHaptic(); pickTime(30); } },
    { key: 'tany', label: 'Mọi lúc', on: maxMin === undefined, press: () => { tapHaptic(); pickTime(undefined); } },
    { key: 'enough', label: 'Đủ đồ', on: onlyEnough, press: () => { tapHaptic(); pickEnough(!onlyEnough); } },
  ];
  const hasCustomFilter = slot !== 'all' || onlyEnough || maxMin !== 30;

  return (
    <View testID="quick-cook-panel" style={{ gap: k(space.md) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(8) }}>
        <Icon name="sparkle" size={16} color={c.accent} />
        <Text style={{ flex: 1, ...FONT.medium, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.muted }}>
          Món tủ lạnh đáp ứng từ 50% trở lên (tính cả đồ thay thế), món đủ đồ lên trước.
        </Text>
      </View>
      <View
        accessibilityRole="tablist"
        accessibilityLabel="Nhóm món"
        style={{
          flexDirection: 'row',
          padding: 3,
          gap: 3,
          borderRadius: 12,
          backgroundColor: c.surfaceAlt,
          borderWidth: 1,
          borderColor: c.hairline,
        }}>
        {(['all', 'man', 'rau', 'canh'] as const).map((sl) => {
          const on = slot === sl;
          return (
            <Pressable
              key={sl}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => {
                if (slot !== sl) {
                  tapHaptic();
                  pickSlot(sl);
                }
              }}
              hitSlop={4}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: k(36),
                borderRadius: 9,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: on ? c.surfaceCard : pressed ? c.surface : 'transparent',
                boxShadow: on && scheme === 'light' ? '0px 1px 4px rgba(59, 42, 32, 0.08)' : 'none',
              })}>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                maxFontSizeMultiplier={1.15}
                style={{
                  ...(on ? FONT.semibold : FONT.medium),
                  fontSize: k(TYPE.small.fontSize),
                  lineHeight: k(TYPE.small.lineHeight),
                  color: on ? c.text : c.muted,
                }}>
                {sl === 'all' ? 'Tất cả' : SLOT_LABEL[sl]}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: k(8), alignItems: 'center' }}>
        {timeFilters.map((f, i) => (
          <View key={f.key} style={{ flexDirection: 'row', alignItems: 'center', gap: k(8) }}>
            {i === 3 ? <View style={{ width: 1, height: k(20), backgroundColor: c.hairline }} /> : null}
            <Chip label={f.label} selected={f.on} onPress={f.press} />
          </View>
        ))}
      </ScrollView>

      {quickQ.data ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: -k(2) }}>
          <Text style={{ ...FONT.medium, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.muted, fontVariant: ['tabular-nums'] }}>
            {quickQ.data.total} món phù hợp
          </Text>
          {hasCustomFilter ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => {
                tapHaptic();
                pickEnough(false);
                pickTime(30);
                pickSlot('all');
              }}>
              <Text style={{ ...FONT.semibold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.accent }}>
                Đặt lại
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {quickQ.isPlaceholderData && quickQ.isFetching ? (
        <Text testID="quick-cook-refreshing" style={{ ...FONT.medium, fontSize: k(12), color: c.muted }}>
          Tủ lạnh vừa thay đổi, đang xếp lại món…
        </Text>
      ) : null}
      {quickQ.isLoading ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
          {Array.from({ length: cols * 2 }, (_, i) => (
            <Skeleton key={i} width={tileW} height={Math.round(tileW * 1.2)} r={k(18)} />
          ))}
        </View>
      ) : null}
      {quickQ.error ? <ErrorBox message={errorText(quickQ.error)} onRetry={() => quickQ.refetch()} /> : null}

      {quickQ.data && items.length === 0 ? (
        <Empty
          title="Chưa có món khớp"
          body="Chưa có món nào tủ lạnh đáp ứng được từ 50% nguyên liệu. Thêm đồ vào tủ, bỏ bớt bộ lọc hoặc tìm trong kho công thức."
          action={
            <Row gap={space.sm}>
              <Button label="Mở Tủ lạnh" kind="secondary" onPress={onOpenPantry} />
              <Button
                label="Xem mọi món"
                kind="secondary"
                onPress={() => {
                  setOnlyEnough(false);
                  setMaxMin(undefined);
                  setSlot('all');
                }}
              />
              <Button label="Tìm công thức" onPress={onOpenExplore} />
            </Row>
          }
        />
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
        {items.map((it) => {
          const r = it.recipe;
          const full = it.fully_covered;
          const hint = quickHint(it);
          const hasPhoto = Boolean(recipePhotoFor(r.name_vi, r.slot, r.method_code));
          const sv = slotVisual(r.slot);
          return (
            <Pressable
              key={r.id}
              testID="quick-cook-card"
              accessibilityRole="button"
              accessibilityLabel={`${r.name_vi}, ${quickBadge(it)}, ${r.total_minutes} phút. Xem chi tiết`}
              onPress={() => {
                rememberRecipeSubs(
                  r.id,
                  Object.fromEntries(it.substituted.map((s) => [s.original.ingredient_id, { id: s.substitute_id, name: s.substitute_name_vi }])),
                );
                setOpen(it);
              }}
              style={({ pressed }) => [
                styles.tile,
                {
                  width: tileW,
                  borderRadius: k(18),
                  backgroundColor: pressed ? c.surfaceAlt : c.surfaceCard,
                  borderColor: pressed ? c.border : c.hairline,
                  boxShadow: scheme === 'light' ? SHADOW.card : 'none',
                },
              ]}>
              <View style={{ width: '100%', height: Math.round(tileW * 0.72), backgroundColor: sv.bg }}>
                {hasPhoto ? (
                  <RecipePhoto
                    name={r.name_vi}
                    slot={r.slot}
                    methodCode={r.method_code}
                    transition={200}
                    style={StyleSheet.absoluteFill}
                    accessibilityIgnoresInvertColors
                  />
                ) : (
                  <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', gap: k(6) }]}>
                    <View
                      style={{
                        width: k(48),
                        height: k(48),
                        borderRadius: k(24),
                        backgroundColor: c.surfaceCard,
                        opacity: 0.78,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                      <Icon name={sv.icon} size={26} color={sv.fg} />
                    </View>
                    <Text style={{ ...FONT.semibold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: sv.fg }}>
                      Món {SLOT_LABEL[r.slot].toLowerCase()}
                    </Text>
                  </View>
                )}
                <View
                  testID="quick-cook-badge"
                  style={[
                    styles.badge,
                    {
                      top: k(8),
                      left: k(8),
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 3,
                      paddingHorizontal: k(8),
                      paddingVertical: k(3),
                      backgroundColor: full ? c.herb : 'rgba(27, 18, 13, 0.76)',
                    },
                  ]}>
                  {full && !it.substituted.length ? <Icon name="check" size={11} color={c.onLime} /> : null}
                  <Text style={{ ...FONT.bold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: full ? c.onLime : '#FFFFFF', fontVariant: ['tabular-nums'] }}>
                    {quickBadge(it)}
                  </Text>
                </View>
              </View>
              <View style={{ padding: k(11), gap: k(8) }}>
                <Text numberOfLines={2} style={{ ...FONT.semibold, fontSize: k(TYPE.body.fontSize), lineHeight: k(20), color: c.text, minHeight: k(40) }}>
                  {r.name_vi}
                </Text>
                {hint ? (
                  <Text numberOfLines={1} style={{ ...FONT.medium, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: it.missing.length ? c.warn : c.herb }}>
                    {hint}
                  </Text>
                ) : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(5) }}>
                  <Icon name="clock" size={13} color={c.muted} />
                  <Text
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.15}
                    style={{ flexShrink: 1, ...FONT.medium, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.muted, fontVariant: ['tabular-nums'] }}>
                    {r.total_minutes} phút
                  </Text>
                  {r.kcal_per_serving != null ? (
                    <Text
                      numberOfLines={1}
                      maxFontSizeMultiplier={1.15}
                      style={{ flexShrink: 0, ...FONT.semibold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.accent, marginLeft: 'auto', fontVariant: ['tabular-nums'] }}>
                      {Math.round(r.kcal_per_serving)} kcal
                    </Text>
                  ) : null}
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>

      {quickQ.data?.next_offset != null ? (
        <Button
          label={`Xem thêm món (${quickQ.data.total - items.length} món nữa)`}
          kind="secondary"
          loading={quickQ.isFetching}
          onPress={() => setLimit((n) => Math.min(n + QUICK_PAGE, 100))}
          disabled={limit >= 100}
        />
      ) : null}

      <View style={{ flexDirection: 'row', gap: k(10) }}>
        <Button
          label="Kho công thức"
          kind="secondary"
          compact
          onPress={onOpenExplore}
          iconRight={<Icon name="arrow-right" size={15} color={c.text} />}
          labelStyle={{ fontSize: k(TYPE.small.fontSize) }}
          style={{ flex: 1 }}
        />
        <Button
          label="Ghép mâm"
          kind="secondary"
          compact
          onPress={onSwitchTray}
          iconRight={<Icon name="arrow-right" size={15} color={c.text} />}
          labelStyle={{ fontSize: k(TYPE.small.fontSize) }}
          style={{ flex: 1 }}
        />
      </View>

      <DetailModal
        visible={open !== null}
        onClose={() => setOpen(null)}
        photo={open ? openPhoto.source : null}
        fallbackPhoto={open ? openPhoto.fallback : null}
        kicker={open ? `Món ${SLOT_LABEL[open.recipe.slot].toLowerCase()}, ${open.recipe.total_minutes} phút, ${quickBadge(open)}` : undefined}
        title={open?.recipe.name_vi ?? ''}
        testID="recipe-detail"
        maxWidth={560}
        actions={
          open ? (
            <>
              <Button
                label="Xem cách làm"
                iconRight={<Icon name="arrow-right" size={18} color={c.onAccent} />}
                testID="recipe-open-steps"
                onPress={() => {
                  const id = open.recipe.id;
                  setOpen(null);
                  router.push({ pathname: '/mon/[id]', params: cookFor ? { id, persons: String(cookFor) } : { id } });
                }}
              />
              <Button
                label={loggedIds[open.recipe.id] ? 'Đã ghi Nhật ký' : 'Đã ăn, ghi Nhật ký'}
                kind="ghost"
                disabled={Boolean(loggedIds[open.recipe.id])}
                onPress={() => void quickLogRecipe(open.recipe)}
              />
            </>
          ) : null
        }>
        {open ? <QuickMatchDetail key={`m-${open.recipe.id}`} item={open} /> : null}
        {open ? <RecipeQuickView key={open.recipe.id} recipeId={open.recipe.id} baseServings={open.recipe.servings} onPersonsChange={setCookFor} /> : null}
      </DetailModal>
    </View>
  );
}

/** What the fridge covers for one dish: có, dùng thay, còn thiếu (+ thêm vào Đi chợ). */
function QuickMatchDetail({ item }: { item: QuickItem }) {
  const { c } = useTheme();
  const qc = useQueryClient();
  const k = useScaled();
  const addAll = useMutation({
    mutationFn: async () => {
      for (const m of item.missing) {
        await call(api.POST('/shopping-items', { body: { ingredient_id: m.ingredient_id, note: `Cho món ${item.recipe.name_vi}` } }));
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.shopping }),
  });
  const line = (label: string, color: string, text: string, testID: string) => (
    <View testID={testID} style={{ flexDirection: 'row', gap: k(8), alignItems: 'flex-start' }}>
      <Text style={{ ...FONT.bold, fontSize: k(13), color, minWidth: k(72) }}>{label}</Text>
      <Text style={{ flex: 1, ...FONT.regular, fontSize: k(14), lineHeight: k(20), color: c.text }}>{text}</Text>
    </View>
  );
  return (
    <View style={{ gap: k(8), paddingBottom: k(8) }} testID="quick-match-detail">
      {item.have.length ? line('Tủ có', c.herb, item.have.map((x) => x.name_vi).join(', '), 'quick-have') : null}
      {item.substituted.length
        ? line('Dùng thay', c.info, item.substituted.map((s) => `${s.original.name_vi} → ${s.substitute_name_vi}`).join(', '), 'quick-subs')
        : null}
      {item.missing.length ? line('Còn thiếu', c.warn, item.missing.map((x) => x.name_vi).join(', '), 'quick-missing') : null}
      {item.missing.length ? (
        addAll.isSuccess ? (
          <Row gap={space.xs}>
            <Icon name="check" size={16} color={c.herb} />
            <T v="label" tone="herb">
              Đã thêm {item.missing.length} món vào Đi chợ
            </T>
          </Row>
        ) : (
          <Button
            label={`Thêm ${item.missing.length} món thiếu vào Đi chợ`}
            kind="secondary"
            testID="quick-add-missing"
            loading={addAll.isPending}
            onPress={() => addAll.mutate()}
          />
        )
      ) : null}
      {addAll.error ? <ErrorBox message={errorText(addAll.error)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1 },
  pillBtn: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  dish: { flexDirection: 'row', alignItems: 'center', borderWidth: 1 },
  slotPill: { alignSelf: 'flex-start', maxWidth: '100%', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  tile: { overflow: 'hidden', borderWidth: 1 },
  badge: { position: 'absolute', borderRadius: 999 },
});

function MealSwitch({ meal, onChange }: { meal: Meal; onChange: (m: Meal) => void }) {
  const { c, scheme } = useTheme();
  const k = useScaled();
  const [trackW, setTrackW] = useState(0);
  const activeIdx = meal === 'lunch' ? 0 : 1;
  const [slide] = useState(() => new Animated.Value(activeIdx));

  useEffect(() => {
    const anim = Animated.timing(slide, {
      toValue: activeIdx,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    });
    anim.start();
    return () => anim.stop();
  }, [activeIdx, slide]);

  const thumbW = trackW > 0 ? (trackW - 9) / 2 : 0;

  return (
    <View
      testID="MealSwitch"
      accessibilityRole="radiogroup"
      onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}
      style={{
        flexDirection: 'row',
        padding: 3,
        gap: 3,
        minWidth: k(164),
        maxWidth: '100%',
        flexShrink: 1,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: c.hairline,
        backgroundColor: c.surfaceAlt,
      }}>
      {thumbW > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 3,
            bottom: 3,
            left: 3,
            width: thumbW,
            borderRadius: 9,
            backgroundColor: c.surfaceCard,
            boxShadow: scheme === 'light' ? '0px 1px 4px rgba(59, 42, 32, 0.08)' : 'none',
            transform: [
              {
                translateX: slide.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, thumbW + 3],
                }),
              },
            ],
          }}
        />
      ) : null}
      {(['lunch', 'dinner'] as const).map((m) => {
        const on = meal === m;
        return (
          <Pressable
            key={m}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, checked: on }}
            onPress={() => {
              if (meal !== m) {
                if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
                onChange(m);
              }
            }}
            hitSlop={5}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: k(34),
              paddingHorizontal: k(12),
              borderRadius: 9,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? (thumbW > 0 ? 'transparent' : c.surfaceCard) : pressed ? c.surface : 'transparent',
            })}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
              maxFontSizeMultiplier={1.15}
              style={{
                ...(on ? FONT.semibold : FONT.medium),
                fontSize: k(TYPE.small.fontSize),
                lineHeight: k(TYPE.small.lineHeight),
                color: on ? c.text : c.muted,
              }}>
              {MEAL_LABEL[m]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---- composer -----------------------------------------------------------------------------------

function useCreatePlan(meal: Meal, onDone?: () => void) {
  const qc = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: Schemas['MealPlanCreate']) =>
      call(api.POST('/meal-plans', { body, params: { header: { 'Idempotency-Key': idem.keyFor(body) } } })),
    onSuccess: (p) => {
      idem.reset();
      qc.setQueryData(qk.latestPlan(meal), p);
      qc.invalidateQueries({ queryKey: ['plan'] });
      onDone?.();
    },
    onError: (e) => {
      if (shouldResetIdemOnError(e)) idem.reset();
    },
  });
}

function Composer({
  meal,
  defaultPersons,
  onDone,
  onCancel,
}: {
  meal: Meal;
  defaultPersons?: number;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const { c, scheme } = useTheme();
  const k = useScaled();
  const settings = useSettings();
  const ref = useReference();
  const lots = useLots();
  const create = useCreatePlan(meal, onDone);
  const [persons, setPersons] = useState<number | null>(defaultPersons ?? null);
  const [minutes, setMinutes] = useState(60);
  const [coeater, setCoeater] = useState<string[]>([]);
  const [pins, setPins] = useState<string[]>([]);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const n = persons ?? settings.data?.default_persons ?? 2;

  const pinnable = (lots.data?.items ?? []).filter((l) => l.available);
  const err = create.error;
  const shortfalls = err instanceof ApiError ? ((err.problem?.shortfalls as Schemas['TrayShortfall'][] | undefined) ?? []) : [];
  const unmetPins = err instanceof ApiError ? ((err.problem?.unmet_pinned_lot_ids as string[] | undefined) ?? []) : [];
  const activeCount = coeater.length + pins.length;
  const summaryParts = [
    coeater.length > 0 ? `${coeater.length} dị ứng` : null,
    pins.length > 0 ? `${pins.length} ưu tiên` : null,
  ].filter(Boolean);

  return (
    <View style={{ gap: k(space.md) }}>
      <Text style={{ ...FONT.regular, fontSize: k(TYPE.small.fontSize), lineHeight: k(19), color: c.muted }}>
        Gợi ý mâm cơm {MEAL_LABEL[meal].toLowerCase()} từ đồ sẵn có trong tủ, ưu tiên đồ sắp hỏng và cân đối 1 món mặn, 1 món rau, 1 món canh.
      </Text>

      <Card style={{ gap: k(14), padding: k(14) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: k(12) }}>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={{ ...FONT.semibold, fontSize: k(TYPE.body.fontSize), lineHeight: k(21), color: c.text }}>Số người ăn</Text>
            <Text style={{ ...FONT.regular, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.muted }}>
              Khẩu phần mặc định của bữa
            </Text>
          </View>
          <Stepper label="Số người ăn" hideLabel value={n} onChange={setPersons} min={1} max={6} testID="persons" />
        </View>

        <View style={{ height: 1, backgroundColor: c.hairline }} />

        <View style={{ gap: k(8) }}>
          <Text style={{ ...FONT.semibold, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.muted }}>
            Thời gian nấu tối đa
          </Text>
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel="Thời gian nấu tối đa"
            style={{
              flexDirection: 'row',
              padding: 3,
              gap: 3,
              borderRadius: 12,
              backgroundColor: c.surfaceAlt,
              borderWidth: 1,
              borderColor: c.hairline,
            }}>
            {(
              [
                [30, '30p'],
                [45, '45p'],
                [60, '60p'],
                [90, '90p'],
                [120, '2 giờ'],
              ] as const
            ).map(([m, shortLabel]) => {
              const on = minutes === m;
              return (
                <Pressable
                  key={m}
                  accessibilityRole="radio"
                  accessibilityLabel={`${m} phút`}
                  accessibilityState={{ selected: on, checked: on }}
                  onPress={() => {
                    if (minutes !== m) {
                      if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
                      setMinutes(m);
                    }
                  }}
                  hitSlop={4}
                  style={({ pressed }) => ({
                    flex: 1,
                    minHeight: k(38),
                    borderRadius: 9,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: on ? c.surfaceCard : pressed ? c.surface : 'transparent',
                    boxShadow: on && scheme === 'light' ? '0px 1px 4px rgba(59, 42, 32, 0.08)' : 'none',
                  })}>
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                    maxFontSizeMultiplier={1.15}
                    style={{
                      ...(on ? FONT.semibold : FONT.medium),
                      fontSize: k(TYPE.small.fontSize),
                      lineHeight: k(TYPE.small.lineHeight),
                      color: on ? c.accent : c.muted,
                      fontVariant: ['tabular-nums'],
                    }}>
                    {shortLabel}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </Card>

      <View
        style={{
          borderRadius: k(18),
          backgroundColor: c.surfaceCard,
          borderWidth: 1,
          borderColor: c.hairline,
          overflow: 'hidden',
          boxShadow: scheme === 'light' ? SHADOW.card : 'none',
        }}>
        <Pressable
          testID="composer-toggle-options"
          accessibilityRole="button"
          accessibilityState={{ expanded: optionsOpen }}
          onPress={() => {
            if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
            setOptionsOpen((v) => !v);
          }}
          style={({ pressed }) => ({
            padding: k(14),
            flexDirection: 'row',
            alignItems: 'center',
            gap: k(12),
            backgroundColor: pressed ? c.surfaceAlt : 'transparent',
          })}>
          <View
            style={{
              width: k(36),
              height: k(36),
              borderRadius: k(18),
              backgroundColor: activeCount > 0 ? c.accentSoft : c.surfaceAlt,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Icon name="sliders" size={17} color={activeCount > 0 ? c.accent : c.muted} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={{ ...FONT.semibold, fontSize: k(TYPE.body.fontSize), lineHeight: k(21), color: c.text }}>
              Dị ứng &amp; ưu tiên nguyên liệu
            </Text>
            <Text numberOfLines={1} style={{ ...FONT.regular, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: activeCount > 0 ? c.accent : c.muted }}>
              {activeCount > 0 ? `Đã chọn ${summaryParts.join(', ')}` : 'Tuỳ chọn thêm cho bữa này'}
            </Text>
          </View>
          {activeCount > 0 ? (
            <View style={{ minWidth: k(22), height: k(22), borderRadius: k(11), paddingHorizontal: k(6), backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ ...FONT.bold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.accent, fontVariant: ['tabular-nums'] }}>
                {activeCount}
              </Text>
            </View>
          ) : null}
          <Icon name={optionsOpen ? 'chevron-up' : 'chevron-down'} size={18} color={c.muted} />
        </Pressable>

        {optionsOpen ? (
          <View style={{ borderTopWidth: 1, borderTopColor: c.hairline, padding: k(14), gap: k(16) }}>
            <Section title="Người ăn cùng dị ứng (bữa này)">
              <T v="small" tone="muted">
                Món gây dị ứng của bạn đã được lọc tự động. Chọn thêm nếu bữa này có người ăn cùng bị dị ứng khác:
              </T>
              <Row>
                {(ref.data?.allergen_groups ?? []).map((g) => (
                  <Chip
                    key={g.code}
                    label={g.name_vi.replace(/ \(.*\)$/, '')}
                    selected={coeater.includes(g.code)}
                    onPress={() => setCoeater((s) => (s.includes(g.code) ? s.filter((x) => x !== g.code) : [...s, g.code]))}
                  />
                ))}
              </Row>
            </Section>

            {pinnable.length ? (
              <Section title="Muốn ưu tiên nấu món gì? (tối đa 2)">
                <Row>
                  {pinnable.slice(0, 12).map((l) => (
                    <Chip
                      key={l.id}
                      label={l.ingredient_name_vi}
                      left={<FreshBadge value={l.freshness_label} small />}
                      selected={pins.includes(l.id)}
                      disabled={!pins.includes(l.id) && pins.length >= 2}
                      onPress={() => setPins((s) => (s.includes(l.id) ? s.filter((x) => x !== l.id) : [...s, l.id]))}
                    />
                  ))}
                </Row>
              </Section>
            ) : null}
          </View>
        ) : null}
      </View>

      {isCode(err, 'no_feasible_tray') ? (
        <NoTray shortfalls={shortfalls} />
      ) : isCode(err, 'pin_unsatisfiable') ? (
        <Notice tone="warn">
          <T>{errorText(err)}</T>
          <Button
            label="Bỏ chọn nguyên liệu bị vướng để tìm gợi ý khác"
            kind="secondary"
            onPress={() => setPins((s) => s.filter((x) => !unmetPins.includes(x)))}
          />
        </Notice>
      ) : err ? (
        <ErrorBox message={errorText(err)} />
      ) : null}
      <Button
        label="Gợi ý mâm 3 món"
        testID="make-plan"
        onPress={() =>
          create.mutate({ meal, persons: n, max_minutes: minutes, coeater_allergen_codes: coeater, pinned_lot_ids: pins })
        }
        loading={create.isPending}
        style={{
          minHeight: k(52),
          borderRadius: 14,
          boxShadow: scheme === 'light' ? '0px 6px 18px rgba(181, 56, 39, 0.24)' : 'none',
        }}
      />
      {create.isPending ? <T v="small" tone="muted">Đang chọn mâm cơm…</T> : null}
      {onCancel ? <Button label="Giữ mâm đang có" kind="ghost" onPress={onCancel} /> : null}
    </View>
  );
}

function NoTray({ shortfalls }: { shortfalls: Schemas['TrayShortfall'][] }) {
  return (
    <Notice tone="warn">
      <T v="title">Chưa đủ nguyên liệu để ghép mâm 3 món</T>
      <T>Mâm gần đủ nhất chỉ còn thiếu vài món sau, hoặc bạn có thể chuyển sang tab Nấu nhanh ở trên:</T>
      {shortfalls.map((s) => (
        <View key={s.rank} style={{ gap: space.xs }}>
          <T v="label">Phương án {s.rank}</T>
          {s.missing.map((m) => (
            <ShoppingRow key={m.ingredient_id} ingredientId={m.ingredient_id} name={m.name_vi} needG={m.need_g} haveG={m.available_g_min} />
          ))}
        </View>
      ))}
      {!shortfalls.length ? <T>Thêm nguyên liệu vào Tủ lạnh hoặc chuyển qua Nấu nhanh.</T> : null}
    </Notice>
  );
}

function ShoppingRow({
  ingredientId,
  name,
  needG,
  haveG,
  itemId,
}: {
  ingredientId: string;
  name: string;
  needG: number;
  haveG: number;
  itemId?: string;
}) {
  const { c } = useTheme();
  const qc = useQueryClient();
  const add = useMutation({
    mutationFn: () =>
      call(
        api.POST('/shopping-items', {
          body: {
            ingredient_id: ingredientId,
            qty_g: Math.max(1, Math.round(needG - haveG)),
            source_meal_plan_item_id: itemId ?? null,
          },
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.shopping }),
  });
  return (
    <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T>{name}</T>
        <T v="small" tone="muted" tabular>
          cần {Math.round(needG)} g, đang có {Math.round(haveG)} g
        </T>
      </View>
      {add.isSuccess ? (
        <Row gap={space.xs} style={{ flexWrap: 'nowrap', flexShrink: 0 }}>
          <Icon name="check" size={16} color={c.herb} />
          <T v="label" tone="herb">
            Đã thêm
          </T>
        </Row>
      ) : (
        <Button label="Thêm vào đi chợ" kind="secondary" compact onPress={() => add.mutate()} loading={add.isPending} testID={`shop-add-${name}`} />
      )}
    </Row>
  );
}

// ---- plan view ----------------------------------------------------------------------------------

function PlanView({ plan, onNew }: { plan: Plan; onNew: () => void }) {
  const { c, scheme } = useTheme();
  const slotVisual = useSlotVisual();
  const router = useRouter();
  const qc = useQueryClient();
  const [dish, setDish] = useState<Item | null>(null);
  const [mode, setMode] = useState<'menu' | 'swap' | 'missing'>('menu');
  const [serveIn, setServeIn] = useState(0);
  const [overTime, setOverTime] = useState<{ over: number; makespan: number } | null>(null);
  const swapKey = useIdempotencyKey();
  const cookKey = useIdempotencyKey();
  const active = plan.items.filter((i) => i.status === 'active');
  const ordered = [...active].sort((a, b) => SLOT_ORDER[a.slot] - SLOT_ORDER[b.slot]);
  const swappedOut = plan.items.filter((i) => i.status === 'swapped_out');
  const lots = useLots();
  const [persons, setPersons] = useState(plan.persons);
  const [kcalOpen, setKcalOpen] = useState(false);
  const k = useScaled();
  const regroup = useCreatePlan(plan.meal);

  const refresh = (p?: Plan) => {
    if (p) qc.setQueryData(qk.latestPlan(plan.meal), p);
    qc.invalidateQueries({ queryKey: ['plan'] });
  };

  const swap = useMutation({
    mutationFn: async (reason: Schemas['SwapRequest']['swap_reason']) => {
      const body = { swap_reason: reason };
      const key = swapKey.keyFor({ item: dish!.id, body });
      return call(
        api.POST('/meal-plans/{id}/items/{itemId}/swap', {
          params: { path: { id: plan.id, itemId: dish!.id }, header: { 'Idempotency-Key': key } },
          body,
        }),
      );
    },
    onSuccess: (p) => {
      swapKey.reset();
      refresh(p);
      setDish(null);
    },
    onError: (e) => {
      if (isCode(e, 'conflict_state')) refresh();
      if (shouldResetIdemOnError(e)) swapKey.reset();
    },
  });

  const cook = useMutation({
    mutationFn: async (confirmOver: boolean) => {
      if (plan.status === 'proposed') {
        const accepted = await call(api.POST('/meal-plans/{id}/accept', { params: { path: { id: plan.id } } }));
        refresh(accepted);
      }
      const serveAt = new Date(Date.now() + serveIn * 60_000).toISOString();
      const body: Schemas['CookSessionCreate'] = {
        meal_plan_id: plan.id,
        serve_at: serveAt,
        ...(confirmOver ? { confirm_over_time: true } : {}),
      };
      const key = cookKey.keyFor({ ...body, serve_at: serveIn });
      return call(api.POST('/cook-sessions', { body, params: { header: { 'Idempotency-Key': key } } }));
    },
    onSuccess: (s) => {
      cookKey.reset();
      setOverTime(null);
      router.push({ pathname: '/nau/[id]', params: { id: s.id } });
    },
    onError: (e) => {
      if (isCode(e, 'cook_session_in_progress') && typeof e.problem?.cook_session_id === 'string') {
        cookKey.reset();
        router.push({ pathname: '/nau/[id]', params: { id: e.problem.cook_session_id } });
      } else if (isCode(e, 'conflict_state') && typeof e.problem?.over_time_minutes === 'number') {
        cookKey.reset();
        setOverTime({ over: e.problem.over_time_minutes, makespan: Number(e.problem.makespan_s ?? 0) / 60 });
      } else if (shouldResetIdemOnError(e)) {
        cookKey.reset();
      }
    },
  });

  const pinnedNames = (lots.data?.items ?? []).filter((l) => plan.pinned_lot_ids.includes(l.id)).map((l) => l.ingredient_name_vi);

  const kcalLow = plan.kcal_low != null ? Math.round(plan.kcal_low) : null;
  const kcalHigh = plan.kcal_high != null ? Math.round(plan.kcal_high) : null;
  const canEdit = plan.status === 'proposed' || plan.status === 'accepted';

  const summary = (
    <View
      style={[
        styles.summary,
        {
          borderRadius: k(18),
          padding: k(12),
          gap: k(8),
          backgroundColor: c.surfaceCard,
          borderColor: c.hairline,
          boxShadow: scheme === 'light' ? SHADOW.card : 'none',
        },
      ]}>
      <View style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: 2 }}>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          maxFontSizeMultiplier={1.15}
          style={{ ...FONT.bold, fontSize: k(TYPE.title.fontSize), lineHeight: k(22), color: c.accent, fontVariant: ['tabular-nums'] }}>
          {kcalLow != null && kcalHigh != null ? (kcalLow === kcalHigh ? `${kcalLow}` : `${kcalLow}-${kcalHigh}`) : 'Chưa rõ'}
        </Text>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          maxFontSizeMultiplier={1.15}
          style={{ ...FONT.medium, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.muted }}>
          kcal / người
        </Text>
      </View>
      <View style={{ width: 1, height: k(32), backgroundColor: c.hairline }} />
      <View style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: 2 }}>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          maxFontSizeMultiplier={1.15}
          style={{ ...FONT.bold, fontSize: k(TYPE.title.fontSize), lineHeight: k(22), color: c.text, fontVariant: ['tabular-nums'] }}>
          {plan.rice_bowls_per_person ? fmtBowls(plan.rice_bowls_per_person) : 'Chưa rõ'}
        </Text>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          maxFontSizeMultiplier={1.15}
          style={{ ...FONT.medium, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.muted }}>
          bát cơm / người
        </Text>
      </View>
      <Pressable
        testID="plan-kcal-detail"
        accessibilityRole="button"
        accessibilityLabel="Xem chi tiết năng lượng bữa ăn"
        onPress={() => setKcalOpen(true)}
        hitSlop={6}
        style={({ pressed }) => [styles.pillBtn, { minHeight: k(36), paddingHorizontal: k(10), flexShrink: 0, backgroundColor: pressed ? c.accentSoft : c.surfaceAlt }]}>
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={1.15}
          style={{ ...FONT.semibold, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.text }}>
          Chi tiết
        </Text>
      </Pressable>
    </View>
  );

  const actionGroup = (
    <View style={{ gap: k(8) }}>
      {overTime ? (
        <Notice tone="warn">
          <T tabular>
            Cần khoảng {Math.round(overTime.makespan)} phút, trễ {overTime.over} phút so với giờ dọn. Vẫn nấu?
          </T>
          <Button label="Vẫn nấu" onPress={() => cook.mutate(true)} loading={cook.isPending} />
          <Button label="Đổi món khác" kind="ghost" onPress={() => setOverTime(null)} />
        </Notice>
      ) : cook.error && !isCode(cook.error, 'cook_session_in_progress') ? (
        <ErrorBox message={errorText(cook.error)} />
      ) : null}
      <Button
        label={plan.status === 'proposed' ? 'Bắt đầu nấu' : 'Tiếp tục nấu'}
        testID="start-cooking"
        icon={<Icon name="flame" size={20} color={c.onAccent} />}
        onPress={() => cook.mutate(false)}
        loading={cook.isPending}
        style={{
          minHeight: k(52),
          borderRadius: 14,
          boxShadow: scheme === 'light' ? '0px 6px 18px rgba(181, 56, 39, 0.24)' : 'none',
        }}
      />
      <Button
        label="Đổi mâm khác"
        kind="ghost"
        onPress={onNew}
        testID="new-plan"
        icon={<Icon name="refresh" size={16} color={c.accent} />}
      />
    </View>
  );

  const dishes = (
    <View style={{ gap: k(10) }}>
      {ordered.map((i) => {
        const hasDishPhoto = Boolean(recipePhotoFor(i.recipe_name_vi, i.slot));
        const sv = slotVisual(i.slot);
        return (
          <Pressable
            key={i.id}
            testID={`tray-dish-${i.slot}`}
            accessibilityRole="button"
            accessibilityLabel={`${SLOT_LABEL[i.slot]}: ${i.recipe_name_vi}`}
            onPress={() => {
              setDish(i);
              setMode('menu');
            }}
            style={({ pressed }) => [
              styles.dish,
              {
                borderRadius: k(18),
                padding: k(10),
                gap: k(12),
                backgroundColor: pressed ? c.surfaceAlt : c.surfaceCard,
                borderColor: pressed ? c.border : c.hairline,
                boxShadow: scheme === 'light' ? SHADOW.card : 'none',
              },
            ]}>
            <View
              style={{
                width: k(84),
                height: k(84),
                borderRadius: k(14),
                overflow: 'hidden',
                backgroundColor: sv.bg,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              {hasDishPhoto ? (
                <RecipePhoto
                  name={i.recipe_name_vi}
                  slot={i.slot}
                  transition={200}
                  style={StyleSheet.absoluteFill}
                  accessibilityIgnoresInvertColors
                />
              ) : (
                <View
                  style={{
                    width: k(46),
                    height: k(46),
                    borderRadius: k(23),
                    backgroundColor: c.surfaceCard,
                    opacity: 0.72,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <Icon name={sv.icon} size={24} color={sv.fg} />
                </View>
              )}
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: k(4) }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(6), flexWrap: 'wrap' }}>
                <View style={[styles.slotPill, { backgroundColor: sv.bg, paddingHorizontal: k(8), paddingVertical: k(2) }]}>
                  <Text style={{ ...FONT.semibold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: sv.fg, flexShrink: 1 }}>
                    Món {SLOT_LABEL[i.slot].toLowerCase()}
                  </Text>
                </View>
                {i.substitutions.length > 0 ? (
                  <View style={[styles.slotPill, { backgroundColor: c.herbSoft, paddingHorizontal: k(8), paddingVertical: k(2) }]}>
                    <Text style={{ ...FONT.semibold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.herb, flexShrink: 1 }}>
                      Đã thay đồ
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text numberOfLines={2} style={{ ...FONT.semibold, fontSize: k(TYPE.body.fontSize), lineHeight: k(21), color: c.text }}>
                {i.recipe_name_vi}
              </Text>
              <Text style={{ ...FONT.medium, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.muted, fontVariant: ['tabular-nums'] }}>
                {i.kcal_per_person != null ? `${Math.round(i.kcal_per_person)} kcal / người` : 'Món cơm nhà'}
              </Text>
            </View>
            {canEdit ? (
              <View
                style={{
                  width: k(32),
                  height: k(32),
                  borderRadius: k(16),
                  backgroundColor: c.surfaceAlt,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <Icon name="chevron-right" size={16} color={c.muted} />
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );

  const settings = (
    <View
      style={{
        borderRadius: k(18),
        padding: k(14),
        gap: k(12),
        backgroundColor: c.surfaceCard,
        borderWidth: 1,
        borderColor: c.hairline,
        boxShadow: scheme === 'light' ? SHADOW.card : 'none',
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: k(12) }}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={{ ...FONT.semibold, fontSize: k(TYPE.body.fontSize), lineHeight: k(21), color: c.text }}>Số người ăn</Text>
          <Text style={{ ...FONT.regular, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.muted }}>
            Điều chỉnh khẩu phần
          </Text>
        </View>
        <Stepper label="Số người ăn" hideLabel value={persons} onChange={setPersons} min={1} max={6} testID="plan-persons" />
      </View>
      {persons !== plan.persons ? (
        <Button
          label={`Tính lại mâm cho ${persons} người`}
          kind="secondary"
          testID="plan-regroup"
          loading={regroup.isPending}
          onPress={() =>
            regroup.mutate({
              meal: plan.meal,
              persons,
              max_minutes: plan.max_minutes,
              coeater_allergen_codes: plan.coeater_allergen_codes,
              pinned_lot_ids: plan.pinned_lot_ids,
            })
          }
        />
      ) : null}
      {regroup.error ? <ErrorBox message={errorText(regroup.error)} /> : null}
      <View style={{ height: 1, backgroundColor: c.hairline }} />
      <View style={{ gap: k(8) }}>
        <Text style={{ ...FONT.semibold, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.muted }}>Giờ dọn mâm</Text>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="Giờ dọn mâm"
          style={{
            flexDirection: 'row',
            padding: 3,
            gap: 3,
            borderRadius: 12,
            backgroundColor: c.surfaceAlt,
            borderWidth: 1,
            borderColor: c.hairline,
          }}>
          {(
            [
              [0, 'Nấu luôn'],
              [30, '+30 phút'],
              [60, '+1 giờ'],
            ] as const
          ).map(([m, lbl]) => {
            const on = serveIn === m;
            return (
              <Pressable
                key={m}
                accessibilityRole="radio"
                accessibilityState={{ selected: on, checked: on }}
                onPress={() => {
                  if (serveIn !== m) {
                    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
                    setServeIn(m);
                  }
                }}
                hitSlop={4}
                style={({ pressed }) => ({
                  flex: 1,
                  minHeight: k(36),
                  borderRadius: 9,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: on ? c.surfaceCard : pressed ? c.surface : 'transparent',
                  boxShadow: on && scheme === 'light' ? '0px 1px 4px rgba(59, 42, 32, 0.08)' : 'none',
                })}>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  maxFontSizeMultiplier={1.15}
                  style={{
                    ...(on ? FONT.semibold : FONT.medium),
                    fontSize: k(TYPE.small.fontSize),
                    lineHeight: k(TYPE.small.lineHeight),
                    color: on ? c.accent : c.muted,
                  }}>
                  {lbl}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );

  const hasTasteNote = Boolean(plan.reason_vi && /hợp gu|khẩu vị/i.test(plan.reason_vi));
  const notes = [
    plan.reason_vi,
    plan.ranker_version_id != null && !hasTasteNote ? 'Hợp khẩu vị nhà bạn' : null,
    pinnedNames.length ? `Ưu tiên: ${pinnedNames.join(', ')}` : null,
  ].filter((x): x is string => Boolean(x));

  return (
    <View style={{ gap: k(space.md) }} testID="plan-view">
      {notes.length ? (
        <View
          testID={plan.reason_vi ? 'plan-reason' : undefined}
          style={{
            width: '100%',
            borderRadius: k(14),
            paddingHorizontal: k(12),
            paddingVertical: k(10),
            backgroundColor: c.okSoft,
            borderWidth: 1,
            borderColor: c.hairline,
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: k(8),
          }}>
          <View style={{ marginTop: 2 }}>
            <Icon name="leaf" size={14} color={c.herb} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: k(6) }}>
            <Text style={{ ...FONT.medium, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.herb, flexShrink: 1 }}>
              {notes[0]}
            </Text>
            {notes.length > 1 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: k(6) }}>
                {notes.slice(1).map((n) => (
                  <View
                    key={n}
                    style={{
                      maxWidth: '100%',
                      borderRadius: radius.pill,
                      backgroundColor: c.surfaceCard,
                      paddingHorizontal: k(8),
                      paddingVertical: k(2),
                    }}>
                    <Text style={{ ...FONT.semibold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.herb, flexShrink: 1 }}>
                      {n}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        </View>
      ) : null}

      <Columns
        split={[7, 5]}
        left={dishes}
        right={
          <>
            {summary}
            {settings}
            {actionGroup}
          </>
        }
      />
      {swappedOut.length ? (
        <Text style={{ ...FONT.regular, fontSize: k(TYPE.caption.fontSize), lineHeight: k(17), color: c.muted }}>
          Đã bỏ qua: {swappedOut.map((i) => i.recipe_name_vi).join(', ')}
        </Text>
      ) : null}

      <DetailModal
        visible={kcalOpen}
        onClose={() => setKcalOpen(false)}
        kicker={`${MEAL_LABEL[plan.meal]}, ${plan.persons} người`}
        title="Năng lượng bữa ăn"
        testID="plan-kcal-modal">
        <KcalBar low={plan.kcal_low} high={plan.kcal_high} target={plan.e_target_kcal} />
        {ordered.map((i) => (
          <DetailRow key={i.id} label={i.recipe_name_vi} value={i.kcal_per_person != null ? `${Math.round(i.kcal_per_person)} kcal` : 'Chưa rõ'} />
        ))}
        <DetailRow
          label="Cơm trắng"
          value={plan.rice_bowls_per_person ? `${fmtBowls(plan.rice_bowls_per_person)} bát / người` : 'Chưa có mục tiêu calo'}
        />
      </DetailModal>

      <Sheet
        visible={!!dish}
        onClose={() => setDish(null)}
        title={dish ? `${SLOT_LABEL[dish.slot]}: ${dish.recipe_name_vi}` : ''}
        testID="sheet-dish">
        {dish && mode === 'menu' ? (
          <>
            {dish.kcal_per_person != null ? (
              <T v="small" tone="muted" tabular>
                Khoảng {Math.round(dish.kcal_per_person)} kcal mỗi người.
              </T>
            ) : null}
            <Button
              label="Xem công thức"
              kind="secondary"
              icon={<Icon name="book" size={18} color={c.text} />}
              onPress={() => {
                const d = dish;
                setDish(null);
                router.push({ pathname: '/mon/[id]', params: { id: d.recipe_id, plan: plan.id, item: d.id } });
              }}
            />
            {plan.status === 'proposed' || plan.status === 'accepted' ? (
              <>
                <Button label="Đổi món" icon={<Icon name="refresh" size={18} color={c.onAccent} />} testID="dish-swap" onPress={() => setMode('swap')} />
                <Button label="Thiếu gì?" kind="secondary" icon={<Icon name="cart" size={18} color={c.text} />} testID="dish-missing" onPress={() => setMode('missing')} />
              </>
            ) : null}
          </>
        ) : null}
        {dish && mode === 'swap' ? (
          <>
            <Pressable
              accessibilityRole="button"
              hitSlop={6}
              onPress={() => setMode('menu')}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 32 }}>
              <Icon name="arrow-left" size={16} color={c.accent} />
              <Text style={{ ...FONT.semibold, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.accent }}>Quay lại</Text>
            </Pressable>
            <T>Vì sao muốn đổi món này?</T>
            {SWAP_REASONS.map((r) => (
              <Button
                key={r.v}
                kind="secondary"
                label={r.l}
                testID={`swap-${r.v}`}
                onPress={() => swap.mutate(r.v)}
                disabled={swap.isPending}
              />
            ))}
            {swap.isPending ? <Loading label="Đang tìm món khác…" /> : null}
            {isCode(swap.error, 'no_alternative') ? (
              <Notice tone="warn">
                <T>{errorText(swap.error)} Xem &quot;Thiếu gì?&quot; để thay nguyên liệu, hoặc thêm đồ cần mua vào danh sách đi chợ.</T>
                <Button label="Thiếu gì?" kind="secondary" onPress={() => setMode('missing')} />
              </Notice>
            ) : swap.error ? (
              <ErrorBox message={errorText(swap.error)} />
            ) : null}
          </>
        ) : null}
        {dish && mode === 'missing' ? (
          <>
            <Pressable
              accessibilityRole="button"
              hitSlop={6}
              onPress={() => setMode('menu')}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 32 }}>
              <Icon name="arrow-left" size={16} color={c.accent} />
              <Text style={{ ...FONT.semibold, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.accent }}>Quay lại</Text>
            </Pressable>
            <Missing plan={plan} item={dish} onChanged={(p) => refresh(p)} />
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

// ---- "Thiếu gì?" (UC17) -------------------------------------------------------------------------

function Missing({ plan, item, onChanged }: { plan: Plan; item: Item; onChanged: (p?: Plan) => void }) {
  const { c } = useTheme();
  const q = useQuery({
    queryKey: ['substitutes', plan.id, item.id],
    queryFn: () => call(api.GET('/meal-plans/{id}/items/{itemId}/substitutes', { params: { path: { id: plan.id, itemId: item.id } } })),
  });
  const apply = useMutation({
    mutationFn: (b: Schemas['SubstitutionCreate']) =>
      call(api.POST('/meal-plans/{id}/items/{itemId}/substitutions', { params: { path: { id: plan.id, itemId: item.id } }, body: b })),
    onSuccess: () => {
      q.refetch();
      onChanged();
    },
  });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox message={errorText(q.error)} onRetry={() => q.refetch()} />;
  const items = q.data?.items ?? [];
  if (!items.length) return <Notice tone="ok"><T>Tủ lạnh đã đủ nguyên liệu cho món này.</T></Notice>;
  return (
    <View style={{ gap: space.md }} testID="missing-list">
      {items.map((m) => (
        <View
          key={m.original_ingredient_id}
          style={{ borderRadius: radius.md, backgroundColor: c.surfaceAlt, padding: space.md, gap: space.sm }}>
          <ShoppingRow ingredientId={m.original_ingredient_id} name={m.name_vi} needG={m.need_g} haveG={m.available_g_min} itemId={item.id} />
          {m.candidates.length ? (
            <View style={{ gap: space.sm }}>
              <T v="label">Có thể thay bằng</T>
              {m.candidates.map((cand) => (
                <View
                  key={cand.substitute_ingredient_id}
                  style={{ gap: space.xs, borderTopWidth: 1, borderTopColor: c.hairline, paddingTop: space.sm }}>
                  <Row gap={space.xs}>
                    {cand.in_pantry ? (
                      <View
                        testID="sub-origin-lookup"
                        style={{ backgroundColor: c.herbSoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3, maxWidth: '100%', flexShrink: 1 }}>
                        <T v="small" tone="herb" style={{ ...FONT.medium, fontSize: TYPE.caption.fontSize, lineHeight: TYPE.caption.lineHeight, flexShrink: 1 }}>
                          Thay bằng đồ sẵn có
                        </T>
                      </View>
                    ) : (
                      <View
                        testID={cand.origin === 'embedding' ? 'sub-origin-embedding' : 'sub-origin-lookup'}
                        style={{ backgroundColor: c.infoSoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3, maxWidth: '100%', flexShrink: 1 }}>
                        <Row gap={space.xs} style={{ flexWrap: 'nowrap', maxWidth: '100%' }}>
                          <Icon name="compass" size={13} color={c.info} />
                          <T v="small" tone="info" style={{ ...FONT.medium, fontSize: TYPE.caption.fontSize, lineHeight: TYPE.caption.lineHeight, flexShrink: 1 }}>
                            Thay thế tương đương
                          </T>
                        </Row>
                      </View>
                    )}
                  </Row>
                  <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T tabular>
                        {cand.name_vi}, {Math.round(cand.grams)} g
                      </T>
                      <T v="small" tone="muted" tabular>
                        {cand.in_pantry ? `Trong tủ có ${Math.round(cand.available_g_min ?? 0)} g` : 'Tủ chưa có'}
                      </T>
                    </View>
                    <Button
                      label="Dùng thay"
                      kind="secondary"
                      compact
                      loading={apply.isPending}
                      onPress={() =>
                        apply.mutate({
                          original_ingredient_id: m.original_ingredient_id,
                          substitute_ingredient_id: cand.substitute_ingredient_id,
                          origin: cand.origin,
                        })
                      }
                    />
                  </Row>
                  {!cand.in_pantry ? (
                    <ShoppingRow
                      ingredientId={cand.substitute_ingredient_id}
                      name={cand.name_vi}
                      needG={cand.grams}
                      haveG={cand.available_g_min ?? 0}
                      itemId={item.id}
                    />
                  ) : null}
                </View>
              ))}
            </View>
          ) : (
            <T v="small" tone="muted">
              Chưa có gợi ý thay thế cho nguyên liệu này.
            </T>
          )}
        </View>
      ))}
      {apply.error ? <ErrorBox message={errorText(apply.error)} /> : null}
    </View>
  );
}
