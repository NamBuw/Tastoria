import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useNavigation, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { AppState, Platform, Pressable, Text, View } from 'react-native';

import { api, call, type Schemas } from '@/api/client';
import { errorText } from '@/api/errors';
import { useSession } from '@/auth/session';
import { DetailModal, DetailRow, StatGrid } from '@/components/DetailModal';
import { Icon, SLOT_LABEL } from '@/components/domain';
import { MacroPieLedger } from '@/components/MacroPieLedger';
import { Button, Columns, Empty, ErrorBox, Loading, Rise, Row, Screen, T } from '@/components/ui';
import { hamiltonMacroShares } from '@/lib/caloriePlate';
import {
  addQuickMealLog,
  defaultMealSlot,
  isoWeekKey,
  localDateString,
  MEAL_SLOT_LABEL,
  mealLogOutToEntry,
  type QuickMealLogEntry,
  removeQuickMealLog,
  useQuickMealLogs,
} from '@/lib/mealLog';
import { goTab } from '@/lib/nav';
import { MEAL_LABEL, qk, useProfile } from '@/lib/queries';
import { FONT, radius, SHADOW, space, TYPE, useScaled, useTheme } from '@/theme';

const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

/** Nhật ký ăn uống (UC22): theo dõi calo/ngày, món đã ghi, và lịch sử nấu ăn. */
export default function Journal() {
  return (
    <Screen testID="screen-journal">
      <JournalBody />
    </Screen>
  );
}

/** Week of meals, macros and cooked trays. `embedded` drops the page title for the Hồ sơ tab. */
export function JournalBody({ embedded = false }: { embedded?: boolean }) {
  const { c, scheme } = useTheme();
  const { status, user } = useSession();
  const qc = useQueryClient();
  const router = useRouter();
  const nav = useNavigation() as { addListener?: (ev: string, cb: () => void) => () => void };
  const k = useScaled();
  const tapHaptic = () => {
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
  };
  const [macroOpen, setMacroOpen] = useState(false);
  const [weekOpen, setWeekOpen] = useState(false);
  const [entryOpen, setEntryOpen] = useState<QuickMealLogEntry | null>(null);
  const [trayOpen, setTrayOpen] = useState<Schemas['CookedMeal'] | null>(null);
  const [offset, setOffset] = useState(0);
  const [nowTs, setNowTs] = useState(() => Date.now());
  const week = isoWeekKey(new Date(nowTs + offset * 7 * 86400000));

  useEffect(() => {
    const refreshNow = () => {
      setNowTs(Date.now());
    };
    const unsub = typeof nav?.addListener === 'function' ? nav.addListener('focus', refreshNow) : undefined;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refreshNow();
    });
    return () => {
      unsub?.();
      sub.remove();
    };
  }, [nav]);

  const q = useQuery({
    queryKey: qk.journal(week),
    queryFn: () => call(api.GET('/journal', { params: { query: { week } } })),
    enabled: status === 'signedIn',
  });
  const quickLogsQ = useQuickMealLogs(week);
  const profile = useProfile();

  const serverLogs = useMemo(() => (q.data?.meal_logs ?? []).map(mealLogOutToEntry), [q.data?.meal_logs]);
  const serverIncludedIds = useMemo(() => new Set(serverLogs.map((m) => m.id)), [serverLogs]);

  const quickEntries = useMemo(() => {
    const map = new Map<string, QuickMealLogEntry>();
    for (const e of [...(quickLogsQ.data ?? []), ...serverLogs]) {
      if (!map.has(e.id)) map.set(e.id, e);
    }
    return [...map.values()].sort((a, b) => (b.logged_at || '').localeCompare(a.logged_at || ''));
  }, [quickLogsQ.data, serverLogs]);

  // Only entries not already aggregated by GET /journal (e.g., pending offline creations) are added on top.
  const uncountedQuick = useMemo(
    () => quickEntries.filter((e) => !serverIncludedIds.has(e.id)),
    [quickEntries, serverIncludedIds],
  );

  const uncountedByDate = useMemo(() => {
    const map = new Map<string, QuickMealLogEntry[]>();
    for (const entry of uncountedQuick) {
      const prev = map.get(entry.date) ?? [];
      prev.push(entry);
      map.set(entry.date, prev);
    }
    return map;
  }, [uncountedQuick]);

  const allQuickByDate = useMemo(() => {
    const map = new Map<string, QuickMealLogEntry[]>();
    for (const entry of quickEntries) {
      const prev = map.get(entry.date) ?? [];
      prev.push(entry);
      map.set(entry.date, prev);
    }
    return map;
  }, [quickEntries]);

  const days = useMemo(() => q.data?.days ?? [], [q.data?.days]);
  const dayKcalTotals = useMemo(
    () =>
      days.map((d) => {
        const extraList = uncountedByDate.get(d.date) ?? [];
        const extraKcal = extraList.reduce((s, e) => s + e.kcal, 0);
        const totalAllLogsForDay = (allQuickByDate.get(d.date) ?? []).length;
        const quickCount = d.meal_logs_count != null ? Math.max(d.meal_logs_count, totalAllLogsForDay) : totalAllLogsForDay;
        const hasAny = d.kcal_per_person != null || extraList.length > 0;
        const total = hasAny ? (d.kcal_per_person ?? 0) + extraKcal : null;
        return { ...d, totalKcal: total, quickCount };
      }),
    [days, uncountedByDate, allQuickByDate],
  );

  const max = Math.max(1, ...dayKcalTotals.map((d) => Math.max(d.totalKcal ?? 0, d.e_target_kcal ?? 0)));
  const trays = days.reduce((s, d) => s + d.cooked_trays, 0);
  const urgent = days.reduce((s, d) => s + d.urgent_lots_used, 0);
  const macros = q.data?.macros;
  const history = q.data?.cooked_history ?? [];

  const uncountedMacroSums = useMemo(
    () =>
      uncountedQuick.reduce(
        (acc, e) => ({
          protein_g: acc.protein_g + e.protein_g,
          carbs_g: acc.carbs_g + e.carbs_g,
          fat_g: acc.fat_g + e.fat_g,
          fiber_g: acc.fiber_g + e.fiber_g,
        }),
        { protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 },
      ),
    [uncountedQuick],
  );

  const wkProteinG = (macros?.protein_g ?? 0) + uncountedMacroSums.protein_g;
  const wkCarbsG = (macros?.carbs_g ?? 0) + uncountedMacroSums.carbs_g;
  const wkFatG = (macros?.fat_g ?? 0) + uncountedMacroSums.fat_g;
  const wkFiberG = (macros?.fiber_g ?? 0) + uncountedMacroSums.fiber_g;
  const wkEnergySplit = hamiltonMacroShares(wkProteinG * 4, wkCarbsG * 4, wkFatG * 9);

  const hasWeeklyMacros = Boolean(macros || quickEntries.length > 0);
  const macroRows = hasWeeklyMacros
    ? [
        { key: 'protein', label: 'Đạm', grams: wkProteinG, pct: wkEnergySplit.protein_pct, color: c.macro.protein },
        { key: 'carb', label: 'Tinh bột', grams: wkCarbsG, pct: wkEnergySplit.carbs_pct, color: c.macro.carb },
        { key: 'fat', label: 'Chất béo', grams: wkFatG, pct: wkEnergySplit.fat_pct, color: c.macro.fat },
      ]
    : [];

  const sampleTarget = days.find((d) => d.e_target_kcal != null)?.e_target_kcal ?? profile.data?.kcal_target ?? null;

  const todayStr = localDateString(new Date(nowTs));
  const todayDay = dayKcalTotals.find((d) => d.date === todayStr);
  const todayUncounted = uncountedByDate.get(todayStr) ?? [];
  const todayUncountedKcal = todayUncounted.reduce((s, e) => s + e.kcal, 0);
  const todayTotalKcal = Math.round((todayDay?.totalKcal ?? todayUncountedKcal) || 0);
  const todayTarget = todayDay?.e_target_kcal ?? sampleTarget;
  const todayPct = todayTarget && todayTarget > 0 ? Math.min(100, Math.round((todayTotalKcal / todayTarget) * 100)) : 0;
  const todayDiff = todayTarget != null ? Math.round(todayTarget - todayTotalKcal) : null;
  const todayUncountedMacros = todayUncounted.reduce(
    (acc, e) => ({
      protein_g: Math.round((acc.protein_g + e.protein_g) * 10) / 10,
      carbs_g: Math.round((acc.carbs_g + e.carbs_g) * 10) / 10,
      fat_g: Math.round((acc.fat_g + e.fat_g) * 10) / 10,
      fiber_g: Math.round((acc.fiber_g + e.fiber_g) * 10) / 10,
    }),
    { protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 },
  );

  const todayHistory = history.filter((m) => m.date === todayStr);
  const todayCookedMacros = todayHistory.reduce(
    (acc, m) => ({
      protein_g: acc.protein_g + (m.macros?.protein_g ?? 0),
      carbs_g: acc.carbs_g + (m.macros?.carbs_g ?? 0),
      fat_g: acc.fat_g + (m.macros?.fat_g ?? 0),
      fiber_g: acc.fiber_g + (m.macros?.fiber_g ?? 0),
    }),
    { protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 },
  );
  const dayObj = todayDay as (typeof todayDay & { protein_g?: number | null; carbs_g?: number | null; fat_g?: number | null; fiber_g?: number | null }) | undefined;
  const cookedP = dayObj?.protein_g ?? todayCookedMacros.protein_g;
  const cookedC = dayObj?.carbs_g ?? todayCookedMacros.carbs_g;
  const cookedF = dayObj?.fat_g ?? todayCookedMacros.fat_g;
  const cookedFiber = dayObj?.fiber_g ?? todayCookedMacros.fiber_g;
  const hasTodayCookedMacros = cookedP + cookedC + cookedF + cookedFiber > 0;

  const todayCombinedMacros = {
    protein_g: Math.round((todayUncountedMacros.protein_g + cookedP) * 10) / 10,
    carbs_g: Math.round((todayUncountedMacros.carbs_g + cookedC) * 10) / 10,
    fat_g: Math.round((todayUncountedMacros.fat_g + cookedF) * 10) / 10,
    fiber_g: Math.round((todayUncountedMacros.fiber_g + cookedFiber) * 10) / 10,
  };
  const showTodayMacroLedger = (allQuickByDate.get(todayStr)?.length ?? 0) > 0 || hasTodayCookedMacros || todayTotalKcal === 0;

  const handleDeleteQuickLog = async (entryId: string) => {
    await removeQuickMealLog(entryId, user?.id);
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['quick-logs'] }),
      qc.invalidateQueries({ queryKey: ['journal'] }),
    ]);
  };

  const quickRelog = async (entry: QuickMealLogEntry) => {
    await addQuickMealLog(
      {
        meal_slot: defaultMealSlot(),
        title_vi: entry.title_vi,
        source_kind: entry.source_kind,
        portion_label: entry.portion_label,
        modifiers_vi: entry.modifiers_vi,
        kcal: entry.kcal,
        kcal_low: entry.kcal_low,
        kcal_high: entry.kcal_high,
        protein_g: entry.protein_g,
        carbs_g: entry.carbs_g,
        fat_g: entry.fat_g,
        fiber_g: entry.fiber_g,
        provenance_label_vi: entry.provenance_label_vi,
      },
      user?.id,
    );
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['quick-logs'] }),
      qc.invalidateQueries({ queryKey: ['journal'] }),
    ]);
  };

  const showContent = Boolean(q.data || quickEntries.length > 0);

  const leftCol = showContent ? (
    <View style={{ gap: k(space.lg) }}>
      {offset === 0 ? (
        <View
          testID="journal-today-summary"
          style={{
            borderRadius: k(22),
            padding: k(16),
            gap: k(12),
            backgroundColor: c.surfaceCard,
            borderWidth: 1,
            borderColor: c.hairline,
            boxShadow: scheme === 'light' ? SHADOW.card : 'none',
          }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: k(8) }}>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={{ ...FONT.semibold, fontSize: k(13), lineHeight: k(17), color: c.accent }}>Hôm nay</Text>
              <Text
                accessibilityRole="header"
                style={{ ...FONT.bold, fontSize: k(28), lineHeight: k(34), color: c.text, fontVariant: ['tabular-nums'] }}>
                {todayTotalKcal}
                <Text style={{ ...FONT.medium, fontSize: k(15), color: c.muted }}> kcal</Text>
              </Text>
            </View>
            <Pressable
              testID="journal-macro-detail"
              accessibilityRole="button"
              accessibilityLabel="Xem chi tiết tinh bột, đạm, béo hôm nay"
              onPress={() => {
                tapHaptic();
                setMacroOpen(true);
              }}
              hitSlop={6}
              style={({ pressed }) => ({
                flexShrink: 0,
                height: k(36),
                paddingHorizontal: k(12),
                borderRadius: 999,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: pressed ? c.accentSoft : c.surfaceAlt,
              })}>
              <Text style={{ ...FONT.semibold, fontSize: k(13), lineHeight: k(17), color: c.text }}>Chi tiết</Text>
            </Pressable>
          </View>
          {todayTarget != null ? (
            <View style={{ gap: k(6) }}>
              <View style={{ height: k(8), borderRadius: 999, backgroundColor: c.surfaceAlt, overflow: 'hidden' }}>
                <View
                  style={{
                    width: `${todayPct}%`,
                    height: '100%',
                    borderRadius: 999,
                    backgroundColor: todayDiff != null && todayDiff < 0 ? c.warn : c.herb,
                  }}
                />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: k(8), flexWrap: 'wrap' }}>
                <Text
                  style={{
                    ...FONT.medium,
                    fontSize: k(13),
                    lineHeight: k(18),
                    color: todayDiff != null && todayDiff >= 0 ? c.herb : c.warn,
                    fontVariant: ['tabular-nums'],
                    flexShrink: 1,
                  }}>
                  {todayDiff != null ? (todayDiff >= 0 ? `Còn lại ${todayDiff} kcal` : `Vượt ${Math.abs(todayDiff)} kcal`) : ''}
                  <Text style={{ color: c.muted }}> (mục tiêu {Math.round(todayTarget)})</Text>
                </Text>
                <View
                  style={{
                    paddingHorizontal: k(8),
                    paddingVertical: 2,
                    borderRadius: radius.pill,
                    backgroundColor: todayDiff != null && todayDiff < 0 ? c.warnSoft : c.herbSoft,
                    flexShrink: 0,
                  }}>
                  <Text
                    style={{
                      ...FONT.semibold,
                      fontSize: k(11),
                      lineHeight: k(14),
                      color: todayDiff != null && todayDiff < 0 ? c.warn : c.herb,
                      fontVariant: ['tabular-nums'],
                    }}>
                    {todayPct}% mục tiêu
                  </Text>
                </View>
              </View>
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: k(8) }}>
            {[
              ['Tinh bột', todayCombinedMacros.carbs_g, c.macroChart.carb],
              ['Đạm', todayCombinedMacros.protein_g, c.macroChart.protein],
              ['Chất béo', todayCombinedMacros.fat_g, c.macroChart.lipid],
            ].map(([label, g, color]) => (
              <View
                key={label as string}
                style={{
                  flex: 1,
                  minWidth: 0,
                  borderRadius: k(12),
                  paddingVertical: k(8),
                  paddingHorizontal: k(8),
                  backgroundColor: c.bg,
                  gap: 2,
                }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color as string, flexShrink: 0 }} />
                  <Text
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.15}
                    style={{ ...FONT.medium, fontSize: k(11), lineHeight: k(14), color: c.muted, flexShrink: 1 }}>
                    {label as string}
                  </Text>
                </View>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  maxFontSizeMultiplier={1.15}
                  style={{ ...FONT.bold, fontSize: k(14), lineHeight: k(18), color: c.text, fontVariant: ['tabular-nums'] }}>
                  {`${Math.round((g as number | null) ?? 0)}g`}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {trays === 0 && history.length === 0 && quickEntries.length === 0 ? (
        <Empty
          title="Tuần này bạn chưa ghi nhận bữa nào"
          body="Ghép mâm và nấu một bữa, hoặc quét nhanh món ăn ở mục Quét để nhật ký lưu lại calo và dưỡng chất."
          action={<Button label="Lên mâm hôm nay" onPress={() => goTab('/mam')} />}
        />
      ) : null}

      {dayKcalTotals.length > 0 ? (
        <Pressable
          testID="journal-week-chart"
          accessibilityRole="button"
          accessibilityLabel={`Calo tuần ${week}: ${trays} mâm đã nấu, ${quickEntries.length} món ghi nhanh. Xem chi tiết`}
          onPress={() => {
            tapHaptic();
            setWeekOpen(true);
          }}
          style={({ pressed }) => ({
            borderRadius: k(22),
            padding: k(16),
            gap: k(12),
            backgroundColor: c.surfaceCard,
            borderWidth: 1,
            borderColor: c.hairline,
            boxShadow: scheme === 'light' ? SHADOW.card : 'none',
            opacity: pressed ? 0.88 : 1,
          })}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ ...FONT.display, fontSize: k(18), lineHeight: k(24), color: c.text }}>Calo trong tuần</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ ...FONT.semibold, fontSize: k(13), lineHeight: k(17), color: c.accent }}>Chi tiết</Text>
              <Icon name="chevron-right" size={16} color={c.accent} />
            </View>
          </View>
          <View style={{ position: 'relative', height: k(118) }}>
            {sampleTarget != null ? (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: Math.min(k(78), Math.max(k(8), Math.round((sampleTarget / max) * k(80)))) + k(19),
                }}>
                <Text
                  style={{
                    alignSelf: 'flex-end',
                    marginBottom: 2,
                    ...FONT.medium,
                    fontSize: k(10),
                    lineHeight: k(13),
                    color: c.muted,
                    fontVariant: ['tabular-nums'],
                  }}>
                  Mục tiêu {Math.round(sampleTarget)}
                </Text>
                <View style={{ borderTopWidth: 1, borderStyle: 'dashed', borderColor: c.border }} />
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: k(8), height: '100%' }}>
              {dayKcalTotals.map((d) => {
                const date = new Date(`${d.date}T00:00:00`);
                const isToday = d.date === todayStr;
                const h = d.totalKcal != null ? Math.max(k(6), Math.round((d.totalKcal / max) * k(80))) : k(4);
                return (
                  <View key={d.date} style={{ flex: 1, alignItems: 'center', gap: k(4) }}>
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.78}
                      maxFontSizeMultiplier={1.1}
                      style={{
                        ...FONT.semibold,
                        fontSize: k(11),
                        lineHeight: k(14),
                        color: d.totalKcal == null ? c.muted : c.text,
                        fontVariant: ['tabular-nums'],
                      }}>
                      {d.totalKcal == null ? '' : Math.round(d.totalKcal)}
                    </Text>
                    <View
                      style={{
                        width: '70%',
                        height: h,
                        borderRadius: k(6),
                        backgroundColor: d.totalKcal == null ? c.surfaceAlt : isToday ? c.accent : c.accentSoft,
                      }}
                    />
                    <Text style={{ ...(isToday ? FONT.bold : FONT.medium), fontSize: k(12), lineHeight: k(15), color: isToday ? c.accent : c.muted }}>
                      {WD[date.getDay()]}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: c.bg,
              borderRadius: k(12),
              paddingVertical: k(8),
              paddingHorizontal: k(10),
              gap: k(8),
            }}>
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text style={{ ...FONT.bold, fontSize: k(14), lineHeight: k(18), color: c.text, fontVariant: ['tabular-nums'] }}>{trays}</Text>
              <Text style={{ ...FONT.regular, fontSize: k(12), lineHeight: k(15), color: c.muted }}>mâm nấu</Text>
            </View>
            <View style={{ width: 1, height: k(22), backgroundColor: c.hairline }} />
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text style={{ ...FONT.bold, fontSize: k(14), lineHeight: k(18), color: c.text, fontVariant: ['tabular-nums'] }}>{quickEntries.length}</Text>
              <Text style={{ ...FONT.regular, fontSize: k(12), lineHeight: k(15), color: c.muted }}>ghi nhanh</Text>
            </View>
            <View style={{ width: 1, height: k(22), backgroundColor: c.hairline }} />
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text style={{ ...FONT.bold, fontSize: k(14), lineHeight: k(18), color: c.herb, fontVariant: ['tabular-nums'] }}>{urgent}</Text>
              <Text style={{ ...FONT.regular, fontSize: k(12), lineHeight: k(15), color: c.muted }}>đồ cứu kịp</Text>
            </View>
          </View>
        </Pressable>
      ) : null}
    </View>
  ) : null;

  type Eaten =
    | { kind: 'quick'; key: string; date: string; at: string; entry: QuickMealLogEntry }
    | { kind: 'tray'; key: string; date: string; at: string; tray: (typeof history)[number] };
  const eaten: Eaten[] = [
    ...quickEntries.map((e) => ({ kind: 'quick' as const, key: e.id, date: e.date, at: e.logged_at || e.date, entry: e })),
    ...history.map((t) => ({ kind: 'tray' as const, key: t.cook_session_id, date: t.date, at: t.date, tray: t })),
  ].sort((x, y) => (y.date + y.at).localeCompare(x.date + x.at));
  const dayLabel = (iso: string) => {
    const d = new Date(`${iso}T00:00:00`);
    return iso === todayStr ? 'Hôm nay' : `${WD[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;
  };

  const rightCol = showContent ? (
    <View style={{ gap: k(12), paddingTop: k(4) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text accessibilityRole="header" style={{ ...FONT.display, fontSize: k(19), color: c.text }}>
          Đã ăn tuần này
        </Text>
        <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/quet', params: { tab: 'calorie' } })} hitSlop={8}>
          <Text style={{ ...FONT.semibold, fontSize: k(14), color: c.accent }}>Quét món</Text>
        </Pressable>
      </View>
      <View testID="journal-quick-logs" style={{ gap: k(8) }}>
        {eaten.length === 0 ? (
          <View
            style={{
              borderRadius: k(18),
              padding: k(16),
              backgroundColor: c.surfaceCard,
              borderWidth: 1,
              borderColor: c.hairline,
              boxShadow: scheme === 'light' ? SHADOW.card : 'none',
            }}>
            <Text style={{ ...FONT.regular, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.muted }}>
              Chưa có bữa nào được ghi tuần này.
            </Text>
          </View>
        ) : null}
        {eaten.map((it) => {
          const quick = it.kind === 'quick';
          const title = quick ? it.entry.title_vi : it.tray.dishes.map((d) => d.name_vi).join(', ');
          const sub = quick ? `Bữa ${MEAL_SLOT_LABEL[it.entry.meal_slot]}, ${dayLabel(it.date)}` : `Mâm ${MEAL_LABEL[it.tray.meal].toLowerCase()}, ${dayLabel(it.date)}`;
          const kcal = quick ? it.entry.kcal : it.tray.kcal_per_person;
          return (
            <Pressable
              key={it.key}
              testID={quick ? `quick-log-item-${it.entry.id}` : `tray-log-${it.tray.cook_session_id}`}
              accessibilityRole="button"
              accessibilityLabel={`${title}, ${sub}. Xem chi tiết`}
              onPress={() => (quick ? setEntryOpen(it.entry) : setTrayOpen(it.tray))}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: k(12),
                borderRadius: k(18),
                padding: k(12),
                backgroundColor: pressed ? c.surfaceAlt : c.surfaceCard,
                borderWidth: 1,
                borderColor: c.hairline,
                boxShadow: scheme === 'light' ? SHADOW.card : 'none',
              })}>
              <View style={{ width: k(40), height: k(40), borderRadius: 999, flexShrink: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: quick ? c.accentSoft : c.herbSoft }}>
                <Icon name={quick ? 'note' : 'pot'} size={20} color={quick ? c.accent : c.herb} />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text numberOfLines={1} style={{ ...FONT.semibold, fontSize: k(TYPE.body.fontSize), lineHeight: k(20), color: c.text }}>
                  {title}
                </Text>
                <Text numberOfLines={1} style={{ ...FONT.regular, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.muted }}>
                  {sub}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(6), flexShrink: 0 }}>
                {kcal != null ? (
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ ...FONT.bold, fontSize: k(15), lineHeight: k(18), color: c.text, fontVariant: ['tabular-nums'] }}>{Math.round(kcal)}</Text>
                    <Text style={{ ...FONT.regular, fontSize: k(11), lineHeight: k(13), color: c.muted }}>kcal</Text>
                  </View>
                ) : null}
                <Icon name="chevron-right" size={16} color={c.muted} />
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  ) : null;

  return (
    <>
      {embedded ? null : (
        <T v="huge" accessibilityRole="header">
          Nhật ký ăn uống
        </T>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: k(8) }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: c.surfaceCard,
            borderWidth: 1,
            borderColor: c.hairline,
            borderRadius: 999,
            paddingHorizontal: k(4),
            boxShadow: scheme === 'light' ? SHADOW.card : 'none',
          }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tuần trước"
            onPress={() => {
              tapHaptic();
              setOffset(offset - 1);
            }}
            hitSlop={6}
            style={({ pressed }) => ({ width: k(36), height: k(36), borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.surfaceAlt : 'transparent' })}>
            <Icon name="chevron-left" size={20} color={c.text} />
          </Pressable>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.15}
            style={{ ...FONT.semibold, fontSize: k(14), lineHeight: k(18), color: c.text, minWidth: k(84), textAlign: 'center' }}>
            {offset === 0 ? 'Tuần này' : offset === -1 ? 'Tuần trước' : `Tuần ${week.split('-W')[1]}`}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tuần sau"
            disabled={offset >= 0}
            onPress={() => {
              tapHaptic();
              setOffset(offset + 1);
            }}
            hitSlop={6}
            style={({ pressed }) => ({ width: k(36), height: k(36), borderRadius: 999, alignItems: 'center', justifyContent: 'center', opacity: offset >= 0 ? 0.3 : 1, backgroundColor: pressed && offset < 0 ? c.surfaceAlt : 'transparent' })}>
            <Icon name="chevron-right" size={20} color={c.text} />
          </Pressable>
        </View>
        <Button
          label="Ghi bữa"
          icon={<Icon name="plus" size={16} color={c.onAccent} />}
          testID="journal-quick-add"
          compact
          onPress={() => router.push({ pathname: '/quet', params: { tab: 'calorie' } })}
        />
      </View>

      {q.isLoading && !quickEntries.length ? <Loading /> : null}
      {q.error ? <ErrorBox message={errorText(q.error)} onRetry={() => q.refetch()} /> : null}

      <DetailModal visible={macroOpen} onClose={() => setMacroOpen(false)} kicker="Hôm nay" title={`${todayTotalKcal} kcal`} testID="journal-macro-modal">
        {showTodayMacroLedger ? (
          <MacroPieLedger
            title="Tinh bột, Đạm, Chất béo"
            proteinG={todayCombinedMacros.protein_g}
            carbsG={todayCombinedMacros.carbs_g}
            fatG={todayCombinedMacros.fat_g}
            fiberG={todayCombinedMacros.fiber_g}
            totalKcal={todayTotalKcal}
            massG={null}
            context="daily"
          />
        ) : (
          <View testID="journal-today-macro-note">
            <T v="small" tone="muted">
              Tinh bột, đạm, béo có cho các bữa ghi từ Quét món hoặc Nấu nhanh.
            </T>
          </View>
        )}
        {todayTarget == null ? (
          <T v="small" tone="muted">
            Đặt mục tiêu năng lượng trong Hồ sơ & cài đặt để xem phần còn lại mỗi ngày.
          </T>
        ) : null}
      </DetailModal>
      <DetailModal visible={weekOpen} onClose={() => setWeekOpen(false)} kicker={offset === 0 ? 'Tuần này' : `Tuần ${week.split('-W')[1]}`} title="Calo & dinh dưỡng" testID="journal-week-modal">
        <View>
          {dayKcalTotals.map((d) => (
            <DetailRow
              key={d.date}
              label={dayLabel(d.date)}
              value={d.totalKcal == null ? 'chưa ghi' : `${Math.round(d.totalKcal)} kcal (${d.cooked_trays + d.quickCount} bữa)`}
            />
          ))}
        </View>
        {macroRows.length ? (
          <View style={{ gap: k(10) }}>
            {macroRows.map((m) => (
              <View key={m.key} style={{ gap: 4 }} accessibilityLabel={`${m.label} ${Math.round(m.grams)} gam, ${m.pct}%`}>
                <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                  <T v="label">{m.label}</T>
                  <T v="label" tabular testID="macro-value">
                    {Math.round(m.grams)} g ({m.pct}%)
                  </T>
                </Row>
                <View style={{ height: 8, borderRadius: radius.sm, backgroundColor: c.surfaceAlt, overflow: 'hidden' }}>
                  <View style={{ width: `${Math.min(100, m.pct)}%`, height: 8, borderRadius: radius.sm, backgroundColor: m.color }} />
                </View>
              </View>
            ))}
            <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
              <T v="label">Chất xơ (tính riêng)</T>
              <T v="label" tabular testID="macro-fiber-value">
                {Math.round(wkFiberG)} g
              </T>
            </Row>
          </View>
        ) : null}
        <T v="small" tone="muted">
          {sampleTarget != null ? `Mục tiêu ${Math.round(sampleTarget)} kcal/ngày. ` : ''}
          {q.data?.kcal_range_status === 'calibrating' ? 'Số calo đang hiệu chỉnh, chỉ để tham khảo.' : 'Ngày chưa ghi không tính calo.'}
        </T>
      </DetailModal>

      <DetailModal
        visible={entryOpen !== null}
        onClose={() => setEntryOpen(null)}
        kicker={entryOpen ? `Bữa ${MEAL_SLOT_LABEL[entryOpen.meal_slot]}, ${dayLabel(entryOpen.date)}, ${entryOpen.portion_label}` : undefined}
        title={entryOpen?.title_vi ?? ''}
        testID="journal-entry-modal"
        actions={
          entryOpen ? (
            <>
              <Button
                label="Ăn lại hôm nay"
                icon={<Icon name="plus" size={16} color={c.onAccent} />}
                onPress={() => {
                  const e = entryOpen;
                  setEntryOpen(null);
                  void quickRelog(e);
                }}
              />
              <Button
                label="Xoá khỏi nhật ký"
                kind="ghost"
                testID={`quick-log-delete-${entryOpen.id}`}
                onPress={() => {
                  const id = entryOpen.id;
                  setEntryOpen(null);
                  void handleDeleteQuickLog(id);
                }}
              />
            </>
          ) : null
        }>
        {entryOpen ? (
          <>
            <StatGrid
              items={[
                { label: 'kcal', value: String(Math.round(entryOpen.kcal)), tone: c.accent },
                { label: 'đạm', value: `${Math.round(entryOpen.protein_g)} g`, tone: c.macroChart.protein },
                { label: 'tinh bột', value: `${Math.round(entryOpen.carbs_g)} g`, tone: c.macroChart.carb },
                { label: 'chất béo', value: `${Math.round(entryOpen.fat_g)} g`, tone: c.macroChart.lipid },
              ]}
            />
            {entryOpen.modifiers_vi.length ? <DetailRow label="Điều chỉnh" value={entryOpen.modifiers_vi.join(', ')} /> : null}
          </>
        ) : null}
      </DetailModal>

      <DetailModal
        visible={trayOpen !== null}
        onClose={() => setTrayOpen(null)}
        kicker={trayOpen ? `${MEAL_LABEL[trayOpen.meal]}, ${dayLabel(trayOpen.date)}, ${trayOpen.persons} người` : undefined}
        title={trayOpen ? `Mâm ${trayOpen.dishes.length} món` : ''}
        testID="journal-tray-modal">
        {trayOpen ? (
          <View>
            {trayOpen.dishes.map((dish) => (
              <Pressable
                key={dish.recipe_id}
                accessibilityRole="button"
                accessibilityLabel={`Xem công thức ${dish.name_vi}`}
                onPress={() => {
                  setTrayOpen(null);
                  router.push({ pathname: '/mon/[id]', params: { id: dish.recipe_id } });
                }}>
                <DetailRow label={`${SLOT_LABEL[dish.slot]}: ${dish.name_vi}`} value={dish.kcal_per_person != null ? `${Math.round(dish.kcal_per_person)} kcal ›` : 'Xem ›'} />
              </Pressable>
            ))}
            {trayOpen.kcal_per_person != null ? <DetailRow label="Cả mâm, mỗi người" value={`${Math.round(trayOpen.kcal_per_person)} kcal`} /> : null}
          </View>
        ) : null}
      </DetailModal>

      {showContent ? (
        <Rise delay={20} style={{ gap: k(space.lg) }}>
          <Columns split={[7, 5]} left={leftCol} right={rightCol} />
        </Rise>
      ) : null}
    </>
  );
}
