import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { api, ApiError, call, isCode, type Schemas } from '@/api/client';
import { errorText } from '@/api/errors';
import { useSession } from '@/auth/session';
import { DetailModal, DetailRow } from '@/components/DetailModal';
import { Icon } from '@/components/domain';
import { MacroPieLedger } from '@/components/MacroPieLedger';
import {
  Button,
  Card,
  Checkbox,
  Columns,
  ErrorBox,
  Field,
  HairlineSegmented,
  Notice,
  PillTabs,
  ReceiptCheckRow,
  Rise,
  Row,
  Screen,
  T,
} from '@/components/ui';
import {
  applyPlateModifiers,
  formatModifierDelta,
  type MealCalorieEstimateView,
  mergeModifiers,
  needsDisambiguation,
  resolveProvenanceLabel,
  sanitizeProvenanceText,
} from '@/lib/caloriePlate';
import { useIdempotencyKey } from '@/lib/idempotency';
import { imagePart, prepareImage, type PreparedImage } from '@/lib/image';
import {
  addQuickMealLog,
  defaultMealSlot,
  MEAL_SLOT_LABEL,
  MEAL_SLOTS,
  type MealSlot,
  type QuickMealLogEntry,
  removeQuickMealLog,
  useQuickMealLogs,
} from '@/lib/mealLog';
import { goTab, PANTRY_HREF } from '@/lib/nav';
import { useHasConsent, useProfile } from '@/lib/queries';
import { FONT, radius, SHADOW, space, TYPE, useScaled, useTheme } from '@/theme';

type ScanSection = 'ingredients' | 'calorie' | 'barcode';
type Portion = Schemas['MealCalorieEstimateOut']['portion'];

const BARCODE_BAR_WIDTHS = [3, 1.5, 4, 2, 1.5, 3.5, 2, 1.5, 4, 2, 3, 1.5, 3.5, 2];

function ViewfinderCorners({ color = 'rgba(255, 248, 238, 0.52)', inset = 14, size = 20 }: { color?: string; inset?: number; size?: number }) {
  const corner = { position: 'absolute' as const, width: size, height: size, borderColor: color };
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[corner, { top: inset, left: inset, borderTopWidth: 2.5, borderLeftWidth: 2.5, borderTopLeftRadius: 8 }]} />
      <View style={[corner, { top: inset, right: inset, borderTopWidth: 2.5, borderRightWidth: 2.5, borderTopRightRadius: 8 }]} />
      <View style={[corner, { bottom: inset, left: inset, borderBottomWidth: 2.5, borderLeftWidth: 2.5, borderBottomLeftRadius: 8 }]} />
      <View style={[corner, { bottom: inset, right: inset, borderBottomWidth: 2.5, borderRightWidth: 2.5, borderBottomRightRadius: 8 }]} />
    </View>
  );
}

function BarcodeLines({ laserColor, barHeight = 34 }: { laserColor: string; barHeight?: number }) {
  return (
    <View
      pointerEvents="none"
      style={{
        paddingHorizontal: 18,
        paddingVertical: 10,
        borderRadius: 14,
        backgroundColor: 'rgba(255, 248, 238, 0.1)',
        borderWidth: 1,
        borderColor: 'rgba(255, 248, 238, 0.16)',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
        {BARCODE_BAR_WIDTHS.map((w, idx) => (
          <View
            key={idx}
            style={{
              width: w,
              height: barHeight,
              borderRadius: 1,
              backgroundColor: 'rgba(255, 248, 238, 0.9)',
            }}
          />
        ))}
      </View>
      <View
        style={{
          position: 'absolute',
          left: 10,
          right: 10,
          height: 2,
          borderRadius: 1,
          backgroundColor: laserColor,
        }}
      />
    </View>
  );
}

const PLATE_PORTIONS: readonly (readonly [Portion, string])[] = [
  ['nho', 'Nhỏ 0.75×'],
  ['vua', 'Vừa 1.0×'],
  ['lon', 'Lớn 1.35×'],
];

const QUICK_FOOD_QUERIES = ['Phở', 'Cơm tấm', 'Mì Hảo Hảo', 'Bún thịt nướng', 'Trà sữa'];

function gradeTone(grade?: 'A' | 'B' | 'C' | 'D' | string | null): {
  label: string;
  bgKey: 'herbSoft' | 'infoSoft' | 'warnSoft' | 'dangerSoft' | 'surfaceAlt';
  fgKey: 'herb' | 'info' | 'warn' | 'danger' | 'muted';
} {
  if (grade === 'A') return { label: 'Cân bằng tốt', bgKey: 'herbSoft', fgKey: 'herb' };
  if (grade === 'B') return { label: 'Khá cân đối', bgKey: 'infoSoft', fgKey: 'info' };
  if (grade === 'C') return { label: 'Năng lượng vừa', bgKey: 'warnSoft', fgKey: 'warn' };
  if (grade === 'D') return { label: 'Năng lượng cao', bgKey: 'dangerSoft', fgKey: 'danger' };
  return { label: 'Đang cập nhật', bgKey: 'surfaceAlt', fgKey: 'muted' };
}

const QUICK_BARCODES: readonly (readonly [string, string])[] = [
  ['8934563138165', 'Mì Hảo Hảo'],
  ['8936017360015', 'Mì Omachi'],
  ['089686170726', 'Indomie'],
  ['8934673100113', 'Sữa Vinamilk'],
];

function foldText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

function resolveBarcodeActiveNutrition(
  bcOut: Schemas['BarcodeNutritionOut'],
  bcUnit: 'serving' | '100g',
): {
  use100g: boolean;
  kcal: number;
  hasKcal: boolean;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  portion_label: string;
  mass_g: number | null;
} {
  const hasServing = bcOut.kcal_per_serving != null;
  const has100g = bcOut.kcal_per_100g != null;
  const use100g = (bcUnit === '100g' && has100g) || (!hasServing && has100g);
  const rawKcal = use100g ? bcOut.kcal_per_100g : bcOut.kcal_per_serving ?? bcOut.kcal_per_100g;
  const round1 = (v: number | null | undefined) => Math.round((v ?? 0) * 10) / 10;
  return {
    use100g,
    hasKcal: rawKcal != null,
    kcal: Math.round(rawKcal ?? 0),
    protein_g: round1(use100g ? bcOut.protein_g_per_100g : bcOut.protein_g_per_serving ?? bcOut.protein_g_per_100g),
    carbs_g: round1(use100g ? bcOut.carbs_g_per_100g : bcOut.carbs_g_per_serving ?? bcOut.carbs_g_per_100g),
    fat_g: round1(use100g ? bcOut.fat_g_per_100g : bcOut.fat_g_per_serving ?? bcOut.fat_g_per_100g),
    fiber_g: round1(use100g ? bcOut.fiber_g_per_100g : bcOut.fiber_g_per_serving ?? bcOut.fiber_g_per_100g),
    portion_label: use100g ? '100 g' : bcOut.serving_size ?? '1 phần',
    mass_g: use100g ? 100 : bcOut.serving_g ?? null,
  };
}

/** Quét (UC12 + UC22): Quét nguyên liệu tủ lạnh, Nhận diện & đo calo món ăn, và Quét mã vạch. */
export default function Scan() {
  const { c, scheme } = useTheme();
  const k = useScaled();
  const tapHaptic = () => {
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
  };
  const { user } = useSession();
  const qc = useQueryClient();
  const profile = useProfile();
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string; tab?: string }>();

  const paramTab: ScanSection =
    params.tab === 'calorie' ? 'calorie' : params.tab === 'barcode' ? 'barcode' : 'ingredients';
  const [tabPick, setTabPick] = useState<{ base: string | undefined; value: ScanSection } | null>(null);
  const section: ScanSection = tabPick && tabPick.base === params.tab ? tabPick.value : paramTab;
  const setSection = (value: ScanSection) => setTabPick({ base: params.tab, value });

  // ---- Tab 1: Thêm đồ mới / kiểm kê tủ lạnh ----
  const paramMode: Schemas['ScanMode'] = params.mode === 'fridge' ? 'fridge' : 'haul';
  const [modePick, setModePick] = useState<{ base: string | undefined; value: Schemas['ScanMode'] } | null>(null);
  const mode: Schemas['ScanMode'] = modePick && modePick.base === params.mode ? modePick.value : paramMode;
  const setMode = (value: Schemas['ScanMode']) => setModePick({ base: params.mode, value });
  const [images, setImages] = useState<PreparedImage[]>([]);
  const [contribute, setContribute] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tipsOpen, setTipsOpen] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [notOpen, setNotOpen] = useState(false);
  const photoConsent = useHasConsent('photo_contribution');
  const idem = useIdempotencyKey();

  // ---- Tab 2: Món ăn & Calo (ảnh + nhiều đĩa trên mâm + ghi nhanh 1 chạm) ----
  const [mealImg, setMealImg] = useState<PreparedImage | null>(null);
  const [portion, setPortion] = useState<Portion>('vua');
  const [dishQuery, setDishQuery] = useState('');
  const [selectedDishSlug, setSelectedDishSlug] = useState<string | null>(null);
  const [calBusy, setCalBusy] = useState(false);
  const [calErr, setCalErr] = useState<unknown>(null);
  const [calOut, setCalOut] = useState<MealCalorieEstimateView | null>(null);
  const [activeModIds, setActiveModIds] = useState<string[]>([]);
  const [selectedPlates, setSelectedPlates] = useState<number[]>([]);
  const [calSlot, setCalSlot] = useState<MealSlot>(() => defaultMealSlot());
  const [loggedCalEntry, setLoggedCalEntry] = useState<QuickMealLogEntry | null>(null);
  const [calLogBusy, setCalLogBusy] = useState(false);
  const [calLogErr, setCalLogErr] = useState<unknown>(null);
  const calLogBusyRef = useRef(false);
  const calLogIdem = useIdempotencyKey();
  const calReqSeq = useRef(0);
  const calAbortRef = useRef<AbortController | null>(null);
  const lastCalQueryRef = useRef<{ img: PreparedImage | null; dishName: string; dishSlug: string | null } | null>(null);
  const recentLogsQ = useQuickMealLogs();
  const recentQuickDishes = useMemo(() => {
    const out: QuickMealLogEntry[] = [];
    const seen = new Set<string>();
    for (const item of recentLogsQ.data ?? []) {
      const k = foldText(item.title_vi.trim());
      if (!k || seen.has(k)) continue;
      seen.add(k);
      out.push(item);
      if (out.length >= 6) break;
    }
    return out;
  }, [recentLogsQ.data]);

  useEffect(() => () => calAbortRef.current?.abort(), []);

  const dishesQuery = useQuery({
    queryKey: ['meal-calorie-dishes-ext'],
    queryFn: () => call(api.GET('/meal-calorie/dishes', { params: { query: { include_extended: true } } })),
    enabled: section === 'calorie',
    staleTime: 5 * 60 * 1000,
  });

  const matchingDishes = useMemo(() => {
    const all = dishesQuery.data?.dishes ?? [];
    const q = foldText(dishQuery.trim());
    if (!q) return [];
    return all.filter((d) => foldText(d.name_vi).includes(q) || foldText(d.slug).includes(q)).slice(0, 8);
  }, [dishesQuery.data, dishQuery]);

  // ---- Tab 3: Mã vạch sản phẩm đóng gói ----
  const [barcode, setBarcode] = useState('');
  const [bcBusy, setBcBusy] = useState(false);
  const [bcErr, setBcErr] = useState<unknown>(null);
  const [bcNote, setBcNote] = useState<string | null>(null);
  const [bcOut, setBcOut] = useState<Schemas['BarcodeNutritionOut'] | null>(null);
  const [bcUnit, setBcUnit] = useState<'serving' | '100g'>('serving');
  const [bcSlot, setBcSlot] = useState<MealSlot>(() => defaultMealSlot());
  const [loggedBcEntry, setLoggedBcEntry] = useState<QuickMealLogEntry | null>(null);
  const [bcLogBusy, setBcLogBusy] = useState(false);
  const [bcLogErr, setBcLogErr] = useState<unknown>(null);
  const bcLogBusyRef = useRef(false);
  const bcLogIdem = useIdempotencyKey();

  const add = async (camera: boolean) => {
    setErr(null);
    const opts: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 1,
      allowsMultipleSelection: !camera,
      selectionLimit: 2 - images.length,
    };
    if (camera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setErr(new Error('camera'));
        return;
      }
    }
    const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled) return;
    setBusy(true);
    try {
      const prepared = await Promise.all(res.assets.slice(0, 2 - images.length).map((a) => prepareImage(a.uri)));
      setImages((s) => [...s, ...prepared].slice(0, 2));
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    setBusy(true);
    setErr(null);
    const shouldContribute = contribute && photoConsent;
    try {
      const key = idem.keyFor({ mode, images: images.map((i) => i.uri), contribute: shouldContribute });
      const parts = await Promise.all(images.map((img, i) => imagePart(img, `anh-${i + 1}.jpg`)));
      const accepted = await call(
        api.POST('/scans', {
          params: { header: { 'Idempotency-Key': key } },
          body: { mode, images: [], contribute: shouldContribute } as unknown as Schemas['ScanCreate'],
          bodySerializer: () => {
            const fd = new FormData();
            fd.append('mode', mode);
            fd.append('contribute', String(shouldContribute));
            parts.forEach((p, i) => fd.append('images', p as Blob, `anh-${i + 1}.jpg`));
            return fd;
          },
        }),
      );
      idem.reset();
      router.replace({ pathname: '/quet/[id]', params: { id: accepted.id } });
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500 && !isCode(e, 'idempotency_in_progress')) {
        idem.reset();
      }
      if (isCode(e, 'not_found')) setNotOpen(true);
      else setErr(e);
    } finally {
      setBusy(false);
    }
  };

  const estimateMeal = async (opts?: {
    img?: PreparedImage | null;
    dishName?: string;
    dishSlug?: string | null;
    nextPortion?: Portion;
    preserveModifiers?: boolean;
  }) => {
    const imgToSend = opts && 'img' in opts ? opts.img : mealImg;
    const hasExplicitDishName = opts != null && 'dishName' in opts;
    const rawDishName = hasExplicitDishName ? opts.dishName : dishQuery;
    const nameToSend = rawDishName?.trim() || undefined;
    const hasExplicitSlug = opts != null && 'dishSlug' in opts;
    const slugToSend = (hasExplicitSlug ? opts.dishSlug : selectedDishSlug)?.trim() || undefined;
    const portToSend = opts?.nextPortion ?? portion;
    if (!imgToSend && !nameToSend && !slugToSend) return;

    calAbortRef.current?.abort();
    const ctrl = new AbortController();
    calAbortRef.current = ctrl;
    const seq = ++calReqSeq.current;
    lastCalQueryRef.current = {
      img: imgToSend ?? null,
      dishName: nameToSend ?? '',
      dishSlug: slugToSend ?? null,
    };

    setCalBusy(true);
    setCalErr(null);
    try {
      const part = imgToSend ? await imagePart(imgToSend, 'mon-an.jpg') : null;
      if (ctrl.signal.aborted || seq !== calReqSeq.current) return;
      const out = (await call(
        api.POST('/meal-calorie/estimate', {
          body: { portion: portToSend } as never,
          signal: ctrl.signal,
          bodySerializer: () => {
            const fd = new FormData();
            fd.append('portion', portToSend);
            if (part) fd.append('image', part as Blob, 'mon-an.jpg');
            if (slugToSend) fd.append('dish_slug', slugToSend);
            if (nameToSend) fd.append('dish_name', nameToSend);
            return fd;
          },
        }),
      )) as MealCalorieEstimateView;
      if (ctrl.signal.aborted || seq !== calReqSeq.current) return;
      setCalOut(out);
      setSelectedPlates((out.detected_plates ?? []).map((_, idx) => idx));
      if (!opts?.preserveModifiers) setActiveModIds([]);
      setLoggedCalEntry(null);
      setCalLogErr(null);
      calLogIdem.reset();
    } catch (e) {
      if (ctrl.signal.aborted || seq !== calReqSeq.current || (e instanceof Error && e.name === 'AbortError')) return;
      setCalErr(e);
    } finally {
      if (seq === calReqSeq.current) setCalBusy(false);
    }
  };

  const pickMealPhoto = async (camera: boolean) => {
    setCalErr(null);
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsMultipleSelection: false };
    if (camera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setCalErr(new Error('camera'));
        return;
      }
    }
    const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets[0]) return;
    setCalBusy(true);
    try {
      const prepared = await prepareImage(res.assets[0].uri);
      setDishQuery('');
      setSelectedDishSlug(null);
      setMealImg(prepared);
      await estimateMeal({ img: prepared, dishName: '', dishSlug: null });
    } catch (e) {
      setCalErr(e);
      setCalBusy(false);
    }
  };

  const lookupBarcode = async (codeArg?: string) => {
    const code = (codeArg ?? barcode).trim();
    if (!code) return;
    setBarcode(code);
    setBcBusy(true);
    setBcErr(null);
    setBcNote(null);
    try {
      const res = await call(api.GET('/meal-calorie/barcode/{barcode}', { params: { path: { barcode: code } } }));
      setBcOut(res);
      setBcUnit(res.kcal_per_serving != null ? 'serving' : '100g');
      setLoggedBcEntry(null);
    } catch (e) {
      setBcOut(null);
      setBcErr(e);
    } finally {
      setBcBusy(false);
    }
  };

  const scanBarcodePhoto = async (camera: boolean) => {
    setBcErr(null);
    setBcNote(null);
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsMultipleSelection: false };
    if (camera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setBcErr(new Error('camera'));
        return;
      }
    }
    const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets[0]) return;
    setBcBusy(true);
    try {
      const DetectorCtor = (
        globalThis as unknown as {
          BarcodeDetector?: new (o?: object) => { detect: (src: unknown) => Promise<{ rawValue?: string }[]> };
        }
      ).BarcodeDetector;
      if (DetectorCtor && typeof window !== 'undefined' && typeof document !== 'undefined') {
        try {
          const imgEl = new window.Image();
          imgEl.crossOrigin = 'anonymous';
          await new Promise<void>((resolve, reject) => {
            imgEl.onload = () => resolve();
            imgEl.onerror = () => reject(new Error('load'));
            imgEl.src = res.assets[0].uri;
          });
          const det = new DetectorCtor({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'] });
          const found = await det.detect(imgEl);
          const val = found.find((x) => x.rawValue && /^[0-9]{8,14}$/.test(x.rawValue))?.rawValue;
          if (val) {
            await lookupBarcode(val);
            return;
          }
        } catch {
          // Fall through to server-side decoder
        }
      }

      const prepared = await prepareImage(res.assets[0].uri);
      const part = await imagePart(prepared, 'ma-vach.jpg');
      const out = await call(
        api.POST('/meal-calorie/barcode-image', {
          body: { image: '' } as never,
          bodySerializer: () => {
            const fd = new FormData();
            fd.append('image', part as Blob, 'ma-vach.jpg');
            return fd;
          },
        }),
      );
      setBarcode(out.barcode);
      setBcOut(out);
      setBcUnit(out.kcal_per_serving != null ? 'serving' : '100g');
      setLoggedBcEntry(null);
    } catch (e) {
      setBcOut(null);
      setBcErr(e);
    } finally {
      setBcBusy(false);
    }
  };

  const plateModifiers = useMemo(() => mergeModifiers(calOut?.suggested_modifiers), [calOut?.suggested_modifiers]);
  const adjustedPlate = useMemo(
    () => (calOut ? applyPlateModifiers(calOut, activeModIds, plateModifiers) : null),
    [calOut, activeModIds, plateModifiers],
  );
  const detectedPlates = useMemo(() => calOut?.detected_plates ?? [], [calOut?.detected_plates]);
  const multiPlateActive = detectedPlates.length > 1;
  const effectivePlate = useMemo(() => {
    if (!calOut || !adjustedPlate) return null;
    if (!multiPlateActive) return adjustedPlate;
    const checked = detectedPlates
      .map((plate, idx) => ({ plate, idx }))
      .filter(({ idx }) => selectedPlates.includes(idx));
    const modKcal = adjustedPlate.estimated_kcal - Math.round(calOut.estimated_kcal);
    const fallbackPerPlate = Math.round(calOut.estimated_kcal / detectedPlates.length);
    const checkedRaw = checked.reduce((s, { plate }) => s + (plate.estimated_kcal_vua ?? fallbackPerPlate), 0);
    const baseMultiKcal = Math.max(0, Math.round(checkedRaw * calOut.portion_multiplier));
    const ratio = calOut.estimated_kcal > 0 ? baseMultiKcal / calOut.estimated_kcal : checked.length / detectedPlates.length;
    const estKcal = Math.max(0, baseMultiKcal + modKcal);
    const halfW = Math.max(0.12, calOut.half_width_rel ?? 0.15);
    const round1 = (x: number) => Math.max(0, Math.round(x * 10) / 10);
    const modP = adjustedPlate.protein_g - calOut.protein_g;
    const modC = adjustedPlate.carbs_g - calOut.carbs_g;
    const modF = adjustedPlate.fat_g - calOut.fat_g;
    const modFib = adjustedPlate.fiber_g - (calOut.fiber_g ?? 0);
    return {
      ...adjustedPlate,
      estimated_kcal: estKcal,
      kcal_low: Math.max(0, Math.round(estKcal * (1 - halfW))),
      kcal_high: Math.max(estKcal, Math.round(estKcal * (1 + halfW))),
      estimated_mass_g:
        adjustedPlate.estimated_mass_g != null ? Math.max(20, Math.round(adjustedPlate.estimated_mass_g * ratio)) : null,
      protein_g: round1(calOut.protein_g * ratio + modP),
      carbs_g: round1(calOut.carbs_g * ratio + modC),
      fat_g: round1(calOut.fat_g * ratio + modF),
      fiber_g: round1((calOut.fiber_g ?? 0) * ratio + modFib),
    };
  }, [calOut, adjustedPlate, multiPlateActive, detectedPlates, selectedPlates]);
  const disambig = useMemo(() => (calOut ? needsDisambiguation(calOut) : { required: false }), [calOut]);
  const provenanceLabel = calOut ? resolveProvenanceLabel(calOut) : '';
  const dailyTarget = profile.data?.kcal_target ?? null;

  const toggleModifier = (modId: string) => {
    setLoggedCalEntry(null);
    setActiveModIds((prev) => (prev.includes(modId) ? prev.filter((id) => id !== modId) : [...prev, modId]));
  };

  const togglePlateIdx = (idx: number) => {
    setLoggedCalEntry(null);
    setSelectedPlates((prev) => (prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]));
  };

  const logCalorieToJournal = async () => {
    if (!calOut || !effectivePlate || calLogBusyRef.current) return;
    calLogBusyRef.current = true;
    setCalLogBusy(true);
    setCalLogErr(null);
    try {
      const portionText = PLATE_PORTIONS.find(([k]) => k === portion)?.[1] ?? 'Vừa 1.0×';
      const checkedPlatesList = multiPlateActive
        ? detectedPlates.filter((_, idx) => selectedPlates.includes(idx))
        : [];
      const plateTitles = checkedPlatesList.map((p) => p.dish_name_vi || p.label).filter(Boolean);
      const titleVi =
        plateTitles.length > 1
          ? plateTitles.slice(0, 3).join(' + ')
          : plateTitles.length === 1
            ? plateTitles[0]
            : (calOut.dish_name_vi ?? 'Món ăn quét calo');
      const payload = {
        meal_slot: calSlot,
        title_vi: titleVi,
        source_kind: 'scan_calorie' as const,
        source_ref_id: calOut.kb_slug ?? calOut.recognized_dish_id ?? null,
        portion_label: portionText,
        portion_scale: calOut.portion_multiplier,
        modifiers_vi: effectivePlate.activeModifiers.map((m) => `${m.label_vi} (${formatModifierDelta(m.kcal_delta)})`),
        kcal: effectivePlate.estimated_kcal,
        kcal_low: effectivePlate.kcal_low,
        kcal_high: effectivePlate.kcal_high,
        protein_g: effectivePlate.protein_g,
        carbs_g: effectivePlate.carbs_g,
        fat_g: effectivePlate.fat_g,
        fiber_g: effectivePlate.fiber_g,
        provenance_label_vi: provenanceLabel,
        items: checkedPlatesList.map((p) => ({
          item_kind: 'dish' as const,
          label_vi: p.dish_name_vi || p.label,
          dish_slug: p.dish_id ?? null,
          kcal: p.estimated_kcal_vua != null ? Math.round(p.estimated_kcal_vua * calOut.portion_multiplier) : null,
        })),
      };
      const entry = await addQuickMealLog(payload, user?.id, calLogIdem.keyFor({ ...payload, nonce: loggedCalEntry ? Date.now() : 0 }));
      calLogIdem.reset();
      setLoggedCalEntry(entry);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['quick-logs'] }),
        qc.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    } catch (e) {
      setCalLogErr(e);
    } finally {
      calLogBusyRef.current = false;
      setCalLogBusy(false);
    }
  };

  const quickRelogDish = async (recent: QuickMealLogEntry) => {
    if (calLogBusyRef.current) return;
    calLogBusyRef.current = true;
    setCalLogBusy(true);
    setCalLogErr(null);
    try {
      const payload = {
        meal_slot: calSlot,
        title_vi: recent.title_vi,
        source_kind: recent.source_kind,
        portion_label: recent.portion_label,
        modifiers_vi: recent.modifiers_vi,
        kcal: recent.kcal,
        kcal_low: recent.kcal_low,
        kcal_high: recent.kcal_high,
        protein_g: recent.protein_g,
        carbs_g: recent.carbs_g,
        fat_g: recent.fat_g,
        fiber_g: recent.fiber_g,
        provenance_label_vi: recent.provenance_label_vi,
      };
      const entry = await addQuickMealLog(payload, user?.id);
      setLoggedCalEntry(entry);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['quick-logs'] }),
        qc.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    } catch (e) {
      setCalLogErr(e);
    } finally {
      calLogBusyRef.current = false;
      setCalLogBusy(false);
    }
  };

  const undoCalorieLog = async () => {
    if (!loggedCalEntry) return;
    await removeQuickMealLog(loggedCalEntry.id, user?.id);
    setLoggedCalEntry(null);
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['quick-logs'] }),
      qc.invalidateQueries({ queryKey: ['journal'] }),
    ]);
  };

  const logBarcodeToJournal = async () => {
    if (!bcOut || bcLogBusyRef.current) return;
    bcLogBusyRef.current = true;
    setBcLogBusy(true);
    setBcLogErr(null);
    try {
      const active = resolveBarcodeActiveNutrition(bcOut, bcUnit);
      const payload = {
        meal_slot: bcSlot,
        title_vi: bcOut.product_name,
        source_kind: 'barcode' as const,
        source_ref_id: bcOut.barcode,
        portion_label: active.portion_label,
        modifiers_vi: [],
        kcal: active.kcal,
        kcal_low: active.kcal,
        kcal_high: active.kcal,
        protein_g: active.protein_g,
        carbs_g: active.carbs_g,
        fat_g: active.fat_g,
        fiber_g: active.fiber_g,
        provenance_label_vi: bcOut.source ? sanitizeProvenanceText(bcOut.source) : 'Nhãn sản phẩm mã vạch',
      };
      const entry = await addQuickMealLog(payload, user?.id, bcLogIdem.keyFor(payload));
      bcLogIdem.reset();
      setLoggedBcEntry(entry);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['quick-logs'] }),
        qc.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    } catch (e) {
      setBcLogErr(e);
    } finally {
      bcLogBusyRef.current = false;
      setBcLogBusy(false);
    }
  };

  const undoBarcodeLog = async () => {
    if (!loggedBcEntry) return;
    await removeQuickMealLog(loggedBcEntry.id, user?.id);
    setLoggedBcEntry(null);
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['quick-logs'] }),
      qc.invalidateQueries({ queryKey: ['journal'] }),
    ]);
  };

  if (notOpen && section === 'ingredients') {
    return (
      <Screen testID="screen-scan-closed" variant="focused">
        <T v="h1" accessibilityRole="header">
          Quét nguyên liệu
        </T>
        <Notice tone="warn">
          <T v="title">Quét ảnh chưa mở</T>
          <T>Máy chủ này chưa chạy phần nhận diện ảnh. Bạn vẫn thêm được đồ vào tủ lạnh bằng tay; mâm cơm gợi ý vẫn hoạt động như bình thường.</T>
        </Notice>
        <Button label="Thêm đồ bằng tay trong Tủ lạnh" onPress={() => goTab(PANTRY_HREF)} />
        <Button label="Quay lại" kind="ghost" onPress={() => router.back()} />
      </Screen>
    );
  }

  const studioCardBg = scheme === 'light' ? '#2A1D17' : '#231914';

  const calorieInputCol = (
    <View style={{ gap: k(space.md) }}>
      {!calOut && !mealImg ? (
        <View
          style={{
            borderRadius: k(22),
            backgroundColor: studioCardBg,
            padding: k(16),
            gap: k(14),
            overflow: 'hidden',
            boxShadow: scheme === 'light' ? SHADOW.hero : 'none',
          }}>
          <ViewfinderCorners color="rgba(255, 248, 238, 0.48)" inset={k(12)} size={k(16)} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(12) }}>
            <View
              style={{
                width: k(44),
                height: k(44),
                borderRadius: 999,
                backgroundColor: 'rgba(255, 248, 238, 0.14)',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}>
              <Icon name="flame" size={22} color="#FF9E7D" />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={{ ...FONT.semibold, fontSize: k(17), lineHeight: k(22), color: '#FFF8EE' }}>
                Chụp đĩa hoặc mâm cơm
              </Text>
              <Text style={{ ...FONT.regular, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: 'rgba(255, 248, 238, 0.74)' }}>
                Nhận diện 1 món hoặc nhiều đĩa cùng lúc
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: k(10) }}>
            <Button
              label="Chụp ảnh món"
              icon={<Icon name="camera" color={calBusy ? c.muted : c.onAccent} />}
              onPress={() => pickMealPhoto(true)}
              loading={calBusy}
              testID="calorie-camera"
              style={{ flex: 1, paddingHorizontal: k(12) }}
            />
            <Button
              label="Chọn ảnh món"
              kind="secondary"
              onPress={() => pickMealPhoto(false)}
              disabled={calBusy}
              testID="calorie-library"
              style={{ flex: 1, paddingHorizontal: k(12) }}
            />
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: k(10) }}>
          <Button
            label="Chụp ảnh món"
            compact
            icon={<Icon name="camera" size={16} color={calBusy ? c.muted : c.onAccent} />}
            onPress={() => pickMealPhoto(true)}
            loading={calBusy}
            testID="calorie-camera"
            style={{ flex: 1, paddingHorizontal: k(12) }}
          />
          <Button
            label="Chọn ảnh món"
            kind="secondary"
            compact
            onPress={() => pickMealPhoto(false)}
            disabled={calBusy}
            testID="calorie-library"
            style={{ flex: 1, paddingHorizontal: k(12) }}
          />
        </View>
      )}

      {mealImg ? (
        <Card style={{ borderRadius: k(18), padding: k(10), flexDirection: 'row', gap: k(12), alignItems: 'center', boxShadow: scheme === 'light' ? SHADOW.card : 'none' }}>
          <Image source={{ uri: mealImg.uri }} style={{ width: k(64), height: k(64), borderRadius: k(12), backgroundColor: c.surfaceAlt }} contentFit="cover" />
          <View style={{ flex: 1, minWidth: 0, gap: k(4) }}>
            <T v="label">Ảnh món ăn đang phân tích</T>
            <Button
              kind="ghost"
              compact
              label="Xoá ảnh"
              testID="calorie-remove-image"
              onPress={() => {
                setMealImg(null);
                const last = lastCalQueryRef.current;
                if (last?.img && !last.dishName && !last.dishSlug) {
                  calAbortRef.current?.abort();
                  setCalOut(null);
                  setActiveModIds([]);
                  setLoggedCalEntry(null);
                  lastCalQueryRef.current = null;
                } else if (last) {
                  lastCalQueryRef.current = { ...last, img: null };
                }
              }}
              style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }}
            />
          </View>
        </Card>
      ) : null}

      <Card style={{ borderRadius: k(20), padding: k(14), gap: k(10), boxShadow: scheme === 'light' ? SHADOW.card : 'none' }}>
        <Field
          label="Hoặc tìm nhanh món ăn / mì tôm / đồ uống"
          placeholder="VD: Mì Hảo Hảo, Phở, Cơm tấm, Trà sữa..."
          value={dishQuery}
          returnKeyType="search"
          onSubmitEditing={() => {
            const trimmed = dishQuery.trim();
            if (trimmed && !calBusy) {
              setMealImg(null);
              void estimateMeal({ img: null, dishName: trimmed, dishSlug: selectedDishSlug });
            }
          }}
          onChangeText={(text) => {
            setDishQuery(text);
            setSelectedDishSlug(null);
          }}
          testID="calorie-search-input"
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: k(8), paddingVertical: 2 }}>
          {QUICK_FOOD_QUERIES.map((q) => {
            const active = dishQuery.trim().toLowerCase() === q.toLowerCase();
            return (
              <Pressable
                key={q}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  tapHaptic();
                  setMealImg(null);
                  setDishQuery(q);
                  setSelectedDishSlug(null);
                  void estimateMeal({ img: null, dishName: q, dishSlug: null });
                }}
                style={({ pressed }) => ({
                  minHeight: k(36),
                  paddingHorizontal: k(13),
                  borderRadius: radius.pill,
                  borderWidth: 1,
                  borderColor: active ? c.accent : c.hairline,
                  backgroundColor: active ? c.accentSoft : pressed ? c.surfaceAlt : c.surface,
                  justifyContent: 'center',
                })}>
                <T v={active ? 'label' : 'small'} tone={active ? 'accent' : 'text'} style={{ ...FONT.medium }}>
                  {q}
                </T>
              </Pressable>
            );
          })}
        </ScrollView>
        {matchingDishes.length > 0 ? (
          <View style={{ gap: space.xs, paddingTop: space.xs }}>
            <T v="small" tone="muted">
              Kết quả gợi ý ({matchingDishes.length} món):
            </T>
            <View style={{ borderTopWidth: 1, borderTopColor: c.hairline }}>
              {matchingDishes.map((d) => (
                <Pressable
                  key={d.slug}
                  testID={`calorie-suggestion-${d.slug}`}
                  accessibilityRole="button"
                  onPress={() => {
                    setMealImg(null);
                    setDishQuery(d.name_vi);
                    setSelectedDishSlug(d.slug);
                    void estimateMeal({ img: null, dishName: d.name_vi, dishSlug: d.slug });
                  }}
                  style={({ pressed }) => ({
                    minHeight: 42,
                    paddingVertical: 6,
                    paddingHorizontal: space.xs,
                    borderBottomWidth: 1,
                    borderBottomColor: c.hairline,
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: space.sm,
                    backgroundColor: pressed ? c.surfaceAlt : 'transparent',
                  })}>
                  <T v="body" style={{ flex: 1, minWidth: 0 }}>
                    {d.name_vi}
                  </T>
                  <T v="small" tone="muted" tabular style={{ flexShrink: 0 }}>
                    Khoảng {Math.round(d.kcal_per_serving)} kcal
                  </T>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
        <Button
          label="Ước lượng theo tên món"
          kind="secondary"
          compact
          onPress={() => {
            const trimmed = dishQuery.trim();
            if (trimmed) {
              setMealImg(null);
              void estimateMeal({ img: null, dishName: trimmed, dishSlug: selectedDishSlug });
            } else {
              void estimateMeal({ img: mealImg, dishName: '', dishSlug: null });
            }
          }}
          disabled={calBusy || (!dishQuery.trim() && !mealImg)}
          testID="calorie-estimate-btn"
        />
      </Card>

      {recentQuickDishes.length > 0 ? (
        <Card testID="recent-quick-dishes" style={{ borderRadius: k(20), padding: k(14), gap: k(10), boxShadow: scheme === 'light' ? SHADOW.card : 'none' }}>
          <T v="label">Món bạn hay ăn gần đây (1 chạm ghi lại)</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: k(8), paddingVertical: 2 }}>
            {recentQuickDishes.map((recent) => (
              <Pressable
                key={recent.id}
                accessibilityRole="button"
                disabled={calLogBusy}
                onPress={() => void quickRelogDish(recent)}
                style={({ pressed }) => ({
                  minHeight: k(36),
                  paddingHorizontal: k(12),
                  borderRadius: radius.pill,
                  borderWidth: 1,
                  borderColor: c.hairline,
                  backgroundColor: pressed ? c.surfaceAlt : c.surface,
                  justifyContent: 'center',
                })}>
                <T v="small" tabular style={{ ...FONT.medium }}>
                  + {recent.title_vi} ({Math.round(recent.kcal)} kcal)
                </T>
              </Pressable>
            ))}
          </ScrollView>
        </Card>
      ) : null}
    </View>
  );

  const calorieResultCol = (
    <View style={{ gap: k(space.md) }}>
      {calOut && effectivePlate ? (
        <Card
          variant="ledger"
          style={{
            borderRadius: k(22),
            padding: k(16),
            gap: k(14),
            boxShadow: scheme === 'light' ? SHADOW.card : 'none',
          }}
          testID="calorie-result-card">
          {/* Header: Dish name & readable balance badge */}
          <View style={{ gap: k(6), paddingBottom: k(10), borderBottomWidth: 1, borderBottomColor: c.hairline }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: k(10) }}>
              <T v="h1" style={{ flex: 1, minWidth: 0 }}>
                {calOut.dish_name_vi ?? 'Món ăn từ ảnh chụp'}
              </T>
              {(calOut.nutrition_grade != null || calOut.nutrition_score != null) ? (
                <View
                  style={{
                    backgroundColor: c[gradeTone(calOut.nutrition_grade).bgKey],
                    paddingHorizontal: k(10),
                    paddingVertical: k(4),
                    borderRadius: radius.pill,
                    flexShrink: 0,
                  }}>
                  <T v="small" tone={gradeTone(calOut.nutrition_grade).fgKey} style={FONT.semibold}>
                    {gradeTone(calOut.nutrition_grade).label}
                  </T>
                </View>
              ) : null}
            </View>

            {calOut.serving_desc_vi ? (
              <T v="small" tone="muted">
                Khẩu phần tham khảo: {calOut.serving_desc_vi}
                {calOut.source === 'hybrid' && mealImg ? ' (đã quy đổi theo lượng thức ăn trong ảnh)' : ''}
              </T>
            ) : null}
          </View>

          {/* Multi-Dish Tray Detection (when 2+ plates detected in the photo) */}
          {multiPlateActive ? (
            <View
              testID="detected-plates-panel"
              style={{
                backgroundColor: c.surfaceAlt,
                borderWidth: 1,
                borderColor: c.hairline,
                borderRadius: radius.md,
                padding: space.md,
                gap: space.xs,
              }}>
              <T v="label">
                Phát hiện {detectedPlates.length} món trên mâm, chọn các món bạn ăn:
              </T>
              {detectedPlates.map((plate, idx) => {
                const checked = selectedPlates.includes(idx);
                const kcalVal =
                  plate.estimated_kcal_vua != null
                    ? Math.round(plate.estimated_kcal_vua * calOut.portion_multiplier)
                    : Math.round((calOut.estimated_kcal / detectedPlates.length) * calOut.portion_multiplier);
                return (
                  <Checkbox
                    key={`${plate.label}-${idx}`}
                    testID={`detected-plate-${idx}`}
                    checked={checked}
                    onChange={() => togglePlateIdx(idx)}
                    label={`${plate.dish_name_vi || plate.label} (khoảng ${kcalVal} kcal)`}
                  />
                );
              })}
            </View>
          ) : null}

          {/* Top-2 Disambiguation Banner */}
          {disambig.required && disambig.c1 && disambig.c2 ? (
            <View
              testID="calorie-disambiguation-banner"
              style={{
                backgroundColor: c.warnSoft,
                borderWidth: 1,
                borderColor: c.hairline,
                borderRadius: k(16),
                padding: k(12),
                gap: k(8),
              }}>
              <T v="label">
                Ảnh có thể là {disambig.c2.name_vi}. Chạm để đổi nhanh:
              </T>
              <Row gap={space.xs}>
                {[disambig.c1, disambig.c2].map((cand) => {
                  const selected = calOut.recognized_dish_id === cand.dish_id || calOut.dish_name_vi === cand.name_vi;
                  const candKcal = selected ? Math.round(effectivePlate.estimated_kcal) : cand.kcal_vua != null ? Math.round(cand.kcal_vua) : null;
                  const label = `${cand.name_vi}${candKcal != null ? ` (${candKcal} kcal)` : ''}`;
                  return (
                    <Pressable
                      key={cand.dish_id}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => {
                        setDishQuery(cand.name_vi);
                        setSelectedDishSlug(cand.kb_slug ?? null);
                        void estimateMeal({ img: mealImg, dishName: cand.name_vi, dishSlug: cand.kb_slug ?? null });
                      }}
                      style={({ pressed }) => ({
                        minHeight: k(38),
                        maxWidth: '100%',
                        flexShrink: 1,
                        paddingHorizontal: k(13),
                        paddingVertical: 6,
                        borderRadius: radius.pill,
                        borderWidth: 1,
                        borderColor: selected ? c.accent : c.hairline,
                        backgroundColor: selected ? c.accentSoft : pressed ? c.surfaceAlt : c.surface,
                        justifyContent: 'center',
                      })}>
                      <T v={selected ? 'label' : 'small'} tone={selected ? 'accent' : 'text'} tabular style={{ flexShrink: 1, ...FONT.medium }}>
                        {label}
                      </T>
                    </Pressable>
                  );
                })}
              </Row>
            </View>
          ) : null}

          {/* Primary Energy Readout & Calibrated [low..high] Range Bar */}
          <View style={{ gap: k(8) }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: k(6) }}>
              <T v="huge" tabular tone="accent">
                {Math.round(effectivePlate.estimated_kcal)} kcal
              </T>
              {effectivePlate.estimated_mass_g != null ? (
                <T v="small" tone="muted" tabular>
                  Khoảng {Math.round(effectivePlate.estimated_mass_g)} g
                </T>
              ) : null}
            </View>
            <T v="small" tone="muted" tabular>
              Ước tính từ {Math.round(effectivePlate.kcal_low)} đến {Math.round(effectivePlate.kcal_high)} kcal
            </T>

            {(() => {
              const scaleMax = Math.max(effectivePlate.kcal_high, dailyTarget ? Math.round(dailyTarget * 0.5) : 0, 100) * 1.15;
              const lowPct = Math.min(95, Math.max(0, (effectivePlate.kcal_low / scaleMax) * 100));
              const highPct = Math.min(100, Math.max(lowPct + 4, (effectivePlate.kcal_high / scaleMax) * 100));
              const midPct = Math.min(98, Math.max(2, (effectivePlate.estimated_kcal / scaleMax) * 100));
              const sharePct = dailyTarget ? Math.round((effectivePlate.estimated_kcal / dailyTarget) * 100) : null;
              return (
                <View testID="calorie-range-bar" style={{ gap: 6 }}>
                  <View
                    style={{ height: 8, borderRadius: radius.sm, backgroundColor: c.surfaceAlt, overflow: 'hidden', position: 'relative' }}
                    accessibilityLabel={`Khoảng ${effectivePlate.kcal_low} đến ${effectivePlate.kcal_high} kcal, trung vị ${effectivePlate.estimated_kcal} kcal`}>
                    <View
                      style={{
                        position: 'absolute',
                        left: `${lowPct}%`,
                        width: `${Math.max(4, highPct - lowPct)}%`,
                        top: 0,
                        bottom: 0,
                        backgroundColor: c.accentSoft,
                        borderRadius: radius.sm,
                      }}
                    />
                    <View
                      style={{
                        position: 'absolute',
                        left: `${midPct}%`,
                        top: 0,
                        bottom: 0,
                        width: 4,
                        marginLeft: -2,
                        backgroundColor: c.accent,
                        borderRadius: radius.sm,
                      }}
                    />
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'nowrap', gap: k(8) }}>
                    <T v="small" tone="muted" tabular>
                      {effectivePlate.kcal_low} kcal
                    </T>
                    <T v="small" tone="muted" tabular>
                      {effectivePlate.kcal_high} kcal
                    </T>
                  </View>
                  <T v="small" tone="muted" tabular>
                    {sharePct != null
                      ? `Chiếm khoảng ${sharePct}% mục tiêu ${Math.round(dailyTarget!)} kcal/ngày`
                      : `Biên độ ±${Math.round(Math.max(0, (effectivePlate.kcal_high - effectivePlate.kcal_low) / 2))} kcal`}
                  </T>
                </View>
              );
            })()}
          </View>

          {/* Inline Staging Plate Portion Multiplier */}
          <HairlineSegmented
            testID="plate-portion-selector"
            label="Kích cỡ suất ăn:"
            options={PLATE_PORTIONS}
            value={portion}
            disabled={calBusy}
            onChange={(pVal) => {
              setPortion(pVal);
              const base = lastCalQueryRef.current;
              void estimateMeal({
                img: base ? base.img : mealImg,
                dishName: base ? base.dishName : dishQuery.trim(),
                dishSlug: base ? base.dishSlug : (calOut.kb_slug ?? selectedDishSlug),
                nextPortion: pVal,
                preserveModifiers: true,
              });
            }}
          />

          {/* 1-Tap VN Hidden-Calorie Receipt Checklist Rows */}
          <View testID="plate-modifiers" style={{ gap: space.xs }}>
            <T v="small" tone="muted">
              Điều chỉnh nhanh phần ăn kèm &amp; dầu mỡ:
            </T>
            <View>
              {plateModifiers.map((mod, idx) => (
                <ReceiptCheckRow
                  key={mod.id}
                  testID={`modifier-${mod.id}`}
                  first={idx === 0}
                  checked={activeModIds.includes(mod.id)}
                  label={mod.label_vi}
                  rightText={formatModifierDelta(mod.kcal_delta)}
                  onPress={() => toggleModifier(mod.id)}
                />
              ))}
            </View>
          </View>

          {/* Pure-SVG Macro Pie/Donut Chart */}
          <MacroPieLedger
            proteinG={effectivePlate.protein_g}
            carbsG={effectivePlate.carbs_g}
            fatG={effectivePlate.fat_g}
            fiberG={effectivePlate.fiber_g}
            totalKcal={effectivePlate.estimated_kcal}
            massG={effectivePlate.estimated_mass_g}
            nutritionGrade={calOut.nutrition_grade}
            context="meal"
          />

          {calOut.top_candidates && calOut.top_candidates.length > 0 && !disambig.required ? (
            <View style={{ gap: space.xs }}>
              <T v="small" tone="muted">
                Các món tương đồng gợi ý (chạm để chuyển nhanh):
              </T>
              <Row gap={space.xs}>
                {calOut.top_candidates.map((cand) => {
                  const selected = calOut.recognized_dish_id === cand.dish_id;
                  const candKcal = selected ? Math.round(effectivePlate.estimated_kcal) : cand.kcal_vua != null ? Math.round(cand.kcal_vua) : null;
                  return (
                    <Pressable
                      key={cand.dish_id}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => {
                        setDishQuery(cand.name_vi);
                        setSelectedDishSlug(cand.kb_slug ?? null);
                        void estimateMeal({ img: mealImg, dishName: cand.name_vi, dishSlug: cand.kb_slug ?? null });
                      }}
                      style={({ pressed }) => ({
                        minHeight: k(36),
                        maxWidth: '100%',
                        flexShrink: 1,
                        paddingHorizontal: k(12),
                        paddingVertical: 6,
                        borderRadius: radius.pill,
                        borderWidth: 1,
                        borderColor: selected ? c.accent : c.hairline,
                        backgroundColor: selected ? c.accentSoft : pressed ? c.surfaceAlt : c.surface,
                        justifyContent: 'center',
                      })}>
                      <T v={selected ? 'label' : 'small'} tone={selected ? 'accent' : 'text'} tabular style={{ flexShrink: 1, ...FONT.medium }}>
                        {`${cand.name_vi}${candKcal != null ? ` (${candKcal} kcal)` : ''}`}
                      </T>
                    </Pressable>
                  );
                })}
              </Row>
            </View>
          ) : null}

          {calOut.domain_shift_note ? (
            <View
              style={{
                backgroundColor: calOut.ood_clamped ? c.warnSoft : c.surfaceAlt,
                borderRadius: radius.sm,
                padding: space.md,
              }}>
              <T v="small">{sanitizeProvenanceText(calOut.domain_shift_note)}</T>
            </View>
          ) : null}

          <T v="small" tone="muted">
            Nguồn: {provenanceLabel}{calOut.source_ref ? `, ${sanitizeProvenanceText(calOut.source_ref)}` : ''}
          </T>

          {/* 1-Tap Meal Slot + Ghi vào Nhật ký hôm nay */}
          <View style={{ borderTopWidth: 1, borderTopColor: c.hairline, paddingTop: space.md, gap: space.sm }}>
            <HairlineSegmented
              label="Lưu vào bữa:"
              options={MEAL_SLOTS.map((s) => [s, MEAL_SLOT_LABEL[s]] as const)}
              value={calSlot}
              onChange={(s) => {
                setCalSlot(s);
                setLoggedCalEntry(null);
              }}
            />
            {loggedCalEntry ? (
              <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
                <Button
                  label="Đã ghi vào Nhật ký"
                  kind="secondary"
                  disabled
                  testID="calorie-log-to-journal"
                  icon={<Icon name="check" size={18} color={c.herb} />}
                  style={{ flex: 1, minWidth: 160 }}
                />
                <Button
                  label="Ghi thêm 1 suất"
                  kind="ghost"
                  compact
                  loading={calLogBusy}
                  onPress={() => void logCalorieToJournal()}
                />
              </Row>
            ) : (
              <Button
                label="Ghi vào Nhật ký hôm nay"
                testID="calorie-log-to-journal"
                icon={<Icon name="check" size={18} color={calLogBusy ? c.muted : c.onAccent} />}
                disabled={calLogBusy || (multiPlateActive && selectedPlates.length === 0)}
                loading={calLogBusy}
                onPress={() => void logCalorieToJournal()}
              />
            )}
            {calLogErr ? <ErrorBox message={errorText(calLogErr)} /> : null}
            {loggedCalEntry ? (
              <View
                testID="calorie-logged-notice"
                style={{ backgroundColor: c.okSoft, borderRadius: radius.md, padding: space.md, gap: space.xs }}>
                <T v="label">
                  Đã ghi {loggedCalEntry.title_vi} ({loggedCalEntry.kcal} kcal, bữa {MEAL_SLOT_LABEL[loggedCalEntry.meal_slot]}) vào Nhật ký hôm nay.
                </T>
                <Row gap={space.xs}>
                  <Button label="Xem Nhật ký" kind="secondary" compact onPress={() => goTab({ pathname: '/ho-so', params: { tab: 'nhat-ky' } })} />
                  <Button label="Hoàn tác" kind="ghost" compact onPress={() => void undoCalorieLog()} />
                </Row>
              </View>
            ) : null}
          </View>
        </Card>
      ) : null}

      {calErr instanceof Error && calErr.message === 'camera' ? (
        <ErrorBox message="Chưa có quyền dùng máy ảnh. Chọn ảnh có sẵn hoặc tìm tên món bên trên." />
      ) : calErr ? (
        <ErrorBox message={errorText(calErr)} />
      ) : null}
    </View>
  );

  return (
    <Screen testID="screen-scan">
      <View style={{ gap: k(4) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: k(10) }}>
          <T v="huge" accessibilityRole="header" style={{ flex: 1, minWidth: 0 }}>
            Quét &amp; Ghi
          </T>
          <Pressable
            testID="scan-tips"
            accessibilityRole="button"
            accessibilityLabel="Mẹo chụp ảnh"
            onPress={() => {
              tapHaptic();
              setTipsOpen(true);
            }}
            hitSlop={6}
            style={({ pressed }) => ({
              flexShrink: 0,
              minHeight: k(36),
              paddingHorizontal: k(11),
              borderRadius: radius.pill,
              backgroundColor: pressed ? c.surfaceAlt : c.surfaceCard,
              borderWidth: 1,
              borderColor: c.hairline,
              boxShadow: scheme === 'light' ? SHADOW.card : 'none',
              flexDirection: 'row',
              alignItems: 'center',
              gap: k(6),
            })}>
            <View
              style={{
                width: k(18),
                height: k(18),
                borderRadius: 999,
                backgroundColor: c.accentSoft,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Text style={{ ...FONT.bold, fontSize: k(11), lineHeight: k(14), color: c.accent }}>i</Text>
            </View>
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.15}
              style={{ ...FONT.semibold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.text }}>
              Mẹo chụp
            </Text>
          </Pressable>
        </View>
        <T v="small" tone="muted">
          Chụp nguyên liệu vào tủ, đo calo món ăn hoặc tra mã vạch.
        </T>
      </View>

      <PillTabs
        tone="espresso"
        label="Chế độ quét"
        options={[
          ['ingredients', 'Nguyên liệu', 'scan-section-ingredients'],
          ['calorie', 'Món ăn & Calo', 'scan-section-calorie'],
          ['barcode', 'Mã vạch', 'scan-section-barcode'],
        ]}
        value={section}
        onChange={setSection}
      />

      {section === 'ingredients' ? (
        <Rise key="ingredients" delay={20} style={{ gap: k(space.md) }}>
          <View
            style={{ flexDirection: 'row', gap: k(10) }}
            accessibilityRole="tablist"
            accessibilityLabel="Cách quét nguyên liệu">
            {(
              [
                ['haul', 'scan-mode-haul', 'bag', 'Thêm đồ mới', 'Vừa đi chợ về'],
                ['fridge', 'scan-mode-fridge', 'box', 'Kiểm kê tủ', 'Quét cả ngăn tủ'],
              ] as const
            ).map(([val, tid, ico, title, sub]) => {
              const active = mode === val;
              return (
                <Pressable
                  key={val}
                  testID={tid}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    if (mode !== val) tapHaptic();
                    setMode(val);
                  }}
                  style={({ pressed }) => ({
                    flex: 1,
                    minWidth: 0,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: k(10),
                    padding: k(11),
                    borderRadius: k(18),
                    backgroundColor: pressed ? c.surfaceAlt : c.surfaceCard,
                    borderWidth: active ? 1.5 : 1,
                    borderColor: active ? c.accent : c.hairline,
                    boxShadow: scheme === 'light' ? SHADOW.card : 'none',
                  })}>
                  <View
                    style={{
                      width: k(36),
                      height: k(36),
                      borderRadius: 999,
                      backgroundColor: active ? c.accentSoft : c.surfaceAlt,
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}>
                    <Icon name={ico} size={18} color={active ? c.accent : c.muted} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.85}
                      maxFontSizeMultiplier={1.15}
                      style={{ ...FONT.semibold, fontSize: k(TYPE.small.fontSize), lineHeight: k(18), color: active ? c.accent : c.text }}>
                      {title}
                    </Text>
                    <Text
                      numberOfLines={1}
                      maxFontSizeMultiplier={1.15}
                      style={{ ...FONT.regular, fontSize: k(11), lineHeight: k(15), color: c.muted }}>
                      {sub}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>

          <Columns
            split={[6, 5]}
            left={
              <>
              {images.length > 0 ? (
                <View style={{ flexDirection: 'row', gap: k(12) }}>
                  {images.map((img, i) => (
                    <View
                      key={img.uri}
                      style={{
                        flex: 1,
                        aspectRatio: 1,
                        borderRadius: k(18),
                        overflow: 'hidden',
                        borderWidth: 1,
                        borderColor: c.hairline,
                        backgroundColor: c.surfaceAlt,
                        boxShadow: scheme === 'light' ? SHADOW.card : 'none',
                      }}>
                      <Image
                        source={{ uri: img.uri }}
                        style={{ width: '100%', height: '100%' }}
                        contentFit="cover"
                        accessibilityLabel={`Ảnh ${i + 1}`}
                      />
                      <View
                        pointerEvents="none"
                        style={{
                          position: 'absolute',
                          bottom: k(8),
                          left: k(8),
                          paddingHorizontal: k(8),
                          paddingVertical: 3,
                          borderRadius: radius.pill,
                          backgroundColor: 'rgba(26, 18, 14, 0.72)',
                        }}>
                        <Text style={{ ...FONT.semibold, fontSize: k(11), lineHeight: k(14), color: '#FFF8EE', fontVariant: ['tabular-nums'] }}>
                          {i + 1}/2
                        </Text>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Bỏ ảnh ${i + 1}`}
                        onPress={() => setImages((s) => s.filter((x) => x !== img))}
                        hitSlop={6}
                        style={({ pressed }) => ({
                          position: 'absolute',
                          top: k(8),
                          right: k(8),
                          width: k(32),
                          height: k(32),
                          borderRadius: 999,
                          backgroundColor: pressed ? 'rgba(26, 18, 14, 0.9)' : 'rgba(26, 18, 14, 0.74)',
                          alignItems: 'center',
                          justifyContent: 'center',
                        })}>
                        <Icon name="close" size={15} color="#FFF8EE" />
                      </Pressable>
                    </View>
                  ))}
                  {images.length === 1 ? (
                    <View
                      style={{
                        flex: 1,
                        aspectRatio: 1,
                        borderRadius: k(18),
                        borderWidth: 1.5,
                        borderStyle: 'dashed',
                        borderColor: c.border,
                        backgroundColor: c.surfaceCard,
                        padding: k(10),
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: k(8),
                      }}>
                      <View
                        style={{
                          width: k(36),
                          height: k(36),
                          borderRadius: 999,
                          backgroundColor: c.accentSoft,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}>
                        <Icon name="plus" size={18} color={c.accent} />
                      </View>
                      <Text
                        numberOfLines={1}
                        style={{ ...FONT.semibold, fontSize: k(TYPE.caption.fontSize), lineHeight: k(TYPE.caption.lineHeight), color: c.text }}>
                        Thêm ảnh 2
                      </Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}>
                        <Pressable
                          testID="scan-camera"
                          accessibilityRole="button"
                          accessibilityLabel="Chụp ảnh"
                          onPress={() => add(true)}
                          disabled={busy}
                          style={({ pressed }) => ({
                            minHeight: k(34),
                            paddingHorizontal: k(10),
                            borderRadius: radius.pill,
                            backgroundColor: pressed ? c.surfaceAlt : c.accentSoft,
                            alignItems: 'center',
                            justifyContent: 'center',
                          })}>
                          <Text style={{ ...FONT.semibold, fontSize: k(11), lineHeight: k(14), color: c.accent }}>
                            Chụp
                          </Text>
                        </Pressable>
                        <Pressable
                          testID="scan-library"
                          accessibilityRole="button"
                          accessibilityLabel="Chọn ảnh có sẵn"
                          onPress={() => add(false)}
                          disabled={busy}
                          style={({ pressed }) => ({
                            minHeight: k(34),
                            paddingHorizontal: k(10),
                            borderRadius: radius.pill,
                            backgroundColor: pressed ? c.surfaceAlt : c.surface,
                            borderWidth: 1,
                            borderColor: c.hairline,
                            alignItems: 'center',
                            justifyContent: 'center',
                          })}>
                          <Text style={{ ...FONT.medium, fontSize: k(11), lineHeight: k(14), color: c.text }}>
                            Thư viện
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : null}
                </View>
              ) : (
                <View
                  style={{
                    borderRadius: k(24),
                    backgroundColor: studioCardBg,
                    padding: k(20),
                    minHeight: k(236),
                    justifyContent: 'space-between',
                    gap: k(16),
                    overflow: 'hidden',
                    boxShadow: scheme === 'light' ? SHADOW.hero : 'none',
                  }}>
                  <ViewfinderCorners color="rgba(255, 248, 238, 0.52)" inset={k(14)} size={k(20)} />
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: k(8) }}>
                    <View style={{ paddingHorizontal: k(10), paddingVertical: 4, borderRadius: radius.pill, backgroundColor: 'rgba(255, 248, 238, 0.12)' }}>
                      <Text numberOfLines={1} style={{ ...FONT.medium, fontSize: k(11), lineHeight: k(14), color: '#FFF8EE' }}>
                        {mode === 'fridge' ? 'Kiểm kê ngăn tủ' : 'Thêm đồ mới mua'}
                      </Text>
                    </View>
                    <View style={{ paddingHorizontal: k(10), paddingVertical: 4, borderRadius: radius.pill, backgroundColor: 'rgba(255, 248, 238, 0.12)' }}>
                      <Text numberOfLines={1} style={{ ...FONT.semibold, fontSize: k(11), lineHeight: k(14), color: '#FFF8EE', fontVariant: ['tabular-nums'] }}>
                        {`${images.length}/2 ảnh`}
                      </Text>
                    </View>
                  </View>

                  <Pressable
                    testID="scan-dropzone"
                    accessibilityRole="button"
                    accessibilityLabel={mode === 'fridge' ? 'Chụp từng ngăn tủ lạnh' : 'Chụp nguyên liệu mới mua'}
                    onPress={() => add(true)}
                    disabled={busy}
                    style={({ pressed }) => ({
                      alignItems: 'center',
                      gap: k(8),
                      paddingVertical: k(4),
                      opacity: pressed ? 0.85 : 1,
                    })}>
                    <View
                      style={{
                        width: k(68),
                        height: k(68),
                        borderRadius: 999,
                        backgroundColor: 'rgba(255, 248, 238, 0.16)',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                      <View
                        style={{
                          width: k(52),
                          height: k(52),
                          borderRadius: 999,
                          backgroundColor: c.accent,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}>
                        <Icon name="camera" size={24} color={c.onAccent} />
                      </View>
                    </View>
                    <Text style={{ ...FONT.semibold, fontSize: k(17), lineHeight: k(22), color: '#FFF8EE', textAlign: 'center' }}>
                      {mode === 'fridge' ? 'Chụp từng ngăn tủ lạnh' : 'Chụp nguyên liệu mới mua'}
                    </Text>
                    <Text style={{ ...FONT.regular, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: 'rgba(255, 248, 238, 0.74)', textAlign: 'center' }}>
                      {mode === 'fridge' ? 'Chụp tối đa 2 ảnh đủ sáng' : 'Đặt rõ mặt trước, tránh túi nilon mờ'}
                    </Text>
                  </Pressable>

                  <View style={{ alignItems: 'center' }}>
                    <Pressable
                      testID="scan-camera"
                      accessibilityRole="button"
                      accessibilityLabel="Chụp ảnh"
                      onPress={() => add(true)}
                      disabled={busy}
                      style={({ pressed }) => ({
                        minHeight: k(44),
                        paddingHorizontal: k(22),
                        borderRadius: radius.pill,
                        backgroundColor: pressed ? c.accentDisplay : c.accent,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: k(8),
                        opacity: busy ? 0.6 : 1,
                      })}>
                      <Icon name="camera" size={16} color={c.onAccent} />
                      <Text style={{ ...FONT.semibold, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: c.onAccent }}>
                        Chụp ảnh
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}
              </>
            }
            right={
              <>
              {images.length === 0 ? (
                <Button
                  label="Chọn ảnh từ thư viện"
                  kind="secondary"
                  onPress={() => add(false)}
                  disabled={busy}
                  testID="scan-library"
                  style={{ minHeight: k(48) }}
                />
              ) : null}

              {photoConsent ? (
                <Checkbox
                  checked={contribute}
                  onChange={setContribute}
                  label="Góp ảnh ẩn danh giúp cải thiện độ chính xác"
                  sub={<T v="small" tone="muted">Không tích: ảnh gốc bị xoá sau 30 ngày.</T>}
                />
              ) : (
                <Row gap={k(6)} style={{ flexWrap: 'nowrap' }}>
                  <Icon name="shield" size={14} color={c.muted} />
                  <T v="small" tone="muted" style={{ flex: 1, minWidth: 0 }}>
                    Ảnh gốc tự xoá sau 30 ngày theo chính sách lưu trữ.
                  </T>
                </Row>
              )}
              {err instanceof Error && err.message === 'camera' ? (
                <ErrorBox message="Chưa có quyền dùng máy ảnh. Bật trong cài đặt của máy, hoặc chọn ảnh từ thư viện." />
              ) : err ? (
                <ErrorBox message={errorText(err)} />
              ) : null}
              {images.length > 0 ? (
                <Button
                  label={busy ? 'Đang gửi ảnh…' : 'Gửi ảnh để nhận diện'}
                  testID="scan-send"
                  onPress={send}
                  loading={busy}
                  style={{ minHeight: k(52) }}
                />
              ) : null}
              </>
            }
          />
        </Rise>
      ) : null}

      {section === 'calorie' ? (
        <Rise key="calorie" delay={20}>
          <View style={{ gap: k(space.md) }} testID="scan-calorie-panel">
            <Columns split={[5, 7]} left={calorieInputCol} right={calorieResultCol} />
          </View>
        </Rise>
      ) : null}

      {section === 'barcode' ? (
        <Rise key="barcode" delay={20}>
          <View style={{ gap: k(space.md) }} testID="scan-barcode-panel">
          {!bcOut ? (
            <View
              style={{
                borderRadius: k(22),
                backgroundColor: studioCardBg,
                padding: k(18),
                gap: k(14),
                alignItems: 'center',
                overflow: 'hidden',
                boxShadow: scheme === 'light' ? SHADOW.hero : 'none',
              }}>
              <ViewfinderCorners color="rgba(255, 248, 238, 0.5)" inset={k(12)} size={k(18)} />
              <BarcodeLines laserColor={c.accent} barHeight={k(32)} />
              <View style={{ alignItems: 'center', gap: 3 }}>
                <Text style={{ ...FONT.semibold, fontSize: k(17), lineHeight: k(22), color: '#FFF8EE', textAlign: 'center' }}>
                  Quét mã vạch bao bì
                </Text>
                <Text style={{ ...FONT.regular, fontSize: k(TYPE.small.fontSize), lineHeight: k(TYPE.small.lineHeight), color: 'rgba(255, 248, 238, 0.74)', textAlign: 'center' }}>
                  Tra nhanh calo và dinh dưỡng sản phẩm đóng gói
                </Text>
              </View>
              <View style={{ flexDirection: 'row', gap: k(10), width: '100%' }}>
                <Button
                  label="Chụp mã vạch"
                  icon={<Icon name="camera" size={17} color={bcBusy ? c.muted : c.onAccent} />}
                  onPress={() => scanBarcodePhoto(true)}
                  disabled={bcBusy}
                  testID="barcode-camera-btn"
                  style={{ flex: 1, paddingHorizontal: k(12) }}
                />
                <Button
                  label="Chọn ảnh"
                  accessibilityLabel="Chọn ảnh mã vạch"
                  kind="secondary"
                  onPress={() => scanBarcodePhoto(false)}
                  disabled={bcBusy}
                  testID="barcode-photo-btn"
                  style={{ flex: 1, paddingHorizontal: k(12) }}
                />
              </View>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', gap: k(10) }}>
              <Button
                label="Chụp mã vạch"
                compact
                icon={<Icon name="camera" size={16} color={bcBusy ? c.muted : c.onAccent} />}
                onPress={() => scanBarcodePhoto(true)}
                disabled={bcBusy}
                testID="barcode-camera-btn"
                style={{ flex: 1, paddingHorizontal: k(12) }}
              />
              <Button
                label="Chọn ảnh"
                accessibilityLabel="Chọn ảnh mã vạch"
                kind="secondary"
                compact
                onPress={() => scanBarcodePhoto(false)}
                disabled={bcBusy}
                testID="barcode-photo-btn"
                style={{ flex: 1, paddingHorizontal: k(12) }}
              />
            </View>
          )}

          <Card style={{ borderRadius: k(20), padding: k(14), gap: k(10), boxShadow: scheme === 'light' ? SHADOW.card : 'none' }}>
            <Field
              label="Hoặc nhập mã số (8 đến 14 số)"
              placeholder="VD: 8934563138165"
              value={barcode}
              onChangeText={setBarcode}
              keyboardType="numeric"
              returnKeyType="search"
              onSubmitEditing={() => {
                if (/^[0-9]{8,14}$/.test(barcode.trim()) && !bcBusy) {
                  void lookupBarcode();
                }
              }}
              testID="barcode-input"
            />
            <Button
              label="Tra cứu"
              compact
              icon={<Icon name="search" size={16} color={bcBusy || !/^[0-9]{8,14}$/.test(barcode.trim()) ? c.muted : c.onAccent} />}
              onPress={() => lookupBarcode()}
              loading={bcBusy}
              disabled={!/^[0-9]{8,14}$/.test(barcode.trim())}
              testID="barcode-lookup-btn"
            />
            <View style={{ gap: k(6), paddingTop: k(4) }}>
              <T v="small" tone="muted">
                Thử nhanh sản phẩm Việt phổ biến:
              </T>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: k(8), paddingVertical: 2 }}>
                {QUICK_BARCODES.map(([code, title]) => {
                  const active = barcode.trim() === code;
                  return (
                    <Pressable
                      key={code}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => {
                        tapHaptic();
                        void lookupBarcode(code);
                      }}
                      style={({ pressed }) => ({
                        paddingHorizontal: k(12),
                        paddingVertical: k(8),
                        borderRadius: k(14),
                        borderWidth: 1,
                        borderColor: active ? c.accent : c.hairline,
                        backgroundColor: active ? c.accentSoft : pressed ? c.surfaceAlt : c.surface,
                        gap: 1,
                      })}>
                      <Text style={{ ...FONT.semibold, fontSize: k(13), lineHeight: k(17), color: active ? c.accent : c.text }}>
                        {title}
                      </Text>
                      <Text style={{ ...FONT.regular, fontSize: k(11), lineHeight: k(14), color: c.muted, fontVariant: ['tabular-nums'] }}>
                        {code}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          </Card>

          {bcNote ? (
            <Notice tone="info">
              <T v="small">{bcNote}</T>
            </Notice>
          ) : null}

          {bcOut ? (
            <Card
              variant="ledger"
              style={{
                borderRadius: k(22),
                padding: k(16),
                gap: k(14),
                boxShadow: scheme === 'light' ? SHADOW.card : 'none',
              }}
              testID="barcode-result-card">
              <Row style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }} gap={space.xs}>
                <T v="label" tone="muted" style={{ flex: 1, minWidth: 0 }}>
                  {sanitizeProvenanceText(bcOut.source)}{bcOut.brand ? `, ${bcOut.brand}` : ''}
                </T>
                {(bcOut.nutrition_grade != null || bcOut.nutrition_score != null) ? (
                  <View
                    style={{
                      backgroundColor: c[gradeTone(bcOut.nutrition_grade).bgKey],
                      paddingHorizontal: k(10),
                      paddingVertical: k(4),
                      borderRadius: radius.pill,
                      maxWidth: '100%',
                      flexShrink: 0,
                    }}>
                    <T v="small" tabular tone={gradeTone(bcOut.nutrition_grade).fgKey} style={FONT.semibold}>
                      {gradeTone(bcOut.nutrition_grade).label}
                    </T>
                  </View>
                ) : null}
              </Row>
              <T v="h1">{bcOut.product_name}</T>
              {bcOut.serving_size ? (
                <T v="small" tone="muted">
                  Khẩu phần nhãn: {bcOut.serving_size}
                </T>
              ) : null}

              {bcOut.kcal_per_serving != null && bcOut.kcal_per_100g != null ? (
                <HairlineSegmented
                  testID="barcode-unit-toggle"
                  options={[
                    ['serving', 'Theo 1 phần'],
                    ['100g', 'Theo 100g'],
                  ]}
                  value={bcUnit}
                  onChange={setBcUnit}
                />
              ) : null}

              {(() => {
                const active = resolveBarcodeActiveNutrition(bcOut, bcUnit);
                if (!active.hasKcal) return null;
                return (
                  <View style={{ gap: space.md }}>
                    <T v="huge" tabular tone="accent">
                      {active.kcal} kcal / {active.use100g ? '100g' : 'phần'}
                    </T>
                    <MacroPieLedger
                      proteinG={active.protein_g}
                      carbsG={active.carbs_g}
                      fatG={active.fat_g}
                      fiberG={active.fiber_g}
                      totalKcal={active.kcal}
                      massG={active.mass_g}
                      nutritionGrade={bcOut.nutrition_grade}
                      context="snack"
                    />
                  </View>
                );
              })()}

              {bcOut.kcal_per_100g != null ? (
                <T v="small" tone="muted" tabular>
                  Quy đổi trên 100g: {Math.round(bcOut.kcal_per_100g)} kcal, Đạm {bcOut.protein_g_per_100g ?? 0}g, Tinh bột {bcOut.carbs_g_per_100g ?? 0}g, Béo {bcOut.fat_g_per_100g ?? 0}g
                </T>
              ) : null}

              <View style={{ borderTopWidth: 1, borderTopColor: c.hairline, paddingTop: space.md, gap: space.sm }}>
                <HairlineSegmented
                  label="Lưu vào bữa:"
                  options={MEAL_SLOTS.map((s) => [s, MEAL_SLOT_LABEL[s]] as const)}
                  value={bcSlot}
                  onChange={setBcSlot}
                />
                <Button
                  label="Ghi vào Nhật ký hôm nay"
                  testID="barcode-log-to-journal"
                  icon={<Icon name="check" size={18} color={bcLogBusy ? c.muted : c.onAccent} />}
                  disabled={bcLogBusy}
                  loading={bcLogBusy}
                  onPress={() => void logBarcodeToJournal()}
                />
                {bcLogErr ? <ErrorBox message={errorText(bcLogErr)} /> : null}
                {loggedBcEntry ? (
                  <View
                    testID="barcode-logged-notice"
                    style={{ backgroundColor: c.okSoft, borderRadius: radius.md, padding: space.md, gap: space.xs }}>
                    <T v="label">
                      Đã ghi {loggedBcEntry.title_vi} ({loggedBcEntry.kcal} kcal, bữa {MEAL_SLOT_LABEL[loggedBcEntry.meal_slot]}) vào Nhật ký hôm nay.
                    </T>
                    <Row gap={space.xs}>
                      <Button label="Xem Nhật ký" kind="secondary" compact onPress={() => goTab({ pathname: '/ho-so', params: { tab: 'nhat-ky' } })} />
                      <Button label="Hoàn tác" kind="ghost" compact onPress={() => void undoBarcodeLog()} />
                    </Row>
                  </View>
                ) : null}
              </View>
            </Card>
          ) : null}

          {bcErr instanceof Error && bcErr.message === 'camera' ? (
            <ErrorBox message="Chưa có quyền dùng máy ảnh. Vui lòng nhập trực tiếp mã vạch." />
          ) : bcErr ? (
            <ErrorBox message={errorText(bcErr)} />
          ) : null}
          </View>
        </Rise>
      ) : null}
      <DetailModal visible={tipsOpen} onClose={() => setTipsOpen(false)} kicker="Quét nguyên liệu" title="Mẹo chụp chuẩn" testID="scan-tips-detail">
        <DetailRow label="1" value="Đặt thực phẩm rõ mặt trước, tránh túi nilon mờ" />
        <DetailRow label="2" value="Giữ máy song song với ngăn tủ hoặc mặt bàn" />
        <DetailRow label="3" value="Sau khi quét, chạm vào khung để sửa tên hoặc số lượng" />
      </DetailModal>
    </Screen>
  );
}
