import { useId } from 'react';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { SVG_HIDDEN } from './a11y';

export type IngredientArtKind =
  | 'tomato'
  | 'egg'
  | 'tofu'
  | 'cabbage'
  | 'scallion'
  | 'leafy'
  | 'garlic'
  | 'carrot'
  | 'pork'
  | 'poultry'
  | 'seafood'
  | 'fish'
  | 'mushroom'
  | 'fruit'
  | 'dairy'
  | 'grain'
  | 'seasoning';

function tokenizeVi(value: string): string {
  const cleaned = value
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return cleaned ? ` ${cleaned} ` : '';
}

export function resolveIngredientKind(name: string, foodGroupCode?: string | null): IngredientArtKind {
  const hay = tokenizeVi(name);
  const has = (...terms: string[]) => terms.some((term) => hay.includes(` ${term} `));
  const grp = (foodGroupCode ?? '').trim().toLowerCase();
  const isProcessedSpice = has('bột', 'dầu', 'tương', 'xốt', 'sốt', 'mắm', 'giấm', 'rượu', 'nước cốt', 'hạt nêm');

  // 1. Honor catalog food_group_code first so ambiguous Vietnamese names never cross categories.
  if (grp === 'trai_cay') return 'fruit';
  if (grp === 'sua') return 'dairy';
  if (grp === 'thit') return 'pork';
  if (grp === 'gia_cam') return 'poultry';
  if (grp === 'ca') return 'fish';
  if (grp === 'hai_san') return 'seafood';
  if (grp === 'nam') return 'mushroom';
  if (grp === 'trung') return 'egg';
  if (grp === 'ngu_coc' || grp === 'hat') return 'grain';
  if (grp === 'dau_do') {
    if (has('đậu phụ', 'đậu hũ', 'tàu hũ', 'tào phớ')) return 'tofu';
    if (has('sữa đậu nành', 'sữa bột đậu nành')) return 'dairy';
    return 'grain';
  }
  if (grp === 'gia_vi' || grp === 'dau_mo' || grp === 'gia_vi_dong_vat' || grp === 'do_an_vat') {
    if (!isProcessedSpice && has('tỏi', 'hành tím', 'hành khô', 'củ hành', 'hành tây', 'gừng', 'riềng', 'củ nghệ', 'nghệ')) {
      return 'garlic';
    }
    if (!isProcessedSpice && has('sả', 'lá chanh', 'hành lá', 'hành hoa', 'hẹ')) {
      return 'scallion';
    }
    return 'seasoning';
  }
  if (grp === 'rau_la' || grp === 'rau_thom') {
    if (has('bắp cải', 'cải thảo', 'cải tím', 'cải xoăn', 'cải bắp')) return 'cabbage';
    if (
      has(
        'hành lá',
        'hành hoa',
        'hành tươi',
        'lá hẹ',
        'hẹ',
        'hành ngò',
        'ngò rí',
        'rau mùi',
        'rau răm',
        'tía tô',
        'kinh giới',
        'húng quế',
        'húng lủi',
        'thì là',
        'sả',
        'xà lách',
      )
    ) {
      return 'scallion';
    }
    return 'leafy';
  }
  if (grp === 'rau_cu_qua' || grp === 'cu_khoai') {
    if (has('cà chua', 'cà chua bi')) return 'tomato';
    if (has('bắp cải', 'cải thảo', 'cải tím', 'cải xoăn', 'súp lơ', 'bông cải', 'su hào')) return 'cabbage';
    if (has('tỏi', 'hành tím', 'hành khô', 'củ hành', 'hành tây', 'gừng', 'riềng', 'củ nghệ', 'nghệ')) return 'garlic';
    return 'carrot';
  }

  // 2. Fallback when foodGroupCode is absent: accented Vietnamese word-boundary rules only.
  if (!hay) return 'seasoning';
  const isFlour = has('bột mì', 'bột gạo', 'bột nếp', 'bột năng', 'bột ngô', 'bột bắp', 'bột sắn', 'bột yến mạch', 'bột đậu', 'bột chiên');
  if (isProcessedSpice && !isFlour && !has('sữa', 'dưa', 'cà chua')) return 'seasoning';
  if (has('tỏi gà')) return 'poultry';
  if (has('sữa đậu nành', 'sữa', 'sữa tươi', 'sữa chua', 'phô mai', 'phomai', 'kem', 'whipping', 'bơ')) return 'dairy';
  if (has('đậu phụ', 'đậu hũ', 'tàu hũ', 'tào phớ')) return 'tofu';
  if (has('nấm', 'mộc nhĩ')) return 'mushroom';
  if (has('trứng', 'trứng gà', 'trứng vịt', 'trứng cút', 'trứng muối', 'trứng bắc thảo') && !has('mì trứng', 'đậu trứng', 'trứng cá')) {
    return 'egg';
  }
  if (has('cà chua', 'cà chua bi') && !has('tương cà', 'xốt cà')) return 'tomato';
  if (has('bắp cải', 'cải thảo', 'cải tím', 'cải xoăn', 'cải bắp', 'súp lơ', 'bông cải', 'su hào')) return 'cabbage';
  if (
    has(
      'hành lá',
      'hành hoa',
      'hành tươi',
      'lá hẹ',
      'hẹ',
      'hành ngò',
      'ngò rí',
      'rau mùi',
      'rau răm',
      'tía tô',
      'kinh giới',
      'húng quế',
      'húng lủi',
      'thì là',
      'sả',
      'xà lách',
    )
  ) {
    return 'scallion';
  }
  if (has('tỏi', 'hành tím', 'hành khô', 'củ hành', 'hành tây', 'gừng', 'riềng', 'củ nghệ', 'nghệ')) return 'garlic';
  if (
    has(
      'dưa hấu',
      'sầu riêng',
      'quất',
      'nam việt quất',
      'táo',
      'chuối',
      'cam',
      'chanh',
      'quýt',
      'bưởi',
      'xoài',
      'thơm',
      'dứa',
      'nho',
      'dâu tây',
      'ổi',
      'thanh long',
      'lê',
    )
  ) {
    return 'fruit';
  }
  if (
    has(
      'rau',
      'mồng tơi',
      'rau muống',
      'rau ngót',
      'rau cải',
      'cải ngọt',
      'cải xanh',
      'cải thìa',
      'cải chíp',
      'cải bẹ',
      'cải cúc',
      'cải bó xôi',
      'cải làn',
      'cải xoong',
      'rau chân vịt',
      'rau dền',
      'rau cần',
      'giá đỗ',
    )
  ) {
    return 'leafy';
  }
  if (
    has(
      'cà rốt',
      'khoai tây',
      'khoai lang',
      'khoai môn',
      'củ cải',
      'củ dền',
      'bí đỏ',
      'bí ngô',
      'bí xanh',
      'bí đao',
      'mướp',
      'bầu',
      'su su',
      'dưa chuột',
      'dưa leo',
      'cà tím',
      'măng tây',
      'đậu bắp',
      'ớt chuông',
    )
  ) {
    return 'carrot';
  }
  if (has('thịt gà', 'gà', 'ức gà', 'đùi gà', 'cánh gà', 'vịt', 'ngan', 'chim cút', 'bồ câu') && !has('đậu gà')) return 'poultry';
  if (has('tôm', 'mực', 'bạch tuộc', 'cua', 'ghẹ', 'ngao', 'nghêu', 'sò', 'ốc', 'hàu', 'tép', 'hải sản') && !has('mì tôm')) {
    return 'seafood';
  }
  if (has('cá', 'lươn')) return 'fish';
  if (
    has(
      'thịt',
      'bò',
      'bắp bò',
      'gầu nạm',
      'ba chỉ',
      'sườn',
      'nạc vai',
      'nạc dăm',
      'chân giò',
      'chả lụa',
      'giò lụa',
      'xúc xích',
      'lợn',
      'heo',
      'ếch',
      'bầu dục',
      'óc bò',
      'óc lợn',
    )
  ) {
    return 'pork';
  }
  if (
    has(
      'gạo',
      'cơm',
      'bún',
      'phở',
      'miến',
      'mì',
      'bánh mì',
      'bánh tráng',
      'bột mì',
      'bột năng',
      'yến mạch',
      'đậu xanh',
      'đậu đen',
      'đậu đỏ',
      'đậu trắng',
      'đậu gà',
      'đậu phộng',
      'đậu tương',
      'đậu nành',
      'lạc',
      'vừng',
      'mè',
      'hạt điều',
    )
  ) {
    return 'grain';
  }
  return 'seasoning';
}

const STAGE_LIGHT: Record<IngredientArtKind, { bg: string; glow: string; accent: string }> = {
  tomato: { bg: '#FCEBE8', glow: '#F8D4CD', accent: '#C63B2F' },
  egg: { bg: '#FBF2DC', glow: '#F6E2B3', accent: '#C97A16' },
  tofu: { bg: '#F6EFE3', glow: '#EBDEC9', accent: '#8F6A47' },
  cabbage: { bg: '#EAF4E4', glow: '#D5E9CA', accent: '#3D7D47' },
  scallion: { bg: '#E6F4EA', glow: '#CDE8D5', accent: '#2E7D4A' },
  leafy: { bg: '#E4F3E8', glow: '#CBE6D3', accent: '#287246' },
  garlic: { bg: '#F4EEF6', glow: '#E6D9EA', accent: '#825D7B' },
  carrot: { bg: '#FBECE2', glow: '#F6D6C1', accent: '#C95A22' },
  pork: { bg: '#FAEAE9', glow: '#F3D2CF', accent: '#B83D37' },
  poultry: { bg: '#FBEEE4', glow: '#F5D9C4', accent: '#BA5C2F' },
  seafood: { bg: '#FCEBE6', glow: '#F7D3C9', accent: '#C44B33' },
  fish: { bg: '#E8F1F6', glow: '#D0E3ED', accent: '#396B85' },
  mushroom: { bg: '#F5EDE4', glow: '#E8D8C8', accent: '#825736' },
  fruit: { bg: '#FCECE9', glow: '#F7D5CE', accent: '#C23D36' },
  dairy: { bg: '#EAF2FA', glow: '#D3E5F6', accent: '#356FA8' },
  grain: { bg: '#F9F1DF', glow: '#EFE0BE', accent: '#9B6F2B' },
  seasoning: { bg: '#FAF0E1', glow: '#F1DDC0', accent: '#AD6626' },
};

const STAGE_DARK: Record<IngredientArtKind, { bg: string; glow: string; accent: string }> = {
  tomato: { bg: '#32201D', glow: '#472B27', accent: '#F07163' },
  egg: { bg: '#322B1E', glow: '#463C27', accent: '#F2B84B' },
  tofu: { bg: '#2C2721', glow: '#3D352C', accent: '#D7B996' },
  cabbage: { bg: '#212E24', glow: '#2E4232', accent: '#7BCB88' },
  scallion: { bg: '#1E2D24', glow: '#2B4033', accent: '#6FC98C' },
  leafy: { bg: '#1D2C23', glow: '#294032', accent: '#6DC789' },
  garlic: { bg: '#2B242F', glow: '#3D3343', accent: '#D1A6C9' },
  carrot: { bg: '#33241C', glow: '#493327', accent: '#F29356' },
  pork: { bg: '#311F1F', glow: '#462B2B', accent: '#EB7873' },
  poultry: { bg: '#32241D', glow: '#473227', accent: '#ED9868' },
  seafood: { bg: '#32211D', glow: '#482E28', accent: '#F28668' },
  fish: { bg: '#1E2A32', glow: '#2A3B47', accent: '#7AB8D6' },
  mushroom: { bg: '#2E251F', glow: '#41342B', accent: '#CFA076' },
  fruit: { bg: '#32201E', glow: '#472C29', accent: '#ED746D' },
  dairy: { bg: '#1E2833', glow: '#2B3A4A', accent: '#7EB7EB' },
  grain: { bg: '#30291E', glow: '#443928', accent: '#DFB164' },
  seasoning: { bg: '#30251C', glow: '#443426', accent: '#E59C54' },
};

export function ingredientStageTone(
  kind: IngredientArtKind,
  scheme: 'light' | 'dark',
): { bg: string; glow: string; accent: string } {
  return scheme === 'dark' ? STAGE_DARK[kind] : STAGE_LIGHT[kind];
}

export function IngredientArt({
  name,
  foodGroupCode,
  size = 56,
}: {
  name: string;
  foodGroupCode?: string | null;
  size?: number;
}) {
  const kind = resolveIngredientKind(name, foodGroupCode);
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');

  const shadow = (
    <Path d="M14 55.5 A18 3.8 0 1 0 50 55.5 A18 3.8 0 1 0 14 55.5 Z" fill="#2A1B14" opacity={0.13} />
  );

  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" {...SVG_HIDDEN}>
      {kind === 'tomato' ? (
        <G>
          <Defs>
            <LinearGradient id={`tm-b-${uid}`} x1="18%" y1="12%" x2="82%" y2="92%">
              <Stop offset="0%" stopColor="#FF715B" />
              <Stop offset="48%" stopColor="#E44232" />
              <Stop offset="100%" stopColor="#A9241B" />
            </LinearGradient>
            <LinearGradient id={`tm-l-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#6EC56E" />
              <Stop offset="100%" stopColor="#266E36" />
            </LinearGradient>
          </Defs>
          {shadow}
          <Path
            d="M32 16 C20 14, 10 22, 10 35 C10 47, 19.5 54.5, 32 54.5 C44.5 54.5, 54 47, 54 35 C54 22, 44 14, 32 16 Z"
            fill={`url(#tm-b-${uid})`}
          />
          <Path d="M21 21 C16.5 24, 15 30, 16.5 34.5" stroke="#FFF4F2" strokeWidth={3.2} strokeLinecap="round" opacity={0.55} fill="none" />
          <Circle cx={22} cy={38} r={1.8} fill="#FFF4F2" opacity={0.45} />
          <Path
            d="M32 18 C27 12, 20 13, 17 17 C22 17.5, 26.5 18.5, 30 21 C26 22, 24 25, 25 27.5 C28 25, 30.5 23, 32 21.5 C33.5 23, 36 25, 39 27.5 C40 25, 38 22, 34 21 C37.5 18.5, 42 17.5, 47 17 C44 13, 37 12, 32 18 Z"
            fill={`url(#tm-l-${uid})`}
          />
          <Path d="M32 18 C32.2 13.5, 34 10.5, 36.5 9" stroke="#2D6A37" strokeWidth={2.8} strokeLinecap="round" fill="none" />
        </G>
      ) : null}

      {kind === 'egg' ? (
        <G>
          <Defs>
            <LinearGradient id={`eg-s-${uid}`} x1="20%" y1="10%" x2="85%" y2="90%">
              <Stop offset="0%" stopColor="#FFFBF2" />
              <Stop offset="55%" stopColor="#F5E2C8" />
              <Stop offset="100%" stopColor="#DFBE97" />
            </LinearGradient>
            <LinearGradient id={`eg-y-${uid}`} x1="25%" y1="15%" x2="80%" y2="85%">
              <Stop offset="0%" stopColor="#FFD54F" />
              <Stop offset="55%" stopColor="#FFA726" />
              <Stop offset="100%" stopColor="#E66C00" />
            </LinearGradient>
          </Defs>
          {shadow}
          <Path
            d="M27 12 C18.5 12, 12 24, 12 35.5 C12 45.5, 18.5 52.5, 27 52.5 C35.5 52.5, 42 45.5, 42 35.5 C42 24, 35.5 12, 27 12 Z"
            fill={`url(#eg-s-${uid})`}
          />
          <Path d="M21 19 C17.5 23, 16.5 28.5, 17.2 33" stroke="#FFFFFF" strokeWidth={2.8} strokeLinecap="round" opacity={0.68} fill="none" />
          <Path
            d="M28 43.5 C26.5 34.5, 33 27.5, 42.5 28.5 C50 29.2, 55.5 36.5, 53.5 44 C51.5 51.5, 43.5 54.5, 36.5 53.5 C31.5 52.8, 29 49, 28 43.5 Z"
            fill="#FFFFFF"
            stroke="#EAD7BF"
            strokeWidth={1.3}
          />
          <Circle cx={41.5} cy={41.5} r={8.2} fill={`url(#eg-y-${uid})`} />
          <Path d="M38 38 C39.5 36.2, 42.2 35.8, 44 37" stroke="#FFF9E6" strokeWidth={2.2} strokeLinecap="round" opacity={0.75} fill="none" />
        </G>
      ) : null}

      {kind === 'tofu' ? (
        <G>
          <Defs>
            <LinearGradient id={`tf-t-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#FFFDF8" />
              <Stop offset="100%" stopColor="#F5EBDC" />
            </LinearGradient>
            <LinearGradient id={`tf-f-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <Stop offset="0%" stopColor="#EFE1CA" />
              <Stop offset="100%" stopColor="#DCC5A4" />
            </LinearGradient>
          </Defs>
          {shadow}
          <Path d="M12 31 L31 23 L52 30 L33 38.5 Z" fill={`url(#tf-t-${uid})`} stroke="#E8D8C2" strokeWidth={0.8} />
          <Path d="M12 31 L33 38.5 L33 53 L12 45 Z" fill="#F4E8D6" />
          <Path d="M33 38.5 L52 30 L52 44.5 L33 53 Z" fill={`url(#tf-f-${uid})`} />
          <Path d="M21 19 L37 12.5 L50 18 L34 25 Z" fill="#FFFDF9" stroke="#EBDDCA" strokeWidth={0.8} />
          <Path d="M21 19 L34 25 L34 35.5 L21 29.5 Z" fill="#F8EFE0" />
          <Path d="M34 25 L50 18 L50 28.5 L34 35.5 Z" fill="#E3CEB0" />
          <Circle cx={27} cy={42} r={1.2} fill="#CBB08C" opacity={0.55} />
          <Circle cx={21} cy={38.5} r={0.9} fill="#CBB08C" opacity={0.45} />
          <Path d="M28 16.5 L42 15.5" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" opacity={0.75} />
        </G>
      ) : null}

      {kind === 'cabbage' ? (
        <G>
          <Defs>
            <LinearGradient id={`cb-o-${uid}`} x1="15%" y1="10%" x2="85%" y2="95%">
              <Stop offset="0%" stopColor="#8FD47E" />
              <Stop offset="55%" stopColor="#4CAF50" />
              <Stop offset="100%" stopColor="#266D36" />
            </LinearGradient>
            <LinearGradient id={`cb-i-${uid}`} x1="20%" y1="0%" x2="80%" y2="100%">
              <Stop offset="0%" stopColor="#EAF6DC" />
              <Stop offset="100%" stopColor="#AEDB89" />
            </LinearGradient>
          </Defs>
          {shadow}
          <Circle cx={32} cy={34} r={20} fill={`url(#cb-o-${uid})`} />
          <Path
            d="M14 29 C17 17, 29 14, 38 19 C32 23, 28 31, 29 42 C21 43, 14 37, 14 29 Z"
            fill={`url(#cb-i-${uid})`}
            opacity={0.85}
          />
          <Path
            d="M49 26 C53 35, 48 49, 34 52 C26 53.5, 19 49, 17 43 C24 44, 34 40, 41 32 C44.5 28, 46.5 26, 49 26 Z"
            fill="#3B8D44"
          />
          <Path d="M26 50 C25 41, 29 33, 37 25" stroke="#D9F0C5" strokeWidth={2.3} strokeLinecap="round" fill="none" />
          <Path d="M35 51 C36 44, 41 37, 46 33" stroke="#9ED582" strokeWidth={2} strokeLinecap="round" fill="none" />
          <Path d="M20 22 C23 19, 27 17.5, 31 18" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" opacity={0.5} fill="none" />
        </G>
      ) : null}

      {kind === 'scallion' ? (
        <G>
          <Defs>
            <LinearGradient id={`sc-g-${uid}`} x1="100%" y1="0%" x2="0%" y2="100%">
              <Stop offset="0%" stopColor="#6BD072" />
              <Stop offset="62%" stopColor="#2F8E46" />
              <Stop offset="100%" stopColor="#F5F3DF" />
            </LinearGradient>
          </Defs>
          {shadow}
          <Path d="M44 10 C38 19, 30 30, 20 43" stroke={`url(#sc-g-${uid})`} strokeWidth={5.2} strokeLinecap="round" fill="none" />
          <Path d="M51 15 C42 24, 33 34, 24 47" stroke={`url(#sc-g-${uid})`} strokeWidth={5.2} strokeLinecap="round" fill="none" />
          <Path d="M54 25 C44 32, 34 39, 27 50" stroke={`url(#sc-g-${uid})`} strokeWidth={4.8} strokeLinecap="round" fill="none" />
          <Rect x={16} y={40.5} width={8} height={13} rx={4} transform="rotate(-38 20 47)" fill="#F9F4E3" />
          <Rect x={20.4} y={43.2} width={7.2} height={11.6} rx={3.6} transform="rotate(-38 24 49)" fill="#EFE6CE" />
          <Path d="M15.5 51 L13 54 M19 52.5 L16.5 55.5 M22.5 53 L20.5 56" stroke="#B79E82" strokeWidth={1.3} strokeLinecap="round" />
          <Path d="M29 33 L35 39" stroke="#D99B52" strokeWidth={3} strokeLinecap="round" />
          <Path d="M42 14 L34 24" stroke="#B7F0BA" strokeWidth={1.6} strokeLinecap="round" opacity={0.7} />
        </G>
      ) : null}

      {kind === 'leafy' ? (
        <G>
          <Defs>
            <LinearGradient id={`lf-a-${uid}`} x1="15%" y1="10%" x2="85%" y2="95%">
              <Stop offset="0%" stopColor="#72D173" />
              <Stop offset="55%" stopColor="#359546" />
              <Stop offset="100%" stopColor="#1D6231" />
            </LinearGradient>
            <LinearGradient id={`lf-b-${uid}`} x1="0%" y1="10%" x2="100%" y2="90%">
              <Stop offset="0%" stopColor="#8DE082" />
              <Stop offset="100%" stopColor="#2D8040" />
            </LinearGradient>
          </Defs>
          {shadow}
          <Path
            d="M32 51 C24 41, 14 34, 14 21 C14 13, 21 10, 27 13 C33 16, 36 27, 34 45 Z"
            fill={`url(#lf-b-${uid})`}
          />
          <Path
            d="M31 50 C31 35, 36 22, 46 16 C51.5 13, 55 18, 52.5 26 C49.5 36, 41 44, 33 50 Z"
            fill={`url(#lf-a-${uid})`}
          />
          <Path d="M32 52 C30 43, 25 32, 21 20" stroke="#D5F2C9" strokeWidth={2.4} strokeLinecap="round" fill="none" />
          <Path d="M32 52 C35 42, 41 31, 47 22" stroke="#BCEAB1" strokeWidth={2.2} strokeLinecap="round" fill="none" />
          <Path d="M23 26 L18 23 M26 33 L20 31 M41 33 L46 31" stroke="#BCEAB1" strokeWidth={1.4} strokeLinecap="round" opacity={0.85} />
        </G>
      ) : null}

      {kind === 'garlic' ? (
        <G>
          <Defs>
            <LinearGradient id={`gl-b-${uid}`} x1="25%" y1="10%" x2="75%" y2="95%">
              <Stop offset="0%" stopColor="#FFFDF9" />
              <Stop offset="58%" stopColor="#F0E4D8" />
              <Stop offset="100%" stopColor="#D6BFC8" />
            </LinearGradient>
          </Defs>
          {shadow}
          <Path
            d="M32 10 C30 16, 26 20, 20 24 C13 28.5, 12 40, 17 47 C21 52, 27 53, 32 53 C37 53, 43 52, 47 47 C52 40, 51 28.5, 44 24 C38 20, 34 16, 32 10 Z"
            fill={`url(#gl-b-${uid})`}
          />
          <Path d="M26 22 C21 29, 20 40, 24 51" stroke="#C5A6B4" strokeWidth={1.6} strokeLinecap="round" fill="none" opacity={0.65} />
          <Path d="M38 22 C43 29, 44 40, 40 51" stroke="#C5A6B4" strokeWidth={1.6} strokeLinecap="round" fill="none" opacity={0.65} />
          <Path d="M32 18 C32 29, 32 41, 32 52" stroke="#D5BAC6" strokeWidth={1.4} strokeLinecap="round" fill="none" opacity={0.55} />
          <Path d="M29 53 L28 55.5 M32 53 L32 56 M35 53 L36 55.5" stroke="#9A7E72" strokeWidth={1.4} strokeLinecap="round" />
          <Path d="M24 27 C21 31, 20 35, 20.5 39" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" opacity={0.75} fill="none" />
        </G>
      ) : null}

      {kind === 'carrot' ? (
        <G>
          <Defs>
            <LinearGradient id={`cr-b-${uid}`} x1="15%" y1="15%" x2="85%" y2="85%">
              <Stop offset="0%" stopColor="#FFA24C" />
              <Stop offset="50%" stopColor="#F46C22" />
              <Stop offset="100%" stopColor="#C8460C" />
            </LinearGradient>
          </Defs>
          {shadow}
          <Path
            d="M42 20 C39 14, 42 9, 46 8.5 M44 22 C47 16, 52 13, 55 15.5 M41 23 C45 22, 51 23, 53 26.5"
            stroke="#369249"
            strokeWidth={3.2}
            strokeLinecap="round"
            fill="none"
          />
          <Path
            d="M36.5 19.5 C42 18.5, 46.5 23, 45 28.5 C40.5 39, 25 49.5, 14 53.5 C11.5 54.4, 9.8 52.6, 10.8 50.2 C15 39.5, 25.5 24, 36.5 19.5 Z"
            fill={`url(#cr-b-${uid})`}
          />
          <Path d="M31 28 L35 32 M24 36 L27.5 39.5 M18 44 L20.5 46.5" stroke="#B63D0A" strokeWidth={1.6} strokeLinecap="round" opacity={0.55} />
          <Path d="M35 23.5 C31 26.5, 27.5 30, 25 33" stroke="#FFD6AE" strokeWidth={2.2} strokeLinecap="round" opacity={0.65} fill="none" />
        </G>
      ) : null}

      {kind === 'pork' ? (
        <G>
          <Defs>
            <LinearGradient id={`pk-m-${uid}`} x1="15%" y1="10%" x2="85%" y2="90%">
              <Stop offset="0%" stopColor="#F27A74" />
              <Stop offset="55%" stopColor="#D84A43" />
              <Stop offset="100%" stopColor="#9C2622" />
            </LinearGradient>
            <LinearGradient id={`pk-f-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#FFF5F3" />
              <Stop offset="100%" stopColor="#F7D5CE" />
            </LinearGradient>
          </Defs>
          {shadow}
          <Path
            d="M14 27 C13 18, 23 13, 35 14 C46 15, 53 22, 52 33 C51 44, 42 50.5, 29 50 C18 49.5, 14.5 38, 14 27 Z"
            fill={`url(#pk-f-${uid})`}
          />
          <Path
            d="M17.5 27.5 C17 20.5, 25 16.8, 35 17.8 C44 18.8, 48.5 24.5, 48 33 C47.3 42, 40 46.5, 29.5 46 C20.5 45.6, 18 36, 17.5 27.5 Z"
            fill={`url(#pk-m-${uid})`}
          />
          <Path d="M24 26 C28 24, 33 27, 38 25" stroke="#FFDAD6" strokeWidth={2.2} strokeLinecap="round" fill="none" opacity={0.85} />
          <Path d="M23 36 C28 34.5, 34 38, 40 35.5" stroke="#FFDAD6" strokeWidth={2} strokeLinecap="round" fill="none" opacity={0.8} />
          <Circle cx={27} cy={31} r={3} fill="#FFF5F3" />
          <Circle cx={27} cy={31} r={1.2} fill="#E6B9B4" />
        </G>
      ) : null}

      {kind === 'poultry' ? (
        <G>
          <Defs>
            <LinearGradient id={`pl-m-${uid}`} x1="15%" y1="15%" x2="85%" y2="85%">
              <Stop offset="0%" stopColor="#FBB88D" />
              <Stop offset="55%" stopColor="#E77D55" />
              <Stop offset="100%" stopColor="#BD4F2E" />
            </LinearGradient>
          </Defs>
          {shadow}
          <Path d="M39 24 L48 15" stroke="#F8EFE2" strokeWidth={5.5} strokeLinecap="round" />
          <Circle cx={49} cy={13.5} r={3} fill="#FFF8EE" />
          <Circle cx={52} cy={16.5} r={3} fill="#F4E6D3" />
          <Path
            d="M14 33 C11 39.5, 14 48.5, 22 50.5 C30 52.5, 38 46.5, 42 36 C44 30.5, 43 24, 38.5 21.5 C33 18.5, 23.5 22.5, 17.5 28.5 Z"
            fill={`url(#pl-m-${uid})`}
          />
          <Path d="M21 31 C24.5 27, 29 25.5, 33 26.5" stroke="#FFE5D4" strokeWidth={2.5} strokeLinecap="round" opacity={0.7} fill="none" />
        </G>
      ) : null}

      {kind === 'seafood' ? (
        <G>
          <Defs>
            <LinearGradient id={`sf-b-${uid}`} x1="15%" y1="10%" x2="85%" y2="90%">
              <Stop offset="0%" stopColor="#FFA480" />
              <Stop offset="52%" stopColor="#EA5C38" />
              <Stop offset="100%" stopColor="#B8351B" />
            </LinearGradient>
          </Defs>
          {shadow}
          <Path d="M40 16 C46 13, 52 14, 54 17 M40 18 C47 18, 52 21, 53 24" stroke="#D95E3D" strokeWidth={1.4} strokeLinecap="round" fill="none" />
          <Path
            d="M44 21 C44 14.5, 36 12, 27 14 C16 16.5, 11 26.5, 14.5 36.5 C17.5 45, 27 49.5, 37 47.5 L42 52 L45 45.5 L39 42 C32 43, 25 40.5, 23 34 C21.5 28.5, 25.5 23, 33 22 C37.5 21.5, 41 23, 44 21 Z"
            fill={`url(#sf-b-${uid})`}
          />
          <Path d="M24 15.5 L26.5 22 M16.5 21.5 L22.5 26 M14 31 L21 32 M20 42 L26 38.5" stroke="#FFD6C6" strokeWidth={1.6} strokeLinecap="round" opacity={0.8} />
          <Circle cx={39.5} cy={17.8} r={1.6} fill="#2A1B14" />
        </G>
      ) : null}

      {kind === 'fish' ? (
        <G>
          <Defs>
            <LinearGradient id={`fs-b-${uid}`} x1="20%" y1="15%" x2="80%" y2="85%">
              <Stop offset="0%" stopColor="#6AA4C4" />
              <Stop offset="52%" stopColor="#467E9E" />
              <Stop offset="100%" stopColor="#DFEBF2" />
            </LinearGradient>
          </Defs>
          {shadow}
          <Path d="M26 22 C29 15.5, 36 14.5, 40 20 Z" fill="#467E9E" />
          <Path d="M45 32 L54.5 23.5 L52 33 L54.5 42.5 Z" fill="#3D708E" />
          <Path
            d="M10 33 C16 22.5, 32 19, 47 32 C32 45, 16 42.5, 10 33 Z"
            fill={`url(#fs-b-${uid})`}
          />
          <Path d="M21 26.5 C23.5 31, 23.5 35.5, 21 39.5" stroke="#E8F3F8" strokeWidth={1.8} strokeLinecap="round" fill="none" opacity={0.85} />
          <Circle cx={16.5} cy={31.2} r={1.8} fill="#1F3442" />
          <Circle cx={16} cy={30.7} r={0.6} fill="#FFFFFF" />
        </G>
      ) : null}

      {kind === 'mushroom' ? (
        <G>
          <Defs>
            <LinearGradient id={`ms-c-${uid}`} x1="20%" y1="10%" x2="85%" y2="90%">
              <Stop offset="0%" stopColor="#D39262" />
              <Stop offset="60%" stopColor="#A6653C" />
              <Stop offset="100%" stopColor="#724022" />
            </LinearGradient>
            <LinearGradient id={`ms-s-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#FFF9F1" />
              <Stop offset="100%" stopColor="#DFCDB9" />
            </LinearGradient>
          </Defs>
          {shadow}
          <Path d="M21 32 L33 32 L35 50.5 C35 52.5, 19 52.5, 19 50.5 Z" fill={`url(#ms-s-${uid})`} />
          <Path d="M11 33 C11 20, 19 14, 27.5 14 C36 14, 44 20, 44 33 Z" fill={`url(#ms-c-${uid})`} />
          <Path d="M11.5 33 A16 3 0 1 0 43.5 33 A16 3 0 1 0 11.5 33 Z" fill="#E6D2BC" />
          <Circle cx={21} cy={22} r={2} fill="#FFF3E4" opacity={0.65} />
          <Circle cx={31} cy={19.5} r={1.5} fill="#FFF3E4" opacity={0.55} />
          <Path d="M40 39 L48 39 L49.5 51.5 C49.5 53, 38.5 53, 38.5 51.5 Z" fill="#F4E9DA" />
          <Path d="M35 39.5 C35 32, 39.5 28.5, 44.5 28.5 C49.5 28.5, 53.5 32, 53.5 39.5 Z" fill="#B5754A" />
        </G>
      ) : null}

      {kind === 'fruit' ? (
        <G>
          <Defs>
            <LinearGradient id={`fr-b-${uid}`} x1="18%" y1="12%" x2="82%" y2="90%">
              <Stop offset="0%" stopColor="#FF7961" />
              <Stop offset="55%" stopColor="#DF4134" />
              <Stop offset="100%" stopColor="#A6221B" />
            </LinearGradient>
          </Defs>
          {shadow}
          <Path
            d="M32 19 C24 15.5, 12 20, 12 33 C12 46, 20 53.5, 27 53 C29.5 52.8, 31 51.5, 32 51.5 C33 51.5, 34.5 52.8, 37 53 C44 53.5, 52 46, 52 33 C52 20, 40 15.5, 32 19 Z"
            fill={`url(#fr-b-${uid})`}
          />
          <Path d="M32 19 C32 14, 33.5 10.5, 35.5 9" stroke="#6D4C41" strokeWidth={2.5} strokeLinecap="round" fill="none" />
          <Path d="M33 14 C38 9.5, 45 11, 46 16 C41.5 17.5, 36.5 16.5, 33 14 Z" fill="#52B055" />
          <Path d="M20 24.5 C17.5 27.5, 16.5 32.5, 17.5 37" stroke="#FFF4F2" strokeWidth={2.8} strokeLinecap="round" opacity={0.6} fill="none" />
        </G>
      ) : null}

      {kind === 'dairy' ? (
        <G>
          <Defs>
            <LinearGradient id={`dr-b-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#FFFFFF" />
              <Stop offset="100%" stopColor="#DCEBF8" />
            </LinearGradient>
            <LinearGradient id={`dr-l-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#66B2F0" />
              <Stop offset="100%" stopColor="#3B82C4" />
            </LinearGradient>
          </Defs>
          {shadow}
          <Path
            d="M25 11 L39 11 L39 16 L45 24.5 L45 50.5 C45 52.5, 43.5 53.5, 41.5 53.5 L22.5 53.5 C20.5 53.5, 19 52.5, 19 50.5 L19 24.5 L25 16 Z"
            fill={`url(#dr-b-${uid})`}
            stroke="#C7DDF0"
            strokeWidth={1.1}
          />
          <Rect x={24} y={9.5} width={16} height={5} rx={2} fill="#4692D4" />
          <Rect x={19.5} y={30} width={25} height={13} fill={`url(#dr-l-${uid})`} />
          <Circle cx={32} cy={36.5} r={3.2} fill="#FFFFFF" opacity={0.9} />
          <Path d="M22.5 26 L22.5 48" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" opacity={0.8} />
        </G>
      ) : null}

      {kind === 'grain' ? (
        <G>
          <Defs>
            <LinearGradient id={`gr-b-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <Stop offset="0%" stopColor="#A87452" />
              <Stop offset="100%" stopColor="#6D452D" />
            </LinearGradient>
          </Defs>
          {shadow}
          <Path d="M16 32 C16 20, 48 20, 48 32 Z" fill="#FFFDF7" stroke="#EAE0CE" strokeWidth={1} />
          <Circle cx={25} cy={27} r={1.6} fill="#EDE0C9" />
          <Circle cx={32} cy={24.5} r={1.6} fill="#EDE0C9" />
          <Circle cx={38} cy={28} r={1.5} fill="#EDE0C9" />
          <Path d="M13 32 L51 32 C50 45, 43 52, 32 52 C21 52, 14 45, 13 32 Z" fill={`url(#gr-b-${uid})`} />
          <Path d="M23 51.5 L41 51.5" stroke="#53321F" strokeWidth={3} strokeLinecap="round" />
          <Path d="M19 37 C21 43, 25 47, 30 48.5" stroke="#D5A686" strokeWidth={2} strokeLinecap="round" opacity={0.55} fill="none" />
        </G>
      ) : null}

      {kind === 'seasoning' ? (
        <G>
          <Defs>
            <LinearGradient id={`sn-g-${uid}`} x1="15%" y1="0%" x2="85%" y2="100%">
              <Stop offset="0%" stopColor="#F5BD60" />
              <Stop offset="55%" stopColor="#DB7D27" />
              <Stop offset="100%" stopColor="#9C4D11" />
            </LinearGradient>
          </Defs>
          {shadow}
          <Rect x={27} y={9.5} width={10} height={6} rx={2} fill="#8F6342" />
          <Path
            d="M26 15.5 L38 15.5 L38 21.5 C44 24.5, 45.5 30, 45.5 36.5 L45.5 49 C45.5 51.8, 43.3 53.5, 40.5 53.5 L23.5 53.5 C20.7 53.5, 18.5 51.8, 18.5 49 L18.5 36.5 C18.5 30, 20 24.5, 26 21.5 Z"
            fill={`url(#sn-g-${uid})`}
          />
          <Rect x={21} y={32} width={22} height={13} rx={3} fill="#FFF8EE" />
          <Path d="M26 37.5 L38 37.5 M28 41 L36 41" stroke="#C47D3B" strokeWidth={1.8} strokeLinecap="round" opacity={0.75} />
          <Path d="M22.5 26 C21.2 30, 21.2 42, 21.8 47" stroke="#FFF4DC" strokeWidth={2} strokeLinecap="round" opacity={0.55} fill="none" />
        </G>
      ) : null}
    </Svg>
  );
}
