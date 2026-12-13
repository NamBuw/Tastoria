import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

const TICK_MS = 30;
/** Characters per second for short answers; long ones go faster so none takes more than about MAX_S. */
const MIN_CPS = 70;
const MAX_S = 8;

/**
 * Writes `text` out little by little, the way chat assistants do, when `active` on first render; otherwise shows
 * all of it. Also shows all at once for people who asked their system for less motion.
 */
export function useReveal(text: string, active: boolean): { shown: string; done: boolean } {
  const [count, setCount] = useState(active ? 0 : text.length);
  const done = count >= text.length;
  useEffect(() => {
    if (done) return;
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((less) => (alive && less ? setCount(text.length) : undefined))
      .catch(() => undefined);
    const step = (Math.max(MIN_CPS, text.length / MAX_S) * TICK_MS) / 1000;
    const timer = setInterval(() => setCount((n) => Math.min(text.length, n + step)), TICK_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [done, text]);
  return { shown: done ? text : closeBold(text.slice(0, Math.floor(count))), done };
}

/** Half-written `**bold` would show its stars until the closing pair arrives: close it early. */
export function closeBold(part: string): string {
  const t = part.replace(/\*+$/, '');
  return (t.match(/\*\*/g)?.length ?? 0) % 2 ? `${t}**` : t;
}
