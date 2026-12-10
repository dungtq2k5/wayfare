import { tracing } from '@opentelemetry/sdk-node';
import { describe, expect, it } from 'vitest';
import { PositionRedactingProcessor, stripPosition } from './position';

const NEARBY = '/api/v1/places/nearby?lat=10.776912&lng=106.700981&radiusM=2000&lang=en';

describe('stripPosition', () => {
  it('drops lat and lng and keeps the rest of the query, or the bare path', () => {
    expect(stripPosition(NEARBY)).toBe('/api/v1/places/nearby?radiusM=2000&lang=en');
    expect(stripPosition('/p?lat=1&lng=2')).toBe('/p');
    expect(stripPosition('/api/v1/places/abc')).toBe('/api/v1/places/abc');
  });
});

describe('PositionRedactingProcessor', () => {
  it('exports a /places/nearby span with no coordinate in its URL attributes', () => {
    const exporter = new tracing.InMemorySpanExporter();
    const provider = new tracing.BasicTracerProvider({
      spanProcessors: [new PositionRedactingProcessor(), new tracing.SimpleSpanProcessor(exporter)],
    });
    provider
      .getTracer('test')
      .startSpan('GET /api/v1/places/nearby', {
        attributes: {
          'url.path': '/api/v1/places/nearby',
          'url.query': NEARBY.split('?')[1],
          'url.full': `http://localhost:13000${NEARBY}`,
        },
      })
      .end();
    const [span] = exporter.getFinishedSpans();
    expect(span!.attributes).toEqual({
      'url.path': '/api/v1/places/nearby',
      'url.query': 'radiusM=2000&lang=en',
      'url.full': 'http://localhost:13000/api/v1/places/nearby?radiusM=2000&lang=en',
    });
    expect(JSON.stringify(span!.attributes)).not.toMatch(/10\.776912|106\.700981/);
  });
});
