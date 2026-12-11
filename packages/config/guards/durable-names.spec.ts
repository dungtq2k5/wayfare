// Guard: every JetStream durable the services declare, held to the list the broker holds today. A
// durable name is chosen once — renaming one (a moved consumer, a renamed subject or service)
// makes JetStream create a new consumer that replays the whole stream — so a change here must be
// deliberate, with a plan for the old consumer (conventions §7.2).
import {
  compareStrings,
  durableName,
  EVENT_DEFINITIONS,
  JETSTREAM_STREAMS,
} from '@wayfare/contracts';
import { describe, expect, it } from 'vitest';
import { listFiles, readRepoFile } from './support/repo';

/** `STREAM/durable`, as the NATS monitor lists them. */
const DURABLES = [
  'BILLING/catalog-billing-boosts-changed',
  'BILLING/catalog-billing-entitlements-changed',
  'BILLING/billing-billing-entitlements-changed',
  'BILLING/identity-billing-boost-ended',
  'BILLING/identity-billing-entitlements-changed',
  'BILLING/identity-billing-subscription-payment_failed',
  'CATALOG/billing-catalog-place-status_changed',
  'CATALOG/identity-catalog-place-status_changed',
  'CATALOG/identity-catalog-submission-reviewed',
  'CATALOG/narration-catalog-menu-content_changed',
  'CATALOG/narration-catalog-place-content_changed',
  'CATALOG/narration-catalog-tour-content_changed',
  'IDENTITY/billing-identity-owner-verified',
  'IDENTITY/billing-identity-user-erased',
  'IDENTITY/catalog-identity-device-claimed',
  'IDENTITY/catalog-identity-device-forgotten',
  'IDENTITY/catalog-identity-user-erased',
  'IDENTITY/identity-identity-session-revoked',
  'NARRATION/catalog-narration-localization-failed',
  'NARRATION/catalog-narration-localization-ready',
  'AUDIT/identity-audit-record',
  'NOTIFICATION/identity-notification-create',
];

describe('durable names', () => {
  it('are exactly the ones the broker holds', () => {
    // The service is the folder a consumer sits in, its event the `readonly event = X` it names.
    const declared = listFiles('services/*/src/**/*.consumer.ts').map((path) => {
      const service = /^services\/([a-z]+)\//.exec(path)?.[1] ?? path;
      const constant = /readonly event = (\w+)/.exec(readRepoFile(path))?.[1];
      const definition = EVENT_DEFINITIONS.find(
        (d) => d.subject.toUpperCase().replaceAll('.', '_') === constant,
      );
      if (definition === undefined) return `no known event in ${path}`;
      return `${JETSTREAM_STREAMS[definition.stream].name}/${durableName(service, definition.subject)}`;
    });
    expect(declared.sort(compareStrings)).toEqual([...DURABLES].sort(compareStrings));
  });
});
