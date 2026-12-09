/** Where an app's pages may reach beyond their own origin. */
export interface PolicyOrigins {
  /** The gateway, for the browser: empty in a deployment, where the app's own origin serves it. */
  readonly api: string;
  /** The bucket's public base, and for the console the upload origin (signed `PUT`s). */
  readonly media: readonly string[];
  /** Whether Google's sign-in button is offered (a Web client id is set). */
  readonly google: boolean;
}

/** What an app plays and talks to beyond the defaults. */
export interface PolicyReach {
  /** The gateway's socket (the console's live updates), over `ws:` or `wss:` as the gateway's scheme. */
  readonly socket?: boolean;
  /** Media from a `blob:` (the console's pronunciation preview). */
  readonly blobMedia?: boolean;
  /** Media from the gateway (the web's live narration stream). */
  readonly gatewayMedia?: boolean;
}

/** Google Identity Services' button and its frame: the policy's one hard-coded origin. */
const GOOGLE = 'https://accounts.google.com/gsi/';

/** The socket's origin: the gateway's, over `ws:` or `wss:` as its own scheme says. */
function socketOrigin(api: string): string | null {
  if (api === '') return null;
  const url = new URL(api);
  return `${url.protocol === 'https:' ? 'wss:' : 'ws:'}//${url.host}`;
}

/**
 * A Content Security Policy (architecture §10): scripts only by this request's nonce and what they
 * load (`'strict-dynamic'`), and every other origin named — the gateway, the bucket, Google's
 * sign-in when it is offered. Development adds only `'unsafe-eval'` (React's stack traces).
 */
export function contentSecurityPolicy({
  nonce,
  development,
  origins,
  reach = {},
}: {
  nonce: string;
  development: boolean;
  origins: PolicyOrigins;
  reach?: PolicyReach;
}): string {
  const api = origins.api === '' ? [] : [origins.api];
  const socket = reach.socket === true ? socketOrigin(origins.api) : null;
  const google = origins.google ? [GOOGLE] : [];
  const directives: Record<string, readonly string[]> = {
    'default-src': ["'self'"],
    'script-src': [
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      ...(development ? ["'unsafe-eval'"] : []),
    ],
    // React's `style` props and MapLibre's: a nonce here would switch 'unsafe-inline' off.
    'style-src': ["'self'", "'unsafe-inline'", ...google],
    'img-src': ["'self'", 'data:', 'blob:', ...origins.media],
    'media-src': [
      "'self'",
      ...(reach.blobMedia === true ? ['blob:'] : []),
      ...origins.media,
      ...(reach.gatewayMedia === true ? api : []),
    ],
    'connect-src': [
      "'self'",
      ...api,
      ...(socket === null ? [] : [socket]),
      ...origins.media,
      ...google,
    ],
    // A service worker, and MapLibre's worker.
    'worker-src': ["'self'", 'blob:'],
    'font-src': ["'self'"],
    ...(origins.google ? { 'frame-src': [GOOGLE] } : {}),
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ');
}

/** A fresh nonce for one page's scripts. */
export function newNonce(): string {
  return btoa(crypto.randomUUID());
}

/**
 * The protective headers every page carries besides its policy (architecture §10). Only the web's
 * map asks where the visitor is: `geolocation` lets this origin ask; every other sensor stays off.
 */
export function protectiveHeaders({
  geolocation,
}: {
  geolocation: boolean;
}): Record<string, string> {
  return {
    'X-Content-Type-Options': 'nosniff',
    // For browsers that ignore `frame-ancestors`.
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': `geolocation=(${geolocation ? 'self' : ''}), camera=(), microphone=(), payment=()`,
    // Ignored over plain HTTP.
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  };
}
