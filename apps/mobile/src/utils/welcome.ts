/** App name used when the caller passes an empty or whitespace-only name. */
export const DEFAULT_APP_NAME = 'Lift Log';

/**
 * Builds the title shown on the Welcome screen.
 *
 * @param appName - Display name of the app; surrounding whitespace is trimmed.
 * @returns The trimmed name, or `"Lift Log"` when the name is empty or whitespace-only.
 */
export function getWelcomeMessage(appName: string): string {
  const trimmed = appName.trim();
  return trimmed.length > 0 ? trimmed : DEFAULT_APP_NAME;
}
