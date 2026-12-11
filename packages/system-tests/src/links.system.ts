// The unprefixed link routes survive the image: Android's Digital Asset Links file (a 404 until a
// certificate is configured, else one statement for the app).
import { describe, expect, it } from 'vitest';
import { SYSTEM } from './support/env';

describe('app links', () => {
  it('serves /.well-known/assetlinks.json, or a 404 with no certificate configured', async () => {
    const response = await fetch(`${SYSTEM.gateway}/.well-known/assetlinks.json`);
    if (response.status === 404) {
      // The route's own answer is bare; a route the image lacks would be the JSON error envelope.
      expect(await response.text()).toBe('');
      return;
    }
    expect(response.status).toBe(200);
    const statements = (await response.json()) as { target: { package_name: string } }[];
    expect(statements[0]?.target.package_name).toBe('app.wayfare');
  });
});
