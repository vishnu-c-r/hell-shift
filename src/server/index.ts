import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import {
  context,
  createServer,
  getServerPort,
  redis,
  reddit,
} from '@devvit/web/server';
import type {
  ErrorResponse,
  InitResponse,
  ScoreResponse,
} from '../shared/api';
import { getDailyInfo, getUtcDayKey } from '../shared/daily';
import { publishDailyArenaPost } from './core/dailyPost';
import {
  getDailyLeaderboard,
  getUserStanding,
  recordDailyScore,
} from './core/leaderboard';
import { validateScoreSubmission } from './core/validation';

const app = new Hono();

app.get('/api/init', async (c) => {
  const now = new Date();
  const daily = getDailyInfo(now);
  const userId = context.userId ?? null;

  let username: string | null = null;
  if (userId) {
    try {
      username = (await reddit.getCurrentUsername()) ?? null;
    } catch {
      username = null;
    }
  }

  const [standing, lbData] = await Promise.all([
    getUserStanding(redis, daily.dayKey, userId),
    getDailyLeaderboard(redis, daily.dayKey, userId),
  ]);

  return c.json<InitResponse>({
    type: 'init',
    daily,
    serverNow: now.toISOString(),
    username,
    canSubmit: Boolean(userId),
    personalBest: standing.personalBest,
    rank: standing.rank,
    totalPlayers: lbData.totalPlayers,
    leaderboard: lbData.leaderboard,
  });
});

app.post('/api/score', async (c) => {
  const now = new Date();
  const currentDayKey = getUtcDayKey(now);
  const userId = context.userId;

  if (!userId) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'You must be logged in to Reddit to submit scores.' },
      401
    );
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Invalid JSON request body.' },
      400
    );
  }

  const validation = validateScoreSubmission(body, currentDayKey);
  if (!validation.valid) {
    return c.json<ErrorResponse>(
      { status: 'error', message: validation.reason },
      400
    );
  }

  let username = 'OPERATOR';
  try {
    const fetched = await reddit.getCurrentUsername();
    if (fetched) username = fetched;
  } catch {
    // fallback
  }

  const { personalBest, isNewBest } = await recordDailyScore(
    redis,
    currentDayKey,
    userId,
    username,
    validation.calculatedScore
  );

  const [standing, lbData] = await Promise.all([
    getUserStanding(redis, currentDayKey, userId),
    getDailyLeaderboard(redis, currentDayKey, userId),
  ]);

  return c.json<ScoreResponse>({
    type: 'score',
    accepted: true,
    score: validation.calculatedScore,
    personalBest,
    rank: standing.rank,
    totalPlayers: lbData.totalPlayers,
    leaderboard: lbData.leaderboard,
    message: isNewBest ? 'New personal best registered!' : 'Run registered in sector telemetry.',
  });
});

app.post('/internal/menu/post-create', async (c) => {
  const subredditName = context.subredditName;

  if (!subredditName) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Missing subreddit context.' },
      400
    );
  }

  const result = await publishDailyArenaPost({
    reddit,
    redis,
    subredditName,
    now: new Date(),
    mode: 'manual',
  });

  if (result.status === 'error') {
    return c.json<ErrorResponse>({ status: 'error', message: result.message }, 500);
  }

  if (result.status === 'skipped') {
    return c.json({
      status: 'exists',
      postId: result.postId,
      dayKey: result.dayKey,
    });
  }

  return c.json({
    status: 'success',
    postId: result.postId,
    permalink: result.permalink,
    arenaName: result.arenaName,
    highlighted: result.highlighted,
    stickied: result.stickied,
  });
});

app.post('/internal/triggers/on-app-install', async (c) => {
  const subredditName = context.subredditName;
  console.log(`HELL SHIFT installed in subreddit: ${subredditName ?? 'unknown'}`);

  if (subredditName) {
    const result = await publishDailyArenaPost({
      reddit,
      redis,
      subredditName,
      now: new Date(),
      mode: 'auto',
    });

    if (result.status === 'published') {
      console.log(`HELL SHIFT auto-created daily arena post: ${result.postId}`);
    } else if (result.status === 'skipped') {
      console.log(`HELL SHIFT daily arena post already exists: ${result.postId}`);
    } else {
      console.error('Failed to auto-create post on installation:', result.message);
    }
  }

  return c.json({ status: 'ok' });
});

/**
 * Daily cron (00:05 UTC, see `scheduler` in devvit.json). Idempotent: it reuses
 * today's post if one already exists, so a retry or an overlapping manual post
 * can never produce duplicates.
 */
app.post('/internal/cron/daily-arena-post', async (c) => {
  const subredditName = context.subredditName;

  if (!subredditName) {
    console.error('HELL SHIFT cron: missing subreddit context.');
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Missing subreddit context.' },
      400
    );
  }

  const result = await publishDailyArenaPost({
    reddit,
    redis,
    subredditName,
    now: new Date(),
    mode: 'auto',
  });

  if (result.status === 'published') {
    console.log(
      `HELL SHIFT cron published Day #${result.dayNumber} (${result.arenaName}): ${result.postId}`
    );
  } else if (result.status === 'skipped') {
    console.log(`HELL SHIFT cron skipped ${result.dayKey}: ${result.postId} already live.`);
  } else {
    console.error('HELL SHIFT cron failed to publish the daily arena post:', result.message);
  }

  return c.json(result);
});

app.get('/api/health', (c) => c.json({ status: 'ok' }));

serve({
  fetch: app.fetch,
  createServer,
  port: getServerPort(),
});
