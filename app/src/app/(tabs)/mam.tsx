import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { type Href, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { api, ApiError, call, isCode, type Schemas } from '@/api/client';
import { errorText } from '@/api/errors';
import { useSession } from '@/auth/session';
import { recipePhotoFor } from '@/components/Brand';
import { DetailModal, DetailRow, StatGrid } from '@/components/DetailModal';
import { fmtBowls, FreshBadge, Icon, KcalBar, SLOT_LABEL } from '@/components/domain';
import { BroadsheetLedgerFrame, Button, Card, Chip, Columns, Empty, ErrorBox, Loading, Notice, Row, Screen, Section, Segmented, Sheet, Skeleton, Stepper, T, UnderlineTabs } from '@/components/ui';
import { useIdempotencyKey } from '@/lib/idempotency';
import { addQuickMealLog, defaultMealSlot } from '@/lib/mealLog';
import { currentMeal, MEAL_LABEL, qk, useLatestPlan, useLots, useReference, useSettings } from '@/lib/queries';
import { font, gridColumns, radius, space, useLayout, useScaled, useTheme } from '@/theme';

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

/** Nấu ăn (UC15–UC18): Nấu nhanh 1–2 món từ tủ lạnh hoặc ghép mâm cơm 3 món cân đối. */
export default function TrayScreen() {
  const router = useRouter();
  const [meal, setMeal] = useState<Meal>(currentMeal());
  const latest = useLatestPlan(meal);
  const [modePick, setModePick] = useState<'quick' | 'tray' | null>(null);
  const [composing, setComposing] = useState(false);
  const plan = latest.data;
  const cookMode: 'quick' | 'tray' = modePick ?? (plan ? 'tray' : 'quick');

  return (
    <Screen testID="screen-tray" scrollKey={`${cookMode}-${plan && !composing ? plan.id : meal}`}>
      <T v="huge" accessibilityRole="header">
        Nấu ăn
      </T>

      <UnderlineTabs
        label="Kiểu nấu ăn"
        options={[
          ['quick', 'Nấu nhanh 1–2 món', 'cook-mode-quick'],
          ['tray', 'Mâm cơm 3 món', 'cook-mode-tray'],
        ]}
        value={cookMode}
        onChange={setModePick}
      />

      {cookMode === 'quick' ? (
        <QuickCookPanel onOpenExplore={() => router.push('/kham-pha' as Href)} onSwitchTray={() => setModePick('tray')} />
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
}: {
  onOpenExplore: () => void;
  onSwitchTray: () => void;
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
  const [loggedIds, setLoggedIds] = useState<Record<string, boolean>>({});

  const recipesQ = useQuery({
    queryKey: ['quick-cook', slot, maxMin ?? 'any', onlyEnough],
    queryFn: () =>
      call(
        api.GET('/recipes', {
          params: {
            query: {
              slot: slot === 'all' ? undefined : slot,
              max_minutes: maxMin,
              pantry_match: onlyEnough || undefined,
              limit: 24,
            },
          },
        }),
      ),
  });

  const sortedRecipes = useMemo(() => {
    const raw = recipesQ.data?.items ?? [];
    return [...raw].sort((a, b) => (b.pantry_match_ratio ?? -1) - (a.pantry_match_ratio ?? -1));
  }, [recipesQ.data]);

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

  const [open, setOpen] = useState<RecipeSummary | null>(null);
  const k = useScaled();
  const gap = k(12);
  const cols = gridColumns(columnWidth, k(170), gap);
  const tileW = Math.floor((columnWidth - gap * (cols - 1)) / cols);
  const filters: { key: string; label: string; on: boolean; press: () => void }[] = [
    { key: 't15', label: '≤ 15 phút', on: maxMin === 15, press: () => setMaxMin(15) },
    { key: 't30', label: '≤ 30 phút', on: maxMin === 30, press: () => setMaxMin(30) },
    { key: 'tany', label: 'Mọi lúc', on: maxMin === undefined, press: () => setMaxMin(undefined) },
    { key: 'enough', label: 'Đủ đồ', on: onlyEnough, press: () => setOnlyEnough((v) => !v) },
    ...(['all', 'man', 'rau', 'canh'] as const).map((sl) => ({
      key: sl,
      label: sl === 'all' ? 'Tất cả' : SLOT_LABEL[sl],
      on: slot === sl,
      press: () => setSlot(sl),
    })),
  ];
  const openPct = open?.pantry_match_ratio != null ? Math.round(open.pantry_match_ratio * 100) : null;

  return (
    <View testID="quick-cook-panel" style={{ gap: k(space.lg) }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: k(8) }}>
        {filters.map((f, i) => (
          <View key={f.key} style={{ flexDirection: 'row', alignItems: 'center', gap: k(8) }}>
            {i === 4 ? <View style={{ width: 1, height: k(24), backgroundColor: c.hairline }} /> : null}
            <Chip label={f.label} selected={f.on} onPress={f.press} />
          </View>
        ))}
      </ScrollView>

      {recipesQ.isLoading ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
          {Array.from({ length: cols * 2 }, (_, i) => (
            <Skeleton key={i} width={tileW} height={Math.round(tileW * 1.25)} r={k(20)} />
          ))}
        </View>
      ) : null}
      {recipesQ.error ? <ErrorBox message={errorText(recipesQ.error)} onRetry={() => recipesQ.refetch()} /> : null}

      {recipesQ.data && sortedRecipes.length === 0 ? (
        <Empty
          title="Chưa có món khớp"
          body="Bỏ bớt bộ lọc hoặc tìm thêm trong kho công thức."
          action={
            <Row gap={space.sm}>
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
        {sortedRecipes.map((r) => {
          const ratio = r.pantry_match_ratio;
          const full = ratio != null && ratio >= 1;
          const photo = recipePhotoFor(r.name_vi, r.slot);
          return (
            <Pressable
              key={r.id}
              testID="quick-cook-card"
              accessibilityRole="button"
              accessibilityLabel={`${r.name_vi}, ${r.total_minutes} phút. Xem chi tiết`}
              onPress={() => setOpen(r)}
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
                {ratio != null ? (
                  <View style={[styles.badge, { top: k(8), left: k(8), backgroundColor: full ? c.herb : 'rgba(28,20,15,0.66)' }]}>
                    <Text style={{ fontFamily: font.bold, fontSize: k(11), color: '#FFFFFF' }}>{full ? 'Đủ đồ' : `${Math.round(ratio * 100)}% đồ`}</Text>
                  </View>
                ) : null}
              </View>
              <View style={{ padding: k(12), gap: k(4) }}>
                <Text numberOfLines={2} style={{ fontFamily: font.semibold, fontSize: k(15), lineHeight: k(20), color: c.text, minHeight: k(40) }}>
                  {r.name_vi}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(6) }}>
                  <Icon name="clock" size={14} color={c.muted} />
                  <Text style={{ fontFamily: font.medium, fontSize: k(12), color: c.muted }}>{r.total_minutes}′</Text>
                  {r.kcal_per_serving != null ? (
                    <Text style={{ fontFamily: font.semibold, fontSize: k(12), color: c.accent, marginLeft: 'auto' }}>{Math.round(r.kcal_per_serving)} kcal</Text>
                  ) : null}
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>

      <Row gap={space.sm} style={{ justifyContent: 'space-between' }}>
        <Button label="Mọi công thức →" kind="ghost" onPress={onOpenExplore} />
        <Button label="Ghép mâm 3 món →" kind="ghost" onPress={onSwitchTray} />
      </Row>

      <DetailModal
        visible={open !== null}
        onClose={() => setOpen(null)}
        photo={open ? recipePhotoFor(open.name_vi, open.slot) : null}
        kicker={open ? `Món ${SLOT_LABEL[open.slot].toLowerCase()} · ${open.total_minutes} phút` : undefined}
        title={open?.name_vi ?? ''}
        testID="recipe-detail"
        actions={
          open ? (
            <>
              <Button
                label="Xem cách nấu"
                onPress={() => {
                  const id = open.id;
                  setOpen(null);
                  router.push({ pathname: '/mon/[id]', params: { id } });
                }}
              />
              <Button
                label={loggedIds[open.id] ? 'Đã ghi Nhật ký' : 'Đã ăn · Ghi Nhật ký'}
                kind="secondary"
                disabled={Boolean(loggedIds[open.id])}
                onPress={() => void quickLogRecipe(open)}
              />
            </>
          ) : null
        }>
        {open ? (
          <>
            <StatGrid
              items={[
                { label: 'kcal / suất', value: open.kcal_per_serving != null ? String(Math.round(open.kcal_per_serving)) : '—', tone: c.accent },
                { label: 'đạm', value: `${Math.round(open.protein_g ?? 0)} g`, tone: c.macroChart.protein },
                { label: 'tinh bột', value: `${Math.round(open.carbs_g ?? 0)} g`, tone: c.macroChart.carb },
                { label: 'chất béo', value: `${Math.round(open.fat_g ?? 0)} g`, tone: c.macroChart.lipid },
              ]}
            />
            {openPct != null ? (
              <DetailRow label="Đồ trong tủ" value={openPct >= 100 ? 'Đủ cả' : `Có ${openPct}%`} />
            ) : null}
            <DetailRow label="Khẩu phần" value={`${open.servings} người`} />
          </>
        ) : null}
      </DetailModal>
    </View>
  );
}

const styles = StyleSheet.create({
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

  const kcalPanel = (
    <BroadsheetLedgerFrame title="Dự toán năng lượng bữa ăn" accentTone="border" innerStyle={{ padding: space.md, gap: space.sm }}>
      <KcalBar low={plan.kcal_low} high={plan.kcal_high} target={plan.e_target_kcal} />
      <T tabular>
        {plan.rice_bowls_per_person
          ? `Gợi ý ${fmtBowls(plan.rice_bowls_per_person)} bát cơm mỗi người.`
          : 'Chưa có mục tiêu năng lượng nên chưa gợi ý số bát cơm.'}
      </T>
    </BroadsheetLedgerFrame>
  );

  const actionGroup = (
    <>
      {overTime ? (
        <Notice tone="warn">
          <T tabular>
            Cần khoảng {Math.round(overTime.makespan)} phút, trễ hơn {overTime.over} phút so với giờ bạn chọn. Vẫn nấu?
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
        onPress={() => cook.mutate(false)}
        loading={cook.isPending}
      />
      <Button label="Đổi mâm khác" kind="secondary" onPress={onNew} testID="new-plan" />
    </>
  );

  const slotColumn = (
    <View style={{ gap: space.lg }}>
      <Card variant="ledger" style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
        <Row
          style={{
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingHorizontal: space.lg,
            paddingVertical: space.md,
            backgroundColor: c.surfaceAlt,
            borderBottomWidth: 1,
            borderBottomColor: c.hairline,
          }}>
          <T v="label" style={{ color: c.herb, fontFamily: font.semibold }}>Mâm cơm {ordered.length} món</T>
          <T v="small" tone="muted" tabular>
            {plan.rice_bowls_per_person ? `Cơm ${fmtBowls(plan.rice_bowls_per_person)} bát / người` : 'Cơm trắng ăn kèm'}
          </T>
        </Row>
        {ordered.map((i) => {
          const dishPhoto = recipePhotoFor(i.recipe_name_vi, i.slot);
          return (
            <View
              key={i.id}
              style={{
                gap: space.md,
                padding: space.lg,
                borderTopWidth: 1,
                borderTopColor: c.hairline,
              }}>
              <Pressable
                testID={`tray-dish-${i.slot}`}
                accessibilityRole="button"
                accessibilityLabel={`${SLOT_LABEL[i.slot]}: ${i.recipe_name_vi}`}
                onPress={() => {
                  setDish(i);
                  setMode('menu');
                }}
                style={({ pressed }) => ({ opacity: pressed ? 0.78 : 1 })}>
                <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }} gap={space.md}>
                  <Row gap={space.md} style={{ flex: 1, minWidth: 0, flexWrap: 'nowrap' }}>
                    {dishPhoto ? (
                      <Image
                        source={dishPhoto}
                        contentFit="cover"
                        style={{ width: 56, height: 56, borderRadius: radius.sm, backgroundColor: c.surfaceAlt }}
                        accessibilityLabel={i.recipe_name_vi}
                      />
                    ) : (
                      <View
                        style={{
                          width: 56,
                          height: 56,
                          borderRadius: radius.sm,
                          backgroundColor: c.accentSoft,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}>
                        <T v="label" tone="accent">
                          {SLOT_LABEL[i.slot]}
                        </T>
                      </View>
                    )}
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <T v="small" tone="herb" style={{ fontFamily: font.semibold }}>
                        Món {SLOT_LABEL[i.slot].toLowerCase()}
                      </T>
                      <T v="title" style={{ fontFamily: font.semibold }} numberOfLines={2}>
                        {i.recipe_name_vi}
                      </T>
                      {i.substitutions.length ? <T v="small" tone="muted">Đã thay nguyên liệu</T> : null}
                    </View>
                  </Row>
                  {i.kcal_per_person != null ? (
                    <View style={{ backgroundColor: c.surfaceAlt, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.sm }}>
                      <T v="small" tone="text" tabular>
                        {Math.round(i.kcal_per_person)} kcal
                      </T>
                    </View>
                  ) : null}
                </Row>
              </Pressable>
              <Row gap={space.xs}>
                <Button
                  label="Xem công thức"
                  kind="ghost"
                  compact
                  onPress={() => router.push({ pathname: '/mon/[id]', params: { id: i.recipe_id, plan: plan.id, item: i.id } })}
                  style={{ paddingHorizontal: space.sm }}
                />
                {plan.status === 'proposed' || plan.status === 'accepted' ? (
                  <>
                    <Button
                      label="Đổi món"
                      kind="secondary"
                      compact
                      onPress={() => {
                        setDish(i);
                        setMode('swap');
                      }}
                      style={{ paddingHorizontal: space.sm }}
                    />
                    <Button
                      label="Thiếu gì?"
                      kind="secondary"
                      compact
                      onPress={() => {
                        setDish(i);
                        setMode('missing');
                      }}
                      style={{ paddingHorizontal: space.sm }}
                    />
                  </>
                ) : null}
              </Row>
            </View>
          );
        })}
      </Card>

      <Row gap={space.sm}>
        {plan.reason_vi ? (
          <View
            testID="plan-reason"
            style={{ backgroundColor: c.okSoft, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.sm, maxWidth: '100%', flexShrink: 1 }}>
            <T v="small" tone="herb" style={{ flexShrink: 1 }}>{plan.reason_vi}</T>
          </View>
        ) : null}
        {plan.ranker_version_id != null ? (
          <View
            style={{
              backgroundColor: c.infoSoft,
              borderRadius: radius.md,
              paddingHorizontal: space.md,
              paddingVertical: space.sm,
              maxWidth: '100%',
              flexShrink: 1,
            }}>
            <Row gap={space.xs} style={{ flexWrap: 'nowrap', maxWidth: '100%' }}>
              <Icon name="sliders" size={16} color={c.info} />
              <T v="small" tone="info" style={{ fontWeight: '600', flexShrink: 1 }}>
                Hợp khẩu vị nhà bạn
              </T>
            </Row>
          </View>
        ) : null}
      </Row>

      <View style={{ borderTopWidth: 1, borderTopColor: c.hairline, paddingTop: space.md, gap: space.sm }}>
        <Stepper label="Số người ăn" value={persons} onChange={setPersons} min={1} max={6} testID="plan-persons" />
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
      </View>

      {pinnedNames.length ? <T tone="muted">Đang ưu tiên dùng: {pinnedNames.join(', ')}</T> : null}
      {swappedOut.length ? <T v="small" tone="muted">Đã bỏ qua: {swappedOut.map((i) => i.recipe_name_vi).join(', ')}</T> : null}

      <Section title="Giờ dọn mâm">
        <Segmented options={[[0, 'Nấu luôn'], [30, 'Sau 30 phút'], [60, 'Sau 1 giờ']]} value={serveIn} onChange={setServeIn} />
      </Section>
    </View>
  );

  return (
    <View style={{ gap: space.lg }} testID="plan-view">
      <View style={{ gap: 2 }}>
        <T v="h1" accessibilityRole="header">
          {MEAL_LABEL[plan.meal]} cho {plan.persons} người
        </T>
        <T tone="muted">
          {plan.status === 'accepted' ? 'Đã chọn mâm, sẵn sàng hướng dẫn từng bước.' : 'Chạm một món để xem công thức, đổi món hoặc xem đồ thiếu.'}
        </T>
      </View>

      <Columns
        split={[7, 5]}
        left={slotColumn}
        right={
          <>
            {kcalPanel}
            {actionGroup}
          </>
        }
      />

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
                        <T v="small" tone="herb" style={{ fontWeight: '600', flexShrink: 1 }}>
                          Thay bằng đồ sẵn có
                        </T>
                      </View>
                    ) : (
                      <View
                        testID={cand.origin === 'embedding' ? 'sub-origin-embedding' : 'sub-origin-lookup'}
                        style={{ backgroundColor: c.infoSoft, borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: 2, maxWidth: '100%', flexShrink: 1 }}>
                        <Row gap={space.xs} style={{ flexWrap: 'nowrap', maxWidth: '100%' }}>
                          <Icon name="compass" size={14} color={c.info} />
                          <T v="small" tone="info" style={{ fontWeight: '600', flexShrink: 1 }}>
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
