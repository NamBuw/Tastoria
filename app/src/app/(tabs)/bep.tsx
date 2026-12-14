import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useNavigation, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { api, call } from '@/api/client';
import { errorText } from '@/api/errors';
import { useSession } from '@/auth/session';
import { SVG_HIDDEN } from '@/components/a11y';
import { FOOD_PHOTOS } from '@/components/Brand';
import { DetailModal, DetailRow, StatGrid } from '@/components/DetailModal';
import { BADGE_LABEL, capitalizeVi, Icon, ingredientIcon, SLOT_LABEL } from '@/components/domain';
import { QUICK_STAPLES } from '@/components/pantryForms';
import { RecipePhoto } from '@/components/RecipePhoto';
import { Button, Chip, Columns, ErrorBox, Screen, Skeleton, T } from '@/components/ui';
import { useCatalog } from '@/lib/catalog';
import { isoWeekKey, localDateString, useQuickMealLogs } from '@/lib/mealLog';
import { PANTRY_HREF } from '@/lib/nav';
import { getProgress } from '@/lib/onboarding';
import { formatFriendlyQty, type GroupedPantryItem, groupLotsByIngredient } from '@/lib/pantryDisplay';
import { currentMeal, MEAL_LABEL, qk, useLatestPlan, useLots, useProfile, useShoppingItems } from '@/lib/queries';
import { FONT, radius, SHADOW, TYPE, useLayout, useScaled, useTheme } from '@/theme';

const SLOT_ORDER = { man: 0, rau: 1, canh: 2 } as const;

const STARTER_POOL = [...QUICK_STAPLES, 'Cải ngọt', 'Nấm rơm'] as const;

export default function Home() {
  const router = useRouter();
  const qc = useQueryClient();
  const nav = useNavigation() as { addListener?: (ev: string, cb: () => void) => () => void };
  const { c, scheme } = useTheme();
  const { isTinyPhone } = useLayout();
  const { user, status } = useSession();
  const catalog = useCatalog();
  const profile = useProfile();
  const lots = useLots();
  const shopping = useShoppingItems();
  const [nowTs, setNowTs] = useState(() => Date.now());
  const today = new Date(nowTs);
  const meal = currentMeal(today);
  const plan = useLatestPlan(meal);
  const week = isoWeekKey(today);
  const journalQ = useQuery({
    queryKey: qk.journal(week),
    queryFn: () => call(api.GET('/journal', { params: { query: { week } } })),
    enabled: status === 'signedIn',
  });
  const quickLogsQ = useQuickMealLogs(week);
  const [checked, setChecked] = useState(false);
  const [starterBusy, setStarterBusy] = useState<string | null>(null);
  const [starterMsg, setStarterMsg] = useState<string | null>(null);

  useEffect(() => {
    const bump = () => setNowTs(Date.now());
    const unsub = typeof nav?.addListener === 'function' ? nav.addListener('focus', bump) : undefined;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') bump();
    });
    return () => {
      unsub?.();
      sub.remove();
    };
  }, [nav]);

  useEffect(() => {
    if (!user || !profile.data || checked) return;
    const p = profile.data;
    const started = p.updated_at !== null || p.allergen_codes.length > 0 || p.favorite_recipe_ids.length > 0 || p.diet_code !== null;
    getProgress(user.id).then((pr) => {
      setChecked(true);
      if (!pr.done && !started) router.replace(pr.consent ? '/onboarding/ho-so' : '/onboarding');
    });
  }, [user, profile.data, checked, router]);

  const allLots = useMemo(() => lots.data?.items ?? [], [lots.data]);
  const groupedLots = useMemo(() => groupLotsByIngredient(allLots), [allLots]);
  const soon = useMemo(
    () => groupedLots.filter((g) => ['dung_ngay', 'dung_som', 'kiem_tra'].includes(g.freshness_label)),
    [groupedLots],
  );
  const shopCount = useMemo(
    () => (shopping.data?.items ?? []).filter((x) => x.status === 'open').length,
    [shopping.data],
  );
  const active = plan.data ? plan.data.items.filter((i) => i.status === 'active') : [];
  const ordered = [...active].sort((a, b) => SLOT_ORDER[a.slot] - SLOT_ORDER[b.slot]);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const dateLine = `${['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'][today.getDay()]}, ${pad2(today.getDate())}/${pad2(today.getMonth() + 1)}`;

  const todayStr = localDateString(today);
  const serverIds = new Set((journalQ.data?.meal_logs ?? []).map((m) => m.id));
  const todayDay = (journalQ.data?.days ?? []).find((d) => d.date === todayStr);
  const uncountedKcal = (quickLogsQ.data ?? [])
    .filter((e) => e.date === todayStr && !serverIds.has(e.id))
    .reduce((s, e) => s + e.kcal, 0);
  const todayTotalKcal = Math.round((todayDay?.kcal_per_person ?? 0) + uncountedKcal);
  const todayTarget = todayDay?.e_target_kcal ?? profile.data?.kcal_target ?? null;
  const todayPct = todayTarget && todayTarget > 0 ? Math.min(100, Math.round((todayTotalKcal / todayTarget) * 100)) : 0;
  const isOverTarget = Boolean(todayTarget && todayTotalKcal > todayTarget);

  const k = useScaled();

  const quickAddStarter = async (name: string) => {
    const ing = [...catalog.ingredients.values()].find((i) => i.name_vi.toLowerCase() === name.toLowerCase());
    if (!ing) {
      setStarterMsg('Chưa tìm thấy nguyên liệu trong danh mục. Mở Tủ lạnh để thêm.');
      return;
    }
    setStarterBusy(name);
    setStarterMsg(null);
    try {
      const quantity: { count: number; unit_code: string } | { g_min: number; g_max: number } =
        ing.countable && ing.units[0] ? { count: 4, unit_code: ing.units[0].unit_code } : { g_min: 300, g_max: 400 };
      await call(api.POST('/pantry/lots', { body: { ingredient_id: ing.id, quantity } }));
      await qc.invalidateQueries({ queryKey: ['lots'] });
      setStarterMsg(`Đã thêm ${name} vào tủ`);
    } catch (e) {
      setStarterMsg(errorText(e));
    } finally {
      setStarterBusy(null);
    }
  };

  const [kcalOpen, setKcalOpen] = useState(false);
  const [lotOpen, setLotOpen] = useState<GroupedPantryItem | null>(null);
  const goLog = () => router.push({ pathname: '/quet', params: { tab: 'calorie' } });
  const firstDish = ordered[0];
  const avgKcal =
    plan.data && plan.data.kcal_low != null && plan.data.kcal_high != null
      ? Math.round((plan.data.kcal_low + plan.data.kcal_high) / 2)
      : null;
  const macros = [
    { label: 'Tinh bột', value: todayDay?.carbs_g, tone: c.macroChart.carb },
    { label: 'Đạm', value: todayDay?.protein_g, tone: c.macroChart.protein },
    { label: 'Béo', value: todayDay?.fat_g, tone: c.macroChart.lipid },
  ];

  const slotTone = (slot: 'man' | 'rau' | 'canh') => {
    if (slot === 'man') return { bg: c.accentSoft, fg: c.accent };
    if (slot === 'rau') return { bg: c.herbSoft, fg: c.herb };
    return { bg: c.warnSoft, fg: c.warn };
  };

  const greetingHeader = (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: k(12) }}>
      <View style={{ flex: 1, minWidth: 0, gap: k(2) }}>
        <Text style={{ ...FONT.medium, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.muted }}>{dateLine}</Text>
        <T v="huge" accessibilityRole="header">
          {MEAL_LABEL[meal]} hôm nay
        </T>
      </View>
      <Pressable
        testID="home-shopping"
        accessibilityRole="button"
        accessibilityLabel={shopCount ? `Đi chợ: ${shopCount} món cần mua` : 'Đi chợ'}
        onPress={() => router.push('/di-cho')}
        hitSlop={4}
        style={({ pressed }) => ({
          minHeight: k(40),
          flexShrink: 0,
          paddingHorizontal: k(12),
          borderRadius: radius.pill,
          flexDirection: 'row',
          alignItems: 'center',
          gap: k(6),
          backgroundColor: pressed ? c.surfaceAlt : c.surfaceCard,
          borderWidth: 1,
          borderColor: c.hairline,
          boxShadow: scheme === 'light' ? '0px 2px 8px rgba(59, 42, 32, 0.05)' : 'none',
        })}>
        <Icon name="cart" size={17} color={shopCount ? c.accent : c.text} />
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={1.15}
          style={{ ...FONT.semibold, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.text }}>
          Đi chợ
        </Text>
        {shopCount > 0 ? (
          <View style={{ minWidth: k(20), height: k(20), borderRadius: 99, paddingHorizontal: k(5), backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.15}
              style={{ ...FONT.bold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(15), color: c.onAccent, fontVariant: ['tabular-nums'] }}>
              {shopCount > 99 ? '99+' : shopCount}
            </Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );

  const hero =
    plan.data && ordered.length > 0 ? (
      <View
        testID="home-hero"
        style={{
          borderRadius: k(20),
          borderWidth: 1,
          borderColor: c.hairline,
          backgroundColor: c.surfaceCard,
          overflow: 'hidden',
          boxShadow: scheme === 'light' ? SHADOW.hero : 'none',
        }}>
        <View style={{ height: k(isTinyPhone ? 128 : 144), overflow: 'hidden' }}>
          <RecipePhoto
            name={firstDish?.recipe_name_vi}
            slot={firstDish?.slot}
            fallbackOverride={FOOD_PHOTOS.table}
            style={StyleSheet.absoluteFill}
            accessibilityIgnoresInvertColors
          />
          <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" {...SVG_HIDDEN}>
            <Defs>
              <LinearGradient id="heroShade" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#1B120D" stopOpacity="0.06" />
                <Stop offset="0.40" stopColor="#1B120D" stopOpacity="0.10" />
                <Stop offset="0.72" stopColor="#1B120D" stopOpacity="0.62" />
                <Stop offset="0.88" stopColor="#1B120D" stopOpacity="0.86" />
                <Stop offset="1" stopColor="#1B120D" stopOpacity="0.94" />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100" height="100" fill="url(#heroShade)" />
          </Svg>
          <View style={{ flex: 1, justifyContent: 'space-between', padding: k(12) }}>
            <View style={{ alignSelf: 'flex-start', backgroundColor: 'rgba(27, 18, 13, 0.72)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', borderRadius: 999, paddingHorizontal: k(10), paddingVertical: k(4) }}>
              <Text style={{ ...FONT.semibold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: '#FFF8F0' }}>
                Mâm {ordered.length} món, {plan.data.persons} người
              </Text>
            </View>
            <Text
              numberOfLines={1}
              style={{
                ...FONT.semibold,
                fontSize: k(TYPE.small.fontSize),
                lineHeight: k(TYPE.small.lineHeight),
                color: '#FFFFFF',
                fontVariant: ['tabular-nums'],
                textShadowColor: 'rgba(0, 0, 0, 0.45)',
                textShadowOffset: { width: 0, height: 1 },
                textShadowRadius: 3,
              }}>
              {avgKcal ? `Khoảng ${avgKcal} kcal / người` : 'Gợi ý từ nguyên liệu sẵn có trong tủ'}
            </Text>
          </View>
        </View>
        <View style={{ padding: k(14), gap: k(10) }}>
          {ordered.map((item) => {
            const tone = slotTone(item.slot);
            return (
              <View key={item.id} style={{ flexDirection: 'row', alignItems: 'center', gap: k(10) }}>
                <View style={{ minWidth: k(48), height: k(24), paddingHorizontal: k(8), borderRadius: radius.pill, backgroundColor: tone.bg, alignItems: 'center', justifyContent: 'center' }}>
                  <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ ...FONT.semibold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: tone.fg }}>{SLOT_LABEL[item.slot]}</Text>
                </View>
                <Text numberOfLines={1} style={{ flex: 1, minWidth: 0, ...FONT.semibold, fontSize: k(TYPE.body.fontSize), lineHeight: k(21), color: c.text }}>
                  {item.recipe_name_vi}
                </Text>
                {item.kcal_per_person != null ? (
                  <Text maxFontSizeMultiplier={1.2} style={{ flexShrink: 0, ...FONT.medium, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.muted, fontVariant: ['tabular-nums'] }}>
                    {Math.round(item.kcal_per_person)} kcal
                  </Text>
                ) : null}
              </View>
            );
          })}
          <Pressable
            testID="home-make-plan"
            accessibilityRole="button"
            accessibilityLabel={`Mở mâm cơm: ${ordered.map((i) => i.recipe_name_vi).join(', ')}`}
            onPress={() => router.push('/mam')}
            style={({ pressed }) => ({
              marginTop: k(4),
              minHeight: k(48),
              borderRadius: k(14),
              paddingHorizontal: k(16),
              backgroundColor: pressed && scheme === 'light' ? c.accentDisplay : c.accent,
              opacity: pressed && scheme === 'dark' ? 0.88 : 1,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: k(8),
            })}>
            <Text style={{ ...FONT.semibold, fontSize: k(TYPE.body.fontSize), lineHeight: k(20), color: c.onAccent }}>Mở mâm cơm</Text>
            <Icon name="arrow-right" size={18} color={c.onAccent} />
          </Pressable>
        </View>
      </View>
    ) : (
      <Pressable
        testID="home-hero"
        accessibilityRole="button"
        accessibilityLabel={`Ghép mâm cơm ${MEAL_LABEL[meal].toLowerCase()}`}
        onPress={() => router.push('/mam')}
        style={({ pressed }) => [
          styles.heroEmpty,
          {
            height: k(isTinyPhone ? 184 : 200),
            borderRadius: k(20),
            borderWidth: 1,
            borderColor: c.hairline,
            opacity: pressed ? 0.92 : 1,
            boxShadow: scheme === 'light' ? SHADOW.hero : 'none',
          },
        ]}>
        <Image source={FOOD_PHOTOS.table} contentFit="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" {...SVG_HIDDEN}>
          <Defs>
            <LinearGradient id="heroEmptyShade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#1B120D" stopOpacity="0.16" />
              <Stop offset="0.55" stopColor="#1B120D" stopOpacity="0.52" />
              <Stop offset="1" stopColor="#1B120D" stopOpacity="0.88" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100" height="100" fill="url(#heroEmptyShade)" />
        </Svg>
        <View style={{ position: 'absolute', left: k(18), right: k(18), bottom: k(16), gap: k(8) }}>
          <Text style={{ ...FONT.medium, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: 'rgba(255, 248, 240, 0.88)' }}>
            Gợi ý từ nguyên liệu trong tủ
          </Text>
          <Text style={{ ...FONT.display, fontSize: k(22), lineHeight: k(28), color: '#FFFFFF', letterSpacing: -0.3 }}>
            Chưa ghép mâm cho {MEAL_LABEL[meal].toLowerCase()}
          </Text>
          <View
            style={{
              alignSelf: 'flex-start',
              minHeight: k(40),
              borderRadius: k(12),
              paddingHorizontal: k(16),
              backgroundColor: c.accent,
              flexDirection: 'row',
              alignItems: 'center',
              gap: k(6),
            }}>
            <Text style={{ ...FONT.semibold, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.onAccent }} testID="home-make-plan">
              Ghép mâm ngay
            </Text>
            <Icon name="arrow-right" size={16} color={c.onAccent} />
          </View>
        </View>
      </Pressable>
    );

  const kcalStrip = (
    <View
      style={[
        styles.strip,
        {
          padding: k(14),
          borderRadius: k(18),
          backgroundColor: c.surfaceCard,
          borderColor: c.hairline,
          boxShadow: scheme === 'light' ? SHADOW.card : 'none',
        },
      ]}>
      <Pressable
        testID="home-today-kcal"
        accessibilityRole="button"
        accessibilityLabel={`Hôm nay đã ăn ${todayTotalKcal} kcal${todayTarget ? ` trên ${Math.round(todayTarget)}` : ''}. Xem chi tiết`}
        onPress={() => setKcalOpen(true)}
        style={({ pressed }) => [styles.stripMain, { gap: k(14), opacity: pressed ? 0.78 : 1 }]}>
        <KcalRing size={k(62)} pct={todayPct} hasTarget={Boolean(todayTarget && todayTarget > 0)} over={isOverTarget} />
        <View style={{ flex: 1, minWidth: 0, gap: k(4) }}>
          <Text style={{ ...FONT.medium, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.muted }}>Năng lượng hôm nay</Text>
          <Text style={{ ...FONT.bold, fontSize: k(TYPE.title.fontSize), lineHeight: k(TYPE.title.lineHeight), color: c.text, fontVariant: ['tabular-nums'] }}>
            {todayTotalKcal.toLocaleString('vi-VN')}
            <Text style={{ color: c.muted, ...FONT.regular, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight) }}>
              {todayTarget ? ` / ${Math.round(todayTarget).toLocaleString('vi-VN')} kcal` : ' kcal'}
            </Text>
          </Text>
          <View style={{ flexDirection: 'row', gap: k(12), flexWrap: 'wrap', marginTop: k(2) }}>
            {macros.map((m) => (
              <View key={m.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: m.tone }} />
                <Text style={{ ...FONT.medium, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.muted, fontVariant: ['tabular-nums'] }}>
                  {m.label} {Math.round(m.value ?? 0)}g
                </Text>
              </View>
            ))}
          </View>
        </View>
      </Pressable>
      <Pressable
        testID="home-quick-log-btn"
        accessibilityRole="button"
        accessibilityLabel="Ghi bữa"
        onPress={goLog}
        hitSlop={4}
        style={({ pressed }) => [
          styles.plus,
          { width: k(44), height: k(44), borderWidth: 1, borderColor: c.hairline, backgroundColor: pressed ? c.surfaceAlt : c.accentSoft },
        ]}>
        <Icon name="plus" size={20} color={c.accent} />
      </Pressable>
    </View>
  );

  const urgent = soon.find((g) => g.freshness_label === 'dung_ngay') ?? soon[0];
  const urgentActionText = urgent
    ? `${capitalizeVi(urgent.ingredient_name_vi)} ${
        urgent.freshness_label === 'dung_ngay' ? 'cần dùng hôm nay' : urgent.freshness_label === 'dung_som' ? 'nên dùng sớm' : 'cần kiểm tra'
      }`
    : '';
  const alertCard = urgent ? (
    <Pressable
      testID="home-urgent"
      accessibilityRole="button"
      accessibilityLabel={`Xem ${urgent.ingredient_name_vi}`}
      onPress={() => setLotOpen(urgent)}
      style={({ pressed }) => [
        styles.alert,
        {
          borderRadius: k(18),
          padding: k(14),
          gap: k(12),
          borderColor: c.hairline,
          borderLeftWidth: 4,
          borderLeftColor: c.fresh[urgent.freshness_label],
          backgroundColor: pressed ? c.surfaceAlt : c.surfaceCard,
          boxShadow: scheme === 'light' ? SHADOW.card : 'none',
        },
      ]}>
      <View
        style={{
          width: k(38),
          height: k(38),
          borderRadius: 999,
          backgroundColor: c.freshSoft[urgent.freshness_label],
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Icon
          name={ingredientIcon(urgent.ingredient_name_vi, catalog.ingredients.get(urgent.ingredient_id)?.food_group_code)}
          size={19}
          color={c.fresh[urgent.freshness_label]}
        />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text numberOfLines={1} style={{ ...FONT.semibold, fontSize: k(TYPE.body.fontSize), lineHeight: k(21), color: c.text }}>
          {urgentActionText}
        </Text>
        <Text numberOfLines={1} style={{ ...FONT.regular, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.muted }}>
          {soon.length > 1 ? `Còn ${soon.length - 1} món khác cần lưu ý` : 'Chạm để xem lượng còn lại'}
        </Text>
      </View>
      <View style={[styles.alertBtn, { width: k(36), height: k(36), backgroundColor: c.freshSoft[urgent.freshness_label] }]}>
        <Icon name="arrow-right" size={17} color={c.fresh[urgent.freshness_label]} />
      </View>
    </Pressable>
  ) : null;

  const soonSection = (
    <View style={{ gap: k(10) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', rowGap: k(8), columnGap: k(8) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(8), flexShrink: 1, minWidth: 0 }}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
            accessibilityRole="header"
            style={{ ...FONT.display, fontSize: k(TYPE.h2.fontSize), lineHeight: k(TYPE.h2.lineHeight), color: c.text, flexShrink: 1 }}>
            {groupedLots.length === 0 && lots.data ? 'Tủ đang trống' : 'Ưu tiên dùng trước'}
          </Text>
          {soon.length ? (
            <View style={[styles.count, { minWidth: k(22), height: k(22), borderRadius: k(11), backgroundColor: c.accentSoft, flexShrink: 0 }]}>
              <Text style={{ ...FONT.bold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.accent, fontVariant: ['tabular-nums'] }}>{soon.length}</Text>
            </View>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(8), flexShrink: 0 }}>
          <Pressable
            testID="home-scan-fridge"
            accessibilityRole="button"
            accessibilityLabel="Quét tủ"
            onPress={() => router.push({ pathname: '/quet', params: { mode: 'fridge' } })}
            hitSlop={7}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: k(5),
              minHeight: k(34),
              paddingHorizontal: k(10),
              borderRadius: radius.pill,
              backgroundColor: pressed ? c.surfaceAlt : c.surfaceCard,
              borderWidth: 1,
              borderColor: c.hairline,
            })}>
            <Icon name="camera" size={15} color={c.text} />
            <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ ...FONT.semibold, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.text }}>
              Quét
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push(PANTRY_HREF)}
            hitSlop={7}
            style={({ pressed }) => ({
              minHeight: k(34),
              paddingHorizontal: k(4),
              flexDirection: 'row',
              alignItems: 'center',
              gap: 2,
              opacity: pressed ? 0.65 : 1,
            })}>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ ...FONT.semibold, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.accent }}>
              Tủ lạnh
            </Text>
            <Icon name="chevron-right" size={14} color={c.accent} />
          </Pressable>
        </View>
      </View>
      {lots.isLoading ? <Skeleton height={k(96)} r={radius.lg} /> : null}
      {lots.error ? <ErrorBox message={errorText(lots.error)} onRetry={() => lots.refetch()} /> : null}
      {lots.data && groupedLots.length === 0 ? (
        <View testID="home-starter-pantry" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: k(8) }}>
          {STARTER_POOL.map((name) => (
            <Chip key={name} label={starterBusy === name ? `${name}…` : `+ ${name}`} disabled={Boolean(starterBusy)} onPress={() => void quickAddStarter(name)} />
          ))}
          {starterMsg ? <T v="small" tone="herb">{starterMsg}</T> : null}
        </View>
      ) : null}
      {lots.data && groupedLots.length > 0 && soon.length === 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push(PANTRY_HREF)}
          style={({ pressed }) => [
            styles.allFresh,
            {
              backgroundColor: pressed ? c.surfaceAlt : c.surfaceCard,
              borderWidth: 1,
              borderColor: c.hairline,
              borderRadius: k(18),
              padding: k(14),
              boxShadow: scheme === 'light' ? SHADOW.card : 'none',
            },
          ]}>
          <View style={{ width: k(30), height: k(30), borderRadius: 99, backgroundColor: c.herbSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="check" size={16} color={c.herb} />
          </View>
          <Text style={{ flex: 1, ...FONT.medium, fontSize: k(TYPE.body.fontSize), lineHeight: k(21), color: c.text }}>
            Tủ có {groupedLots.length} nguyên liệu đều đang tươi
          </Text>
          <Icon name="chevron-right" size={18} color={c.muted} />
        </Pressable>
      ) : null}
      {soon.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: k(10), paddingRight: k(4) }}>
          {soon.slice(0, 8).map((g) => {
            const ing = catalog.ingredients.get(g.ingredient_id);
            return (
              <Pressable
                key={g.ingredient_id}
                accessibilityRole="button"
                accessibilityLabel={`${g.ingredient_name_vi}, ${BADGE_LABEL[g.freshness_label]}. Xem chi tiết`}
                onPress={() => setLotOpen(g)}
                style={({ pressed }) => [
                  styles.soonCard,
                  {
                    width: k(138),
                    padding: k(12),
                    borderRadius: k(18),
                    backgroundColor: c.surfaceCard,
                    borderColor: c.hairline,
                    boxShadow: scheme === 'light' ? SHADOW.card : 'none',
                    opacity: pressed ? 0.84 : 1,
                  },
                ]}>
                <View style={[styles.freshDot, { width: k(34), height: k(34), backgroundColor: c.freshSoft[g.freshness_label] }]}>
                  <Icon name={ingredientIcon(g.ingredient_name_vi, ing?.food_group_code)} size={18} color={c.fresh[g.freshness_label]} />
                </View>
                <Text numberOfLines={1} style={{ ...FONT.semibold, fontSize: k(TYPE.body.fontSize), lineHeight: k(20), color: c.text }}>
                  {capitalizeVi(g.ingredient_name_vi)}
                </Text>
                <Text numberOfLines={1} style={{ ...FONT.semibold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.fresh[g.freshness_label] }}>
                  {BADGE_LABEL[g.freshness_label]}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );

  return (
    <Screen testID="screen-home">
      {greetingHeader}
      <Columns
        split={[6, 5]}
        left={
          <>
            {hero}
            {kcalStrip}
          </>
        }
        right={
          <>
            {alertCard}
            {soonSection}
          </>
        }
      />

      <DetailModal
        visible={kcalOpen}
        onClose={() => setKcalOpen(false)}
        kicker={dateLine}
        title={`${todayTotalKcal} kcal`}
        testID="home-kcal-detail"
        actions={
          <>
            <Button
              label="Ghi bữa"
              icon={<Icon name="plus" size={16} color={c.onAccent} />}
              onPress={() => {
                setKcalOpen(false);
                goLog();
              }}
            />
            <Button
              label="Xem nhật ký"
              kind="secondary"
              testID="home-open-journal"
              onPress={() => {
                setKcalOpen(false);
                router.push({ pathname: '/ho-so', params: { tab: 'nhat-ky' } });
              }}
            />
          </>
        }>
        <StatGrid
          items={[
            { label: todayTarget ? `trên mục tiêu ${Math.round(todayTarget)}` : 'chưa đặt mục tiêu', value: todayTarget ? `${todayPct}%` : 'Chưa đặt', tone: c.accent },
            { label: 'tinh bột', value: `${Math.round(todayDay?.carbs_g ?? 0)} g`, tone: c.macroChart.carb },
            { label: 'đạm', value: `${Math.round(todayDay?.protein_g ?? 0)} g`, tone: c.macroChart.protein },
            { label: 'chất béo', value: `${Math.round(todayDay?.fat_g ?? 0)} g`, tone: c.macroChart.lipid },
          ]}
        />
      </DetailModal>

      <DetailModal
        visible={lotOpen !== null}
        onClose={() => setLotOpen(null)}
        kicker={lotOpen ? BADGE_LABEL[lotOpen.freshness_label] : undefined}
        title={lotOpen ? capitalizeVi(lotOpen.ingredient_name_vi) : ''}
        testID="home-lot-detail"
        actions={
          <Button
            label="Mở Tủ lạnh"
            onPress={() => {
              setLotOpen(null);
              router.push(PANTRY_HREF);
            }}
          />
        }>
        {lotOpen ? (
          <View>
            <DetailRow label="Còn lại" value={formatFriendlyQty(lotOpen.balance_g_min, lotOpen.balance_g_max, catalog.ingredients.get(lotOpen.ingredient_id))} />
            <DetailRow label={lotOpen.acquired_basis === 'first_seen' ? 'Thấy lần đầu' : 'Ngày mua'} value={new Date(lotOpen.acquired_at).toLocaleDateString('vi-VN')} />
            <DetailRow label="Số lần mua" value={String(lotOpen.lots.length)} />
          </View>
        ) : null}
      </DetailModal>
    </Screen>
  );
}

/** Daily calorie completion ring; shows target percentage (or flame icon when no target). */
function KcalRing({ size, pct, hasTarget, over }: { size: number; pct: number; hasTarget: boolean; over?: boolean }) {
  const { c } = useTheme();
  const stroke = Math.round(size * 0.11);
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill} {...SVG_HIDDEN}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.surfaceAlt} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={over ? c.warn : c.accent}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${(circ * pct) / 100} ${circ}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {hasTarget ? (
        <>
          <Text maxFontSizeMultiplier={1.15} style={{ ...FONT.bold, fontSize: Math.round(size * 0.24), lineHeight: Math.round(size * 0.28), color: over ? c.warn : c.text, fontVariant: ['tabular-nums'] }}>
            {pct}%
          </Text>
          <Text maxFontSizeMultiplier={1.15} style={{ ...FONT.medium, fontSize: Math.max(9, Math.round(size * 0.15)), lineHeight: Math.max(11, Math.round(size * 0.18)), color: c.muted }}>
            mục tiêu
          </Text>
        </>
      ) : (
        <Icon name="flame" size={20} color={c.accent} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  heroEmpty: { overflow: 'hidden' },
  strip: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1 },
  stripMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' },
  plus: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  alert: { flexDirection: 'row', alignItems: 'center', borderWidth: 1 },
  alertBtn: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  count: { minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  allFresh: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  soonCard: { borderWidth: 1, gap: 6 },
  freshDot: { borderRadius: 999, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
});
