import { APP_VERSION_HEADER, CLIENT_HEADER } from '@wayfare/contracts';
import type { WayfareClient } from '@wayfare/contracts';
import { SYSTEM } from './env';

/** An answer: its status, headers and parsed body (text when it isn't JSON). */
export interface Answer {
  readonly status: number;
  readonly headers: Headers;
  readonly body: unknown;
  readonly text: string;
}

/** A call whose status wasn't the one the path needs: names the call and shows the answer. */
export class UnexpectedStatus extends Error {
  constructor(call: string, want: number, answer: Answer) {
    super(`${call}: HTTP ${answer.status}, wanted ${want}: ${answer.text.slice(0, 600)}`);
    this.name = 'UnexpectedStatus';
  }
}

/**
 * One caller of the gateway, as a real client is: its `x-wayfare-client`, a bearer (mobile) or a
 * cookie jar (console, web), and the app version a mobile client sends.
 */
export class Client {
  private readonly cookies = new Map<string, string>();
  bearer: string | null = null;

  constructor(readonly kind: WayfareClient) {}

  /** `GET /api/v1/...` and the rest; `path` is under the prefix unless it starts with `//`. */
  async call(
    name: string,
    method: string,
    path: string,
    {
      body,
      status = 200,
      headers = {},
    }: { body?: unknown; status?: number; headers?: Record<string, string> } = {},
  ): Promise<Answer> {
    const url = path.startsWith('//')
      ? `${SYSTEM.gateway}${path.slice(1)}`
      : `${SYSTEM.gateway}/api/v1${path}`;
    const sent: Record<string, string> = { [CLIENT_HEADER]: this.kind, ...headers };
    if (this.kind === 'mobile') sent[APP_VERSION_HEADER] = SYSTEM.appVersion;
    if (body !== undefined) sent['content-type'] = 'application/json';
    if (this.bearer !== null) sent.authorization = `Bearer ${this.bearer}`;
    if (this.cookies.size > 0) {
      sent.cookie = [...this.cookies].map(([key, value]) => `${key}=${value}`).join('; ');
    }
    const response = await fetch(url, {
      method,
      headers: sent,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'manual',
    });
    for (const line of response.headers.getSetCookie()) {
      const [pair] = line.split(';');
      const at = pair!.indexOf('=');
      const key = pair!.slice(0, at).trim();
      const value = pair!.slice(at + 1).trim();
      if (value === '' || /max-age=0/i.test(line)) this.cookies.delete(key);
      else this.cookies.set(key, value);
    }
    const text = await response.text();
    let parsed: unknown = text;
    try {
      parsed = text === '' ? null : JSON.parse(text);
    } catch {
      // Not JSON: an SVG, an empty 404, a redirect.
    }
    const answer = { status: response.status, headers: response.headers, body: parsed, text };
    if (answer.status !== status) throw new UnexpectedStatus(name, status, answer);
    return answer;
  }

  /** The `data` of an envelope answer. */
  async data<T = Record<string, unknown>>(...args: Parameters<Client['call']>): Promise<T> {
    const answer = await this.call(...args);
    return (answer.body as { data: T }).data;
  }

  /** The cookie header a socket.io client sends as this caller. */
  cookieHeader(): string {
    return [...this.cookies].map(([key, value]) => `${key}=${value}`).join('; ');
  }
}
