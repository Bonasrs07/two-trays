import { useEffect, useSyncExternalStore } from 'react';
import type { Tray } from './tray';

/** Draws the component again whenever the tray changes. */
export function useTray(tray: Tray): void {
  useSyncExternalStore(tray.subscribe, () => tray.version);
}

const EVERY = 2500;
const PAUSE_AFTER = 10 * 60 * 1000;

/** Keeps a tray in step while the page is being used: at once after a change, and every few seconds. */
export function useSync(tray: Tray): void {
  const { waiting, connected } = tray;

  useEffect(() => {
    if (waiting > 0 && connected) void tray.sync();
  }, [tray, waiting, connected]);

  useEffect(() => {
    let lastUsed = Date.now();
    const used = (): void => void (lastUsed = Date.now());
    const tick = (): void => {
      if (!document.hidden && Date.now() - lastUsed < PAUSE_AFTER) void tray.sync();
    };
    tick();
    const timer = setInterval(tick, EVERY);
    addEventListener('pointerdown', used);
    addEventListener('keydown', used);
    addEventListener('online', tick);
    return () => {
      clearInterval(timer);
      removeEventListener('pointerdown', used);
      removeEventListener('keydown', used);
      removeEventListener('online', tick);
    };
  }, [tray]);
}
