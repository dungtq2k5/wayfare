import { SOCKET_EVENTS, SOCKET_NAMESPACE } from '@wayfare/contracts';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import type { Client } from './http';
import { SYSTEM } from './env';
import { waitFor } from './wait';

/** A console socket that keeps every frame it receives, for a path to wait on. */
export class Frames {
  readonly seen: { event: string; payload: unknown }[] = [];

  private constructor(readonly socket: Socket) {
    socket.onAny((event: string, payload: unknown) => this.seen.push({ event, payload }));
  }

  /** Opens a socket as `client` (its cookies) and waits for `connection:ready`. */
  static async open(client: Client, what: string): Promise<Frames> {
    const socket = io(`${SYSTEM.gateway}${SOCKET_NAMESPACE}`, {
      transports: ['websocket'],
      auth: { client: client.kind },
      extraHeaders: { Cookie: client.cookieHeader(), Origin: SYSTEM.socketOrigin },
      reconnection: false,
    });
    const frames = new Frames(socket);
    await frames.next(
      SOCKET_EVENTS.connectionReady,
      () => true,
      `${what}: connection:ready`,
      10_000,
    );
    return frames;
  }

  /** The first frame `event` whose payload passes `match`, waiting up to `deadlineMs`. */
  next<T>(
    event: string,
    match: (payload: T) => boolean,
    what: string,
    deadlineMs = 30_000,
  ): Promise<T> {
    return waitFor(
      what,
      () => {
        const error = this.seen.find((frame) => frame.event === SOCKET_EVENTS.error);
        if (error !== undefined)
          throw new Error(`the socket refused: ${JSON.stringify(error.payload)}`);
        const frame = this.seen.find((f) => f.event === event && match(f.payload as T));
        return Promise.resolve(frame?.payload as T | undefined);
      },
      { deadlineMs },
    );
  }

  close(): void {
    this.socket.close();
  }
}
