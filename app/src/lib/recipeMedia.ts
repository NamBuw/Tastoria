import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ImageSource } from 'expo-image';
import { useSyncExternalStore } from 'react';

import { API_URL } from '@/api/client';
import { type FoodPhotoSource, recipePhotoFor } from '@/components/Brand';

export const MEDIA_ORIGIN = API_URL.replace(/\/api\/v1\/?$/, '');
export const RECIPE_MEDIA_MANIFEST_URL = `${MEDIA_ORIGIN}/media/recipes/manifest.json`;

const STORAGE_KEY = 'tastoria.recipe_media_manifest.v1';
const TTL_MS = 5 * 60 * 1000;
const VALID_FILENAME_RE = /^[a-z0-9][a-z0-9-]*\.webp$/;

export type RecipeMediaManifest = {
  v: string;
  by_name: Record<string, string>;
};

export function normalizeRecipeKey(name: string): string {
  return name.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
}

function isJest(): boolean {
  return typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);
}

function sanitizeManifest(raw: unknown): RecipeMediaManifest | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as { v?: unknown; by_name?: unknown };
  if (!rec.by_name || typeof rec.by_name !== 'object' || Array.isArray(rec.by_name)) return null;

  const v = typeof rec.v === 'string' ? rec.v.trim() : '';
  const cleanByName = Object.create(null) as Record<string, string>;
  for (const [rawKey, rawFile] of Object.entries(rec.by_name as Record<string, unknown>)) {
    if (typeof rawFile !== 'string' || !VALID_FILENAME_RE.test(rawFile)) continue;
    const key = normalizeRecipeKey(rawKey);
    if (!key) continue;
    cleanByName[key] = rawFile;
  }
  return { v, by_name: cleanByName };
}

let currentManifest: RecipeMediaManifest | null = null;
let hydrated = false;
let hydratingPromise: Promise<void> | null = null;
let lastFetchedAt = 0;
let inflightRefresh: Promise<RecipeMediaManifest | null> | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((fn) => fn());
}

async function hydrateFromStorage(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = sanitizeManifest(JSON.parse(raw));
      if (parsed && !currentManifest) {
        currentManifest = parsed;
        emit();
      }
    }
  } catch {
    // Silently ignore corrupted cache or unavailable storage.
  } finally {
    hydrated = true;
  }
}

export async function refreshRecipeMediaManifest(force = false): Promise<RecipeMediaManifest | null> {
  if (!force && lastFetchedAt > 0 && Date.now() - lastFetchedAt < TTL_MS) {
    return currentManifest;
  }
  if (inflightRefresh) {
    return inflightRefresh;
  }
  inflightRefresh = (async () => {
    try {
      if (typeof fetch !== 'function') return currentManifest;
      const res = await fetch(RECIPE_MEDIA_MANIFEST_URL);
      if (!res.ok) return currentManifest;
      const data: unknown = await res.json();
      const parsed = sanitizeManifest(data);
      if (!parsed) return currentManifest;
      currentManifest = parsed;
      try {
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
      } catch {
        // Silently ignore storage persistence failures.
      }
      emit();
      return parsed;
    } catch {
      // Silently ignore network errors, 404s, or malformed JSON.
      return currentManifest;
    } finally {
      lastFetchedAt = Date.now();
      inflightRefresh = null;
    }
  })();
  return inflightRefresh;
}

function bootstrapOnce(): void {
  if (isJest()) return;
  if (!hydrated && !hydratingPromise) {
    hydratingPromise = hydrateFromStorage().finally(() => {
      hydratingPromise = null;
      void refreshRecipeMediaManifest(false);
    });
    return;
  }
  if (hydrated && (lastFetchedAt === 0 || Date.now() - lastFetchedAt >= TTL_MS)) {
    void refreshRecipeMediaManifest(false);
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  bootstrapOnce();
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): RecipeMediaManifest | null {
  return currentManifest;
}

export function resolveRecipePhoto(
  nameOrSlug?: string | null,
  slot?: string | null,
  methodCode?: string | null,
  manifest?: RecipeMediaManifest | null,
): { source: ImageSource | FoodPhotoSource | null; fallback: FoodPhotoSource | null } {
  const fallback = recipePhotoFor(nameOrSlug, slot, methodCode);
  const activeManifest = manifest === undefined ? currentManifest : manifest;
  if (!nameOrSlug || !activeManifest?.by_name) {
    return { source: fallback, fallback };
  }
  const key = normalizeRecipeKey(nameOrSlug);
  if (!key || !Object.prototype.hasOwnProperty.call(activeManifest.by_name, key)) {
    return { source: fallback, fallback };
  }
  const file = activeManifest.by_name[key];
  if (typeof file !== 'string' || !VALID_FILENAME_RE.test(file)) {
    return { source: fallback, fallback };
  }
  const suffix = activeManifest.v ? `?v=${encodeURIComponent(activeManifest.v)}` : '';
  return {
    source: { uri: `${MEDIA_ORIGIN}/media/recipes/${file}${suffix}` },
    fallback,
  };
}

export function useRecipePhoto(
  nameOrSlug?: string | null,
  slot?: string | null,
  methodCode?: string | null,
): { source: ImageSource | FoodPhotoSource | null; fallback: FoodPhotoSource | null } {
  const manifest = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return resolveRecipePhoto(nameOrSlug, slot, methodCode, manifest);
}

export function __setRecipeMediaManifestForTests(m: RecipeMediaManifest | null): void {
  currentManifest = m ? sanitizeManifest(m) : null;
  emit();
}

export function __resetRecipeMediaForTests(): void {
  currentManifest = null;
  hydrated = false;
  hydratingPromise = null;
  lastFetchedAt = 0;
  inflightRefresh = null;
  emit();
}
