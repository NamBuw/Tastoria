import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { type ComponentRef, Fragment, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  Easing,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextStyle,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { api, ApiError, call, isCode, type Schemas } from '@/api/client';
import { errorText } from '@/api/errors';
import { useSession } from '@/auth/session';
import { ChatComposer } from '@/components/ChatComposer';
import { Icon, type IconName, SVG_HIDDEN } from '@/components/domain';
import { TabEnter } from '@/components/tabMotion';
import { Button, Card, T } from '@/components/ui';
import { type Chat, chatGroup, type ChatMessage, searchChats, turnsForRequest, useAssistantChats } from '@/lib/assistantChats';
import { uuid } from '@/lib/ids';
import { PANTRY_HREF } from '@/lib/nav';
import { groupLotsByIngredient } from '@/lib/pantryDisplay';
import { usePhonePortrait } from '@/lib/usePhonePortrait';
import { qk, useLots } from '@/lib/queries';
import { useReveal } from '@/lib/useReveal';
import { FONT, isCompactRail, RAIL, space, TABLET_MIN, useContentColumn, useScaled, useTheme } from '@/theme';

/** Largest size of the framed chat on tablets and web. */
const FRAME_MAX = { width: 1180, height: 900 } as const;
/** Wall left visible around the frame, so its shadow has somewhere to fall. */
const FRAME_MARGIN = { x: RAIL.gap, top: 28, bottom: 40 } as const;
/** From this frame width the chat list starts open. */
const SIDEBAR_OPEN_FROM = 900;
/** Web only: the search field shows no browser focus ring. */
const NO_RING = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null;
/** Reading width of messages and composer inside the chat. */
const READING_MAX = 780;

const STARTERS: readonly { icon: IconName; text: string }[] = [
  { icon: 'pot', text: 'Tối nay nấu gì với đồ trong tủ?' },
  { icon: 'clock', text: 'Món canh nào nấu dưới 20 phút?' },
  { icon: 'book', text: 'Hướng dẫn nấu Trứng đúc thịt với đồ tôi có' },
  { icon: 'sparkle', text: 'Cho tôi công thức beefsteak Wellington' },
];

/**
 * Trợ lý bếp (ML module B): a chat with an agent that reads the fridge, ranks dishes (module A), reads catalog
 * recipes and checks the ingredients of dishes outside the catalog. Chats are stored on this device only.
 *
 * Tablets and web: one frame hung on a warm wall, like a picture. Its size depends on the window only: opening the
 * chat list takes room from the chat beside it, the frame stays as it is. Phones: no frame, the chat sits
 * straight on the page, and the whole page slides right to uncover the list.
 */
export default function AssistantScreen() {
  const { c } = useTheme();
  const k = useScaled();
  const { user } = useSession();
  const store = useAssistantChats(user?.id);
  const win = useWindowDimensions();
  const safe = useSafeAreaInsets();
  const col = useContentColumn();
  const framed = win.width >= TABLET_MIN && !isCompactRail(win.height);
  // Same gap between the rail and the frame as between the frame and the window's right edge.
  const left = RAIL.left + RAIL.width + FRAME_MARGIN.x + safe.left;
  const right = FRAME_MARGIN.x + safe.right;
  const frameWidth = Math.min(FRAME_MAX.width, win.width - left - right);
  const listWidth = k(frameWidth >= SIDEBAR_OPEN_FROM ? 280 : 236);

  const [listOpen, setListOpen] = useState(framed && frameWidth >= SIDEBAR_OPEN_FROM);
  const [searchFirst, setSearchFirst] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  // The chat pane restarts when the user picks a chat or a new one, not when its first message creates the chat.
  const [paneKey, setPaneKey] = useState('new-0');
  const [query, setQuery] = useState('');
  usePhonePortrait();

  const pick = (id: string | null) => {
    setActiveId(id);
    setPaneKey(id ?? `new-${uuid()}`);
  };
  const openList = (search: boolean) => {
    setSearchFirst(search);
    setListOpen(true);
  };
  const panel = (close: () => void, after: () => void) => (
    <Sidebar
      phone={!framed}
      chats={store.chats}
      activeId={activeId}
      query={query}
      autoFocusSearch={framed && searchFirst}
      onQuery={setQuery}
      onPick={(id) => {
        pick(id);
        after();
      }}
      onNew={() => {
        pick(null);
        after();
      }}
      onDelete={(id) => {
        store.remove(id);
        if (id === activeId) setActiveId(null);
      }}
      onClose={close}
    />
  );
  const chat = (
    <ChatPane
      key={paneKey}
      framed={framed}
      chat={store.get(activeId)}
      onOpenList={() => {
        Keyboard.dismiss();
        setDrawerOpen(true);
      }}
      onNew={() => pick(null)}
      consent={store.consent}
      onConsent={store.setConsent}
      onCreate={(m) => {
        const made = store.create(m);
        setActiveId(made.id);
        return made.id;
      }}
      onUpdate={store.update}
      getChat={store.get}
    />
  );

  return (
    <View testID="screen-assistant" style={{ flex: 1, backgroundColor: c.bg }}>
      {framed ? <Wall /> : null}
      <TabEnter>
        {framed ? (
          <View style={[styles.wall, { paddingLeft: left, paddingRight: right, paddingTop: FRAME_MARGIN.top, paddingBottom: FRAME_MARGIN.bottom + safe.bottom }]}>
            <ChatFrame width={frameWidth}>
              <SidePanel open={listOpen} width={listWidth} strip={k(60)}>
                {listOpen ? (
                  panel(() => setListOpen(false), () => {})
                ) : (
                  <View style={{ alignItems: 'center', gap: k(6), paddingVertical: k(12) }}>
                    <IconBtn icon="sidebar" label="Mở lịch sử trò chuyện" onPress={() => openList(false)} testID="assistant-sidebar-open" />
                    <IconBtn icon="edit" label="Trò chuyện mới" onPress={() => pick(null)} testID="assistant-new-icon" />
                    <IconBtn icon="search" label="Tìm đoạn chat" onPress={() => openList(true)} testID="assistant-search-icon" />
                  </View>
                )}
              </SidePanel>
              {chat}
            </ChatFrame>
          </View>
        ) : (
          <SlidePage open={drawerOpen} onClosed={() => setDrawerOpen(false)} panel={(close) => panel(close, close)}>
            <View style={{ flex: 1, paddingLeft: col.left - space.lg, paddingRight: col.right - space.lg }}>{chat}</View>
          </SlidePage>
        )}
      </TabEnter>
    </View>
  );
}

// ---- frame -------------------------------------------------------------------------------------------------------

/** Warm wall behind the frame. */
function Wall() {
  const { c } = useTheme();
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" {...SVG_HIDDEN}>
      <Defs>
        <LinearGradient id="chatWall" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={c.authTop} />
          <Stop offset="1" stopColor={c.authBottom} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#chatWall)" />
    </Svg>
  );
}

function ChatFrame({ width, children }: { width: number; children: ReactNode }) {
  const { c, scheme } = useTheme();
  const k = useScaled();
  const r = k(14);
  // The shadow sits on an outer view: the inner one clips its children to the rounded corners.
  return (
    <View testID="assistant-frame" style={{ width, flex: 1, maxHeight: FRAME_MAX.height, borderRadius: r, backgroundColor: c.surface, boxShadow: FRAME_SHADOW[scheme] }}>
      <View style={[styles.frame, { borderRadius: r, borderColor: c.hairline }]}>{children}</View>
    </View>
  );
}

/** Contact shadow, drop shadow and a wide soft one below: the frame reads as hanging off the wall. */
const FRAME_SHADOW = {
  light: '0px 2px 4px rgba(59, 42, 32, 0.22), 0px 16px 28px -6px rgba(59, 42, 32, 0.34), 0px 40px 64px -16px rgba(59, 42, 32, 0.46)',
  dark: '0px 2px 4px rgba(0, 0, 0, 0.5), 0px 16px 28px -6px rgba(0, 0, 0, 0.6), 0px 40px 64px -16px rgba(0, 0, 0, 0.8)',
} as const;

/** Left part of the frame: a narrow icon strip, or the chat list. Its width slides; the chat takes what is left. */
function SidePanel({ open, width, strip, children }: { open: boolean; width: number; strip: number; children: ReactNode }) {
  const { c } = useTheme();
  const [v] = useState(() => new Animated.Value(open ? 1 : 0));
  useEffect(() => {
    // Width cannot run on the native driver.
    const anim = Animated.timing(v, { toValue: open ? 1 : 0, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    anim.start();
    return () => anim.stop();
  }, [open, v]);
  return (
    <Animated.View style={[styles.side, { width: v.interpolate({ inputRange: [0, 1], outputRange: [strip, width] }), backgroundColor: c.surfaceAlt, borderRightColor: c.hairline }]}>
      <View style={{ flex: 1, width: open ? width : strip }}>{children}</View>
    </Animated.View>
  );
}

/**
 * Phones: the chat list lies under the page. Opening it slides the page to the right, rounded and dimmed, with a
 * strip still in view; tapping that strip slides it back.
 */
function SlidePage({ open, onClosed, panel, children }: { open: boolean; onClosed: () => void; panel: (close: () => void) => ReactNode; children: ReactNode }) {
  const { c } = useTheme();
  const k = useScaled();
  const { width: screen } = useWindowDimensions();
  const width = Math.min(Math.round(screen * 0.78), k(340));
  const [v] = useState(() => new Animated.Value(0));
  const close = useCallback(
    () => Animated.timing(v, { ...SLIDE, toValue: 0 }).start(({ finished }) => (finished ? onClosed() : undefined)),
    [v, onClosed],
  );
  useEffect(() => {
    if (open) Animated.timing(v, { ...SLIDE, toValue: 1 }).start();
  }, [open, v]);
  useEffect(() => {
    if (!open) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => back.remove();
  }, [open, close]);
  const corner = open ? { borderTopLeftRadius: k(30), borderBottomLeftRadius: k(30) } : null;
  return (
    <View style={{ flex: 1, overflow: 'hidden', backgroundColor: open ? c.surface : c.bg }}>
      {open ? <View style={[styles.under, { width }]}>{panel(close)}</View> : null}
      <Animated.View
        style={[
          { flex: 1, backgroundColor: c.bg, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, width] }) }] },
          corner,
          open ? { boxShadow: '-6px 0px 30px rgba(28, 20, 15, 0.22)' } : null,
        ]}>
        <View style={[{ flex: 1, overflow: 'hidden' }, corner]}>
          {children}
          {open ? (
            <Animated.View style={[StyleSheet.absoluteFill, { opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0, 0.55] }), backgroundColor: c.bg }]}>
              <Pressable testID="assistant-sidebar-close" accessibilityRole="button" accessibilityLabel="Đóng lịch sử trò chuyện" onPress={close} style={{ flex: 1 }} />
            </Animated.View>
          ) : null}
        </View>
      </Animated.View>
    </View>
  );
}

const SLIDE = { duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' };

// ---- sidebar -----------------------------------------------------------------------------------------------------

function Sidebar({
  phone,
  chats,
  activeId,
  query,
  autoFocusSearch,
  onQuery,
  onPick,
  onNew,
  onDelete,
  onClose,
}: {
  /** Phone layout: title with a search button, then the list, and a floating new-chat button at the foot. */
  phone: boolean;
  chats: Chat[];
  activeId: string | null;
  query: string;
  autoFocusSearch: boolean;
  onQuery: (q: string) => void;
  onPick: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const { c } = useTheme();
  const k = useScaled();
  const found = useMemo(() => searchChats(chats, query), [chats, query]);
  const rows = useMemo(() => {
    const out: ({ kind: 'group'; label: string } | { kind: 'chat'; chat: Chat })[] = [];
    let last = '';
    for (const ch of found) {
      const g = chatGroup(ch.updatedAt);
      if (g !== last) out.push({ kind: 'group', label: g });
      last = g;
      out.push({ kind: 'chat', chat: ch });
    }
    return out;
  }, [found]);

  const [searching, setSearching] = useState(!!query);
  const search = (
    <View
      style={[
        styles.search,
        { height: k(phone ? 46 : 42), borderRadius: k(phone ? 23 : 12), borderColor: c.hairline, backgroundColor: c.surface, paddingHorizontal: k(12) },
        phone ? { flex: 1 } : null,
      ]}>
      <Icon name="search" size={16} color={c.muted} />
      <TextInput
        testID="assistant-search"
        accessibilityLabel="Tìm đoạn chat"
        autoFocus={phone || autoFocusSearch}
        value={query}
        onChangeText={onQuery}
        placeholder="Tìm đoạn chat"
        placeholderTextColor={c.muted}
        autoCapitalize="none"
        style={{ flex: 1, minWidth: 0, height: '100%', ...FONT.regular, fontSize: k(phone ? 16 : 15), color: c.text, ...NO_RING }}
      />
    </View>
  );
  const list = (
    <FlatList
      data={rows}
      keyExtractor={(r) => (r.kind === 'group' ? `g-${r.label}` : r.chat.id)}
      style={{ flex: 1 }}
      contentContainerStyle={phone ? { paddingBottom: k(84) } : null}
      keyboardShouldPersistTaps="handled"
      ListEmptyComponent={
        <Text style={{ ...FONT.regular, fontSize: k(phone ? 16 : 14), lineHeight: k(phone ? 23 : 20), color: c.muted, padding: k(8) }}>
          {query ? 'Không thấy đoạn chat nào khớp.' : 'Các cuộc chat sẽ được lưu ở đây để bạn mở lại và hỏi tiếp.'}
        </Text>
      }
      renderItem={({ item }) =>
        item.kind === 'group' ? (
          <Text style={{ ...FONT.semibold, fontSize: k(phone ? 13 : 12), color: c.muted, paddingHorizontal: k(8), paddingTop: k(12), paddingBottom: k(4) }}>
            {item.label}
          </Text>
        ) : (
          <ChatRow
            chat={item.chat}
            phone={phone}
            active={item.chat.id === activeId}
            onPress={() => onPick(item.chat.id)}
            onDelete={() => onDelete(item.chat.id)}
          />
        )
      }
    />
  );

  if (phone) {
    return (
      <View testID="assistant-sidebar" style={{ flex: 1, paddingHorizontal: k(12), paddingTop: k(6), gap: k(8) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(8), minHeight: k(54) }}>
          {searching ? (
            search
          ) : (
            <Text accessibilityRole="header" numberOfLines={1} style={{ flex: 1, paddingLeft: k(8), ...FONT.display, fontSize: k(24), color: c.text }}>
              Trợ lý bếp
            </Text>
          )}
          <IconBtn
            round
            icon={searching ? 'close' : 'search'}
            label={searching ? 'Thôi tìm' : 'Tìm đoạn chat'}
            testID="assistant-search-icon"
            onPress={() => {
              if (searching) onQuery('');
              setSearching(!searching);
            }}
          />
        </View>
        {list}
        <Pressable
          testID="assistant-new"
          accessibilityRole="button"
          accessibilityLabel="Đoạn chat mới"
          onPress={onNew}
          style={({ pressed }) => [
            styles.row,
            styles.newPill,
            { left: k(16), bottom: k(16), height: k(52), borderRadius: k(26), paddingHorizontal: k(22), backgroundColor: pressed ? c.accentDisplay : c.accent },
          ]}>
          <Icon name="edit" size={20} color={c.onAccent} />
          <Text style={{ ...FONT.semibold, fontSize: k(17), color: c.onAccent }}>Đoạn chat</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <View testID="assistant-sidebar" style={{ flex: 1, padding: k(12), gap: k(10) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(8) }}>
        <IconBtn icon="sidebar" label="Đóng thanh bên" onPress={onClose} testID="assistant-sidebar-close" />
        <Text numberOfLines={1} style={{ flex: 1, ...FONT.display, fontSize: k(18), color: c.text }}>
          Trợ lý bếp
        </Text>
      </View>
      <Pressable
        testID="assistant-new"
        accessibilityRole="button"
        onPress={onNew}
        style={({ pressed }) => [
          styles.row,
          styles.newChat,
          { height: k(44), borderRadius: k(12), borderColor: c.glow, backgroundColor: pressed ? c.accentSoft : c.surface },
        ]}>
        <Icon name="plus" size={18} color={c.accent} />
        <Text style={{ ...FONT.semibold, fontSize: k(15), color: c.accent }}>Cuộc chat mới</Text>
      </Pressable>
      {search}
      {list}
    </View>
  );
}

function ChatRow({ chat, phone, active, onPress, onDelete }: { chat: Chat; phone: boolean; active: boolean; onPress: () => void; onDelete: () => void }) {
  const { c } = useTheme();
  const k = useScaled();
  const [hover, setHover] = useState(false);
  // The delete button sits beside the row's button, not inside it: web does not allow nested buttons.
  return (
    <View style={[styles.row, { borderRadius: k(10), paddingRight: k(8), backgroundColor: active ? c.accentSoft : hover ? c.surfaceAlt : 'transparent' }]}>
      <Pressable
        testID="assistant-chat-row"
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        accessibilityLabel={chat.title}
        onPress={onPress}
        onHoverIn={() => setHover(true)}
        onHoverOut={() => setHover(false)}
        style={({ pressed }) => ({ flex: 1, minWidth: 0, paddingVertical: k(phone ? 12 : 8), paddingLeft: k(8), opacity: pressed ? 0.6 : 1 })}>
        <Text numberOfLines={1} style={{ ...FONT.medium, fontSize: k(phone ? 17 : 14), color: c.text }}>
          {chat.title}
        </Text>
      </Pressable>
      {active || hover ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Xoá ${chat.title}`}
          onPress={onDelete}
          onHoverIn={() => setHover(true)}
          onHoverOut={() => setHover(false)}
          hitSlop={8}
          testID="assistant-chat-delete">
          <Icon name="trash" size={16} color={c.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

function IconBtn({ icon, label, onPress, testID, round }: { icon: IconName; label: string; onPress: () => void; testID?: string; /** Raised circle (phones). */ round?: boolean }) {
  const { c } = useTheme();
  const k = useScaled();
  const [hover, setHover] = useState(false);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      hitSlop={4}
      style={({ pressed }) => [
        styles.iconBtn,
        { width: k(42), height: k(42), borderRadius: k(12), backgroundColor: pressed || hover ? c.accentSoft : 'transparent' },
        round ? [styles.round, { width: k(46), height: k(46), borderRadius: k(23), borderColor: c.hairline, backgroundColor: pressed ? c.accentSoft : c.surfaceCard }] : null,
      ]}>
      <Icon name={icon} size={21} color={c.text} />
    </Pressable>
  );
}

// ---- chat ------------------------------------------------------------------------------------------------------------

function ChatPane({
  framed,
  chat,
  onOpenList,
  onNew,
  consent,
  onConsent,
  onCreate,
  onUpdate,
  getChat,
}: {
  framed: boolean;
  chat: Chat | null;
  onOpenList: () => void;
  onNew: () => void;
  consent: boolean | null;
  onConsent: (v: boolean) => void;
  onCreate: (m: ChatMessage) => string;
  onUpdate: (id: string, f: (c: Chat) => Chat) => void;
  getChat: (id: string | null) => Chat | null;
}) {
  const { c } = useTheme();
  const k = useScaled();
  const router = useRouter();
  const lots = useLots();
  const pantryCount = useMemo(() => (lots.data ? groupLotsByIngredient(lots.data.items).length : null), [lots.data]);
  const [draft, setDraft] = useState('');
  const chatId = useRef<string | null>(chat?.id ?? null);
  // One question at a time, known at once: `ask.isPending` only changes on the next render.
  const sending = useRef(false);
  const list = useRef<FlatList<ChatMessage>>(null);
  const messages = chat?.messages ?? [];
  // The answer that just arrived is written out bit by bit; older ones are simply there.
  const [revealId, setRevealId] = useState<string | null>(null);
  // Follow the newest text until the reader scrolls up, and again once they return to the end.
  const follow = useRef(true);
  const last = useRef({ y: 0, height: 0 });
  const empty = messages.length === 0;
  const ground = framed ? c.surface : c.bg;

  // The keyboard's overlap is counted from the window's top, so the pane needs to know where it starts.
  const pane = useRef<ComponentRef<typeof View>>(null);
  const [paneTop, setPaneTop] = useState(0);
  const measure = () => pane.current?.measureInWindow((_x, y) => setPaneTop(Math.round(y)));
  const [stageHeight, setStageHeight] = useState(0);
  const [dockHeight, setDockHeight] = useState(k(120));
  // Keyboard open or a low window: only the greeting still fits beside the composer.
  const low = stageHeight > 0 && stageHeight < k(framed ? 440 : 400);

  const ask = useMutation({
    mutationFn: async (id: string) => {
      const turns = turnsForRequest(getChat(id)?.messages ?? []);
      const memory = getChat(id)?.memory ?? null;
      return call(api.POST('/assistant/messages', { body: { messages: turns, share_with_external_ai: true, memory } }));
    },
    onSuccess: (r, id) => {
      const m: ChatMessage = {
        id: uuid(),
        role: 'assistant',
        content: r.reply,
        at: Date.now(),
        recipes: r.recipes,
        tools: r.tools_used.map((t) => t.summary_vi),
        nutrition: r.nutrition ?? null,
        suggestion: r.profile_suggestion ?? null,
      };
      setRevealId(m.id);
      onUpdate(id, (ch) => ({ ...ch, updatedAt: m.at, memory: r.memory ?? ch.memory ?? null, messages: [...ch.messages, m] }));
    },
    onError: (e, id) => {
      const text = isCode(e, 'service_unavailable')
        ? 'Trợ lý bếp chưa được bật trên máy chủ (thiếu khoá NVIDIA NIM). Nhờ quản trị viên cấu hình TASTORIA_NIM_API_KEY.'
        : e instanceof ApiError
          ? errorText(e)
          : 'Không gửi được tin nhắn. Kiểm tra kết nối rồi thử lại.';
      const m: ChatMessage = { id: uuid(), role: 'assistant', content: text, at: Date.now(), error: true };
      onUpdate(id, (ch) => ({ ...ch, updatedAt: m.at, messages: [...ch.messages, m] }));
    },
    onSettled: () => {
      sending.current = false;
    },
  });

  const send = (text: string) => {
    const t = text.trim();
    if (!t || sending.current || ask.isPending || !consent) return;
    sending.current = true;
    const m: ChatMessage = { id: uuid(), role: 'user', content: t, at: Date.now() };
    let id = chatId.current;
    if (id && getChat(id)) onUpdate(id, (ch) => ({ ...ch, updatedAt: m.at, messages: [...ch.messages, m] }));
    else id = chatId.current = onCreate(m);
    setDraft('');
    follow.current = true;
    ask.mutate(id);
  };

  const retry = () => {
    const id = chatId.current;
    const ch = getChat(id);
    if (!id || !ch) return;
    onUpdate(id, (x) => ({ ...x, messages: x.messages.filter((m, i) => !(m.error && i === x.messages.length - 1)) }));
    ask.mutate(id);
  };

  const starters = empty && consent && !(framed && low) ? <Starters rows={!framed} onPick={send} /> : null;
  const gutter = k(framed ? 24 : 14);

  return (
    <View ref={pane} onLayout={measure} style={{ flex: 1, minWidth: 0 }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={paneTop}>
        {framed ? (
          empty ? null : (
            <View style={[styles.title, { height: k(52), borderBottomWidth: 1, borderBottomColor: c.hairline, paddingHorizontal: gutter }]}>
              <Text accessibilityRole="header" numberOfLines={1} style={{ ...FONT.semibold, fontSize: k(16), color: c.text }}>
                {chat?.title}
              </Text>
            </View>
          )
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(8), height: k(62), paddingHorizontal: gutter }}>
            <IconBtn round icon="menu" label="Mở lịch sử trò chuyện" onPress={onOpenList} testID="assistant-sidebar-open" />
            <Text accessibilityRole="header" numberOfLines={1} style={{ flex: 1, textAlign: 'center', ...FONT.display, fontSize: k(18), color: c.text }}>
              {chat?.title ?? 'Trợ lý bếp'}
            </Text>
            <IconBtn round icon="edit" label="Trò chuyện mới" onPress={onNew} testID="assistant-new-icon" />
          </View>
        )}

        <View style={{ flex: 1 }} onLayout={(e) => setStageHeight(e.nativeEvent.layout.height)}>
          {empty ? null : (
            <FlatList
              ref={list}
              testID="assistant-messages"
              data={messages}
              keyExtractor={(m) => m.id}
              style={StyleSheet.absoluteFill}
              // Messages run on behind the floating composer; the end padding lets the last one clear it.
              contentContainerStyle={[styles.reading, { gap: k(16), paddingHorizontal: gutter + k(6), paddingTop: k(16), paddingBottom: dockHeight + k(16) }]}
              scrollIndicatorInsets={{ bottom: dockHeight }}
              // Not scrollToEnd: it leaves out the end padding, and the last lines would stay behind the composer.
              onContentSizeChange={(_w, h) => {
                if (follow.current) list.current?.scrollToOffset({ offset: Math.max(0, h - stageHeight), animated: false });
              }}
              scrollEventThrottle={32}
              onScroll={(e) => {
                const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
                const left = contentSize.height - layoutMeasurement.height - contentOffset.y;
                if (left < 40) follow.current = true;
                // Content changing height moves the offset too; only a move at the same height is the reader's.
                else if (contentSize.height === last.current.height && contentOffset.y < last.current.y - 2) follow.current = false;
                last.current = { y: contentOffset.y, height: contentSize.height };
              }}
              keyboardDismissMode="interactive"
              keyboardShouldPersistTaps="handled"
              ListFooterComponent={ask.isPending ? <Typing /> : undefined}
              renderItem={({ item, index }) => (
                <Bubble
                  msg={item}
                  reveal={item.id === revealId}
                  onRetry={item.error && index === messages.length - 1 && !ask.isPending ? retry : undefined}
                  onSaved={() =>
                    chatId.current &&
                    onUpdate(chatId.current, (ch) => ({
                      ...ch,
                      messages: ch.messages.map((x) => (x.id === item.id && x.suggestion ? { ...x, suggestion: { ...x.suggestion, saved: true } } : x)),
                    }))
                  }
                />
              )}
            />
          )}

          {/* The composer keeps its place in this tree whether it floats in the middle or at the foot, so typing
              and focus carry on when the first message moves it down. */}
          <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
            <View key="above" pointerEvents={empty ? 'auto' : 'none'} style={{ flex: 1 }}>
              {empty ? (
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={{ flexGrow: 1, justifyContent: framed && consent ? 'flex-end' : 'center', paddingHorizontal: gutter, paddingVertical: k(16), gap: k(20) }}>
                  <Welcome consent={consent} onConsent={onConsent} low={low} />
                </ScrollView>
              ) : null}
            </View>
            <View key="dock" pointerEvents="box-none" onLayout={(e) => setDockHeight(Math.round(e.nativeEvent.layout.height))}>
              {framed ? null : starters}
              {empty ? null : <Fade color={ground} rise={k(28)} />}
              {consent ? (
                <View pointerEvents="box-none" style={[styles.reading, { paddingHorizontal: gutter, paddingTop: k(4), paddingBottom: k(framed ? 14 : 8), gap: k(8) }]}>
                  <ChatComposer
                    variant={framed ? 'card' : 'pill'}
                    value={draft}
                    onChange={setDraft}
                    onSend={send}
                    onFocus={measure}
                    busy={ask.isPending}
                    pantryCount={pantryCount}
                    onAdd={() => router.push('/quet')}
                    onPantry={() => router.push(PANTRY_HREF)}
                  />
                  <Text style={{ ...FONT.regular, fontSize: k(framed ? 12 : 11), color: c.muted, textAlign: 'center' }}>
                    AI có thể sai. Công thức ngoài kho là do AI soạn, chưa kiểm chứng.
                  </Text>
                </View>
              ) : null}
            </View>
            <View key="below" pointerEvents="box-none" style={framed && empty && consent && !low ? { flex: 1, paddingHorizontal: gutter, paddingTop: k(8) } : null}>
              {framed ? starters : null}
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

/** Messages dim as they pass behind the composer. */
function Fade({ color, rise }: { color: string; rise: number }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: -rise, bottom: 0 }}>
      <Svg width="100%" height="100%" {...SVG_HIDDEN}>
        <Defs>
          <LinearGradient id="chatFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={0} />
            <Stop offset="0.3" stopColor={color} stopOpacity={0.6} />
            <Stop offset="0.65" stopColor={color} stopOpacity={1} />
            <Stop offset="1" stopColor={color} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#chatFade)" />
      </Svg>
    </View>
  );
}

function greeting(hour: number): string {
  if (hour >= 4 && hour < 11) return 'Chào buổi sáng';
  if (hour >= 11 && hour < 13) return 'Chào buổi trưa';
  if (hour >= 13 && hour < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

function Welcome({ consent, onConsent, low }: { consent: boolean | null; onConsent: (v: boolean) => void; low: boolean }) {
  const { c } = useTheme();
  const k = useScaled();
  return (
    <View style={{ gap: k(18), alignItems: 'center' }} testID="assistant-welcome">
      <View style={{ alignItems: 'center', gap: k(8) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(10) }}>
          <Icon name="sparkle" size={30} color={c.glow} />
          <Text accessibilityRole="header" style={{ flexShrink: 1, ...FONT.display, fontSize: k(28), lineHeight: k(36), color: c.text }}>
            {greeting(new Date().getHours())}
          </Text>
        </View>
        {low ? null : (
          <Text style={{ ...FONT.regular, fontSize: k(15), lineHeight: k(22), color: c.muted, textAlign: 'center', maxWidth: k(420) }}>
            Mình xem tủ lạnh của bạn trước, rồi gợi ý món và cách nấu theo đúng đồ đang có.
          </Text>
        )}
      </View>
      {consent === false ? (
        <Card style={{ gap: space.sm, maxWidth: k(520) }} testID="assistant-consent">
          <T v="title">Trước khi bắt đầu</T>
          <T v="small">
            Trợ lý bếp dùng dịch vụ AI bên ngoài (NVIDIA NIM). Để trả lời, những thứ sau được gửi tới dịch vụ đó: nội dung trò
            chuyện, tên món và tên nguyên liệu trong tủ lạnh, các giới hạn ăn uống ở dạng việc cần làm (ví dụ “tránh đồ chiên”),
            và năng lượng bữa ăn ở dạng lời (ví dụ “bữa này còn vừa”). Không gửi: tên, email, nhóm dị ứng, cân nặng, chiều cao
            hay số calo mục tiêu của bạn; số calo chỉ hiện trên máy này. Lịch sử trò chuyện chỉ lưu trên máy này.
          </T>
          <Button label="Đồng ý và bắt đầu" testID="assistant-consent-accept" onPress={() => onConsent(true)} />
        </Card>
      ) : null}
    </View>
  );
}

/** Ready-made questions: chips under the card composer, or plain rows right above the phone's. */
function Starters({ rows, onPick }: { rows: boolean; onPick: (t: string) => void }) {
  const { c } = useTheme();
  const k = useScaled();
  if (rows) {
    return (
      <View style={{ paddingHorizontal: k(14), paddingBottom: k(10) }}>
        {STARTERS.map((s) => (
          <Pressable
            key={s.text}
            testID="assistant-starter"
            accessibilityRole="button"
            onPress={() => onPick(s.text)}
            style={({ pressed }) => [styles.row, { minHeight: k(46), gap: k(14), paddingHorizontal: k(10), borderRadius: k(12), backgroundColor: pressed ? c.surfaceAlt : 'transparent' }]}>
            <Icon name={s.icon} size={21} color={c.muted} />
            <Text numberOfLines={1} style={{ flex: 1, ...FONT.medium, fontSize: k(16), color: c.muted }}>
              {s.text}
            </Text>
          </Pressable>
        ))}
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: k(8), justifyContent: 'center' }}>
      {STARTERS.map((s) => (
        <Pressable
          key={s.text}
          testID="assistant-starter"
          accessibilityRole="button"
          onPress={() => onPick(s.text)}
          style={({ pressed }) => [styles.starter, { borderRadius: k(14), paddingVertical: k(10), paddingHorizontal: k(14), borderColor: c.hairline, backgroundColor: pressed ? c.accentSoft : c.surfaceCard }]}>
          <Text style={{ ...FONT.medium, fontSize: k(14), color: c.text }}>{s.text}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Typing() {
  const { c } = useTheme();
  const k = useScaled();
  return (
    <View style={[styles.row, { paddingHorizontal: k(4), paddingTop: k(8) }]} testID="assistant-typing">
      <Icon name="sparkle" size={16} color={c.accent} />
      <Text style={{ ...FONT.medium, fontSize: k(13), color: c.muted }}>Trợ lý đang xem tủ lạnh và soạn trả lời…</Text>
    </View>
  );
}

function Bubble({ msg, reveal, onRetry, onSaved }: { msg: ChatMessage; reveal: boolean; onRetry?: () => void; onSaved: () => void }) {
  const { shown, done } = useReveal(msg.content, reveal);
  const { c } = useTheme();
  const k = useScaled();
  const router = useRouter();
  const mine = msg.role === 'user';
  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', gap: k(6) }} testID={mine ? 'assistant-msg-user' : 'assistant-msg-bot'}>
      {!mine && msg.tools?.length ? (
        <Text style={{ ...FONT.medium, fontSize: k(12), color: c.muted }}>✓ {[...new Set(msg.tools)].join(' · ')}</Text>
      ) : null}
      <View
        style={{
          maxWidth: mine ? '85%' : '100%',
          borderRadius: k(18),
          paddingHorizontal: k(mine ? 14 : 4),
          paddingVertical: k(mine ? 10 : 2),
          backgroundColor: mine ? c.accentSoft : msg.error ? c.warnSoft : 'transparent',
          ...(msg.error ? { paddingHorizontal: k(14), paddingVertical: k(10) } : null),
        }}>
        {mine ? <Text style={{ ...FONT.regular, fontSize: k(15), lineHeight: k(22), color: c.text }}>{msg.content}</Text> : <Markdown text={shown} />}
      </View>
      {done && msg.recipes?.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: k(8) }}>
          {msg.recipes.map((r) => (
            <Pressable
              key={r.id}
              accessibilityRole="link"
              accessibilityLabel={`Xem công thức ${r.name_vi}`}
              onPress={() => router.push({ pathname: '/mon/[id]', params: { id: r.id } })}
              style={({ pressed }) => [styles.recipe, { borderRadius: k(999), paddingHorizontal: k(12), paddingVertical: k(6), borderColor: c.hairline, backgroundColor: pressed ? c.surfaceAlt : c.surfaceCard }]}>
              <Icon name="pot" size={14} color={r.fully_covered ? c.herb : c.accent} />
              <Text style={{ ...FONT.semibold, fontSize: k(13), color: c.text }}>{r.name_vi}</Text>
              {r.covered_share != null ? (
                <Text style={{ ...FONT.medium, fontSize: k(12), color: r.fully_covered ? c.herb : c.muted }}>
                  {r.fully_covered ? 'Đủ đồ' : `${Math.round(r.covered_share * 100)}%`}
                </Text>
              ) : null}
            </Pressable>
          ))}
        </View>
      ) : null}
      {done && msg.nutrition ? <NutritionCard n={msg.nutrition} /> : null}
      {done && msg.suggestion ? <SaveLimits s={msg.suggestion} onSaved={onSaved} /> : null}
      {onRetry ? <Button label="Thử lại" kind="secondary" onPress={onRetry} testID="assistant-retry" /> : null}
    </View>
  );
}

const MEAL_VI = { trua: 'bữa trưa', toi: 'bữa tối' } as const;
const MACRO_VI: Record<string, string> = { dam_g: 'đạm', beo_g: 'béo', bot_g: 'bột', xo_g: 'xơ' };

/** The user's own numbers for today, from the server; the external AI only ever saw words like "còn vừa". */
function NutritionCard({ n }: { n: Schemas['AssistantNutrition'] }) {
  const { c } = useTheme();
  const k = useScaled();
  const fmt = (v: number) => v.toLocaleString('vi-VN');
  const macros = Object.entries(n.da_an_macros ?? {})
    .filter(([key]) => key in MACRO_VI)
    .map(([key, v]) => `${MACRO_VI[key]} ${fmt(v)} g`);
  return (
    <View testID="assistant-nutrition" style={[styles.nutrition, { borderRadius: k(14), padding: k(12), gap: k(4), borderColor: c.hairline, backgroundColor: c.surfaceCard }]}>
      <Text style={{ ...FONT.semibold, fontSize: k(13), color: c.muted }}>Năng lượng hôm nay</Text>
      <Text style={{ ...FONT.semibold, fontSize: k(16), color: c.text }}>
        Đã ăn {fmt(n.da_an_kcal)} kcal{n.muc_tieu_ngay_kcal ? ` / ${fmt(n.muc_tieu_ngay_kcal)} kcal` : ''}
      </Text>
      {n.bua_nay_kcal != null ? (
        <Text style={{ ...FONT.regular, fontSize: k(14), color: c.text }}>
          {MEAL_VI[n.bua]} nên khoảng {fmt(n.bua_nay_kcal)} kcal mỗi người
          {n.con_lai_ngay_kcal != null ? ` · còn ${fmt(Math.max(n.con_lai_ngay_kcal, 0))} kcal cho cả ngày` : ''}
        </Text>
      ) : (
        <Text style={{ ...FONT.regular, fontSize: k(13), color: c.muted }}>Bật dữ liệu sức khoẻ trong Cài đặt để có mục tiêu calo.</Text>
      )}
      {macros.length ? <Text style={{ ...FONT.regular, fontSize: k(13), color: c.muted }}>{macros.join(' · ')}</Text> : null}
    </View>
  );
}

/** "Lưu vào hồ sơ": adds the allergies / fried-food limit said in the chat to the profile, only on the user's tap. */
function SaveLimits({ s, onSaved }: { s: NonNullable<ChatMessage['suggestion']>; onSaved: () => void }) {
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: async () => {
      if (s.allergen_codes.length) {
        const p = await call(api.GET('/me/profile'));
        const codes = [...new Set([...p.allergen_codes, ...s.allergen_codes])];
        await call(api.PUT('/me/allergens', { body: { allergen_codes: codes } }));
      }
      if (s.avoid_fried) {
        const st = await call(api.GET('/me/settings'));
        await call(api.PUT('/me/settings', { body: { burners: st.burners, default_persons: st.default_persons, timezone: st.timezone, avoid_fried: true } }));
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.profile });
      void qc.invalidateQueries({ queryKey: qk.settings });
      onSaved();
    },
  });
  if (s.saved) return <T v="small" tone="muted">✓ Đã lưu vào hồ sơ.</T>;
  return (
    <View style={{ gap: space.xs, alignItems: 'flex-start' }}>
      <Button label={s.text_vi} kind="secondary" onPress={() => save.mutate()} loading={save.isPending} testID="assistant-save-limits" />
      {save.error ? <T v="small" tone="muted">{errorText(save.error)}</T> : null}
    </View>
  );
}

/** Just enough Markdown for cooking answers: headings, **bold**, bullet and numbered lists, paragraphs. */
function Markdown({ text }: { text: string }) {
  const { c } = useTheme();
  const k = useScaled();
  const base = { ...FONT.regular, fontSize: k(15), lineHeight: k(23), color: c.text };
  const inline = (s: string) =>
    s.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
        <Text key={i} style={{ ...FONT.semibold }}>
          {part.slice(2, -2)}
        </Text>
      ) : (
        <Fragment key={i}>{part.replace(/(^|\s)[*_]([^*_]+)[*_](?=\s|$)/g, '$1$2')}</Fragment>
      ),
    );
  return (
    <View style={{ gap: k(4) }}>
      {text.split('\n').map((raw, i) => {
        const line = raw.trimEnd();
        if (!line.trim()) return <View key={i} style={{ height: k(4) }} />;
        const h = /^#{1,4}\s+(.*)$/.exec(line);
        if (h) return <Text key={i} style={{ ...base, ...FONT.display, fontSize: k(17), marginTop: k(4) }}>{inline(h[1])}</Text>;
        const b = /^\s*[-*•]\s+(.*)$/.exec(line);
        if (b)
          return (
            <View key={i} style={{ flexDirection: 'row', gap: k(8), paddingLeft: k(4) }}>
              <Text style={base}>•</Text>
              <Text style={[base, { flex: 1 }]}>{inline(b[1])}</Text>
            </View>
          );
        const n = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
        if (n)
          return (
            <View key={i} style={{ flexDirection: 'row', gap: k(8), paddingLeft: k(2) }}>
              <Text style={[base, { ...FONT.semibold, minWidth: k(18) }]}>{n[1]}.</Text>
              <Text style={[base, { flex: 1 }]}>{inline(n[2])}</Text>
            </View>
          );
        return (
          <Text key={i} style={base}>
            {inline(line)}
          </Text>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wall: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  frame: { flex: 1, flexDirection: 'row', overflow: 'hidden', borderWidth: 1 },
  side: { overflow: 'hidden', borderRightWidth: 1 },
  under: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  title: { alignItems: 'center', justifyContent: 'center' },
  reading: { width: '100%', maxWidth: READING_MAX, alignSelf: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  newChat: { justifyContent: 'center', borderWidth: 1 },
  newPill: { position: 'absolute', boxShadow: '0px 8px 20px rgba(59, 42, 32, 0.28)' },
  round: { borderWidth: 1, boxShadow: '0px 2px 8px rgba(59, 42, 32, 0.1)' },
  iconBtn: { alignItems: 'center', justifyContent: 'center' },
  starter: { borderWidth: 1 },
  recipe: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1 },
  nutrition: { borderWidth: 1, alignSelf: 'stretch', maxWidth: 420 },
});
