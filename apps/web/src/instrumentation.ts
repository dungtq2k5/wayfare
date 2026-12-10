/**
 * Runs once as the server starts: builds `/.well-known/assetlinks.json` from its environment, so a
 * malformed signing-key fingerprint refuses to start rather than leaving the app's links unverified.
 */
export async function register(): Promise<void> {
  await import('./app-links');
}
