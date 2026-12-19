import { createPrivateKey } from 'node:crypto';
import { z } from 'zod';

/** Treats an empty value the same as a missing one, as left by a copied .env.example. */
const optionalText = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().optional(),
);
const baseUrl = (fallback: string) =>
  z.preprocess(
    (value) => (value === '' ? undefined : value),
    z
      .url({ protocol: /^https?$/ })
      .default(fallback)
      .transform((url) => url.replace(/\/+$/, '')),
  );

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(0).max(65535).default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, 'must be a mongodb:// URL'),
  REDIS_URL: z.string().regex(/^rediss?:\/\//, 'must be a redis:// URL'),
  /** Sign-ups, and failed logins, allowed per address every 15 minutes. */
  AUTH_RATE_LIMIT: z.coerce.number().int().min(1).default(20),
  /** How many reverse proxies sit in front of the API. Client addresses depend on it. */
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  /** "api" serves requests, "worker" runs background jobs, "all" does both. */
  PROCESS_ROLE: z.enum(['all', 'api', 'worker']).default('all'),
  /** Folder of the built web app, for serving it from the API. */
  WEB_DIST: optionalText,

  GITHUB_APP_ID: optionalText,
  GITHUB_APP_SLUG: optionalText,
  GITHUB_APP_PRIVATE_KEY: optionalText,
  GITHUB_CLIENT_ID: optionalText,
  GITHUB_CLIENT_SECRET: optionalText,
  GITHUB_WEBHOOK_SECRET: optionalText,
  GITHUB_API_URL: baseUrl('https://api.github.com'),
  GITHUB_WEB_URL: baseUrl('https://github.com'),
});

const githubVariables = [
  'GITHUB_APP_ID',
  'GITHUB_APP_SLUG',
  'GITHUB_APP_PRIVATE_KEY',
  'GITHUB_CLIENT_ID',
  'GITHUB_CLIENT_SECRET',
  'GITHUB_WEBHOOK_SECRET',
] as const;

export interface GitHubConfig {
  appId: string;
  appSlug: string;
  privateKey: string;
  clientId: string;
  clientSecret: string;
  webhookSecret: string;
  apiUrl: string;
  webUrl: string;
}

const configSchema = environmentSchema.transform((env, context) => {
  const isConfigured = githubVariables.some((name) => env[name]);
  if (isConfigured) {
    for (const name of githubVariables) {
      if (env[name]) continue;
      const message = 'is required when other GitHub settings are present';
      context.addIssue({ code: 'custom', path: [name], message });
    }
  }
  const privateKey = env.GITHUB_APP_PRIVATE_KEY && readPrivateKey(env.GITHUB_APP_PRIVATE_KEY);
  if (privateKey === null) {
    const message = 'must be a PEM private key, or that key encoded as base64';
    context.addIssue({ code: 'custom', path: ['GITHUB_APP_PRIVATE_KEY'], message });
  }

  const github: GitHubConfig | null = isConfigured
    ? {
        appId: env.GITHUB_APP_ID ?? '',
        appSlug: env.GITHUB_APP_SLUG ?? '',
        privateKey: privateKey ?? '',
        clientId: env.GITHUB_CLIENT_ID ?? '',
        clientSecret: env.GITHUB_CLIENT_SECRET ?? '',
        webhookSecret: env.GITHUB_WEBHOOK_SECRET ?? '',
        apiUrl: env.GITHUB_API_URL,
        webUrl: env.GITHUB_WEB_URL,
      }
    : null;
  return { ...env, github };
});

/** Accepts a PEM, a PEM with "\n" written out, or base64, since .env files vary. */
function readPrivateKey(value: string): string | null {
  const pem = value.includes('-----BEGIN')
    ? value.replaceAll('\\n', '\n')
    : Buffer.from(value, 'base64').toString('utf8');
  try {
    createPrivateKey(pem);
    return pem;
  } catch {
    return null;
  }
}

export type Config = z.infer<typeof configSchema>;

/** Reads settings from the environment. Errors name the variable but never its value. */
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const result = configSchema.safeParse(env);
  if (result.success) return result.data;

  const problems = result.error.issues.map(
    (issue) => `  ${issue.path.join('.')}: ${issue.message}`,
  );
  throw new Error(`Invalid configuration:\n${problems.join('\n')}`);
}
