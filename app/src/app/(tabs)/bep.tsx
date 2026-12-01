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
import { FOOD_PHOTOS, recipePhotoFor } from '@/components/Brand';
import { DetailModal, DetailRow, StatGrid } from '@/components/DetailModal';
import { BADGE_LABEL, Icon, type IconName } from '@/components/domain';
import { QUICK_STAPLES } from '@/components/pantryForms';
import { Button, Chip, Columns, ErrorBox, Screen, Skeleton, T } from '@/components/ui';
import { useCatalog } from '@/lib/catalog';
import { isoWeekKey, localDateString, useQuickMealLogs } from '@/lib/mealLog';
import { getProgress } from '@/lib/onboarding';
import { formatFriendlyQty, type GroupedPantryItem, groupLotsByIngredient } from '@/lib/pantryDisplay';
import { currentMeal, MEAL_LABEL, qk, useLatestPlan, useLots, useProfile, useShoppingItems } from '@/lib/queries';
import { font, radius, useLayout, useScaled, useTheme } from '@/theme';

const SLOT_ORDER = { man: 0, rau: 1, canh: 2 } as const;

const STARTER_POOL = [...QUICK_STAPLES, 'Cải ngọt', 'Nấm rơm'] as const;

export default function Home() {
  const router = useRouter();
  const qc = useQueryClient();
  const nav = useNavigation() as { addListener?: (ev: string, cb: () => void) => () => void };
  const { c } = useTheme();
  const { isTinyPhone } = useLayout();
  const { user, status } = useSession();
  const catalog = useCatalog();
  const profile = useProfile();
  const lots = useLots();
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
  const shoppingQ = useShoppingItems();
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
  const active = plan.data ? plan.data.items.filter((i) => i.status === 'active') : [];
  const ordered = [...active].sort((a, b) => SLOT_ORDER[a.slot] - SLOT_ORDER[b.slot]);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const dateLine = `${['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'][today.getDay()]}, ${pad2(today.getDate())}/${pad2(today.getMonth() + 1)}`;

  // Compute live kcal eaten today cleanly (deduplicated against server journal)
  const todayStr = localDateString(today);
  const serverIds = new Set((journalQ.data?.meal_logs ?? []).map((m) => m.id));
  const todayDay = (journalQ.data?.days ?? []).find((d) => d.date === todayStr);
  const uncountedKcal = (quickLogsQ.data ?? [])
    .filter((e) => e.date === todayStr && !serverIds.has(e.id))
    .reduce((s, e) => s + e.kcal, 0);
  const todayTotalKcal = Math.round((todayDay?.kcal_per_person ?? 0) + uncountedKcal);
  const todayTarget = todayDay?.e_target_kcal ?? profile.data?.kcal_target ?? null;
  const todayPct = todayTarget && todayTarget > 0 ? Math.min(100, Math.round((todayTotalKcal / todayTarget) * 100)) : 0;

  const k = useScaled();

  const quickAddStarter = async (name: string) => {
    setStarterBusy(name);
    setStarterMsg(null);
    try {
      const res = await call(api.GET('/ingredients', { params: { query: { q: name, limit: 5 } } }));
      const ing = res.items.find((i) => i.name_vi.toLowerCase() === name.toLowerCase()) ?? res.items[0];
      if (!ing) return;
      const quantity = ing.units.length
        ? { count: 1, unit_code: ing.units[0].unit_code }
        : ing.countable
          ? { g_min: 200, g_max: 200 }
          : { qty_level: 'vua' as const };
      await call(api.POST('/pantry/lots', { body: { ingredient_id: ing.id, quantity } }));
      await qc.invalidateQueries({ queryKey: ['lots'] });
      setStarterMsg(`Đã thêm ${ing.name_vi} vào Tủ lạnh.`);
    } finally {
      setStarterBusy(null);
    }
  };

  const [kcalOpen, setKcalOpen] = useState(false);
  const [lotOpen, setLotOpen] = useState<GroupedPantryItem | null>(null);
  const goLog = () => router.push({ pathname: '/quet', params: { tab: 'calorie' } });
  const firstDish = ordered[0];
  const heroPhoto = (firstDish ? recipePhotoFor(firstDish.recipe_name_vi, firstDish.slot) : null) ?? FOOD_PHOTOS.table;
  const macros = [
    { label: 'Tinh bột', value: todayDay?.carbs_g, tone: c.macroChart.carb },
    { label: 'Đạm', value: todayDay?.protein_g, tone: c.macroChart.protein },
    { label: 'Béo', value: todayDay?.fat_g, tone: c.macroChart.lipid },
  ];

  const hero = (
    <Pressable
      testID="home-hero"
      accessibilityRole="button"
      accessibilityLabel={plan.data ? `Mở mâm cơm: ${ordered.map((i) => i.recipe_name_vi).join(', ')}` : 'Nấu nhanh 1–2 món'}
      onPress={() => router.push('/mam')}
      style={({ pressed }) => [styles.hero, { height: k(isTinyPhone ? 200 : 236), borderRadius: k(26), transform: [{ scale: pressed ? 0.985 : 1 }] }]}>
      <Image source={heroPhoto} contentFit="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" {...SVG_HIDDEN}>
        <Defs>
          <LinearGradient id="heroShade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#1C140F" stopOpacity="0.05" />
            <Stop offset="1" stopColor="#1C140F" stopOpacity="0.82" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#heroShade)" />
      </Svg>
      <View style={{ position: 'absolute', left: k(20), right: k(20), bottom: k(18), gap: k(6) }}>
        <Text style={[styles.heroKicker, { fontSize: k(13), lineHeight: k(18) }]}>{dateLine}</Text>
        <Text accessibilityRole="header" style={[styles.heroTitle, { fontSize: k(30), lineHeight: k(36) }]}>
          {MEAL_LABEL[meal]} hôm nay
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(8), flexWrap: 'wrap' }}>
          <View style={[styles.heroPill, { backgroundColor: c.accent, paddingHorizontal: k(14), height: k(34) }]}>
            <Text style={[styles.heroPillText, { fontSize: k(14) }]} testID="home-make-plan">
              {plan.data ? 'Mở mâm cơm' : 'Nấu nhanh'} →
            </Text>
          </View>
          {plan.data ? (
            <Text numberOfLines={1} style={[styles.heroMeta, { fontSize: k(13), flexShrink: 1 }]}>
              {ordered.map((i) => i.recipe_name_vi).join(' · ')}
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );

  const kcalStrip = (
    <View style={[styles.strip, { padding: k(14), borderRadius: k(22), backgroundColor: c.surfaceCard, borderColor: c.hairline }]}>
      <Pressable
        testID="home-today-kcal"
        accessibilityRole="button"
        accessibilityLabel={`Hôm nay đã ăn ${todayTotalKcal} kcal${todayTarget ? ` trên ${Math.round(todayTarget)}` : ''}. Xem chi tiết`}
        onPress={() => setKcalOpen(true)}
        style={({ pressed }) => [styles.stripMain, { gap: k(14), opacity: pressed ? 0.75 : 1 }]}>
        <KcalRing size={k(64)} pct={todayPct} kcal={todayTotalKcal} />
        <View style={{ flex: 1, minWidth: 0, gap: k(6) }}>
          <Text style={{ fontFamily: font.semibold, fontSize: k(15), color: c.text }}>
            Đã ăn hôm nay{todayTarget ? <Text style={{ color: c.muted, fontFamily: font.regular }}> / {Math.round(todayTarget)}</Text> : null}
          </Text>
          <View style={{ flexDirection: 'row', gap: k(12) }}>
            {macros.map((m) => (
              <View key={m.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: m.tone }} />
                <Text style={{ fontFamily: font.medium, fontSize: k(13), color: c.muted }}>{Math.round(m.value ?? 0)}g</Text>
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
        hitSlop={6}
        style={({ pressed }) => [styles.plus, { width: k(44), height: k(44), backgroundColor: pressed ? c.accentDisplay : c.accent }]}>
        <Icon name="plus" size={22} color={c.onAccent} />
      </Pressable>
    </View>
  );

  const shopCount = (shoppingQ.data?.items ?? []).filter((x) => x.status === 'open').length;
  const actions = (
    <View style={{ gap: k(10) }}>
    <View style={{ flexDirection: 'row', gap: k(10) }}>
      <QuickAction primary icon="camera" label="Chụp món" testID="home-scan-calorie" onPress={goLog} />
      <QuickAction icon="pot" label="Nấu nhanh" testID="home-quick-cook" onPress={() => router.push('/mam')} />
      <QuickAction icon="bag" label="Thêm đồ" testID="home-scan-haul" onPress={() => router.push({ pathname: '/quet', params: { mode: 'haul' } })} />
      <QuickAction icon="sliders" label="Kiểm kê" testID="home-scan-fridge" onPress={() => router.push({ pathname: '/quet', params: { mode: 'fridge' } })} />
    </View>
      {shopCount ? (
        <Pressable
          testID="home-shopping"
          accessibilityRole="button"
          accessibilityLabel={`Danh sách đi chợ: ${shopCount} món cần mua`}
          onPress={() => router.push('/di-cho')}
          style={({ pressed }) => [styles.shop, { borderRadius: k(16), padding: k(12), backgroundColor: c.surfaceCard, borderColor: c.hairline, opacity: pressed ? 0.8 : 1 }]}>
          <View style={[styles.actionDisc, { width: k(34), height: k(34), backgroundColor: c.warnSoft }]}>
            <Icon name="cart" size={18} color={c.warn} />
          </View>
          <Text style={{ flex: 1, fontFamily: font.semibold, fontSize: k(15), color: c.text }}>
            Đi chợ <Text style={{ color: c.muted, fontFamily: font.regular }}>· {shopCount} món cần mua</Text>
          </Text>
          <Icon name="chevron-right" size={18} color={c.muted} />
        </Pressable>
      ) : null}
    </View>
  );

  const soonSection = (
    <View style={{ gap: k(10) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(8) }}>
          <Text accessibilityRole="header" style={{ fontFamily: font.displaySemibold, fontSize: k(21), color: c.text }}>
            {groupedLots.length === 0 && lots.data ? 'Tủ đang trống' : 'Dùng trước'}
          </Text>
          {soon.length ? (
            <View style={[styles.count, { backgroundColor: c.accentSoft }]}>
              <Text style={{ fontFamily: font.bold, fontSize: k(12), color: c.accent }}>{soon.length}</Text>
            </View>
          ) : null}
        </View>
        <Pressable accessibilityRole="link" onPress={() => router.push('/kho')} hitSlop={8}>
          <Text style={{ fontFamily: font.semibold, fontSize: k(14), color: c.accent }}>Tủ lạnh →</Text>
        </Pressable>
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
        <View style={[styles.allFresh, { backgroundColor: c.herbSoft, borderRadius: k(18), padding: k(14) }]}>
          <Icon name="check" size={18} color={c.herb} />
          <Text style={{ fontFamily: font.semibold, fontSize: k(14), color: c.herb }}>Cả {groupedLots.length} món đều tươi</Text>
        </View>
      ) : null}
      {soon.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: k(10), paddingRight: k(4) }}>
          {soon.slice(0, 8).map((g) => (
            <Pressable
              key={g.ingredient_id}
              accessibilityRole="button"
              accessibilityLabel={`${g.ingredient_name_vi}, ${BADGE_LABEL[g.freshness_label]}. Xem chi tiết`}
              onPress={() => setLotOpen(g)}
              style={({ pressed }) => [
                styles.soonCard,
                { width: k(132), padding: k(12), borderRadius: k(18), backgroundColor: c.surfaceCard, borderColor: c.hairline, opacity: pressed ? 0.8 : 1 },
              ]}>
              <View style={[styles.freshDot, { width: k(30), height: k(30), backgroundColor: c.freshSoft[g.freshness_label] }]}>
                <View style={{ width: k(10), height: k(10), borderRadius: 99, backgroundColor: c.fresh[g.freshness_label] }} />
              </View>
              <Text numberOfLines={1} style={{ fontFamily: font.semibold, fontSize: k(15), color: c.text }}>
                {g.ingredient_name_vi}
              </Text>
              <Text numberOfLines={1} style={{ fontFamily: font.medium, fontSize: k(12), color: c.fresh[g.freshness_label] }}>
                {BADGE_LABEL[g.freshness_label]}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );

  return (
    <Screen testID="screen-home">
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
            {actions}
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
              label="+ Ghi bữa"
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
            { label: todayTarget ? `trên mục tiêu ${Math.round(todayTarget)}` : 'chưa đặt mục tiêu', value: todayTarget ? `${todayPct}%` : '—', tone: c.accent },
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
        title={lotOpen?.ingredient_name_vi ?? ''}
        testID="home-lot-detail"
        actions={
          <Button
            label="Mở Tủ lạnh"
            onPress={() => {
              setLotOpen(null);
              router.push('/kho');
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

/** Calories eaten today as a ring; full circle at the daily target. */
function KcalRing({ size, pct, kcal }: { size: number; pct: number; kcal: number }) {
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
          stroke={c.accent}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${(circ * pct) / 100} ${circ}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <Text style={{ fontFamily: font.displaySemibold, fontSize: Math.round(size * 0.27), color: c.text }}>{kcal}</Text>
      <Text style={{ fontFamily: font.medium, fontSize: Math.round(size * 0.15), lineHeight: Math.round(size * 0.18), color: c.muted }}>kcal</Text>
    </View>
  );
}

/** Square shortcut: an icon in a soft disc over a one-word label. */
function QuickAction({ icon, label, onPress, testID, primary }: { icon: IconName; label: string; onPress: () => void; testID: string; primary?: boolean }) {
  const { c } = useTheme();
  const k = useScaled();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        {
          paddingVertical: k(14),
          borderRadius: k(20),
          gap: k(8),
          backgroundColor: primary ? c.accent : c.surfaceCard,
          borderColor: primary ? c.accent : c.hairline,
          transform: [{ scale: pressed ? 0.95 : 1 }],
        },
      ]}>
      <View style={[styles.actionDisc, { width: k(42), height: k(42), backgroundColor: primary ? c.accentDisplay : c.accentSoft }]}>
        <Icon name={icon} size={22} color={primary ? c.onAccent : c.accent} />
      </View>
      <Text numberOfLines={1} style={{ fontFamily: font.semibold, fontSize: k(13), color: primary ? c.onAccent : c.text }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: { overflow: 'hidden', boxShadow: '0px 14px 30px rgba(59, 42, 32, 0.22)' },
  heroKicker: { fontFamily: font.semibold, color: 'rgba(255,255,255,0.82)', letterSpacing: 0.3 },
  heroTitle: { fontFamily: font.displaySemibold, color: '#FFFFFF', letterSpacing: -0.4 },
  heroPill: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  heroPillText: { fontFamily: font.bold, color: '#FFFFFF' },
  heroMeta: { fontFamily: font.medium, color: 'rgba(255,255,255,0.88)' },
  strip: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1 },
  stripMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' },
  plus: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  action: { flex: 1, minWidth: 0, alignItems: 'center', borderWidth: 1 },
  shop: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1 },
  actionDisc: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  count: { minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  allFresh: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  soonCard: { borderWidth: 1, gap: 6 },
  freshDot: { borderRadius: 999, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
});
