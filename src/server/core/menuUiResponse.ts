import type { PublishDailyPostResult } from './dailyPost';

/**
 * Menu actions may only return UiResponse keys (`navigateTo`, `showToast`,
 * `showForm`). Any extra key — including a harmless `status` field — makes
 * Reddit reject the whole response with "wrong UiResponse; unknown key".
 */
export type MenuUiResponse = {
  navigateTo?: string;
  showToast?: string | { text: string; appearance?: 'neutral' | 'success' };
};

export const postCreateMenuResponse = (
  result: PublishDailyPostResult
): MenuUiResponse => {
  if (result.status === 'error') {
    return {
      showToast: {
        text: `Could not publish the daily arena post: ${result.message}`,
      },
    };
  }

  if (result.status === 'skipped') {
    return {
      showToast: `Today's arena post already exists (${result.postId}).`,
    };
  }

  const extras: string[] = [];
  if (result.highlighted) extras.push('highlighted');
  if (result.stickied) extras.push('guide pinned');

  return {
    navigateTo: result.permalink,
    showToast: {
      text: `Day #${result.dayNumber} (${result.arenaName}) published${
        extras.length ? ` — ${extras.join(', ')}` : ''
      }.`,
      appearance: 'success',
    },
  };
};
