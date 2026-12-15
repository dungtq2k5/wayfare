import { MAX_UPLOAD_BYTES } from '@wayfare/contracts';
import { describe, expect, it } from 'vitest';
import { createTranslator } from '../i18n/messages';
import { photoRefusal, UploadRefused, uploadRefusalText } from './uploads';

const MIB = 1024 * 1024;

describe('a photo checked before uploading (K9)', () => {
  it('refuses a HEIC by its type or its name, before anything is sent', () => {
    expect(photoRefusal({ name: 'IMG_1.HEIC', type: '', size: MIB })?.code).toBe('UPLOAD_HEIC');
    expect(photoRefusal({ name: 'stall.jpg', type: 'image/heic', size: MIB })?.code).toBe(
      'UPLOAD_HEIC',
    );
    expect(photoRefusal({ name: 'stall.heif', type: 'image/heif', size: MIB })?.code).toBe(
      'UPLOAD_HEIC',
    );
  });

  it.each(['jpeg', 'png', 'webp'])('accepts %s at the exact byte limit', (format) => {
    expect(
      photoRefusal({ name: `venue.${format}`, type: `image/${format}`, size: MAX_UPLOAD_BYTES }),
    ).toBeNull();
  });

  it('rejects a HEIF extension even with no browser MIME type', () => {
    expect(photoRefusal({ name: 'IMG_2.HEIF', type: '', size: MIB })?.code).toBe('UPLOAD_HEIC');
  });

  it('shows an extra byte even when the size would round to the limit', () => {
    const refusal = photoRefusal({ name: 'a.jpg', type: 'image/jpeg', size: MAX_UPLOAD_BYTES + 1 });
    expect(refusal).toBeInstanceOf(UploadRefused);
    expect(uploadRefusalText(refusal!, createTranslator('en'))).toBe(
      'That photo is 5 MiB + 1 B. Choose one up to 5 MiB.',
    );
    expect(uploadRefusalText(refusal!, createTranslator('vi'), true)).toBe(
      '5 MiB + 1 B — hãy chọn ảnh tối đa 5 MiB',
    );
  });

  it('formats a fractional size in the chosen language', () => {
    const refusal = photoRefusal({ name: 'a.jpg', type: 'image/jpeg', size: 7.5 * MIB });
    expect(uploadRefusalText(refusal!, createTranslator('vi'))).toContain('7,5 MiB');
    expect(uploadRefusalText(refusal!, createTranslator('en'), true)).toContain('7.5 MiB');
  });

  it('explains both limits when the server refuses the image without its byte count', () => {
    const refusal = new UploadRefused('UPLOAD_TOO_LARGE');
    expect(uploadRefusalText(refusal, createTranslator('en'))).toContain('50 megapixels');
    expect(uploadRefusalText(refusal, createTranslator('vi'), true)).toContain('50 triệu điểm ảnh');
  });

  it('refuses another type and a photo over 5 MiB, and passes a JPEG under it', () => {
    expect(photoRefusal({ name: 'menu.pdf', type: 'application/pdf', size: MIB })?.code).toBe(
      'UPLOAD_TYPE_MISMATCH',
    );
    const large = photoRefusal({ name: 'big.jpg', type: 'image/jpeg', size: 7 * MIB });
    expect(large?.code).toBe('UPLOAD_TOO_LARGE');
    expect(large?.details).toEqual({ bytes: 7 * MIB });
    expect(photoRefusal({ name: 'stall.jpg', type: 'image/jpeg', size: MIB })).toBeNull();
  });
});
