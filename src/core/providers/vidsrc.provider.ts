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
 * VidSrc family. `VidSrcMeProvider` points directly to `vidsrc.sh` to avoid
 * an unnecessary HTTP 301 redirect (~250ms saved).
 */
export class VidSrcMeProvider implements IVideoProviderStrategy {
  readonly id = 'vidsrc_me';
  readonly name = 'Opción 3: Directo Rápido (HD · Sub)';
  readonly shortName = 'Directo HD';
  readonly audioHint = 'Directo · Sub';
  readonly priority = 3;
  readonly requiresCompatMode = true;

  canHandle(request: PlaybackRequest): boolean {
    return isValidPlaybackRequest(request);
  }

  resolve(request: PlaybackRequest): PlaybackResolution {
    const imdbId = encodeURIComponent(request.imdbId.trim());
    const embedUrl =
      request.type === 'series'
        ? `https://vidsrc.sh/embed/tv/${imdbId}/${seasonOf(request)}/${episodeOf(request)}`
        : `https://vidsrc.sh/embed/movie/${imdbId}`;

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

export class VidSrcSuProvider implements IVideoProviderStrategy {
  readonly id = 'vidsrc_su';
  readonly name = 'Opción 5: Respaldo Multi-Servidor (HD)';
  readonly shortName = 'Respaldo HD';
  readonly audioHint = 'Multi · Sub';
  readonly priority = 5;
  readonly requiresCompatMode = true;

  canHandle(request: PlaybackRequest): boolean {
    return isValidPlaybackRequest(request);
  }

  resolve(request: PlaybackRequest): PlaybackResolution {
    const imdbId = encodeURIComponent(request.imdbId.trim());
    const embedUrl =
      request.type === 'series'
        ? `https://vidsrc.su/embed/tv/${imdbId}/${seasonOf(request)}/${episodeOf(request)}`
        : `https://vidsrc.su/embed/movie/${imdbId}`;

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

export class VidSrcToProvider implements IVideoProviderStrategy {
  readonly id = 'vidsrc_to';
  readonly name = 'Opción 3: Espejo HD (Multi · Compat)';
  readonly shortName = 'Opción 3';
  readonly audioHint = 'HD Mirror';
  readonly priority = 3;
  readonly requiresCompatMode = true;

  canHandle(request: PlaybackRequest): boolean {
    return isValidPlaybackRequest(request);
  }

  resolve(request: PlaybackRequest): PlaybackResolution {
    const imdbId = encodeURIComponent(request.imdbId.trim());
    const embedUrl =
      request.type === 'series'
        ? `https://vidsrc.to/embed/tv/${imdbId}/${seasonOf(request)}/${episodeOf(request)}`
        : `https://vidsrc.to/embed/movie/${imdbId}`;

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
