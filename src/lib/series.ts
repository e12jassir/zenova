import { episodeKey, type Episode, type EpisodePointer, type ProgressEntry } from "./types";

/**
 * Returns regular episodes (`season > 0`) sorted by season and episode number.
 * Falls back to all episodes sorted if none have `season > 0`.
 */
export function getRegularEpisodes(episodes: readonly Episode[]): Episode[] {
  const regular = episodes.filter((e) => e.season > 0);
  const pool = regular.length > 0 ? regular : [...episodes];
  return [...pool].sort((a, b) => a.season - b.season || a.episode - b.episode);
}

/**
 * Finds the next regular episode after `current`.
 * If `current` is not in the regular list (e.g. a season-0 special),
 * returns the first regular episode ordered after `current`.
 */
export function findNextEpisode(
  episodes: readonly Episode[],
  current: EpisodePointer,
): Episode | undefined {
  const list = getRegularEpisodes(episodes);
  const idx = list.findIndex(
    (e) => e.season === current.season && e.episode === current.episode,
  );
  if (idx >= 0) return list[idx + 1];
  return list.find(
    (e) =>
      e.season > current.season ||
      (e.season === current.season && e.episode > current.episode),
  );
}

/**
 * Resolves which episode a series should play/resume next based on saved progress,
 * watched episode history, and loaded episode metadata.
 */
export function resolveSeriesResumePointer(
  episodes: readonly Episode[],
  progress?: ProgressEntry,
  watched?: Record<string, true>,
  seriesId?: string,
): { pointer: EpisodePointer; isNextUp: boolean; isResuming: boolean } {
  if (progress && progress.season !== undefined && progress.episode !== undefined) {
    if (!progress.completed) {
      return {
        pointer: { season: progress.season, episode: progress.episode },
        isNextUp: progress.position <= 10,
        isResuming: progress.position > 10,
      };
    }

    const next = findNextEpisode(episodes, {
      season: progress.season,
      episode: progress.episode,
    });
    if (next) {
      return {
        pointer: { season: next.season, episode: next.episode },
        isNextUp: true,
        isResuming: false,
      };
    }
    if (episodes.length === 0) {
      return {
        pointer: { season: progress.season, episode: progress.episode + 1 },
        isNextUp: true,
        isResuming: false,
      };
    }
  }

  if (episodes.length > 0) {
    const regular = getRegularEpisodes(episodes);
    const firstUnwatched =
      watched && seriesId
        ? regular.find((e) => !watched[episodeKey(seriesId, e.season, e.episode)])
        : regular[0];
    const target = firstUnwatched ?? regular[0];
    if (target) {
      const idx = regular.indexOf(target);
      return {
        pointer: { season: target.season, episode: target.episode },
        isNextUp: Boolean(firstUnwatched && idx > 0),
        isResuming: false,
      };
    }
  }

  return {
    pointer: { season: 1, episode: 1 },
    isNextUp: false,
    isResuming: false,
  };
}
