import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { database, readKv, writeKv } from './db';

describe('the browser’s database', () => {
  it('opens once, at version 3, with every store', async () => {
    const db = await database();
    expect(await database()).toBe(db);
    expect(db.version).toBe(3);
    expect([...db.objectStoreNames].sort((a, b) => a.localeCompare(b))).toEqual([
      'analytics',
      'device',
      'finished',
      'kv',
      'opened',
    ]);
  });

  it('keeps a per-browser value, and answers the fallback for one never set', async () => {
    await writeKv('saves', 3);
    expect(await readKv('saves', 0)).toBe(3);
    expect(await readKv('never', 'none')).toBe('none');
  });

  it('answers the fallback, and keeps nothing, when the database is unavailable', async () => {
    const db = await database();
    const get = vi.spyOn(db, 'get').mockRejectedValueOnce(new Error('private window'));
    const put = vi.spyOn(db, 'put').mockRejectedValueOnce(new Error('private window'));
    expect(await readKv('saves', 7)).toBe(7);
    await expect(writeKv('saves', 9)).resolves.toBeUndefined();
    expect(get).toHaveBeenCalled();
    expect(put).toHaveBeenCalled();
  });

  function openAt(version: number, create: (next: IDBDatabase) => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('wayfare', version);
      request.onupgradeneeded = () => create(request.result);
      request.onerror = () => reject(request.error ?? new Error('open failed'));
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
    });
  }

  function removeDb(): Promise<void> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase('wayfare');
      request.onerror = () => reject(request.error ?? new Error('delete failed'));
      request.onsuccess = () => resolve();
    });
  }

  it('upgrades a version 1 database by adding the finished and analytics stores', async () => {
    (await database()).close();
    await removeDb();
    await openAt(1, (next) => {
      next.createObjectStore('device');
      next.createObjectStore('opened', { keyPath: 'code' }).createIndex('openedAt', 'openedAt');
      next.createObjectStore('kv');
    });
    vi.resetModules();
    const fresh = await import('./db');
    const upgraded = await fresh.database();
    expect(upgraded.version).toBe(3);
    expect([...upgraded.objectStoreNames].sort((a, b) => a.localeCompare(b))).toEqual([
      'analytics',
      'device',
      'finished',
      'kv',
      'opened',
    ]);
    upgraded.close();
  });

  it('upgrades a version 2 database by adding only the analytics store', async () => {
    await removeDb();
    await openAt(2, (next) => {
      next.createObjectStore('device');
      next.createObjectStore('opened', { keyPath: 'code' }).createIndex('openedAt', 'openedAt');
      next.createObjectStore('kv');
      next.createObjectStore('finished', { keyPath: 'placeId' });
    });
    vi.resetModules();
    const fresh = await import('./db');
    const upgraded = await fresh.database();
    expect(upgraded.version).toBe(3);
    expect([...upgraded.objectStoreNames]).toContain('analytics');
    upgraded.close();
  });
});
