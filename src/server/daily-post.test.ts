import { describe, expect, it } from 'vitest';
import {
  buildDailyPostTitle,
  buildHowToPlayComment,
  getDailyPostKey,
  publishDailyArenaPost,
  type DailyPost,
  type DailyPostComment,
  type DailyPostRedis,
  type DailyPostReddit,
} from './core/dailyPost';
import { getDailyInfo } from '../shared/daily';

class FakeRedis implements DailyPostRedis {
  readonly values = new Map<string, string>();
  readonly expirations = new Map<string, number>();

  async get(key: string): Promise<string | undefined> {
    return this.values.get(key);
  }

  async set(key: string, value: string): Promise<string> {
    this.values.set(key, value);
    return 'OK';
  }

  async expire(key: string, seconds: number): Promise<void> {
    this.expirations.set(key, seconds);
  }
}

type FakePostOptions = {
  failHighlight?: boolean;
  failComment?: boolean;
};

class FakeReddit implements DailyPostReddit {
  readonly submissions: { title: string; subredditName: string; entry: string }[] = [];
  readonly comments: string[] = [];
  readonly highlights: Date[] = [];
  readonly stickyCalls: (boolean | undefined)[] = [];
  failSubmit = false;

  constructor(private readonly options: FakePostOptions = {}) {}

  async submitCustomPost(options: {
    subredditName: string;
    title: string;
    entry: string;
    textFallback: { text: string };
  }): Promise<DailyPost> {
    if (this.failSubmit) {
      throw new Error('reddit is down');
    }

    this.submissions.push({
      title: options.title,
      subredditName: options.subredditName,
      entry: options.entry,
    });

    const index = this.submissions.length;
    const comment: DailyPostComment = {
      distinguish: async (makeSticky?: boolean) => {
        if (this.options.failComment) {
          throw new Error('not a moderator');
        }
        this.stickyCalls.push(makeSticky);
      },
    };

    return {
      id: `t3_daily${index}`,
      permalink: `/r/hell_shift/comments/daily${index}/`,
      highlight: async (highlightOptions) => {
        if (this.options.failHighlight) {
          throw new Error('highlight rejected');
        }
        const until = highlightOptions?.highlightUntil;
        if (until) {
          this.highlights.push(until);
        }
      },
      addComment: async (commentOptions) => {
        this.comments.push(commentOptions.text);
        return comment;
      },
    };
  }
}

const NOW = new Date('2026-11-29T00:05:00.000Z');

describe('publishDailyArenaPost', () => {
  it('publishes the day post, records it in Redis and pins the guide', async () => {
    const redis = new FakeRedis();
    const reddit = new FakeReddit();

    const result = await publishDailyArenaPost({
      reddit,
      redis,
      subredditName: 'hell_shift',
      now: NOW,
    });

    const daily = getDailyInfo(NOW);

    expect(result.status).toBe('published');
    if (result.status !== 'published') {
      return;
    }

    expect(result.postId).toBe('t3_daily1');
    expect(result.dayKey).toBe('2026-11-29');
    expect(result.arenaName).toBe(daily.arenaName);
    expect(result.highlighted).toBe(true);
    expect(result.stickied).toBe(true);

    expect(reddit.submissions).toHaveLength(1);
    expect(reddit.submissions[0]?.title).toBe(buildDailyPostTitle(daily));
    expect(reddit.submissions[0]?.entry).toBe('default');
    expect(redis.values.get(getDailyPostKey('2026-11-29'))).toBe('t3_daily1');
    expect(redis.expirations.get(getDailyPostKey('2026-11-29'))).toBe(14 * 86400);

    // The highlight expires at the next UTC midnight so yesterday's post
    // stops being featured without any extra cleanup job.
    expect(reddit.highlights).toEqual([new Date('2026-11-30T00:00:00.000Z')]);
    expect(reddit.stickyCalls).toEqual([true]);
    expect(reddit.comments[0]).toContain(`Day #${daily.dayNumber}`);
    expect(reddit.comments[0]).toContain(daily.arenaName);
  });

  it('skips a day that already has a live post', async () => {
    const redis = new FakeRedis();
    const reddit = new FakeReddit();
    redis.values.set(getDailyPostKey('2026-11-29'), 't3_existing');

    const result = await publishDailyArenaPost({
      reddit,
      redis,
      subredditName: 'hell_shift',
      now: NOW,
    });

    expect(result).toEqual({
      status: 'skipped',
      reason: 'already-published',
      postId: 't3_existing',
      dayKey: '2026-11-29',
    });
    expect(reddit.submissions).toHaveLength(0);
  });

  it('lets a moderator publish a fresh post even if one is recorded', async () => {
    const redis = new FakeRedis();
    const reddit = new FakeReddit();
    redis.values.set(getDailyPostKey('2026-11-29'), 't3_existing');

    const result = await publishDailyArenaPost({
      reddit,
      redis,
      subredditName: 'hell_shift',
      now: NOW,
      mode: 'manual',
    });

    expect(result.status).toBe('published');
    expect(reddit.submissions).toHaveLength(1);
    expect(redis.values.get(getDailyPostKey('2026-11-29'))).toBe('t3_daily1');
  });

  it('publishes each UTC day only once', async () => {
    const redis = new FakeRedis();
    const reddit = new FakeReddit();

    const first = await publishDailyArenaPost({
      reddit,
      redis,
      subredditName: 'hell_shift',
      now: NOW,
    });
    const second = await publishDailyArenaPost({
      reddit,
      redis,
      subredditName: 'hell_shift',
      now: new Date('2026-11-29T23:59:00.000Z'),
    });
    const third = await publishDailyArenaPost({
      reddit,
      redis,
      subredditName: 'hell_shift',
      now: new Date('2026-11-30T00:05:00.000Z'),
    });

    expect(first.status).toBe('published');
    expect(second.status).toBe('skipped');
    expect(third.status).toBe('published');
    expect(reddit.submissions).toHaveLength(2);
    expect(redis.values.get(getDailyPostKey('2026-11-30'))).toBe('t3_daily2');
  });

  it('still publishes when highlighting is rejected', async () => {
    const redis = new FakeRedis();
    const reddit = new FakeReddit({ failHighlight: true });

    const result = await publishDailyArenaPost({
      reddit,
      redis,
      subredditName: 'hell_shift',
      now: NOW,
    });

    expect(result.status).toBe('published');
    if (result.status !== 'published') {
      return;
    }
    expect(result.highlighted).toBe(false);
    expect(result.stickied).toBe(true);
    expect(redis.values.get(getDailyPostKey('2026-11-29'))).toBe(result.postId);
  });

  it('still publishes when the guide comment cannot be pinned', async () => {
    const redis = new FakeRedis();
    const reddit = new FakeReddit({ failComment: true });

    const result = await publishDailyArenaPost({
      reddit,
      redis,
      subredditName: 'hell_shift',
      now: NOW,
    });

    expect(result.status).toBe('published');
    if (result.status !== 'published') {
      return;
    }
    expect(result.stickied).toBe(false);
    expect(result.highlighted).toBe(true);
  });

  it('reports an error and writes nothing when post creation fails', async () => {
    const redis = new FakeRedis();
    const reddit = new FakeReddit();
    reddit.failSubmit = true;

    const result = await publishDailyArenaPost({
      reddit,
      redis,
      subredditName: 'hell_shift',
      now: NOW,
    });

    expect(result).toEqual({ status: 'error', message: 'reddit is down' });
    expect(redis.values.size).toBe(0);
  });
});

describe('buildHowToPlayComment', () => {
  it('documents both desktop and mobile controls', () => {
    const comment = buildHowToPlayComment(getDailyInfo(NOW));

    expect(comment).toContain('WASD');
    expect(comment).toContain('joystick');
    expect(comment).toContain('leaderboard');
  });
});
