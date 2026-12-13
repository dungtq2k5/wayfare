/** A stored object's public URL: the media base, then the path, each segment encoded (api-endpoints-plan §0.7). */
export function mediaUrl(publicBaseUrl: string, objectPath: string): string {
  return `${publicBaseUrl}/${objectPath.split('/').map(encodeURIComponent).join('/')}`;
}

/** The cache policy of a content-addressed stored object, which never changes once written. */
export const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
