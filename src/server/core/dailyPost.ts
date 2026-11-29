import type { DailyInfo } from '../../shared/daily';
import { getDailyInfo, getNextUtcMidnight } from '../../shared/daily';

/**
 * Narrow structural view of the Devvit Redis client used by the daily post
 * scheduler. The real `redis` client from `@devvit/web/server` satisfies this
 * shape, and tests can supply a small in-memory fake.
 */
export type DailyPostRedis = {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string, options?: { nx?: boolean; expiration?: Date }): Promise<string>;
  expire(key: string, seconds: number): Promise<void>;
};

/** The subset of `Comment` the scheduler needs after creating the sticky guide. */
export type DailyPostComment = {
  distinguish(makeSticky?: boolean): Promise<void>;
};

/** The subset of `Post` the scheduler needs after creating the arena post. */
export type DailyPost = {
  id: string;
  permalink: string;
  highlight(options?: {
    highlightUntil?: Date;
    highlightLabelType?: 'ANNOUNCEMENT' | 'EVENT' | 'MEGATHREAD' | 'SHOW_POST_FLAIR';
  }): Promise<void>;
  addComment(options: { text: string }): Promise<DailyPostComment>;
};

/** The subset of the Reddit client the scheduler needs. */
export type DailyPostReddit = {
  submitCustomPost(options: {
    subredditName: string;
    title: string;
    entry: string;
    textFallback: { text: string };
  }): Promise<DailyPost>;
};

/**
 * `auto` is the scheduled path: it never creates a second post for a day that
 * already has one. `manual` is the moderator menu path: it always publishes a
 * fresh post so a mod can recover from a deleted or removed arena post.
 */
export type DailyPostMode = 'auto' | 'manual';

export type PublishDailyPostResult =
  | {
      status: 'published';
      postId: string;
      permalink: string;
      dayKey: string;
      dayNumber: number;
      arenaName: string;
      highlighted: boolean;
      stickied: boolean;
    }
  | {
      status: 'skipped';
      reason: 'already-published';
      postId: string;
      dayKey: string;
    }
  | { status: 'error'; message: string };

/** 14 days: long enough to answer "what did we post that day?" without leaking keys. */
const POST_KEY_TTL_SECONDS = 14 * 86400;

export const getDailyPostKey = (dayKey: string): string => `hellshift:daily-post:${dayKey}`;

export const buildDailyPostTitle = (daily: DailyInfo): string =>
  `HELL SHIFT — Daily Survival Arena [Day #${daily.dayNumber}: ${daily.arenaName}]`;

export const buildDailyPostFallback = (daily: DailyInfo): string =>
  [
    `HELL SHIFT — Daily Survival Arena [Day #${daily.dayNumber}: ${daily.arenaName}]`,
    '',
    'One arena. One day. Survive the hell.',
    '',
    `Today's arena is procedurally generated from the date, so every player on Reddit faces the exact same maze, wave layout and supplies for 24 hours.`,
    '',
    'Open this post on modern Reddit (web or mobile app) to enter the interactive 2.5D survival arena.',
  ].join('\n');

export const buildHowToPlayComment = (daily: DailyInfo): string =>
  [
    `**HOW TO PLAY — Day #${daily.dayNumber}: ${daily.arenaName}**`,
    '',
    'You have 180 seconds to survive 5 escalating waves of Husks. Everyone plays the same arena today; the leaderboard resets at 00:00 UTC.',
    '',
    '* **Desktop:** `WASD` to move, mouse to aim and fire, `R` to reload, `E` for blast doors, `Esc` to pause.',
    '* **Mobile:** left thumb on the floating joystick to move, swipe the right side to aim, then tap `FIRE` / `RELOAD` / `DOOR`.',
    '* **Scavenge:** health packs restore 25 HP, buckshot crates add 24 shells.',
    '* **Score:** kills, time remaining and accuracy all count. Clearing all 5 waves adds a 1,000 point purge bonus.',
    '* Only your best run of the day is kept on the leaderboard.',
    '',
    'Post your scorecard below and see who survives the longest. Good luck, operator.',
  ].join('\n');

const safeHighlight = async (post: DailyPost, now: Date): Promise<boolean> => {
  try {
    await post.highlight({
      highlightUntil: getNextUtcMidnight(now),
      highlightLabelType: 'EVENT',
    });
    return true;
  } catch (err) {
    console.error('HELL SHIFT: could not highlight daily arena post:', err);
    return false;
  }
};

const safeStickyGuide = async (post: DailyPost, daily: DailyInfo): Promise<boolean> => {
  try {
    const comment = await post.addComment({ text: buildHowToPlayComment(daily) });
    await comment.distinguish(true);
    return true;
  } catch (err) {
    console.error('HELL SHIFT: could not pin the how-to-play comment:', err);
    return false;
  }
};

/**
 * Publishes (or reuses) the arena post for the UTC day containing `now`.
 *
 * Every side effect after post creation is best-effort: a highlight or sticky
 * failure must never block the day's content from going live.
 */
export const publishDailyArenaPost = async (options: {
  reddit: DailyPostReddit;
  redis: DailyPostRedis;
  subredditName: string;
  now: Date;
  mode?: DailyPostMode;
}): Promise<PublishDailyPostResult> => {
  const { reddit, redis, subredditName, now } = options;
  const mode = options.mode ?? 'auto';
  const daily = getDailyInfo(now);
  const postKey = getDailyPostKey(daily.dayKey);

  if (mode === 'auto') {
    try {
      const existingPostId = await redis.get(postKey);
      if (existingPostId) {
        return {
          status: 'skipped',
          reason: 'already-published',
          postId: existingPostId,
          dayKey: daily.dayKey,
        };
      }
    } catch (err) {
      // A Redis hiccup must not stop the day's arena from being published.
      console.error('HELL SHIFT: could not read daily post key:', err);
    }
  }

  let post: DailyPost;
  try {
    post = await reddit.submitCustomPost({
      subredditName,
      title: buildDailyPostTitle(daily),
      entry: 'default',
      textFallback: { text: buildDailyPostFallback(daily) },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown post creation error';
    console.error('HELL SHIFT: failed to create daily arena post:', err);
    return { status: 'error', message };
  }

  try {
    await redis.set(postKey, post.id);
    await redis.expire(postKey, POST_KEY_TTL_SECONDS);
  } catch (err) {
    console.error('HELL SHIFT: could not record daily post id:', err);
  }

  const highlighted = await safeHighlight(post, now);
  const stickied = await safeStickyGuide(post, daily);

  return {
    status: 'published',
    postId: post.id,
    permalink: post.permalink,
    dayKey: daily.dayKey,
    dayNumber: daily.dayNumber,
    arenaName: daily.arenaName,
    highlighted,
    stickied,
  };
};
