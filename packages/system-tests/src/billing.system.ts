// The owner path across identity, billing and catalog: a verified user applies, staff approve and
// the approval reaches the applicant's socket through Redis; billing opens the FREE account;
// the fake checkout grants a plan, and catalog's place limit follows the new entitlements.
import { LEGAL_DOCUMENT_VERSIONS, newId } from '@wayfare/contracts';
import { describe, expect, it } from 'vitest';
import { newVerifiedUser, superAdmin } from './support/actors';
import { Client } from './support/http';
import { Frames } from './support/socket';
import { waitFor } from './support/wait';

interface Plan {
  id: string;
  code: string;
  grants: { maxPlaces: number | null };
  prices: { id: string; billingInterval: string; isActive: boolean }[];
}

/**
 * A plan an owner can buy. A fresh stack has only FREE, so one is made with a price the stack's fake
 * Stripe knows, its id in Stripe's own form as the API checks; a stack that already sells one (the
 * dev seed's) is used as it is, since a price belongs to one plan.
 */
async function planOnSale(admin: Client): Promise<{ code: string; maxPlaces: number | null }> {
  const plans = await admin.data<Plan[]>('billing setup: list the plans', 'GET', '/admin/plans');
  let plan = plans.find((p) =>
    p.prices.some((price) => price.isActive && price.billingInterval === 'MONTH'),
  );
  if (plan === undefined) {
    plan = (
      await admin.data<{ plan: Plan }>(
        'billing setup: create a plan to sell',
        'POST',
        '/admin/plans',
        {
          status: 201,
          body: {
            code: 'SYSTEST_GROWTH',
            name: 'System tests',
            sortOrder: 90,
            grants: {
              maxPlaces: 3,
              autoNarration: true,
              narrationLanguageScope: 'BASIC',
              maxPhotosPerPlace: 5,
              maxMenuItemsPerPlace: 50,
              discoveryBoostSlots: 0,
              aiCreditsPerDay: 0,
              analyticsLevel: 'NONE',
              canSellVouchers: false,
              voucherCommissionBps: null,
            },
          },
        },
      )
    ).plan;
    await admin.call(
      'billing setup: give it a monthly price',
      'POST',
      `/admin/plans/${plan.id}/prices`,
      {
        status: 201,
        body: { stripePriceId: 'price_testGrowthMonthly2', billingInterval: 'MONTH' },
      },
    );
  }
  return { code: plan.code, maxPlaces: plan.grants.maxPlaces };
}

describe('an owner and their plan', () => {
  it('is approved, notified, buys a plan, and catalog follows', async () => {
    const plan = await planOnSale(await superAdmin());
    const owner = await newVerifiedUser('owner', 'owner');
    const registration = await owner.data<{ registration: { id: string } }>(
      'owner: apply',
      'POST',
      '/owner/registration',
      {
        status: 201,
        body: {
          businessName: 'Quán kiểm thử',
          businessAddress: '12 Lê Lợi, Quận 1',
          contactName: 'An',
          contactPhone: '+84901234567',
          nationalId: '079201001234',
          ownerAgreementVersion: LEGAL_DOCUMENT_VERSIONS.OWNER_AGREEMENT,
        },
      },
    );

    // The applicant's socket, open before the decision: the notice travels identity → Redis → gateway.
    const frames = await Frames.open(owner, 'the applicant’s socket');
    try {
      const admin = await superAdmin();
      await admin.call(
        'staff approve',
        'POST',
        `/admin/owner-registrations/${registration.registration.id}/approve`,
        {
          body: {},
        },
      );
      await frames.next<{ type: string }>(
        'notification:new',
        (frame) => frame.type === 'OWNER_REGISTRATION_APPROVED',
        'the OWNER_REGISTRATION_APPROVED notification on the applicant’s socket',
        15_000,
      );
    } finally {
      frames.close();
    }

    // The approval cut the old tokens; the refreshed one carries the owner claim.
    await owner.call('owner: refresh after approval', 'POST', '/auth/refresh');
    await waitFor('billing’s FREE account for the new owner', async () => {
      const account = await owner.data<{ plan: { code: string } }>(
        'owner: read billing',
        'GET',
        '/owner/billing',
      );
      return account.plan.code === 'FREE' ? account : undefined;
    });

    const offers = await owner.data<
      { code: string; prices: { id: string; billingInterval: string }[] }[]
    >('owner: the plans on sale', 'GET', '/owner/billing/plans');
    const price = offers
      .find((offer) => offer.code === plan.code)
      ?.prices.find((p) => p.billingInterval === 'MONTH');
    expect(price, `a monthly price for ${plan.code}`).toBeDefined();
    const sessionId = newId();
    await owner.call('owner: open a checkout', 'POST', '/owner/billing/checkout-session', {
      headers: { 'idempotency-key': sessionId },
      body: { planPriceId: price!.id },
    });
    await new Client('web').call(
      'the fake Stripe takes the payment',
      'POST',
      `/dev/fake-stripe/checkout/${sessionId}/pay`,
    );

    await waitFor(`billing on ${plan.code}`, async () => {
      const account = await owner.data<{ plan: { code: string } }>(
        'owner: read billing',
        'GET',
        '/owner/billing',
      );
      return account.plan.code === plan.code ? account : undefined;
    });
    const limits = await waitFor(`catalog’s place limit at ${String(plan.maxPlaces)}`, async () => {
      const read = await owner.data<{ maxPlaces: number | null }>(
        'owner: read place limits',
        'GET',
        '/owner/places/limits',
      );
      return read.maxPlaces === plan.maxPlaces ? read : undefined;
    });
    expect(limits.maxPlaces).toBe(plan.maxPlaces);
  });
});
