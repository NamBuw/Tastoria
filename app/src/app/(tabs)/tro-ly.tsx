import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Fragment, useMemo, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { api, ApiError, call, isCode } from '@/api/client';
import { errorText } from '@/api/errors';
import { useSession } from '@/auth/session';
import { Icon } from '@/components/domain';
import { Button, Card, Screen, T } from '@/components/ui';
import { type Chat, chatGroup, type ChatMessage, searchChats, turnsForRequest, useAssistantChats } from '@/lib/assistantChats';
import { uuid } from '@/lib/ids';
import { FONT, space, useContentColumn, useScaled, useTheme } from '@/theme';

/** Sidebar sits beside the chat from this content width; below it, it slides over the chat. */
const INLINE_SIDEBAR_MIN = 760;

const STARTERS = [
  'Tối nay nấu gì với đồ trong tủ?',
  'Món canh nào nấu dưới 20 phút?',
  'Hướng dẫn nấu Trứng đúc thịt với đồ tôi có',
  'Cho tôi công thức beefsteak Wellington',
];

/**
 * Trợ lý bếp (ML module B): a chat with an agent that reads the fridge, ranks dishes (module A), reads catalog
 * recipes and checks the ingredients of dishes outside the catalog. A ChatGPT-like sidebar (new chat, search,
 * recent chats) opens and closes on the left; chats are stored on this device only.
 */
export default function AssistantScreen() {
  const { user } = useSession();
  const store = useAssistantChats(user?.id);
  const col = useContentColumn();
  const inline = col.width >= INLINE_SIDEBAR_MIN;
  const [sidebarOpen, setSidebarOpen] = useState(inline);
  const [activeId, setActiveId] = useState<string | null>(null);
  // The chat pane restarts when the user picks a chat or a new one, not when its first message creates the chat.
  const [paneKey, setPaneKey] = useState('new-0');
  const [query, setQuery] = useState('');
  const active = store.get(activeId);

  const pick = (id: string | null) => {
    setActiveId(id);
    setPaneKey(id ?? `new-${Date.now()}`);
    if (!inline) setSidebarOpen(false);
  };

  const sidebar = (
    <Sidebar
      chats={store.chats}
      activeId={activeId}
      query={query}
      onQuery={setQuery}
      onPick={pick}
      onNew={() => pick(null)}
      onDelete={(id) => {
        store.remove(id);
        if (id === activeId) setActiveId(null);
      }}
      onClose={() => setSidebarOpen(false)}
    />
  );

  return (
    <Screen testID="screen-assistant" scroll={false}>
      <View style={{ flex: 1, flexDirection: 'row', gap: inline && sidebarOpen ? space.lg : 0 }}>
        {inline && sidebarOpen ? <View style={{ width: 280 }}>{sidebar}</View> : null}
        <ChatPane
          key={paneKey}
          chat={active}
          showToggle={!(inline && sidebarOpen)}
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
          onNew={() => pick(null)}
          consent={store.consent}
          onConsent={store.setConsent}
          onCreate={(m) => {
            const c = store.create(m);
            setActiveId(c.id);
            return c.id;
          }}
          onUpdate={store.update}
          getChat={store.get}
        />
        {!inline && sidebarOpen ? (
          <View style={StyleSheet.absoluteFill} testID="assistant-sidebar-overlay">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Đóng lịch sử trò chuyện"
              onPress={() => setSidebarOpen(false)}
              style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(20,14,10,0.35)' }]}
            />
            <View style={{ width: '86%', maxWidth: 340, flex: 1 }}>{sidebar}</View>
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

// ---- sidebar -----------------------------------------------------------------------------------------------------

function Sidebar({
  chats,
  activeId,
  query,
  onQuery,
  onPick,
  onNew,
  onDelete,
  onClose,
}: {
  chats: Chat[];
  activeId: string | null;
  query: string;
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

  return (
    <View
      testID="assistant-sidebar"
      style={[styles.sidebar, { borderRadius: k(20), backgroundColor: c.surfaceCard, borderColor: c.hairline, padding: k(10), gap: k(8) }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <IconBtn icon="sidebar" label="Đóng thanh bên" onPress={onClose} testID="assistant-sidebar-close" />
        <IconBtn icon="edit" label="Trò chuyện mới" onPress={onNew} testID="assistant-new-icon" />
      </View>
      <SideRow icon="plus" label="Trò chuyện mới" onPress={onNew} testID="assistant-new" />
      <View style={[styles.search, { height: k(40), borderRadius: k(12), backgroundColor: c.surfaceAlt, paddingHorizontal: k(10) }]}>
        <Icon name="search" size={16} color={c.muted} />
        <TextInput
          testID="assistant-search"
          accessibilityLabel="Tìm đoạn chat"
          value={query}
          onChangeText={onQuery}
          placeholder="Tìm đoạn chat"
          placeholderTextColor={c.muted}
          autoCapitalize="none"
          style={{ flex: 1, minWidth: 0, height: '100%', ...FONT.regular, fontSize: k(14), color: c.text }}
        />
      </View>
      <FlatList
        data={rows}
        keyExtractor={(r) => (r.kind === 'group' ? `g-${r.label}` : r.chat.id)}
        style={{ flex: 1 }}
        ListEmptyComponent={
          <Text style={{ ...FONT.regular, fontSize: k(13), color: c.muted, padding: k(8) }}>
            {query ? 'Không thấy đoạn chat nào khớp.' : 'Chưa có cuộc trò chuyện nào.'}
          </Text>
        }
        renderItem={({ item }) =>
          item.kind === 'group' ? (
            <Text style={{ ...FONT.semibold, fontSize: k(12), color: c.muted, paddingHorizontal: k(8), paddingTop: k(12), paddingBottom: k(4) }}>
              {item.label}
            </Text>
          ) : (
            <ChatRow chat={item.chat} active={item.chat.id === activeId} onPress={() => onPick(item.chat.id)} onDelete={() => onDelete(item.chat.id)} />
          )
        }
      />
    </View>
  );
}

function ChatRow({ chat, active, onPress, onDelete }: { chat: Chat; active: boolean; onPress: () => void; onDelete: () => void }) {
  const { c } = useTheme();
  const k = useScaled();
  const [hover, setHover] = useState(false);
  return (
    <Pressable
      testID="assistant-chat-row"
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={chat.title}
      onPress={onPress}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      style={({ pressed }) => [
        styles.row,
        { borderRadius: k(10), paddingVertical: k(8), paddingHorizontal: k(8), backgroundColor: active ? c.accentSoft : pressed || hover ? c.surfaceAlt : 'transparent' },
      ]}>
      <Text numberOfLines={1} style={{ flex: 1, ...FONT.medium, fontSize: k(14), color: c.text }}>
        {chat.title}
      </Text>
      {active || hover ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Xoá ${chat.title}`} onPress={onDelete} hitSlop={8} testID="assistant-chat-delete">
          <Icon name="trash" size={16} color={c.muted} />
        </Pressable>
      ) : null}
    </Pressable>
  );
}

function SideRow({ icon, label, onPress, testID }: { icon: 'plus'; label: string; onPress: () => void; testID: string }) {
  const { c } = useTheme();
  const k = useScaled();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, { borderRadius: k(10), padding: k(8), backgroundColor: pressed ? c.surfaceAlt : 'transparent' }]}>
      <Icon name={icon} size={18} color={c.text} />
      <Text style={{ ...FONT.semibold, fontSize: k(14), color: c.text }}>{label}</Text>
    </Pressable>
  );
}

function IconBtn({ icon, label, onPress, testID }: { icon: 'sidebar' | 'edit'; label: string; onPress: () => void; testID?: string }) {
  const { c } = useTheme();
  const k = useScaled();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.iconBtn, { width: k(40), height: k(40), borderRadius: k(10), backgroundColor: pressed ? c.surfaceAlt : 'transparent' }]}>
      <Icon name={icon} size={20} color={c.text} />
    </Pressable>
  );
}

// ---- chat ------------------------------------------------------------------------------------------------------------

function ChatPane({
  chat,
  showToggle,
  onToggleSidebar,
  onNew,
  consent,
  onConsent,
  onCreate,
  onUpdate,
  getChat,
}: {
  chat: Chat | null;
  showToggle: boolean;
  onToggleSidebar: () => void;
  onNew: () => void;
  consent: boolean | null;
  onConsent: (v: boolean) => void;
  onCreate: (m: ChatMessage) => string;
  onUpdate: (id: string, f: (c: Chat) => Chat) => void;
  getChat: (id: string | null) => Chat | null;
}) {
  const { c } = useTheme();
  const k = useScaled();
  const [draft, setDraft] = useState('');
  const chatId = useRef<string | null>(chat?.id ?? null);
  const list = useRef<FlatList<ChatMessage>>(null);
  const messages = chat?.messages ?? [];

  const ask = useMutation({
    mutationFn: async (id: string) => {
      const turns = turnsForRequest(getChat(id)?.messages ?? []);
      return call(api.POST('/assistant/messages', { body: { messages: turns, share_with_external_ai: true } }));
    },
    onSuccess: (r, id) => {
      const m: ChatMessage = {
        id: uuid(),
        role: 'assistant',
        content: r.reply,
        at: Date.now(),
        recipes: r.recipes,
        tools: r.tools_used.map((t) => t.summary_vi),
      };
      onUpdate(id, (ch) => ({ ...ch, updatedAt: m.at, messages: [...ch.messages, m] }));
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
  });

  const send = (text: string) => {
    const t = text.trim();
    if (!t || ask.isPending || !consent) return;
    const m: ChatMessage = { id: uuid(), role: 'user', content: t, at: Date.now() };
    let id = chatId.current;
    if (id && getChat(id)) onUpdate(id, (ch) => ({ ...ch, updatedAt: m.at, messages: [...ch.messages, m] }));
    else id = chatId.current = onCreate(m);
    setDraft('');
    ask.mutate(id);
  };

  const retry = () => {
    const id = chatId.current;
    const ch = getChat(id);
    if (!id || !ch) return;
    onUpdate(id, (x) => ({ ...x, messages: x.messages.filter((m, i) => !(m.error && i === x.messages.length - 1)) }));
    ask.mutate(id);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, minWidth: 0 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(8), marginBottom: k(8) }}>
        {showToggle ? <IconBtn icon="sidebar" label="Mở lịch sử trò chuyện" onPress={onToggleSidebar} testID="assistant-sidebar-open" /> : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="h1" accessibilityRole="header" numberOfLines={1}>
            {chat?.title ?? 'Trợ lý bếp'}
          </T>
        </View>
        {showToggle && chat ? <IconBtn icon="edit" label="Trò chuyện mới" onPress={onNew} /> : null}
      </View>

      <FlatList
        ref={list}
        data={messages}
        keyExtractor={(m) => m.id}
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: k(12), paddingVertical: k(8), flexGrow: 1 }}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Welcome consent={consent} onConsent={onConsent} onPick={send} />}
        ListFooterComponent={ask.isPending ? <Typing /> : undefined}
        renderItem={({ item, index }) => (
          <Bubble msg={item} onRetry={item.error && index === messages.length - 1 && !ask.isPending ? retry : undefined} />
        )}
      />

      {consent ? (
        <View style={[styles.composer, { borderRadius: k(22), borderColor: c.hairline, backgroundColor: c.surfaceCard, paddingLeft: k(16), paddingRight: k(6), paddingVertical: k(6) }]}>
          <TextInput
            testID="assistant-input"
            accessibilityLabel="Hỏi Trợ lý bếp"
            value={draft}
            onChangeText={setDraft}
            placeholder="Hỏi nấu gì, cách nấu, thiếu đồ thì thay gì…"
            placeholderTextColor={c.muted}
            multiline
            maxLength={4000}
            onSubmitEditing={() => send(draft)}
            blurOnSubmit={false}
            onKeyPress={(e) => {
              // Web: Enter sends, Shift+Enter breaks the line.
              const ne = e.nativeEvent as unknown as { key: string; shiftKey?: boolean };
              if (Platform.OS === 'web' && ne.key === 'Enter' && !ne.shiftKey) {
                (e as unknown as { preventDefault?: () => void }).preventDefault?.();
                send(draft);
              }
            }}
            style={{ flex: 1, minWidth: 0, maxHeight: k(140), paddingVertical: k(8), ...FONT.regular, fontSize: k(16), color: c.text }}
          />
          <Pressable
            testID="assistant-send"
            accessibilityRole="button"
            accessibilityLabel="Gửi"
            disabled={!draft.trim() || ask.isPending}
            onPress={() => send(draft)}
            style={[styles.send, { width: k(40), height: k(40), backgroundColor: draft.trim() && !ask.isPending ? c.accent : c.surfaceAlt }]}>
            <Icon name="send" size={18} color={draft.trim() && !ask.isPending ? c.onAccent : c.muted} />
          </Pressable>
        </View>
      ) : null}
      <Text style={{ ...FONT.regular, fontSize: k(11), color: c.muted, textAlign: 'center', marginTop: k(6) }}>
        AI có thể sai. Công thức ngoài kho là do AI soạn, chưa kiểm chứng.
      </Text>
    </KeyboardAvoidingView>
  );
}

function Welcome({ consent, onConsent, onPick }: { consent: boolean | null; onConsent: (v: boolean) => void; onPick: (t: string) => void }) {
  const { c } = useTheme();
  const k = useScaled();
  return (
    <View style={{ flex: 1, justifyContent: 'center', gap: k(16), paddingVertical: k(24) }} testID="assistant-welcome">
      <View style={{ alignItems: 'center', gap: k(8) }}>
        <View style={[styles.avatar, { width: k(56), height: k(56), backgroundColor: c.accentSoft }]}>
          <Icon name="sparkle" size={28} color={c.accent} />
        </View>
        <Text style={{ ...FONT.display, fontSize: k(22), color: c.text, textAlign: 'center' }}>Hôm nay nấu gì?</Text>
        <Text style={{ ...FONT.regular, fontSize: k(14), color: c.muted, textAlign: 'center', maxWidth: 460 }}>
          Trợ lý xem tủ lạnh của bạn trước, rồi gợi ý món và hướng dẫn nấu theo đúng đồ đang có. Món chưa có trong app, trợ lý
          sẽ liệt kê nguyên liệu và hỏi lại bạn có gì.
        </Text>
      </View>
      {consent === false ? (
        <Card style={{ gap: space.sm }} testID="assistant-consent">
          <T v="title">Trước khi bắt đầu</T>
          <T v="small">
            Trợ lý bếp dùng dịch vụ AI bên ngoài (NVIDIA NIM). Để trả lời, nội dung trò chuyện và tên nguyên liệu trong tủ lạnh
            được gửi tới dịch vụ đó; tên, email và dữ liệu sức khoẻ của bạn không được gửi. Lịch sử trò chuyện chỉ lưu trên máy
            này.
          </T>
          <Button label="Đồng ý và bắt đầu" testID="assistant-consent-accept" onPress={() => onConsent(true)} />
        </Card>
      ) : consent ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: k(8), justifyContent: 'center' }}>
          {STARTERS.map((s) => (
            <Pressable
              key={s}
              accessibilityRole="button"
              onPress={() => onPick(s)}
              style={({ pressed }) => [styles.starter, { borderRadius: k(14), padding: k(12), borderColor: c.hairline, backgroundColor: pressed ? c.surfaceAlt : c.surfaceCard }]}>
              <Text style={{ ...FONT.medium, fontSize: k(14), color: c.text }}>{s}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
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

function Bubble({ msg, onRetry }: { msg: ChatMessage; onRetry?: () => void }) {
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
        {mine ? <Text style={{ ...FONT.regular, fontSize: k(15), lineHeight: k(22), color: c.text }}>{msg.content}</Text> : <Markdown text={msg.content} />}
      </View>
      {msg.recipes?.length ? (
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
      {onRetry ? <Button label="Thử lại" kind="secondary" onPress={onRetry} testID="assistant-retry" /> : null}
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
  sidebar: { flex: 1, borderWidth: 1 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: { alignItems: 'center', justifyContent: 'center' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, borderWidth: 1 },
  send: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  avatar: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  starter: { borderWidth: 1, maxWidth: 320 },
  recipe: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1 },
});
