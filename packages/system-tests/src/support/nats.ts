import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { durableName, EVENT_DEFINITIONS, JETSTREAM_STREAMS } from '@wayfare/contracts';
import { SYSTEM } from './env';

const REPO = join(__dirname, '../../../..');
const SERVICES = ['identity', 'catalog', 'narration', 'billing', 'analytics'];

function* sources(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) yield* sources(path);
    else if (path.endsWith('.consumer.ts')) yield path;
  }
}

/**
 * Every durable the services declare, read from their source text (never imported): a
 * `*.consumer.ts` names its event with `readonly event = X`, and its service is the folder it sits
 * in — the same scan as `packages/config/guards/event-topology.spec.ts`.
 */
export function expectedDurables(): { stream: string; durable: string }[] {
  const out: { stream: string; durable: string }[] = [];
  for (const service of SERVICES) {
    for (const path of sources(join(REPO, 'services', service, 'src'))) {
      const constant = /readonly event = (\w+)/.exec(readFileSync(path, 'utf8'))?.[1];
      const definition = EVENT_DEFINITIONS.find(
        (d) => d.subject.toUpperCase().replaceAll('.', '_') === constant,
      );
      if (definition === undefined) continue;
      out.push({
        stream: JETSTREAM_STREAMS[definition.stream].name,
        durable: durableName(service, definition.subject),
      });
    }
  }
  return out;
}

interface Jsz {
  account_details?: {
    stream_detail?: { name: string; consumer_detail?: { name: string }[] }[];
  }[];
}

/** The durables the broker holds now, as `STREAM/durable`, from the NATS monitor. */
export async function liveDurables(): Promise<Set<string>> {
  const jsz = (await (await fetch(`${SYSTEM.natsMonitor}/jsz?consumers=true`)).json()) as Jsz;
  const live = new Set<string>();
  for (const account of jsz.account_details ?? []) {
    for (const stream of account.stream_detail ?? []) {
      for (const consumer of stream.consumer_detail ?? [])
        live.add(`${stream.name}/${consumer.name}`);
    }
  }
  return live;
}
