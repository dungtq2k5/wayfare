import type { Entitlements } from '@wayfare/contracts';
import { analyticsLevelProto, narrationLanguageScopeProto } from '@wayfare/contracts/grpc';
import type { billingGrpc } from '@wayfare/contracts/grpc';
import { responseProtoEnum } from '@wayfare/nest-common';

/** billing's grant set; an absent optional becomes `null` (conventions §6.3). */
export function toEntitlements(grants: billingGrpc.Entitlements | undefined): Entitlements {
  if (grants === undefined) throw new Error('billing sent no grants');
  return {
    maxPlaces: grants.maxPlaces,
    autoNarration: grants.autoNarration,
    narrationLanguageScope: responseProtoEnum(
      narrationLanguageScopeProto,
      grants.narrationLanguageScope,
      'billing',
      'narration scope',
    ),
    maxPhotosPerPlace: grants.maxPhotosPerPlace,
    maxMenuItemsPerPlace: grants.maxMenuItemsPerPlace,
    discoveryBoostSlots: grants.discoveryBoostSlots,
    aiCreditsPerDay: grants.aiCreditsPerDay,
    analyticsLevel: responseProtoEnum(
      analyticsLevelProto,
      grants.analyticsLevel,
      'billing',
      'analytics level',
    ),
    canSellVouchers: grants.canSellVouchers,
    voucherCommissionBps: grants.voucherCommissionBps ?? null,
  };
}
