import type { Context } from '@opentelemetry/api';
import type { tracing } from '@opentelemetry/sdk-node';

/** Query parameters that carry a person's position: never written to a log or a trace (privacy §2). */
export const POSITION_PARAMS: readonly string[] = ['lat', 'lng'];

/** A query string (no `?`) without `lat` and `lng`, the rest kept in order. */
export function stripQuery(search: string): string {
  const params = new URLSearchParams(search);
  for (const name of POSITION_PARAMS) params.delete(name);
  return params.toString();
}

/** A URL without `lat` and `lng` in its query. */
export function stripPosition(url: string): string {
  const at = url.indexOf('?');
  if (at === -1) return url;
  const rest = stripQuery(url.slice(at + 1));
  return rest === '' ? url.slice(0, at) : `${url.slice(0, at)}?${rest}`;
}

/** The span attributes that carry a whole URL, by the semantic conventions old and new. */
const URL_ATTRIBUTES = ['url.full', 'http.target', 'http.url'];

/**
 * Drops a position from a span's URL attributes as it starts: the HTTP instrumentation's
 * `url.query` and the Nest instrumentation's `url.full` (the original URL) both carry the query,
 * and a trace backend keeps what it is sent as a log does.
 */
export class PositionRedactingProcessor implements tracing.SpanProcessor {
  onStart(span: tracing.Span, _context: Context): void {
    for (const key of URL_ATTRIBUTES) {
      const value = span.attributes[key];
      if (typeof value === 'string') span.setAttribute(key, stripPosition(value));
    }
    const query = span.attributes['url.query'];
    if (typeof query === 'string') span.setAttribute('url.query', stripQuery(query));
  }
  onEnd(): void {}
  forceFlush(): Promise<void> {
    return Promise.resolve();
  }
  shutdown(): Promise<void> {
    return Promise.resolve();
  }
}
