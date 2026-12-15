import { DEFAULT_ROLES, SYSTEM_ROLE_GRANTS, SystemRole } from '@wayfare/contracts';
import type { PermissionCode } from '@wayfare/contracts';
import { describe, expect, it } from 'vitest';
import { mayOpen, navItemFor, navigationFor, ownershipOf } from './nav';
import type { Ownership } from './nav';

const labels = (permissions: readonly PermissionCode[], ownership: Ownership = null) =>
  navigationFor(permissions, ownership).map((group) => [
    group.label,
    group.items.map((item) => item.label),
  ]);

describe('the navigation (K5)', () => {
  it('gives an admin every staff group, queues first (C6)', () => {
    expect(labels(SYSTEM_ROLE_GRANTS[SystemRole.ADMIN])).toEqual([
      ['nav.group.review', ['nav.submissions', 'nav.registrations']],
      ['nav.group.catalog', ['nav.places', 'nav.tours', 'nav.categories', 'nav.areas']],
      ['nav.group.narration', ['nav.narrationJobs', 'nav.pronunciation', 'nav.corrections']],
      ['nav.group.insights', ['nav.analytics']],
      ['nav.group.people', ['nav.users', 'nav.recoveries', 'nav.audit']],
      ['nav.group.billing', ['nav.billingAccounts', 'nav.stripeEvents']],
    ]);
  });

  it('gives a super admin *Plans* too, last group (K11)', () => {
    expect(labels(SYSTEM_ROLE_GRANTS[SystemRole.SUPER_ADMIN]).at(-1)).toEqual([
      'nav.group.billing',
      ['nav.plans', 'nav.billingAccounts', 'nav.stripeEvents'],
    ]);
  });

  it('gives an owner its business only (C7)', () => {
    expect(labels(SYSTEM_ROLE_GRANTS[SystemRole.VENUE_OWNER], 'verified')).toEqual([
      [
        'nav.group.business',
        ['nav.venues', 'nav.myStats', 'nav.mySubmissions', 'nav.billing', 'nav.notifications'],
      ],
    ]);
  });

  it('gives an applicant their registration in its place, and an admin no business', () => {
    expect(labels([], 'applicant')).toEqual([['nav.group.business', ['nav.yourRegistration']]]);
    expect(labels(SYSTEM_ROLE_GRANTS[SystemRole.ADMIN]).map(([group]) => group)).not.toContain(
      'nav.group.business',
    );
  });

  it('puts the business first for an owner who is also staff (C8a)', () => {
    expect(
      labels([...SYSTEM_ROLE_GRANTS[SystemRole.VENUE_OWNER], 'submission.read'], 'verified').map(
        ([group]) => group,
      ),
    ).toEqual(['nav.group.business', 'nav.group.review']);
  });

  it('leaves out what a narrow role lacks, and the groups it empties (C8b)', () => {
    expect(labels(['submission.read'])).toEqual([['nav.group.review', ['nav.submissions']]]);
    expect(labels(['user.email.recover.approve'])).toEqual([
      ['nav.group.people', ['nav.recoveries']],
    ]);
    expect(labels([])).toEqual([]);
  });

  it('requires read access to list Places even when a role can update them', () => {
    expect(labels(['place.read'])).toEqual([['nav.group.catalog', ['nav.places']]]);
    expect(labels(['place.update'])).toEqual([]);
    expect(mayOpen(navItemFor('/places/new')!, ['place.update'])).toBe(false);
    expect(navItemFor('/places-extra')).toBeUndefined();
  });

  it('opens Areas for either manager but reserves Categories for taxonomy managers', () => {
    const areas = navItemFor('/areas/123')!;
    expect(mayOpen(areas, ['map_pack.manage'])).toBe(true);
    expect(mayOpen(areas, ['catalog.taxonomy.manage'])).toBe(true);
    expect(labels(['map_pack.manage'])).toEqual([['nav.group.catalog', ['nav.areas']]]);
    expect(labels(['catalog.taxonomy.manage'])).toEqual([
      ['nav.group.catalog', ['nav.categories', 'nav.areas']],
    ]);
  });

  it('keeps the seeded moderator out of People and Billing', () => {
    expect(labels(DEFAULT_ROLES.CONTENT_MODERATOR).map(([group]) => group)).toEqual([
      'nav.group.review',
      'nav.group.catalog',
      'nav.group.narration',
    ]);
  });

  it('gives event readers only the Stripe events menu', () => {
    expect(labels(['billing.event.read'])).toEqual([['nav.group.billing', ['nav.stripeEvents']]]);
  });

  it('finds the guarded item of a path, and whether it may be opened', () => {
    const places = navItemFor('/places/0190a0b0-0000-7000-8000-000000000000');
    expect(places?.label).toBe('nav.places');
    expect(mayOpen(places!, ['submission.read'])).toBe(false);
    expect(mayOpen(places!, ['place.read'])).toBe(true);
    expect(navItemFor('/account')).toBeUndefined();
    // Every tab of the dashboards, and a Venue's stats, guarded by their item.
    expect(navItemFor('/analytics/heatmap')?.label).toBe('nav.analytics');
    expect(mayOpen(navItemFor('/analytics/top')!, ['owner.access'])).toBe(false);
    expect(navItemFor('/owner/stats/0190a0b0-0000-7000-8000-000000000000')?.label).toBe(
      'nav.myStats',
    );
  });
});

describe("an account's ownership (K1)", () => {
  const owner = { status: 'PENDING' };
  it('makes an applicant of any account without staff permissions, applied or not', () => {
    expect(ownershipOf({ owner: null, ownerVerified: false, permissions: [] })).toBe('applicant');
    expect(ownershipOf({ owner, ownerVerified: false, permissions: [] })).toBe('applicant');
    expect(ownershipOf({ owner, ownerVerified: false, permissions: ['submission.read'] })).toBe(
      'applicant',
    );
  });

  it('does not turn an admin into a business owner through owner.access alone', () => {
    const permissions = SYSTEM_ROLE_GRANTS[SystemRole.ADMIN];
    expect(permissions).toContain('owner.access');
    expect(ownershipOf({ owner: null, ownerVerified: false, permissions })).toBeNull();
  });

  it('keeps a verified owner and staff who never applied apart', () => {
    expect(
      ownershipOf({ owner, ownerVerified: true, permissions: ['owner.access', 'place.read'] }),
    ).toBe('verified');
    expect(ownershipOf({ owner: null, ownerVerified: false, permissions: ['place.read'] })).toBe(
      null,
    );
  });

  it('shows an applicant Home and *Your registration*, a verified owner *Your business*', () => {
    expect(labels([], ownershipOf({ owner: null, ownerVerified: false, permissions: [] }))).toEqual(
      [['nav.group.business', ['nav.yourRegistration']]],
    );
    expect(labels(['owner.access', 'place.read'], 'verified').map(([group]) => group)).toEqual([
      'nav.group.business',
      'nav.group.catalog',
    ]);
  });
});
