import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { api, call } from '@/api/client';
import { errorText } from '@/api/errors';
import { useSession } from '@/auth/session';
import { SVG_HIDDEN } from '@/components/a11y';
import { recipePhotoFor } from '@/components/Brand';
import { DetailModal, DetailRow } from '@/components/DetailModal';
import { Icon, SLOT_LABEL } from '@/components/domain';
import { MacroPieLedger } from '@/components/MacroPieLedger';
import { Button, Columns, ErrorBox, Loading, Notice, Row, Screen, Stepper, T } from '@/components/ui';
import { useCatalog } from '@/lib/catalog';
import { addQuickMealLog, defaultMealSlot, MEAL_SLOT_LABEL, type QuickMealLogEntry, removeQuickMealLog } from '@/lib/mealLog';
import { goTab } from '@/lib/nav';
import { enqueueEvents } from '@/lib/outbox';
import { recipeNeeds, recipeSubs, useRecipeTicks } from '@/lib/recipeNeeds';
import { qk, useHasConsent, useLots, useReference } from '@/lib/queries';
import { FONT, space, useLayout, useScaled, useTheme } from '@/theme';

/** Chi tiết món ăn: chỉnh số người ăn, thêm đồ thiếu vào đi chợ 1 chạm, và ghi bữa vào Nhật ký. */
export default function RecipeDetail() {
  const { id, plan, item, persons } = useLocalSearchParams<{ id: string; plan?: string; item?: string; persons?: string }>();
  const { c, scheme } = useTheme();
  const { isWide: isDesktop } = useLayout();
  const k = useScaled();
  const [nutritionOpen, setNutritionOpen] = useState(false);
  const { user } = useSession();
  const qc = useQueryClient();
  const nav = useNavigation();
  const personalization = useHasConsent('personalization');
  const catalog = useCatalog();
  const ref = useReference();
  const lots = useLots();
  const [offlineFallback, setOfflineFallback] = useState(false);
  // Opened from a dish card: start at the head-count chosen there.
  const [servingsCount, setServingsCount] = useState<number | null>(() => {
    const n = Number(persons);
    return Number.isInteger(n) && n >= 1 && n <= 10 ? n : null;
  });
  const [shopAddedIds, setShopAddedIds] = useState<Record<string, boolean>>({});
  const [batchShopDone, setBatchShopDone] = useState(false);
  const [loggedEntry, setLoggedEntry] = useState<QuickMealLogEntry | null>(null);
  const [logBusy, setLogBusy] = useState(false);
  // Ticks made on the dish card ("Bạn đang có gì?"): the page agrees with them.
  const [ticks] = useRecipeTicks(id);

  const q = useQuery({
    queryKey: qk.recipe(id),
    queryFn: async () => {
      try {
        const res = await call(api.GET('/recipes/{id}', { params: { path: { id } } }));
        setOfflineFallback(false);
        return res;
      } catch (e) {
        const cached = catalog.recipes.get(id);
        if (cached) {
          setOfflineFallback(true);
          return cached;
        }
        throw e;
      }
    },
  });

  const sentIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (q.data) nav.setOptions({ title: q.data.name_vi });
    if (q.data && personalization && sentIdRef.current !== id) {
      sentIdRef.current = id;
      void enqueueEvents([{ type: 'viewed', recipe_id: id, meal_plan_id: plan ?? null, meal_plan_item_id: item ?? null }]);
    }
  }, [q.data, personalization, id, plan, item, nav]);

  const pantryTotals = useMemo(() => {
    const m = new Map<string, number>();
    (lots.data?.items ?? []).forEach((l) => {
      if (l.available) m.set(l.ingredient_id, (m.get(l.ingredient_id) ?? 0) + l.balance_g_min);
    });
    return m;
  }, [lots.data]);

  const addShopItem = useMutation({
    mutationFn: ({ ingredient_id, qty_g }: { ingredient_id: string; qty_g: number }) =>
      call(api.POST('/shopping-items', { body: { ingredient_id, qty_g: Math.max(1, Math.round(qty_g)) } })),
    onSuccess: (_res, vars) => {
      setShopAddedIds((prev) => ({ ...prev, [vars.ingredient_id]: true }));
      qc.invalidateQueries({ queryKey: qk.shopping });
    },
  });

  const addAllMissing = useMutation({
    mutationFn: async (items: { ingredient_id: string; qty_g: number }[]) => {
      await Promise.all(
        items.map((x) =>
          call(api.POST('/shopping-items', { body: { ingredient_id: x.ingredient_id, qty_g: Math.max(1, Math.round(x.qty_g)) } })),
        ),
      );
      return items;
    },
    onSuccess: (items) => {
      const next: Record<string, boolean> = {};
      items.forEach((x) => {
        next[x.ingredient_id] = true;
      });
      setShopAddedIds((prev) => ({ ...prev, ...next }));
      setBatchShopDone(true);
      qc.invalidateQueries({ queryKey: qk.shopping });
    },
  });

  if (q.isLoading) return <Screen><Loading /></Screen>;
  if (q.error || !q.data) return <Screen><ErrorBox message={errorText(q.error)} onRetry={() => q.refetch()} /></Screen>;
  const r = q.data;
  const activeServings = servingsCount ?? r.servings;
  const scale = activeServings / Math.max(1, r.servings);

  const macroNum = (direct: number | null | undefined, code: string) =>
    direct ?? r.nutrition.find((n) => n.nutrient_code === code)?.per_serving ?? null;

  const proteinG = macroNum(r.protein_g, 'protein_g') ?? 0;
  const carbsG = macroNum(r.carbs_g, 'glucid_g') ?? 0;
  const fatG = macroNum(r.fat_g, 'lipid_g') ?? 0;
  const fiberG = macroNum(r.fiber_g, 'fiber_g') ?? 0;
  const sodiumMg = r.nutrition.find((n) => n.nutrient_code === 'sodium_mg')?.per_serving ?? null;
  const sugarG = r.nutrition.find((n) => n.nutrient_code === 'sugar_g')?.per_serving ?? null;
  const hasMacroData =
    r.protein_g != null ||
    r.carbs_g != null ||
    r.fat_g != null ||
    r.fiber_g != null ||
    r.nutrition.some((n) => ['protein_g', 'glucid_g', 'lipid_g', 'fiber_g'].includes(n.nutrient_code));
  const totalIngGrams = r.ingredients.filter((i) => !i.is_optional).reduce((acc, i) => acc + i.grams, 0);
  const servingMassG = totalIngGrams > 0 ? Math.round(totalIngGrams / Math.max(1, r.servings)) : null;

  const extraNutrients = r.nutrition.filter(
    (n) => !['energy_kcal', 'protein_g', 'glucid_g', 'lipid_g', 'fiber_g'].includes(n.nutrient_code),
  );

  // Any amount at home counts as having it (cook a smaller batch); only main ingredients block the dish.
  const needs = recipeNeeds(r.ingredients, scale, lots.data ? pantryTotals : null, ticks, recipeSubs(r.id));
  const missingToShop = [...needs.missingMain, ...needs.missingExtra]
    .map((x) => ({ ingredient_id: x.ingredient_id, qty_g: x.shortG }))
    .filter((x) => !shopAddedIds[x.ingredient_id]);

  const logDishNow = async () => {
    if (logBusy) return;
    setLogBusy(true);
    try {
      const slot = defaultMealSlot();
      const entry = await addQuickMealLog(
        {
          meal_slot: slot,
          title_vi: r.name_vi,
          source_kind: 'recipe',
          source_ref_id: r.id,
          portion_label: '1 khẩu phần',
          modifiers_vi: [],
          kcal: Math.round(r.kcal_per_serving ?? 280),
          kcal_low: Math.round((r.kcal_per_serving ?? 280) * 0.85),
          kcal_high: Math.round((r.kcal_per_serving ?? 280) * 1.15),
          protein_g: proteinG,
          carbs_g: carbsG,
          fat_g: fatG,
          fiber_g: fiberG,
          provenance_label_vi: 'Công thức cơm nhà Mỹ Vị',
        },
        user?.id,
      );
      setLoggedEntry(entry);
      await Promise.all([qc.invalidateQueries({ queryKey: ['quick-logs'] }), qc.invalidateQueries({ queryKey: ['journal'] })]);
    } finally {
      setLogBusy(false);
    }
  };

  const validSources = r.sources
    .map((s) => {
      if (!/^https?:\/\//i.test(s.url)) return null;
      try {
        const parsed = new URL(s.url);
        if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.length > 0) {
          return { title: s.title, safeUrl: s.url, host: parsed.hostname.replace(/^www\./, '') };
        }
      } catch {
        return null;
      }
      return null;
    })
    .filter((s): s is { title: string; safeUrl: string; host: string } => s !== null);

  const nutritionStrip = (
    <View style={[styles.strip, { borderRadius: k(20), padding: k(14), backgroundColor: c.surfaceCard, borderColor: c.hairline }]}>
      {[
        { label: 'kcal', value: r.kcal_per_serving != null ? String(Math.round(r.kcal_per_serving)) : '—', tone: c.accent },
        { label: 'đạm', value: `${Math.round(proteinG)}g`, tone: c.macroChart.protein },
        { label: 'béo', value: `${Math.round(fatG)}g`, tone: c.macroChart.lipid },
        { label: 'tinh bột', value: `${Math.round(carbsG)}g`, tone: c.macroChart.carb },
      ].map((m) => (
        <View key={m.label} style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: 1 }}>
          <Text style={{ ...FONT.bold, fontSize: k(19), lineHeight: k(24), color: m.tone }}>{m.value}</Text>
          <Text style={{ ...FONT.medium, fontSize: k(11), color: c.muted }}>{m.label}</Text>
        </View>
      ))}
      {hasMacroData ? (
        <Pressable
          testID="recipe-nutrition-detail"
          accessibilityRole="button"
          accessibilityLabel="Xem chi tiết dinh dưỡng"
          onPress={() => setNutritionOpen(true)}
          hitSlop={6}
          style={({ pressed }) => [styles.detailBtn, { height: k(36), paddingHorizontal: k(12), backgroundColor: pressed ? c.accentSoft : c.surfaceAlt }]}>
          <Text style={{ ...FONT.semibold, fontSize: k(13), color: c.text }}>Chi tiết</Text>
        </Pressable>
      ) : null}
    </View>
  );

  const ingredientsBlock = (
    <View style={{ gap: k(space.md) }}>
      {r.make_ahead ? (
        <View style={{ borderRadius: k(16), backgroundColor: c.warnSoft, padding: k(14) }}>
          <Text style={{ ...FONT.semibold, fontSize: k(14), color: c.warn }}>
            Chuẩn bị trước: {r.make_ahead.item_name_vi} ({r.make_ahead.whole_dish ? 'cả món' : `bước 1–${r.make_ahead.through_step_no}`})
          </Text>
        </View>
      ) : null}
      <Text accessibilityRole="header" style={[styles.h, { fontSize: k(24), color: c.text }]}>
        Nguyên liệu
      </Text>
      <View style={[styles.servings, { borderRadius: k(18), paddingLeft: k(16), paddingRight: k(6), paddingVertical: k(6), backgroundColor: c.surfaceCard, borderColor: c.hairline }]}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ ...FONT.medium, fontSize: k(12), color: c.muted }}>Khẩu phần</Text>
          <Text style={{ ...FONT.semibold, fontSize: k(16), color: c.text }}>cho {activeServings} người</Text>
        </View>
        <Stepper
          label="Số người ăn"
          hideLabel
          value={activeServings}
          onChange={(next) => {
            setServingsCount(next);
            setBatchShopDone(false);
          }}
          min={1}
          max={8}
          testID="recipe-servings"
        />
      </View>
      <View style={{ borderRadius: k(22), backgroundColor: c.surfaceCard, borderWidth: 1, borderColor: c.hairline, paddingHorizontal: k(16), paddingVertical: k(6) }}>
        {needs.rows.map((i, idx) => {
          const known = lots.data != null || ticks[i.ingredient_id] !== undefined;
          const lacking = known && !i.has && !i.is_staple && !i.is_optional;
          const addedShop = Boolean(shopAddedIds[i.ingredient_id]);
          const dot = i.is_staple ? c.border : i.has ? c.herb : i.need === 'main' ? c.warn : c.beige;
          return (
            <View
              key={i.ingredient_id}
              style={{ flexDirection: 'row', alignItems: 'center', gap: k(10), paddingVertical: k(11), borderTopWidth: idx ? 1 : 0, borderTopColor: c.hairline }}>
              {known ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} /> : null}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ ...FONT.medium, fontSize: k(16), color: c.text }}>
                  {i.name_vi}
                  {i.is_optional ? <Text style={{ color: c.muted }}> · tuỳ chọn</Text> : null}
                </Text>
                {i.substitute ? (
                  <Text style={{ ...FONT.medium, fontSize: k(12), color: c.info }}>Dùng {i.substitute} trong tủ thay</Text>
                ) : null}
                {i.low ? <Text style={{ ...FONT.regular, fontSize: k(12), color: c.muted }}>Tủ còn ít · nấu ít hơn cũng được</Text> : null}
                {lacking && i.need === 'extra' ? <Text style={{ ...FONT.regular, fontSize: k(12), color: c.muted }}>Thiếu vẫn nấu được</Text> : null}
              </View>
              {lacking ? (
                addedShop ? (
                  <Text style={{ ...FONT.semibold, fontSize: k(12), color: c.herb }}>Đã thêm</Text>
                ) : (
                  <Pressable
                    testID={`recipe-shop-${i.ingredient_id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Thêm ${i.shortG} g ${i.name_vi} vào danh sách Đi chợ`}
                    onPress={() => addShopItem.mutate({ ingredient_id: i.ingredient_id, qty_g: i.shortG })}
                    hitSlop={6}
                    style={({ pressed }) => [styles.cartBtn, { height: k(28), paddingHorizontal: k(8), backgroundColor: pressed ? c.warn : c.warnSoft }]}>
                    <Icon name="cart" size={14} color={c.warn} />
                    <Text style={{ ...FONT.semibold, fontSize: k(12), color: c.warn }}>Đi chợ</Text>
                  </Pressable>
                )
              ) : null}
              <Text style={{ ...FONT.semibold, fontSize: k(15), color: c.text, minWidth: k(52), textAlign: 'right' }}>
                {i.is_staple ? 'vừa đủ' : `${i.scaledGrams} g`}
              </Text>
            </View>
          );
        })}
      </View>
      {lots.data ? (
        <View style={{ flexDirection: 'row', gap: k(12), flexWrap: 'wrap' }}>
          {[
            [c.herb, 'đang có'],
            [c.warn, 'thiếu món chính'],
            [c.beige, 'thiếu, vẫn nấu được'],
            [c.border, 'gia vị sẵn'],
          ].map(([color, label]) => (
            <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
              <Text style={{ ...FONT.regular, fontSize: k(12), color: c.muted }}>{label}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {Object.keys(shopAddedIds).length || batchShopDone ? (
        <Pressable
          testID="recipe-shop-added"
          accessibilityRole="button"
          accessibilityLabel="Đã thêm vào danh sách Đi chợ. Xem danh sách"
          onPress={() => router.push('/di-cho')}
          style={({ pressed }) => [styles.added, { borderRadius: k(14), padding: k(12), backgroundColor: c.herbSoft, opacity: pressed ? 0.8 : 1 }]}>
          <Icon name="check" size={18} color={c.herb} />
          <Text style={{ flex: 1, ...FONT.semibold, fontSize: k(14), color: c.herb }}>
            Đã thêm {Object.keys(shopAddedIds).length} món vào Đi chợ
          </Text>
          <Text style={{ ...FONT.bold, fontSize: k(14), color: c.herb }}>Xem →</Text>
        </Pressable>
      ) : null}
      {missingToShop.length > 0 ? (
        <Button
          label={`+ ${missingToShop.length} đồ thiếu vào Đi chợ`}
          kind="secondary"
          compact
          testID="recipe-shop-all"
          loading={addAllMissing.isPending}
          onPress={() => addAllMissing.mutate(missingToShop)}
        />
      ) : null}
    </View>
  );

  const stepsBlock = (
    <View style={{ gap: k(space.md) }}>
      <Text accessibilityRole="header" style={[styles.h, { fontSize: k(24), color: c.text }]}>
        Cách làm
      </Text>
      <View style={{ gap: k(12) }}>
        {r.steps.map((st, idx) => {
          const active = st.kind === 'active';
          const last = idx === r.steps.length - 1;
          return (
            <View key={st.step_no} style={{ flexDirection: 'row', gap: k(14) }}>
              <View style={{ alignItems: 'center' }}>
                <View style={[styles.stepNo, { width: k(44), height: k(44), backgroundColor: active ? c.accent : c.herb }]}>
                  <Text style={{ ...FONT.bold, fontSize: k(19), color: active ? c.onAccent : c.onLime }}>{st.step_no}</Text>
                </View>
                {!last ? <View style={{ flex: 1, width: 2, marginTop: k(6), borderRadius: 1, backgroundColor: c.hairline }} /> : null}
              </View>
              <View style={{ flex: 1, minWidth: 0, paddingBottom: last ? 0 : k(8), gap: k(6) }}>
                <Text style={{ ...FONT.regular, fontSize: k(19), lineHeight: k(29), color: c.text }}>{st.text_vi}</Text>
                <View style={{ flexDirection: 'row', gap: k(6), flexWrap: 'wrap' }}>
                  <View style={[styles.tag, { backgroundColor: c.surfaceAlt }]}>
                    <Icon name="clock" size={12} color={c.muted} />
                    <Text style={{ ...FONT.semibold, fontSize: k(12), color: c.muted }}>{st.minutes}′</Text>
                  </View>
                  <View style={[styles.tag, { backgroundColor: active ? c.accentSoft : c.herbSoft }]}>
                    <Text style={{ ...FONT.semibold, fontSize: k(12), color: active ? c.accent : c.herb }}>{active ? 'Đứng bếp' : 'Chờ'}</Text>
                  </View>
                  {st.uses_burner ? (
                    <View style={[styles.tag, { backgroundColor: c.surfaceAlt }]}>
                      <Icon name="flame" size={12} color={c.muted} />
                      <Text style={{ ...FONT.semibold, fontSize: k(12), color: c.muted }}>Bếp</Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </View>
          );
        })}
      </View>
      {validSources.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: k(6), marginTop: k(4) }}>
          <Text style={{ ...FONT.regular, fontSize: k(12), color: c.muted }}>Nguồn:</Text>
          {validSources.map((src) => (
            <Pressable
              key={src.safeUrl}
              accessibilityRole="link"
              accessibilityLabel={`Mở nguồn tham khảo ${src.title}`}
              onPress={() => void Linking.openURL(src.safeUrl).catch(() => {})}
              hitSlop={6}>
              <Text style={{ ...FONT.semibold, fontSize: k(12), color: c.accent }}>{src.host} ↗</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );

  const methodName = ref.data?.cooking_methods?.find((m) => m.code === r.method_code)?.name_vi ?? r.method_code;
  const heroPhoto = recipePhotoFor(r.name_vi, r.slot);

  return (
    <Screen
      testID="screen-recipe"
      footer={
        loggedEntry ? (
          <Notice tone="ok" testID="recipe-logged-notice">
            <T v="label">
              Đã ghi {loggedEntry.title_vi} ({loggedEntry.kcal} kcal, bữa {MEAL_SLOT_LABEL[loggedEntry.meal_slot]}) vào Nhật ký.
            </T>
            <Row gap={space.xs}>
              <Button label="Xem Nhật ký" kind="secondary" compact onPress={() => goTab({ pathname: '/ho-so', params: { tab: 'nhat-ky' } })} />
              <Button
                label="Hoàn tác"
                kind="ghost"
                compact
                onPress={async () => {
                  await removeQuickMealLog(loggedEntry.id, user?.id);
                  setLoggedEntry(null);
                  await Promise.all([qc.invalidateQueries({ queryKey: ['quick-logs'] }), qc.invalidateQueries({ queryKey: ['journal'] })]);
                }}
              />
            </Row>
          </Notice>
        ) : (
          <Button
            label={`Tôi vừa nấu / ăn món này${r.kcal_per_serving ? ` (${Math.round(r.kcal_per_serving)} kcal)` : ''}`}
            testID="recipe-log-meal"
            loading={logBusy}
            onPress={() => void logDishNow()}
          />
        )
      }>
      {offlineFallback ? (
        <Notice tone="info">
          <T>Đang xem ngoại tuyến (chưa có mạng).</T>
        </Notice>
      ) : null}
      <View style={[styles.hero, { height: k(heroPhoto ? (isDesktop ? 280 : 236) : 150), borderRadius: k(26), backgroundColor: scheme === 'dark' ? c.surfaceAlt : c.espresso }]}>
        {heroPhoto ? (
          <Image source={heroPhoto} contentFit="cover" style={StyleSheet.absoluteFill} accessibilityLabel={`Ảnh món ${r.name_vi}`} />
        ) : null}
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" {...SVG_HIDDEN}>
          <Defs>
            <LinearGradient id="recipeShade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0.25" stopColor="#1C140F" stopOpacity="0" />
              <Stop offset="1" stopColor="#1C140F" stopOpacity="0.85" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#recipeShade)" />
        </Svg>
        <View style={{ position: 'absolute', left: k(20), right: k(20), bottom: k(18), gap: k(4) }}>
          <Text style={{ ...FONT.semibold, fontSize: k(13), color: 'rgba(255,255,255,0.85)' }}>
            Món {SLOT_LABEL[r.slot].toLowerCase()} · {methodName}
          </Text>
          <Text accessibilityRole="header" style={{ ...FONT.display, fontSize: k(30), lineHeight: k(36), color: '#FFFFFF' }}>
            {r.name_vi}
          </Text>
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: k(8), flexWrap: 'wrap' }}>
        <View style={[styles.meta, { backgroundColor: c.surfaceCard, borderColor: c.hairline }]}>
          <Icon name="clock" size={15} color={c.accent} />
          <Text style={{ ...FONT.semibold, fontSize: k(14), color: c.text }}>{r.total_minutes} phút</Text>
        </View>
        <View style={[styles.meta, { backgroundColor: c.surfaceCard, borderColor: c.hairline }]}>
          <Icon name="user" size={15} color={c.accent} />
          <Text style={{ ...FONT.semibold, fontSize: k(14), color: c.text }}>{activeServings} người</Text>
        </View>
        <View style={[styles.meta, { backgroundColor: c.surfaceCard, borderColor: c.hairline }]}>
          <Icon name="list" size={15} color={c.accent} />
          <Text style={{ ...FONT.semibold, fontSize: k(14), color: c.text }}>{r.steps.length} bước</Text>
        </View>
      </View>

      {nutritionStrip}

      <Columns split={[5, 7]} left={ingredientsBlock} right={stepsBlock} />

      <DetailModal
        visible={nutritionOpen}
        onClose={() => setNutritionOpen(false)}
        kicker="1 khẩu phần"
        title="Dinh dưỡng"
        testID="recipe-nutrition-modal">
        <MacroPieLedger
          title="Dinh dưỡng 1 khẩu phần"
          proteinG={proteinG}
          carbsG={carbsG}
          fatG={fatG}
          fiberG={fiberG}
          totalKcal={r.kcal_per_serving}
          massG={servingMassG}
          sodiumMg={sodiumMg}
          sugarG={sugarG}
          context="meal"
        />
        {extraNutrients.length ? (
          <View>
            {extraNutrients.map((n) => {
              const meta = ref.data?.nutrients?.find((x) => x.code === n.nutrient_code);
              return <DetailRow key={n.nutrient_code} label={meta?.name_vi ?? n.nutrient_code} value={`${Math.round(n.per_serving * 10) / 10} ${meta?.unit ?? ''}`} />;
            })}
          </View>
        ) : null}
        <T v="small" tone="muted">
          Tính từ bảng thành phần thực phẩm.
        </T>
      </DetailModal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { overflow: 'hidden', boxShadow: '0px 14px 30px rgba(59, 42, 32, 0.22)' },
  h: { ...FONT.display, letterSpacing: -0.3 },
  strip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1 },
  detailBtn: { borderRadius: 999, alignItems: 'center', justifyContent: 'center', marginLeft: 4 },
  cartBtn: { borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  added: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  servings: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1 },
  stepNo: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
});
