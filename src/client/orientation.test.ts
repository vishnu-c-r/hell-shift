import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isTouchInputDevice,
  requestLandscapeOrientation,
  unlockLandscapeOrientation,
} from './orientation';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('landscape launch', () => {
  it('requests the platform orientation lock from the trusted tap', () => {
    const lock = vi.fn(async () => {});
    vi.stubGlobal('screen', { orientation: { lock } });
    vi.stubGlobal('document', { documentElement: {} });

    requestLandscapeOrientation();

    expect(lock).toHaveBeenCalledWith('landscape');
  });

  it('still requests the lock when fullscreen is rejected by the iframe', async () => {
    const lock = vi.fn(async () => {});
    const requestFullscreen = vi.fn(async () => {
      throw new Error('blocked in iframe');
    });
    vi.stubGlobal('screen', { orientation: { lock } });
    vi.stubGlobal('document', {
      documentElement: { requestFullscreen },
    });

    requestLandscapeOrientation();

    expect(requestFullscreen).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => {
      expect(lock).toHaveBeenCalledWith('landscape');
    });
  });

  it('does nothing when the platform exposes no orientation APIs', () => {
    vi.stubGlobal('screen', {});
    vi.stubGlobal('document', { documentElement: {} });

    expect(() => requestLandscapeOrientation()).not.toThrow();
    expect(() => unlockLandscapeOrientation()).not.toThrow();
  });

  it('releases any lock that was granted', () => {
    const unlock = vi.fn();
    vi.stubGlobal('screen', {
      orientation: { lock: vi.fn(async () => {}), unlock },
    });

    unlockLandscapeOrientation();

    expect(unlock).toHaveBeenCalledTimes(1);
  });

  it('only treats touch-capable devices as mobile', () => {
    vi.stubGlobal('navigator', { maxTouchPoints: 0 });
    vi.stubGlobal('window', {
      matchMedia: () => ({ matches: false }),
    });
    expect(isTouchInputDevice()).toBe(false);

    vi.stubGlobal('window', {
      matchMedia: () => ({ matches: true }),
    });
    expect(isTouchInputDevice()).toBe(true);

    vi.stubGlobal('navigator', { maxTouchPoints: 2 });
    vi.stubGlobal('window', {
      matchMedia: () => ({ matches: false }),
    });
    expect(isTouchInputDevice()).toBe(true);
  });
});
