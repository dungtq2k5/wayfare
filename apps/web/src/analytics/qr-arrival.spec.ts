import { describe, expect, it } from 'vitest';
import { markQrArrival, takeQrArrival } from './qr-arrival';

describe('the QR arrival mark', () => {
  it('is off until a sticker opened the page', () => {
    expect(takeQrArrival()).toBe(false);
  });

  it('marks only the first story after a QR, then clears', () => {
    markQrArrival();
    expect(takeQrArrival()).toBe(true);
    expect(takeQrArrival()).toBe(false);
  });
});
