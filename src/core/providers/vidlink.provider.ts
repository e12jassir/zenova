import {
  SHARED_ALLOW_ATTRIBUTES,
  SHARED_SANDBOX_FLAGS,
  episodeOf,
  isValidPlaybackRequest,
  seasonOf,
  type IVideoProviderStrategy,
  type PlaybackRequest,
  type PlaybackResolution,
} from './provider.interface';

/**
 * VidLink Pro: Fast adaptive HLS embed accepting IMDb IDs directly on both
 * movies and series. Requires compat mode (upstream blocks sandboxed iframes).
 */
export class VidLinkProvider implements IVideoProviderStrategy {
  readonly id = 'vidlink';
  readonly name = 'Opción 4: Ultra HD Mirror (Multi · Sub)';
  readonly shortName = 'Ultra HD';
  readonly audioHint = 'Multi · Sub';
  readonly priority = 4;
  readonly requiresCompatMode = true;

  canHandle(request: PlaybackRequest): boolean {
    return isValidPlaybackRequest(request);
  }

  resolve(request: PlaybackRequest): PlaybackResolution {
    const imdbId = encodeURIComponent(request.imdbId.trim());
    const embedUrl =
      request.type === 'series'
        ? `https://vidlink.pro/tv/${imdbId}/${seasonOf(request)}/${episodeOf(request)}`
        : `https://vidlink.pro/movie/${imdbId}`;

    return {
      providerId: this.id,
      providerName: this.name,
      audioHint: this.audioHint,
      embedUrl,
      sandboxFlags: SHARED_SANDBOX_FLAGS,
      allowAttributes: SHARED_ALLOW_ATTRIBUTES,
      requiresCompatMode: true,
    };
  }
}
