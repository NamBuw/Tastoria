import { Image } from 'expo-image';
import { type ReactNode } from 'react';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';

import { FONT, font, radius, size as typeSize, space, useTheme } from '@/theme';

import { SVG_HIDDEN } from './a11y';
import { T } from './ui';

export const SLOGAN = 'Cơm nhà mỗi ngày';

/**
 * Clean warm-kitchen canvas background with high text contrast and zero visual noise.
 */
export function PaperBackground({
  children,
  style,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { c } = useTheme();
  return (
    <View testID={testID} style={[{ flex: 1, backgroundColor: c.bg }, style]}>
      {children}
    </View>
  );
}

/** Logo mark: a filled rice bowl with two wisps of steam, drawn in one colour. */
export function BowlMark({ size = 28, color }: { size?: number; color?: string }) {
  const { c } = useTheme();
  const fill = color ?? c.onBrand;
  return (
    <Svg width={size} height={size} viewBox="0 0 30 30" {...SVG_HIDDEN}>
      <Path d="M4 15h22a11 11 0 0 1-22 0z" fill={fill} />
      <Path d="M12 4.5c-1.6 1.6 1.6 3.2 0 4.8M17.5 4.5c-1.6 1.6 1.6 3.2 0 4.8" stroke={fill} strokeWidth={2} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

/** "Mỹ Vị." wordmark: Newsreader serif with customizable text and accent dot colours. */
export function BrandWordmark({ size: fs = 30, color, dotColor }: { size?: number; color?: string; dotColor?: string }) {
  const { c } = useTheme();
  return (
    <Text
      accessibilityLabel="Mỹ Vị"
      style={{ fontFamily: font.displaySemibold, fontSize: fs, lineHeight: Math.round(fs * 1.25), letterSpacing: -0.4, color: color ?? c.onBrand }}>
      Mỹ Vị<Text style={{ color: dotColor ?? c.brandDot }}>.</Text>
    </Text>
  );
}

export const FOOD_PHOTOS = {
  // Brand / standalone / editorial dishes
  table: require('../../assets/food/vietnamese-table.webp'),
  bunDau: require('../../assets/food/bun-dau.webp'),
  bunThitNuong: require('../../assets/food/bun-thit-nuong.webp'),
  beefPho: require('../../assets/food/beef-pho.webp'),

  // Canh (9)
  canhChua: require('../../assets/food/canh-chua.webp'),
  canhRauXanh: require('../../assets/food/canh-rau-xanh.webp'),
  canhCua: require('../../assets/food/canh-cua.webp'),
  canhKhoQua: require('../../assets/food/canh-kho-qua.webp'),
  canhBiDo: require('../../assets/food/canh-bi-do.webp'),
  canhBiDao: require('../../assets/food/canh-bi-dao.webp'),
  canhHamXuong: require('../../assets/food/canh-ham-xuong.webp'),
  canhTrungCaChua: require('../../assets/food/canh-trung-ca-chua.webp'),
  canhDauPhuNam: require('../../assets/food/canh-dau-phu-nam.webp'),

  // Rau (10)
  morningGlory: require('../../assets/food/morning-glory.webp'),
  cabbageShrimp: require('../../assets/food/cabbage-shrimp.webp'),
  rauLuoc: require('../../assets/food/rau-luoc.webp'),
  rauXanhXao: require('../../assets/food/rau-xanh-xao.webp'),
  cuQuaXao: require('../../assets/food/cu-qua-xao.webp'),
  supLoXao: require('../../assets/food/sup-lo-xao.webp'),
  caTimOm: require('../../assets/food/ca-tim-om.webp'),
  goiNomViet: require('../../assets/food/goi-nom-viet.webp'),
  duaCaMuoi: require('../../assets/food/dua-ca-muoi.webp'),
  namXaoKho: require('../../assets/food/nam-xao-kho.webp'),

  // Mặn (27)
  caramelPork: require('../../assets/food/caramel-pork.webp'),
  caramelTrout: require('../../assets/food/caramel-trout.webp'),
  seabassGinger: require('../../assets/food/seabass-ginger.webp'),
  caHapGung: require('../../assets/food/ca-hap-gung.webp'),
  silkenTofu: require('../../assets/food/silken-tofu.webp'),
  dauPhuSotCa: require('../../assets/food/dau-phu-sot-ca.webp'),
  dauPhuRan: require('../../assets/food/dau-phu-ran.webp'),
  tomatoEgg: require('../../assets/food/tomato-egg.webp'),
  omelette: require('../../assets/food/omelette.webp'),
  trungLuocKho: require('../../assets/food/trung-luoc-kho.webp'),
  chaTrungHap: require('../../assets/food/cha-trung-hap.webp'),
  nemRan: require('../../assets/food/nem-ran.webp'),
  chaLaLot: require('../../assets/food/cha-la-lot.webp'),
  gaLuoc: require('../../assets/food/ga-luoc.webp'),
  gaKhoGung: require('../../assets/food/ga-kho-gung.webp'),
  gaChienNuong: require('../../assets/food/ga-chien-nuong.webp'),
  vitKhoOm: require('../../assets/food/vit-kho-om.webp'),
  boXao: require('../../assets/food/bo-xao.webp'),
  boKho: require('../../assets/food/bo-kho.webp'),
  boLucLac: require('../../assets/food/bo-luc-lac.webp'),
  boLuoc: require('../../assets/food/bo-luoc.webp'),
  thitLuoc: require('../../assets/food/thit-luoc.webp'),
  thitNuongChien: require('../../assets/food/thit-nuong-chien.webp'),
  suonXaoKho: require('../../assets/food/suon-xao-kho.webp'),
  tomRim: require('../../assets/food/tom-rim.webp'),
  mucXao: require('../../assets/food/muc-xao.webp'),
  haiSanHap: require('../../assets/food/hai-san-hap.webp'),
} as const;

export type FoodPhotoSource = (typeof FOOD_PHOTOS)[keyof typeof FOOD_PHOTOS];

/**
 * Normalizes Vietnamese text for exact word-boundary matching while PRESERVING diacritics
 * (so "cá" never collides with "cà"/"cả", "bò" never collides with "bơ"/"bó", "phở"/"bún"
 * never collide with "đậu phộng"/"cà bung").
 */
function tokenizeVi(value: string): string {
  const cleaned = value
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return cleaned ? ` ${cleaned} ` : '';
}

/**
 * Returns a visually verified, real open-licensed photograph matching the dish name, slot,
 * and optional cooking method_code. Returns `null` only when `nameOrSlug` is empty.
 */
export function recipePhotoFor(
  nameOrSlug?: string | null,
  slot?: 'man' | 'rau' | 'canh' | 'trang_mieng' | string | null,
  methodCode?: string | null,
): FoodPhotoSource | null {
  const s = tokenizeVi(nameOrSlug ?? '');
  if (!s) return null;
  const has = (...terms: string[]) => terms.some((t) => s.includes(` ${t} `));
  const m = (methodCode ?? '').trim().toLowerCase();
  const sl = (slot ?? '').trim().toLowerCase();

  // 1. CANH — strictly soup photographs only
  if (sl === 'canh' || s.startsWith(' canh ')) {
    if (has('khổ qua', 'mướp đắng')) return FOOD_PHOTOS.canhKhoQua;
    if (has('cua', 'cua đồng')) return FOOD_PHOTOS.canhCua;
    // Check tomato+egg soup before sour soup so "Canh cà chua trứng" never maps to canhChua.
    if (has('trứng') && has('cà chua')) return FOOD_PHOTOS.canhTrungCaChua;
    if (has('chua', 'me', 'khế chua', 'sấu', 'măng chua', 'lá giang', 'ngao', 'nghêu', 'hến', 'trai', 'ốc', 'riêu')) {
      return FOOD_PHOTOS.canhChua;
    }
    if (has('cà chua') && !has('sườn', 'xương', 'khoai tây')) return FOOD_PHOTOS.canhTrungCaChua;
    if (has('rong biển', 'đậu phụ', 'đậu hũ', 'nấm')) return FOOD_PHOTOS.canhDauPhuNam;
    if (has('bí đỏ')) return FOOD_PHOTOS.canhBiDo;
    if (has('bí đao', 'bí xanh', 'bầu', 'mướp', 'mướp hương', 'bông bí')) return FOOD_PHOTOS.canhBiDao;
    if (
      m === 'ham' ||
      has(
        'khoai tây',
        'khoai mỡ',
        'khoai sọ',
        'củ sen',
        'củ cải',
        'su hào',
        'su su',
        'đu đủ',
        'đậu trắng',
        'đậu đen',
        'hạt sen',
        'xương',
        'sườn',
        'chân giò',
        'đuôi lợn',
        'gà hầm',
        'gà nấu',
        'vịt',
        'măng khô',
        'măng tươi',
        'mọc',
      )
    ) {
      return FOOD_PHOTOS.canhHamXuong;
    }
    return FOOD_PHOTOS.canhRauXanh;
  }

  // 2. RAU — strictly vegetable, salad, pickle, or mushroom photographs (no pork/chicken/fish photos)
  if (sl === 'rau') {
    if (
      m === 'muoi_chua' ||
      has('dưa cải', 'dưa chua', 'dưa muối', 'dưa giá', 'dưa hành', 'cà pháo', 'củ kiệu', 'dưa món', 'dưa bắp cải', 'muối chua', 'ngâm')
    ) {
      return FOOD_PHOTOS.duaCaMuoi;
    }
    if (m === 'tron' || has('nộm', 'gỏi', 'xà lách', 'trộn', 'salad')) return FOOD_PHOTOS.goiNomViet;
    if (has('rau muống') && m !== 'luoc' && !has('luộc')) return FOOD_PHOTOS.morningGlory;
    if (has('cà tím', 'cà bát', 'cà bung')) return FOOD_PHOTOS.caTimOm;
    if (has('súp lơ', 'bông cải')) {
      if (has('bò')) return FOOD_PHOTOS.supLoXao;
      if (has('nấm')) return FOOD_PHOTOS.namXaoKho;
      return FOOD_PHOTOS.rauLuoc;
    }
    if (has('cải thảo', 'bắp cải') && m !== 'luoc' && m !== 'hap' && !has('luộc', 'hấp')) {
      return FOOD_PHOTOS.cabbageShrimp;
    }
    if (s.startsWith(' nấm ')) return FOOD_PHOTOS.namXaoKho;
    if (m === 'luoc' || m === 'hap' || has('luộc', 'hấp')) return FOOD_PHOTOS.rauLuoc;
    if (has('cải bó xôi', 'cải ngọt', 'cải thìa', 'cải làn', 'rau cần', 'rau lang', 'rau dền', 'rau ngót', 'rau sắng', 'rau bí', 'mồng tơi', 'rau rút', 'hoa thiên lý')) {
      return FOOD_PHOTOS.rauXanhXao;
    }
    if (has('nấm')) return FOOD_PHOTOS.namXaoKho;
    if (
      has(
        'bí đỏ',
        'bí đao',
        'bí ngòi',
        'bầu',
        'mướp',
        'su su',
        'su hào',
        'khoai tây',
        'cà rốt',
        'củ đậu',
        'củ cải',
        'củ sen',
        'ngô',
        'đậu que',
        'đậu đũa',
        'đậu cô ve',
        'đậu hà lan',
        'đậu bắp',
        'măng',
        'khổ qua',
        'giá đỗ',
        'giá xào',
        'cà chua',
        'ngó sen',
      )
    ) {
      return FOOD_PHOTOS.cuQuaXao;
    }
    return FOOD_PHOTOS.rauXanhXao;
  }

  // 3. MẶN & standalone dishes
  if (has('bún đậu')) return FOOD_PHOTOS.bunDau;
  if (has('bún thịt nướng')) return FOOD_PHOTOS.bunThitNuong;
  if (has('phở bò')) return FOOD_PHOTOS.beefPho;
  if (has('cơm tấm')) return FOOD_PHOTOS.table;

  // Vegetarian / tofu / mushroom / stuffed-tomato / egg checked BEFORE meat words
  // (prevents "nấm đùi gà", "trứng gà", "đậu phụ chay" from matching chicken/pork).
  if (has('đậu phụ non', 'đậu hũ non')) return FOOD_PHOTOS.silkenTofu;
  if (
    has('đậu phụ', 'đậu hũ', 'tàu hũ', 'mì căn', 'tempeh') ||
    (has('đậu đen', 'đậu nành') && has('chay'))
  ) {
    if (has('chả giò', 'nem')) return FOOD_PHOTOS.nemRan;
    if (has('sốt cà', 'cà chua')) return FOOD_PHOTOS.dauPhuSotCa;
    if (has('tempeh', 'đậu đen', 'đậu nành')) return FOOD_PHOTOS.namXaoKho;
    return FOOD_PHOTOS.dauPhuRan;
  }
  if (s.startsWith(' nấm ') || (has('chay') && has('nấm'))) return FOOD_PHOTOS.namXaoKho;
  if (has('cà chua nhồi', 'xíu mại')) return FOOD_PHOTOS.dauPhuSotCa;
  if (has('cà tím nhồi')) return FOOD_PHOTOS.caTimOm;
  if (has('chả trứng') || (has('trứng') && has('hấp') && !has('chả lá lốt'))) return FOOD_PHOTOS.chaTrungHap;
  if (
    !has('thịt ba chỉ kho', 'thịt kho', 'ba chỉ kho') &&
    (s.startsWith(' trứng ') || has('trứng gà', 'trứng vịt', 'trứng cút', 'trứng chiên', 'trứng rán', 'trứng ốp', 'trứng cuộn', 'trứng đúc'))
  ) {
    if (has('sốt cà', 'cà chua')) return FOOD_PHOTOS.tomatoEgg;
    if (has('kho', 'luộc', 'ngâm', 'lộn')) return FOOD_PHOTOS.trungLuocKho;
    return FOOD_PHOTOS.omelette;
  }

  // Seafood & fish
  if (has('mực', 'bạch tuộc')) return FOOD_PHOTOS.mucXao;
  if (has('tôm', 'tép') && !has('chả giò', 'nem', 'mắm tôm', 'mắm tép')) return FOOD_PHOTOS.tomRim;
  if (has('cua', 'ghẹ', 'ngao', 'nghêu', 'hến', 'sò', 'ốc', 'hàu', 'trai', 'rạm', 'ếch')) {
    return FOOD_PHOTOS.haiSanHap;
  }
  if (has('cá', 'chả cá', 'lươn')) {
    if (has('chả cá')) return FOOD_PHOTOS.seabassGinger;
    if (has('kho', 'rim', 'om', 'sốt') && !has('chiên', 'rán')) return FOOD_PHOTOS.caramelTrout;
    if (has('hấp') || m === 'hap') return FOOD_PHOTOS.caHapGung;
    return FOOD_PHOTOS.seabassGinger;
  }

  // Fried rolls & betel-leaf wraps
  if (has('nem rán', 'chả giò', 'nem cua')) return FOOD_PHOTOS.nemRan;
  if (has('lá lốt', 'chả lá lốt')) return FOOD_PHOTOS.chaLaLot;

  // Poultry
  if (has('gà', 'cánh gà', 'đùi gà', 'ức gà', 'lòng gà', 'mề gà', 'gan gà')) {
    if (has('luộc', 'hấp', 'tiềm', 'hầm') || m === 'luoc' || m === 'hap' || m === 'ham') {
      return FOOD_PHOTOS.gaLuoc;
    }
    if (has('chiên', 'nướng', 'rô ti', 'áp chảo') || m === 'chien' || m === 'nuong') {
      return FOOD_PHOTOS.gaChienNuong;
    }
    return FOOD_PHOTOS.gaKhoGung;
  }
  if (has('vịt', 'ngan', 'bồ câu', 'chim cút')) return FOOD_PHOTOS.vitKhoOm;

  // Beef / buffalo / goat
  if (has('bò', 'bắp bò', 'đuôi bò', 'gầu bò', 'thịt trâu', 'thịt dê')) {
    if (has('kho', 'sốt vang', 'hầm', 'tiềm') || m === 'kho' || m === 'ham' || m === 'om') {
      return FOOD_PHOTOS.boKho;
    }
    if (has('luộc', 'hấp', 'ngâm') || m === 'luoc' || m === 'hap' || m === 'muoi_chua') {
      return FOOD_PHOTOS.boLuoc;
    }
    if (has('lúc lắc', 'nướng', 'áp chảo') || m === 'nuong') {
      return FOOD_PHOTOS.boLucLac;
    }
    return FOOD_PHOTOS.boXao;
  }

  // Pork
  if (has('sườn', 'sườn non')) return FOOD_PHOTOS.suonXaoKho;
  if (has('luộc', 'hấp', 'ngâm') || m === 'luoc' || m === 'hap' || m === 'muoi_chua') {
    return FOOD_PHOTOS.thitLuoc;
  }
  if (has('thịt nướng', 'ba chỉ nướng', 'lạp xưởng', 'chả lụa', 'giò lụa', 'chiên', 'rán', 'nướng', 'xào') || m === 'chien' || m === 'nuong' || m === 'xao') {
    return FOOD_PHOTOS.thitNuongChien;
  }
  if (has('thịt', 'ba chỉ', 'chân giò', 'lưỡi lợn', 'kho quẹt', 'giả cầy', 'kho', 'rim', 'rang', 'khìa', 'hầm', 'om')) {
    return FOOD_PHOTOS.caramelPork;
  }

  return sl === 'man' ? FOOD_PHOTOS.table : null;
}

/**
 * Framed vintage broadsheet crest ("Mỹ Vị"): dark espresso square
 * with double gold-cream inner border and Newsreader Bold mark.
 */
export function BroadsheetCrest({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const { c } = useTheme();
  const box = size === 'sm' ? 38 : size === 'lg' ? 52 : 44;
  const fontSize = size === 'sm' ? 14 : size === 'lg' ? 17 : 15;
  const lineHeight = size === 'sm' ? 16 : size === 'lg' ? 19 : 17;
  return (
    <View
      style={{
        width: box,
        height: box,
        backgroundColor: c.editorialSurface,
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: radius.sm,
        padding: 3,
      }}>
      <View
        style={{
          flex: 1,
          borderWidth: 1.5,
          borderColor: c.trayRim,
          borderRadius: 1,
          padding: 1.5,
        }}>
        <View
          style={{
            flex: 1,
            borderWidth: 1,
            borderColor: c.borderDashed,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <T
            style={{
              fontFamily: font.displaySemibold,
              fontSize,
              lineHeight,
              letterSpacing: -0.3,
              color: c.trayRim,
              textAlign: 'center',
            }}>
            {size === 'sm' ? 'MV' : 'Mỹ\nVị'}
          </T>
        </View>
      </View>
    </View>
  );
}

/** Crisp broadsheet wordmark aligned with "Sổ Bếp Mỹ Vị" (Crest + Newsreader Bold + Brick Red ink). */
export function Wordmark({
  size = 'md',
  subtitle,
  masthead = false,
}: {
  size?: 'sm' | 'md' | 'lg';
  subtitle?: string;
  masthead?: boolean;
}) {
  const { c } = useTheme();
  const fontSize = size === 'sm' ? typeSize.sub : size === 'lg' ? typeSize.display : typeSize.xl;
  const lineHeight = size === 'sm' ? 24 : size === 'lg' ? 34 : 28;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexShrink: 1 }}>
      {masthead ? <BroadsheetCrest size={size === 'lg' ? 'lg' : 'md'} /> : null}
      <View style={{ flexShrink: 1, gap: 2 }}>
        {masthead ? (
          <T
            style={{
              ...FONT.bold,
              fontSize: 10,
              lineHeight: 14,
              letterSpacing: 1.1,
              color: c.muted,
            }}>
            SỔ BẾP
          </T>
        ) : null}
        <T
          accessibilityRole="header"
          style={{
            fontFamily: font.displaySemibold,
            fontSize,
            lineHeight,
            letterSpacing: -0.5,
            color: c.accent,
          }}>
          Mỹ Vị
        </T>
        {subtitle ? (
          masthead ? (
            <View
              style={{
                backgroundColor: c.border,
                paddingHorizontal: space.sm,
                paddingVertical: 2,
                borderRadius: radius.sm,
                alignSelf: 'flex-start',
                marginTop: 1,
              }}>
              <T v="small" style={{ color: c.surface, ...FONT.medium, fontSize: 11, lineHeight: 15 }} numberOfLines={1}>
                {subtitle}
              </T>
            </View>
          ) : (
            <T v="small" tone="muted" numberOfLines={1}>
              {subtitle}
            </T>
          )
        ) : null}
      </View>
    </View>
  );
}

export function BrandHeader({ subtitle }: { subtitle?: string }) {
  return (
    <View style={{ marginTop: 4 }}>
      <Wordmark size="lg" masthead subtitle={subtitle ?? SLOGAN} />
    </View>
  );
}

/**
 * Compact square vermilion seal stamp ("triện đỏ", BẾP VIỆT).
 * Double-bordered vermilion frame with high-contrast vermilion ink on warm paper.
 */
export function VermilionSeal({ label = 'BẾP VIỆT' }: { label?: string }) {
  const { c } = useTheme();
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        borderWidth: 1.5,
        borderColor: c.accent,
        borderRadius: radius.sm,
        backgroundColor: c.surface,
        padding: 2,
      }}>
      <View
        style={{
          borderWidth: 1,
          borderColor: c.accentSoft,
          paddingHorizontal: 6,
          paddingVertical: 2,
          backgroundColor: c.accentSoft,
        }}>
        <T
          style={{
            ...FONT.bold,
            fontSize: 10,
            lineHeight: 13,
            letterSpacing: 0.9,
            color: c.accent,
          }}>
          {label}
        </T>
      </View>
    </View>
  );
}

/** Pure-SVG 8-petal Vietnamese star anise ("hoa hồi") culinary emblem. */
export function StarAniseMark({ size: s = 16, color }: { size?: number; color?: string }) {
  const { c } = useTheme();
  const strokeColor = color ?? c.border;
  const cx = 12;
  const cy = 12;
  return (
    <Svg width={s} height={s} viewBox="0 0 24 24" {...SVG_HIDDEN}>
      <G stroke={strokeColor} strokeWidth={1.35} fill="none" strokeLinecap="round" strokeLinejoin="round">
        {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
          <Path
            key={deg}
            d="M12 10.2 C10.6 7.4 10.8 4.4 12 2.6 C13.2 4.4 13.4 7.4 12 10.2 Z"
            rotation={deg}
            origin={`${cx}, ${cy}`}
          />
        ))}
      </G>
      <Circle cx={cx} cy={cy} r={1.8} fill={c.accent} />
    </Svg>
  );
}

function DividerRuleSide({ borderColor, hairlineColor }: { borderColor: string; hairlineColor: string }) {
  return (
    <View style={{ flex: 1, gap: 2, justifyContent: 'center' }}>
      <View style={{ height: 1, backgroundColor: borderColor }} />
      <View style={{ height: 1, backgroundColor: hairlineColor }} />
    </View>
  );
}

function DividerFretTick({ color }: { color: string }) {
  return (
    <Svg width={12} height={10} viewBox="0 0 12 10" {...SVG_HIDDEN}>
      <Path d="M1 2h9v6H5V5h2" stroke={color} strokeWidth={1.1} fill="none" strokeLinecap="square" />
    </Svg>
  );
}

/**
 * Pure-SVG Vietnamese "hoa hồi" (star anise) + "hồi văn" hairline double-rule divider.
 */
export function StarAniseDivider({ label }: { label?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <DividerFretTick color={c.border} />
      <DividerRuleSide borderColor={c.border} hairlineColor={c.hairline} />
      <StarAniseMark size={15} />
      {label ? (
        <T v="small" style={{ color: c.herb, ...FONT.semibold, flexShrink: 1, textAlign: 'center' }}>
          {label}
        </T>
      ) : null}
      <DividerRuleSide borderColor={c.border} hairlineColor={c.hairline} />
      <DividerFretTick color={c.border} />
    </View>
  );
}

/** Subtle open-margin banana-leaf & rice-stalk botanical line-art (never behind text). */
export function BotanicalCornerMark() {
  const { c } = useTheme();
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{ position: 'absolute', right: 10, bottom: 8, opacity: 0.14 }}>
      <Svg width={68} height={54} viewBox="0 0 68 54">
        <Path
          d="M8 46 C22 36 38 22 60 8 M16 41 C22 28 32 20 44 16 M26 34 C34 33 44 29 53 22 M36 26 C40 18 48 13 57 10"
          stroke={c.herb}
          strokeWidth={1.4}
          fill="none"
          strokeLinecap="round"
        />
        <Path
          d="M16 41 C12 31 18 20 30 14 C41 9 52 8 60 8 C58 18 52 28 42 35 C31 43 21 45 16 41 Z"
          stroke={c.border}
          strokeWidth={1.1}
          fill="none"
        />
      </Svg>
    </View>
  );
}

export function BrandHeroPhoto({ height = 200 }: { height?: number }) {
  const { c } = useTheme();
  return (
    <Image
      source={FOOD_PHOTOS.table}
      contentFit="cover"
      accessibilityLabel="Mâm cơm gia đình Việt Nam nhiều món dọn sẵn trên bàn ăn"
      style={{ width: '100%', height, backgroundColor: c.surfaceAlt }}
    />
  );
}
