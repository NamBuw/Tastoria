import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { api, ApiError, call, isCode, type Schemas } from '@/api/client';
import { errorText } from '@/api/errors';
import { useSession } from '@/auth/session';
import { recipePhotoFor } from '@/components/Brand';
import { DetailModal, DetailRow } from '@/components/DetailModal';
import { PantryPanel } from '@/components/PantryPanel';
import { RecipeQuickView } from '@/components/RecipeQuickView';
import { fmtBowls, FreshBadge, Icon, KcalBar, SLOT_LABEL } from '@/components/domain';
import { Button, Card, Chip, Columns, Empty, ErrorBox, Loading, Notice, Row, Screen, Section, Segmented, Sheet, Skeleton, Stepper, T, UnderlineTabs } from '@/components/ui';
import { useIdempotencyKey } from '@/lib/idempotency';
import { addQuickMealLog, defaultMealSlot } from '@/lib/mealLog';
import { quickBadge, quickHint } from '@/lib/quickCook';
import { rememberRecipeSubs } from '@/lib/recipeNeeds';
import { currentMeal, MEAL_LABEL, qk, useLatestPlan, useLots, useReference, useSettings } from '@/lib/queries';
import { FONT, gridColumns, radius, space, useLayout, useScaled, useTheme } from '@/theme';

type Plan = Schemas['MealPlan'];
type Item = Schemas['MealPlanItem'];
type RecipeSummary = Schemas['RecipeSummary'];
type Meal = 'lunch' | 'dinner';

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
      <T v="huge" accessibilityRole="header">
        Nấu ăn
      </T>
      <UnderlineTabs
        label="Nấu ăn"
        options={[
          ['pantry', 'Tủ lạnh', 'cook-mode-pantry'],
          ['quick', 'Nấu nhanh 1–2 món', 'cook-mode-quick'],
          ['tray', 'Mâm cơm 3 món', 'cook-mode-tray'],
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
        <QuickCookPanel
          onOpenExplore={() => router.push('/kham-pha' as Href)}
          onSwitchTray={() => setModePick('tray')}
          onOpenPantry={() => setModePick('pantry')}
        />
      ) : (
        <>
          <MealSwitch meal={meal} onChange={setMeal} />
          {latest.isLoading ? <Loading /> : null}
          {latest.error ? <ErrorBox message={errorText(latest.error)} onRetry={() => latest.refetch()} /> : null}
          {plan && !composing ? (
            <PlanView key={plan.id} plan={plan} onNew={() => setComposing(true)} />
          ) : latest.isSuccess ? (
            <Composer
              key={meal}
              meal={meal}
              defaultPersons={plan?.persons}
              onDone={() => setComposing(false)}
              onCancel={plan ? () => setComposing(false) : undefined}
            />
          ) : null}
        </>
      )}
    </Screen>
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
  const { c } = useTheme();
  // Photo grid: as many ~170-pt dishes as fit (2 upright on a phone, more on its side or on a tablet).
  const { columnWidth } = useLayout();
  const [slot, setSlot] = useState<'all' | 'man' | 'rau' | 'canh'>('all');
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
  const [cookFor, setCookFor] = useState<number | null>(null);
  const k = useScaled();
  const gap = k(12);
  const cols = gridColumns(columnWidth, k(170), gap);
  const tileW = Math.floor((columnWidth - gap * (cols - 1)) / cols);
  const resetLimit = <A,>(f: (a: A) => void) => (a: A) => {
    setLimit(QUICK_PAGE);
    f(a);
  };
  const filters: { key: string; label: string; on: boolean; press: () => void }[] = [
    { key: 't15', label: '≤ 15 phút', on: maxMin === 15, press: () => resetLimit(setMaxMin)(15) },
    { key: 't30', label: '≤ 30 phút', on: maxMin === 30, press: () => resetLimit(setMaxMin)(30) },
    { key: 'tany', label: 'Mọi lúc', on: maxMin === undefined, press: () => resetLimit(setMaxMin)(undefined) },
    { key: 'enough', label: 'Đủ đồ', on: onlyEnough, press: () => resetLimit(setOnlyEnough)(!onlyEnough) },
    ...(['all', 'man', 'rau', 'canh'] as const).map((sl) => ({
      key: sl,
      label: sl === 'all' ? 'Tất cả' : SLOT_LABEL[sl],
      on: slot === sl,
      press: () => resetLimit(setSlot)(sl),
    })),
  ];

  return (
    <View testID="quick-cook-panel" style={{ gap: k(space.lg) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(8) }}>
        <Icon name="sparkle" size={18} color={c.accent} />
        <Text style={{ flex: 1, ...FONT.medium, fontSize: k(13), color: c.muted }}>
          Món tủ lạnh đáp ứng từ 50% trở lên (tính cả đồ thay thế), món đủ đồ lên trước.
        </Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: k(8) }}>
        {filters.map((f, i) => (
          <View key={f.key} style={{ flexDirection: 'row', alignItems: 'center', gap: k(8) }}>
            {i === 4 ? <View style={{ width: 1, height: k(24), backgroundColor: c.hairline }} /> : null}
            <Chip label={f.label} selected={f.on} onPress={f.press} />
          </View>
        ))}
      </ScrollView>

      {quickQ.isPlaceholderData && quickQ.isFetching ? (
        <Text testID="quick-cook-refreshing" style={{ ...FONT.medium, fontSize: k(12), color: c.muted }}>
          Tủ lạnh vừa thay đổi, đang xếp lại món…
        </Text>
      ) : null}
      {quickQ.isLoading ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
          {Array.from({ length: cols * 2 }, (_, i) => (
            <Skeleton key={i} width={tileW} height={Math.round(tileW * 1.25)} r={k(20)} />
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
          const photo = recipePhotoFor(r.name_vi, r.slot);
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
                { width: tileW, borderRadius: k(20), backgroundColor: c.surfaceCard, borderColor: c.hairline, transform: [{ scale: pressed ? 0.97 : 1 }] },
              ]}>
              <View style={{ width: '100%', height: Math.round(tileW * 0.78), backgroundColor: c.accentSoft }}>
                {photo ? (
                  <Image source={photo} contentFit="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
                ) : (
                  <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
                    <Icon name="pot" size={34} color={c.accent} />
                  </View>
                )}
                <View testID="quick-cook-badge" style={[styles.badge, { top: k(8), left: k(8), backgroundColor: full ? c.herb : 'rgba(28,20,15,0.66)' }]}>
                  <Text style={{ ...FONT.bold, fontSize: k(11), color: full ? c.onLime : '#FFFFFF' }}>{quickBadge(it)}</Text>
                </View>
              </View>
              <View style={{ padding: k(12), gap: k(4) }}>
                <Text numberOfLines={2} style={{ ...FONT.semibold, fontSize: k(15), lineHeight: k(20), color: c.text, minHeight: k(40) }}>
                  {r.name_vi}
                </Text>
                {hint ? (
                  <Text numberOfLines={1} style={{ ...FONT.medium, fontSize: k(12), color: it.missing.length ? c.warn : c.herb }}>
                    {hint}
                  </Text>
                ) : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(6) }}>
                  <Icon name="clock" size={14} color={c.muted} />
                  <Text style={{ ...FONT.medium, fontSize: k(12), color: c.muted }}>{r.total_minutes}′</Text>
                  {r.kcal_per_serving != null ? (
                    <Text style={{ ...FONT.semibold, fontSize: k(12), color: c.accent, marginLeft: 'auto' }}>{Math.round(r.kcal_per_serving)} kcal</Text>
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

      <Row gap={space.sm} style={{ justifyContent: 'space-between' }}>
        <Button label="Mọi công thức →" kind="ghost" onPress={onOpenExplore} />
        <Button label="Ghép mâm 3 món →" kind="ghost" onPress={onSwitchTray} />
      </Row>

      <DetailModal
        visible={open !== null}
        onClose={() => setOpen(null)}
        photo={open ? recipePhotoFor(open.recipe.name_vi, open.recipe.slot) : null}
        kicker={open ? `Món ${SLOT_LABEL[open.recipe.slot].toLowerCase()} · ${open.recipe.total_minutes} phút · ${quickBadge(open)}` : undefined}
        title={open?.recipe.name_vi ?? ''}
        testID="recipe-detail"
        maxWidth={560}
        actions={
          open ? (
            <>
              <Button
                label="Xem cách làm →"
                testID="recipe-open-steps"
                onPress={() => {
                  const id = open.recipe.id;
                  setOpen(null);
                  router.push({ pathname: '/mon/[id]', params: cookFor ? { id, persons: String(cookFor) } : { id } });
                }}
              />
              <Button
                label={loggedIds[open.recipe.id] ? 'Đã ghi Nhật ký' : 'Đã ăn · Ghi Nhật ký'}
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
  slotPill: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  tile: { overflow: 'hidden', borderWidth: 1 },
  badge: { position: 'absolute', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
});

function MealSwitch({ meal, onChange }: { meal: Meal; onChange: (m: Meal) => void }) {
  const { c } = useTheme();
  return (
    <View
      testID="MealSwitch"
      accessibilityRole="radiogroup"
      style={{
        flexDirection: 'row',
        borderBottomWidth: 1,
        borderBottomColor: c.hairline,
        gap: space.xl,
      }}>
      {(['lunch', 'dinner'] as const).map((m) => {
        const on = meal === m;
        return (
          <Pressable
            key={m}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, checked: on }}
            onPress={() => onChange(m)}
            style={{
              minHeight: 44,
              paddingVertical: space.sm,
              paddingHorizontal: 2,
              justifyContent: 'center',
              borderBottomWidth: 2,
              borderBottomColor: on ? c.accent : 'transparent',
              marginBottom: -1,
            }}>
            <T v={on ? 'label' : 'body'} style={{ color: on ? c.text : c.muted }}>
              {MEAL_LABEL[m]}
            </T>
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
  const { c } = useTheme();
  const settings = useSettings();
  const ref = useReference();
  const lots = useLots();
  const create = useCreatePlan(meal, onDone);
  const [persons, setPersons] = useState<number | null>(defaultPersons ?? null);
  const [minutes, setMinutes] = useState(60);
  const [coeater, setCoeater] = useState<string[]>([]);
  const [pins, setPins] = useState<string[]>([]);
  const n = persons ?? settings.data?.default_persons ?? 2;

  const pinnable = (lots.data?.items ?? []).filter((l) => l.available);
  const err = create.error;
  const shortfalls = err instanceof ApiError ? ((err.problem?.shortfalls as Schemas['TrayShortfall'][] | undefined) ?? []) : [];
  const unmetPins = err instanceof ApiError ? ((err.problem?.unmet_pinned_lot_ids as string[] | undefined) ?? []) : [];

  return (
    <View style={{ gap: space.lg }}>
      <View style={{ gap: 2 }}>
        <T v="h1" accessibilityRole="header">
          Gợi ý mâm cơm {MEAL_LABEL[meal].toLowerCase()}
        </T>
        <T tone="muted">
          Tự chọn từ đồ đang có trong tủ, ưu tiên đồ sắp hỏng và cân đối 1 món mặn, 1 món rau, 1 món canh.
        </T>
      </View>

      <Card style={{ gap: space.lg }}>
        <Stepper label="Số người ăn" value={n} onChange={setPersons} min={1} max={6} testID="persons" />
        <Segmented label="Thời gian nấu tối đa" options={[30, 45, 60, 90, 120].map((m) => [m, `${m} phút`] as const)} value={minutes} onChange={setMinutes} />
      </Card>

      <View style={{ borderTopWidth: 1, borderTopColor: c.hairline, paddingTop: space.lg, gap: space.lg }}>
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
      />
      {create.isPending ? <T tone="muted">Đang chọn mâm cơm…</T> : null}
      {onCancel ? <Button label="Giữ mâm đang có" kind="ghost" onPress={onCancel} /> : null}
    </View>
  );
}

function NoTray({ shortfalls }: { shortfalls: Schemas['TrayShortfall'][] }) {
  return (
    <Notice tone="warn">
      <T v="title">Chưa đủ nguyên liệu để ghép mâm 3 món</T>
      <T>Mâm gần đủ nhất chỉ còn thiếu vài món sau (hoặc chuyển sang tab Nấu nhanh 1–2 món ở trên):</T>
      {shortfalls.map((s) => (
        <View key={s.rank} style={{ gap: space.xs }}>
          <T v="label">Phương án {s.rank}</T>
          {s.missing.map((m) => (
            <ShoppingRow key={m.ingredient_id} ingredientId={m.ingredient_id} name={m.name_vi} needG={m.need_g} haveG={m.available_g_min} />
          ))}
        </View>
      ))}
      {!shortfalls.length ? <T>Thêm nguyên liệu vào Tủ lạnh hoặc chuyển qua Nấu nhanh 1–2 món.</T> : null}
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
      <View style={{ flexShrink: 1 }}>
        <T>{name}</T>
        <T v="small" tone="muted" tabular>
          cần {Math.round(needG)} g, đang có {Math.round(haveG)} g
        </T>
      </View>
      {add.isSuccess ? (
        <Row gap={space.xs} style={{ flexWrap: 'nowrap' }}>
          <Icon name="check" size={16} color={c.herb} />
          <T v="label" tone="herb">
            Đã thêm
          </T>
        </Row>
      ) : (
        <Button label="Thêm vào đi chợ" kind="secondary" onPress={() => add.mutate()} loading={add.isPending} testID={`shop-add-${name}`} />
      )}
    </Row>
  );
}

// ---- plan view ----------------------------------------------------------------------------------

function PlanView({ plan, onNew }: { plan: Plan; onNew: () => void }) {
  const { c } = useTheme();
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
    <View style={[styles.summary, { borderRadius: k(20), padding: k(14), backgroundColor: c.surfaceCard, borderColor: c.hairline }]}>
      <View style={{ flex: 1, alignItems: 'center' }}>
        <Text style={{ ...FONT.display, fontSize: k(20), color: c.accent }}>
          {kcalLow != null && kcalHigh != null ? `${kcalLow}–${kcalHigh}` : '—'}
        </Text>
        <Text style={{ ...FONT.medium, fontSize: k(11), color: c.muted }}>kcal / người</Text>
      </View>
      <View style={{ width: 1, alignSelf: 'stretch', backgroundColor: c.hairline }} />
      <View style={{ flex: 1, alignItems: 'center' }}>
        <Text style={{ ...FONT.display, fontSize: k(20), color: c.text }}>
          {plan.rice_bowls_per_person ? fmtBowls(plan.rice_bowls_per_person) : '—'}
        </Text>
        <Text style={{ ...FONT.medium, fontSize: k(11), color: c.muted }}>bát cơm / người</Text>
      </View>
      <Pressable
        testID="plan-kcal-detail"
        accessibilityRole="button"
        accessibilityLabel="Xem chi tiết năng lượng bữa ăn"
        onPress={() => setKcalOpen(true)}
        hitSlop={6}
        style={({ pressed }) => [styles.pillBtn, { height: k(36), paddingHorizontal: k(12), backgroundColor: pressed ? c.accentSoft : c.surfaceAlt }]}>
        <Text style={{ ...FONT.semibold, fontSize: k(13), color: c.text }}>Chi tiết</Text>
      </Pressable>
    </View>
  );

  const actionGroup = (
    <>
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
        style={{ minHeight: k(54), borderRadius: k(16) }}
      />
      <Button label="Đổi mâm khác" kind="ghost" onPress={onNew} testID="new-plan" />
    </>
  );

  const dishes = (
    <View style={{ gap: k(12) }}>
      {ordered.map((i) => {
        const dishPhoto = recipePhotoFor(i.recipe_name_vi, i.slot);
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
              { borderRadius: k(22), padding: k(10), gap: k(14), backgroundColor: c.surfaceCard, borderColor: c.hairline, transform: [{ scale: pressed ? 0.98 : 1 }] },
            ]}>
            <View style={{ width: k(92), height: k(92), borderRadius: k(16), overflow: 'hidden', backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
              {dishPhoto ? (
                <Image source={dishPhoto} contentFit="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
              ) : (
                <Icon name="pot" size={30} color={c.accent} />
              )}
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: k(6) }}>
              <View style={[styles.slotPill, { backgroundColor: c.herbSoft }]}>
                <Text style={{ ...FONT.bold, fontSize: k(11), color: c.herb }}>Món {SLOT_LABEL[i.slot].toLowerCase()}</Text>
              </View>
              <Text numberOfLines={2} style={{ ...FONT.semibold, fontSize: k(17), lineHeight: k(22), color: c.text }}>
                {i.recipe_name_vi}
              </Text>
              <Text style={{ ...FONT.medium, fontSize: k(12), color: c.muted }}>
                {i.kcal_per_person != null ? `${Math.round(i.kcal_per_person)} kcal` : ''}
                {i.substitutions.length ? ' · đã thay nguyên liệu' : ''}
              </Text>
            </View>
            {canEdit ? <Icon name="chevron-right" size={20} color={c.muted} /> : null}
          </Pressable>
        );
      })}
    </View>
  );

  const settings = (
    <View style={{ gap: k(12) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: k(12) }}>
        <Text style={{ ...FONT.semibold, fontSize: k(15), color: c.text }}>{persons} người ăn</Text>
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
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(8), flexWrap: 'wrap' }}>
        <Text style={{ ...FONT.semibold, fontSize: k(15), color: c.text, marginRight: k(4) }}>Dọn mâm</Text>
        {(
          [
            [0, 'Nấu luôn'],
            [30, '+30 phút'],
            [60, '+1 giờ'],
          ] as const
        ).map(([m, lbl]) => (
          <Chip key={m} label={lbl} selected={serveIn === m} onPress={() => setServeIn(m)} />
        ))}
      </View>
    </View>
  );

  const notes = [
    plan.reason_vi,
    plan.ranker_version_id != null ? 'Hợp khẩu vị nhà bạn' : null,
    pinnedNames.length ? `Ưu tiên: ${pinnedNames.join(', ')}` : null,
  ].filter((x): x is string => Boolean(x));

  return (
    <View style={{ gap: k(space.lg) }} testID="plan-view">
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: k(8) }}>
        <Text accessibilityRole="header" style={{ ...FONT.display, fontSize: k(24), color: c.text }}>
          {MEAL_LABEL[plan.meal]} · {plan.persons} người
        </Text>
        {plan.status === 'accepted' ? <Text style={{ ...FONT.semibold, fontSize: k(13), color: c.herb }}>Đã chọn ✓</Text> : null}
      </View>

      {notes.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: k(6) }} testID={plan.reason_vi ? 'plan-reason' : undefined}>
          {notes.map((n) => (
            <View key={n} style={[styles.slotPill, { backgroundColor: c.okSoft, paddingVertical: k(4), paddingHorizontal: k(10) }]}>
              <Text style={{ ...FONT.semibold, fontSize: k(12), color: c.herb }}>{n}</Text>
            </View>
          ))}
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
        <Text style={{ ...FONT.regular, fontSize: k(12), color: c.muted }}>Đã bỏ qua: {swappedOut.map((i) => i.recipe_name_vi).join(', ')}</Text>
      ) : null}

      <DetailModal
        visible={kcalOpen}
        onClose={() => setKcalOpen(false)}
        kicker={`${MEAL_LABEL[plan.meal]} · ${plan.persons} người`}
        title="Năng lượng bữa ăn"
        testID="plan-kcal-modal">
        <KcalBar low={plan.kcal_low} high={plan.kcal_high} target={plan.e_target_kcal} />
        {ordered.map((i) => (
          <DetailRow key={i.id} label={i.recipe_name_vi} value={i.kcal_per_person != null ? `${Math.round(i.kcal_per_person)} kcal` : '—'} />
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
              <T tone="muted" tabular>
                Khoảng {Math.round(dish.kcal_per_person)} kcal mỗi người.
              </T>
            ) : null}
            <Button
              label="Xem công thức"
              kind="secondary"
              onPress={() => {
                const d = dish;
                setDish(null);
                router.push({ pathname: '/mon/[id]', params: { id: d.recipe_id, plan: plan.id, item: d.id } });
              }}
            />
            {plan.status === 'proposed' || plan.status === 'accepted' ? (
              <>
                <Button label="Đổi món" testID="dish-swap" onPress={() => setMode('swap')} />
                <Button label="Thiếu gì?" kind="secondary" testID="dish-missing" onPress={() => setMode('missing')} />
              </>
            ) : null}
          </>
        ) : null}
        {dish && mode === 'swap' ? (
          <>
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
        {dish && mode === 'missing' ? <Missing plan={plan} item={dish} onChanged={(p) => refresh(p)} /> : null}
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
                        style={{ backgroundColor: c.herbSoft, borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: 2, maxWidth: '100%', flexShrink: 1 }}>
                        <T v="small" tone="herb" style={{ ...FONT.medium, flexShrink: 1 }}>
                          Thay bằng đồ sẵn có
                        </T>
                      </View>
                    ) : (
                      <View
                        testID={cand.origin === 'embedding' ? 'sub-origin-embedding' : 'sub-origin-lookup'}
                        style={{ backgroundColor: c.infoSoft, borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: 2, maxWidth: '100%', flexShrink: 1 }}>
                        <Row gap={space.xs} style={{ flexWrap: 'nowrap', maxWidth: '100%' }}>
                          <Icon name="compass" size={14} color={c.info} />
                          <T v="small" tone="info" style={{ ...FONT.medium, flexShrink: 1 }}>
                            Thay thế tương đương
                          </T>
                        </Row>
                      </View>
                    )}
                  </Row>
                  <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                    <View style={{ flexShrink: 1 }}>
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
