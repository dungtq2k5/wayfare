import { ApiError } from '@wayfare/api-client';
import type * as ApiClient from '@wayfare/api-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const uploadsConfirm = vi.hoisted(() => vi.fn());
vi.mock('@wayfare/api-client', async (actual) => ({
  ...(await actual<typeof ApiClient>()),
  uploadsConfirm,
}));

const { CONFIRM_RETRY_MS, confirmUpload } = await import('./uploads');

const inProgress = () => new ApiError(409, 'UPLOAD_IN_PROGRESS', 'UPLOAD_IN_PROGRESS');
const confirmed = { data: { variants: { thumb: { url: 't' }, card: { url: 'c' } } } };

describe('a confirm another one is still running (409 UPLOAD_IN_PROGRESS)', () => {
  // Braces: a function returned from beforeEach is run as the test's teardown.
  beforeEach(() => {
    uploadsConfirm.mockReset();
  });

  it('is asked again after 1 then 2 s, and returns once the variants are made', async () => {
    uploadsConfirm
      .mockRejectedValueOnce(inProgress())
      .mockRejectedValueOnce(inProgress())
      .mockResolvedValueOnce(confirmed);
    const waits: number[] = [];
    const data = await confirmUpload('up-1', (ms) => {
      waits.push(ms);
      return Promise.resolve();
    });
    expect(data).toBe(confirmed.data);
    expect(waits).toEqual([1_000, 2_000]);
    expect(uploadsConfirm).toHaveBeenCalledTimes(3);
  });

  it('gives up after 1, 2 and 4 s, throwing the 409 for the form to show', async () => {
    uploadsConfirm.mockImplementation(() => Promise.reject(inProgress()));
    const waits: number[] = [];
    const error: unknown = await confirmUpload('up-1', (ms) => {
      waits.push(ms);
      return Promise.resolve();
    }).then(
      () => null,
      (rejected: unknown) => rejected,
    );
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('UPLOAD_IN_PROGRESS');
    expect(waits).toEqual([...CONFIRM_RETRY_MS]);
    expect(uploadsConfirm).toHaveBeenCalledTimes(CONFIRM_RETRY_MS.length + 1);
  });

  it('asks only once when the confirm fails any other way', async () => {
    uploadsConfirm.mockImplementation(() =>
      Promise.reject(new ApiError(422, 'UPLOAD_NOT_READY', 'UPLOAD_NOT_READY')),
    );
    const sleep = vi.fn(() => Promise.resolve());
    const error: unknown = await confirmUpload('up-1', sleep).then(
      () => null,
      (rejected: unknown) => rejected,
    );
    expect((error as ApiError).code).toBe('UPLOAD_NOT_READY');
    expect(sleep).not.toHaveBeenCalled();
    expect(uploadsConfirm).toHaveBeenCalledTimes(1);
  });
});
