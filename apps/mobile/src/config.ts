import { z } from 'zod';

/** Public configuration bundled into the app. */
export interface Config {
  /** API base URL without a trailing slash. */
  apiUrl: string;
  /** Google OAuth client ID of type "Web application". */
  googleWebClientId: string;
}

/** A required `EXPO_PUBLIC_*` variable is missing. */
export class ConfigError extends Error {
  /** @param names - Names of the missing variables. */
  constructor(names: string[]) {
    super(`Missing configuration: ${names.join(', ')}`);
    this.name = 'ConfigError';
  }
}

const requiredValue = z.string().trim().min(1);

/** Shape of the public variables. Keys are the variable names. */
const envSchema = z.object({
  EXPO_PUBLIC_API_URL: z
    .string()
    .trim()
    .transform((url) => url.replace(/\/+$/, ''))
    // Checked after the slashes are stripped, so `/` alone counts as missing.
    .pipe(z.string().min(1)),
  EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: requiredValue,
});

/**
 * Reads and validates the public configuration. App code uses {@link getConfig}.
 *
 * @returns The configuration, values trimmed.
 * @throws {@link ConfigError} naming every variable that is missing or blank, without any value.
 */
export function loadConfig(): Config {
  // Expo inlines only literal `process.env.EXPO_PUBLIC_*` references: do not read them by key.
  const result = envSchema.safeParse({
    EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL,
    EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
  });
  if (!result.success) {
    throw new ConfigError(result.error.issues.map((issue) => String(issue.path[0])));
  }
  return {
    apiUrl: result.data.EXPO_PUBLIC_API_URL,
    googleWebClientId: result.data.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
  };
}

let cached: Config | undefined;

/**
 * Returns the public configuration, read and validated on the first call and kept after that.
 *
 * @returns The configuration.
 * @throws {@link ConfigError} as {@link loadConfig}; nothing is kept, so the next call reads again.
 */
export function getConfig(): Config {
  // Read on first use, not at module load: an import that threw would keep App.tsx from
  // rendering the configuration error screen.
  cached ??= loadConfig();
  return cached;
}
