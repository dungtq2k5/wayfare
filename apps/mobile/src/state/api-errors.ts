import { detailsOf, hasErrorCode } from '@wayfare/api-client';

/** What the gateway's two app-wide refusals change in the app. */
export interface ApiErrorActions {
  requireUpdate: (minimumVersion: string) => void;
  requirePolicy: (currentVersion: string) => void;
}

/**
 * Routes the refusals that concern the whole app, whichever call met them: `426
 * APP_VERSION_UNSUPPORTED` → *Update required*; `409 LEGAL_VERSION_OUTDATED` → the notice again, at
 * the version in its details. Anything else is the caller's own to show.
 */
export function routeApiError(error: unknown, actions: ApiErrorActions): void {
  if (hasErrorCode(error, 'APP_VERSION_UNSUPPORTED')) {
    actions.requireUpdate(detailsOf(error, 'APP_VERSION_UNSUPPORTED')?.minimumVersion ?? '');
  } else if (hasErrorCode(error, 'LEGAL_VERSION_OUTDATED')) {
    const version = detailsOf(error, 'LEGAL_VERSION_OUTDATED')?.currentVersion;
    if (version !== undefined) actions.requirePolicy(version);
  }
}
