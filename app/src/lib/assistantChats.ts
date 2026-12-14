import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { Schemas } from '@/api/client';
import { uuid } from '@/lib/ids';
import { getScopedKey } from '@/lib/storage';

/**
 * Trợ lý bếp: conversations live on this device only (the server keeps nothing), per account
 * (`tastoria.u.<id>.assistant.*`, purged on sign-out / account deletion with the other user caches).
 */

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  at: number;
  recipes?: Schemas['AssistantRecipe'][];
  tools?: string[];
  /** The user's own energy today (server numbers, never sent to the external AI). */
  nutrition?: Schemas['AssistantNutrition'] | null;
  /** Limits said in the chat, offered for the profile ("Lưu vào hồ sơ"); `saved` once done. */
  suggestion?: (Schemas['AssistantProfileSuggestion'] & { saved?: boolean }) | null;
  /** The request failed; `content` is the error text and the user's message can be sent again. */
  error?: boolean;
};

export type Chat = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
  /** What the assistant remembers of this chat, signed by the server; sent back with the next question. */
  memory?: string | null;
};

const CHATS = 'assistant.chats.v1';
// v2: the consent text now lists what is sent (dish and ingredient names, limits as actions, energy as words).
const CONSENT = 'assistant.consent.v2';
export const MAX_CHATS = 100;
/** Turns sent with each question, the server's limit: it re-reads them up to its own size budget, and what must last
 * longer (dishes, limits, notes such as "nấu cho 4 người") travels in the signed `memory`. */
export const CONTEXT_TURNS = 40;

export function chatTitle(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > 48 ? `${t.slice(0, 47)}…` : t || 'Trò chuyện mới';
}

function fold(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd');
}

/** Chats whose title or any message contains the query (accents ignored), newest first. */
export function searchChats(chats: Chat[], query: string): Chat[] {
  const q = fold(query.trim());
  const sorted = [...chats].sort((a, b) => b.updatedAt - a.updatedAt);
  if (!q) return sorted;
  return sorted.filter((c) => fold(c.title).includes(q) || c.messages.some((m) => fold(m.content).includes(q)));
}

/** "Hôm nay", "Hôm qua", "7 ngày trước", "Cũ hơn" — the sidebar groups chats like this. */
export function chatGroup(updatedAt: number, now = Date.now()): string {
  const day = (t: number) => Math.floor((t - new Date(t).getTimezoneOffset() * 60_000) / 86_400_000);
  const d = day(now) - day(updatedAt);
  if (d <= 0) return 'Hôm nay';
  if (d === 1) return 'Hôm qua';
  if (d <= 7) return '7 ngày trước';
  return 'Cũ hơn';
}

/** The turns to send: successful messages only, the last CONTEXT_TURNS, starting with a user turn. */
export function turnsForRequest(messages: ChatMessage[]): { role: 'user' | 'assistant'; content: string }[] {
  const ok = messages.filter((m) => !m.error && m.content.trim());
  let recent = ok.slice(-CONTEXT_TURNS);
  while (recent.length && recent[0].role !== 'user') recent = recent.slice(1);
  return recent.map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
}

export function useAssistantChats(userId: string | undefined) {
  const [chats, setChats] = useState<Chat[]>([]);
  const [consent, setConsentState] = useState<boolean | null>(null);
  const [loaded, setLoaded] = useState(false);
  const latest = useRef<Chat[]>([]);

  useEffect(() => {
    let alive = true;
    if (!userId) return;
    (async () => {
      try {
        const [raw, c] = await Promise.all([
          AsyncStorage.getItem(getScopedKey(userId, CHATS)),
          AsyncStorage.getItem(getScopedKey(userId, CONSENT)),
        ]);
        const parsed = raw ? (JSON.parse(raw) as Chat[]) : [];
        if (!alive) return;
        latest.current = Array.isArray(parsed) ? parsed : [];
        setChats(latest.current);
        setConsentState(c === 'yes');
      } catch {
        if (alive) setConsentState(false);
      } finally {
        if (alive) setLoaded(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [userId]);

  const persist = useCallback(
    (next: Chat[]) => {
      const kept = [...next].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_CHATS);
      latest.current = kept;
      setChats(kept);
      if (userId) void AsyncStorage.setItem(getScopedKey(userId, CHATS), JSON.stringify(kept)).catch(() => undefined);
    },
    [userId],
  );

  const create = useCallback(
    (first: ChatMessage): Chat => {
      const chat: Chat = { id: uuid(), title: chatTitle(first.content), createdAt: first.at, updatedAt: first.at, messages: [first] };
      persist([chat, ...latest.current]);
      return chat;
    },
    [persist],
  );

  const update = useCallback(
    (id: string, f: (c: Chat) => Chat) => {
      persist(latest.current.map((c) => (c.id === id ? f(c) : c)));
    },
    [persist],
  );

  const remove = useCallback((id: string) => persist(latest.current.filter((c) => c.id !== id)), [persist]);

  const setConsent = useCallback(
    (v: boolean) => {
      setConsentState(v);
      if (userId) void AsyncStorage.setItem(getScopedKey(userId, CONSENT), v ? 'yes' : 'no').catch(() => undefined);
    },
    [userId],
  );

  const get = useCallback((id: string | null) => (id ? (latest.current.find((c) => c.id === id) ?? null) : null), []);

  return useMemo(
    () => ({ chats, loaded, consent, setConsent, create, update, remove, get }),
    [chats, loaded, consent, setConsent, create, update, remove, get],
  );
}
