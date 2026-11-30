import { describe, expect, it } from 'vitest';
import { postCreateMenuResponse } from './core/menuUiResponse';
import type { PublishDailyPostResult } from './core/dailyPost';

const allowedKeys = ['navigateTo', 'showToast'];

const published: PublishDailyPostResult = {
  status: 'published',
  postId: 't3_abc',
  permalink: '/r/Hell_Shift/comments/abc/daily_arena/',
  dayKey: '2026-11-30',
  dayNumber: 334,
  arenaName: 'DEAD AIR',
  highlighted: true,
  stickied: true,
};

describe('postCreateMenuResponse', () => {
  it('returns only UiResponse keys for a published post', () => {
    const response = postCreateMenuResponse(published);

    expect(Object.keys(response).every((key) => allowedKeys.includes(key))).toBe(true);
    expect(response.navigateTo).toBe(published.permalink);
    expect(response.showToast).toEqual({
      text: 'Day #334 (DEAD AIR) published — highlighted, guide pinned.',
      appearance: 'success',
    });
  });

  it('reports an existing post without leaking internal status keys', () => {
    const response = postCreateMenuResponse({
      status: 'skipped',
      reason: 'already-published',
      postId: 't3_existing',
      dayKey: '2026-11-30',
    });

    expect(Object.keys(response).every((key) => allowedKeys.includes(key))).toBe(true);
    expect(response.showToast).toContain('t3_existing');
  });

  it('turns publish failures into a visible toast', () => {
    const response = postCreateMenuResponse({
      status: 'error',
      message: 'reddit is down',
    });

    expect(Object.keys(response).every((key) => allowedKeys.includes(key))).toBe(true);
    expect(response.showToast).toMatchObject({ text: expect.stringContaining('reddit is down') });
  });
});
