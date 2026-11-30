type OrientationLock = {
  lock: (orientation: 'landscape') => Promise<void> | void;
  unlock?: () => void;
};

const getOrientation = (): OrientationLock | undefined => {
  if (typeof screen === 'undefined') return undefined;
  const candidate: unknown = screen.orientation;
  if (typeof candidate !== 'object' || candidate === null) return undefined;
  const record: Record<string, unknown> = candidate as Record<string, unknown>;
  return typeof record.lock === 'function' ? (candidate as OrientationLock) : undefined;
};

/**
 * Best-effort landscape launch. Reddit's WebView normally rejects both
 * orientation lock and fullscreen from an iframe, but calling them from the
 * trusted tap is the only chance the platform has to honour them. The CSS
 * rotated stage is the fallback when it refuses.
 */
export const isTouchInputDevice = (): boolean =>
  'ontouchstart' in window ||
  navigator.maxTouchPoints > 0 ||
  window.matchMedia('(pointer: coarse)').matches;

export const requestLandscapeOrientation = (target?: HTMLElement): void => {
  const orientation = getOrientation();

  const lock = (): void => {
    if (!orientation) return;
    try {
      const request = orientation.lock('landscape');
      if (request && typeof request.catch === 'function') {
        void request.catch(() => {
          // Expected inside the Reddit iframe; the rotated stage covers it.
        });
      }
    } catch {
      // Orientation lock unsupported (iOS / embedded WebView).
    }
  };

  const element = target ?? document.documentElement;
  const requestFullscreen = element.requestFullscreen;
  if (typeof requestFullscreen === 'function') {
    try {
      const request = requestFullscreen.call(element);
      if (request && typeof request.then === 'function') {
        void request.then(lock, lock);
        return;
      }
    } catch {
      // Fullscreen is usually blocked in an iframe; try the lock directly.
    }
  }

  lock();
};

export const unlockLandscapeOrientation = (): void => {
  const orientation = getOrientation();
  if (!orientation || typeof orientation.unlock !== 'function') return;
  try {
    orientation.unlock();
  } catch {
    // Nothing was locked.
  }
};
