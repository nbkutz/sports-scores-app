/**
 * ESPN API fetch layer, America/New_York date utilities,
 * Favorites live/last/next resolver, and localStorage offline cache.
 */

import {
  ALL_FAVORITE_TEAMS,
  CACHE_PREFIX,
  FAVORITE_GROUPS,
  LEAGUE_BY_ID,
  LEAGUES,
  TIMEZONE,
} from './config.js';
import {
  sanitizeSchedulePayload,
  sanitizeScoreboardPayload,
} from './sanitize.js';

const FETCH_TIMEOUT_MS = 12_000;
const memoryCache = new Map();

/* ------------------------------------------------------------------ */
/*  America/New_York Date & Time Formatting                           */
/* ------------------------------------------------------------------ */

export function getTodayET(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}${map.month}${map.day}`;
}

export function isoToYYYYMMDD_ET(isoString) {
  if (!isoString) return getTodayET();
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return getTodayET();
  return getTodayET(d);
}

export function shiftDateYYYYMMDD(yyyymmdd, deltaDays) {
  const y = Number(yyyymmdd.slice(0, 4));
  const m = Number(yyyymmdd.slice(4, 6)) - 1;
  const d = Number(yyyymmdd.slice(6, 8));
  // Use UTC noon so DST transitions never skip or double a calendar day
  const dt = new Date(Date.UTC(y, m, d + deltaDays, 12, 0, 0));
  const yy = String(dt.getUTCFullYear());
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

export function formatYYYYMMDDLabel(yyyymmdd) {
  const y = Number(yyyymmdd.slice(0, 4));
  const m = Number(yyyymmdd.slice(4, 6)) - 1;
  const d = Number(yyyymmdd.slice(6, 8));
  const dt = new Date(Date.UTC(y, m, d, 12, 0, 0));
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(dt);
}

export function formatUpdatedTimeET(timestampMs) {
  if (!timestampMs) return '';
  const dt = new Date(timestampMs);
  if (Number.isNaN(dt.getTime())) return '';
  const hhmm = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(dt);
  return `${hhmm} ET`;
}

export function formatShortDateET(isoString) {
  if (!isoString) return '';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(dt);
}

export function formatTimeET(isoString) {
  if (!isoString) return '';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return '';
  const timeStr = new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(dt);
  return `${timeStr} ET`;
}

export function formatGameDateTimeET(isoString, now = new Date()) {
  if (!isoString) return 'TBD';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return 'TBD';

  const gameDay = getTodayET(dt);
  const today = getTodayET(now);
  const tomorrow = shiftDateYYYYMMDD(today, 1);
  const yesterday = shiftDateYYYYMMDD(today, -1);

  const timeStr = formatTimeET(isoString);
  if (gameDay === today) return `Today · ${timeStr}`;
  if (gameDay === tomorrow) return `Tomorrow · ${timeStr}`;
  if (gameDay === yesterday) return `Yesterday · ${timeStr}`;

  const datePart = new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(dt);

  const gameYear = Number(gameDay.slice(0, 4));
  const nowYear = Number(today.slice(0, 4));
  const yearSuffix = gameYear !== nowYear ? `, ${gameYear}` : '';

  return `${datePart}${yearSuffix} · ${timeStr}`;
}

/* ------------------------------------------------------------------ */
/*  Safe LocalStorage Cache (with in-memory fallback)                 */
/* ------------------------------------------------------------------ */

export function readCache(key) {
  const fullKey = `${CACHE_PREFIX}${key}`;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(fullKey);
      if (raw) return JSON.parse(raw);
    }
  } catch {
    // Ignore storage read errors
  }
  return memoryCache.get(fullKey) || null;
}

export function writeCache(key, data, updatedAt = Date.now()) {
  const fullKey = `${CACHE_PREFIX}${key}`;
  const entry = { updatedAt, data };
  memoryCache.set(fullKey, entry);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(fullKey, JSON.stringify(entry));
    }
  } catch {
    // Ignore quota or private-mode errors
  }
  return entry;
}

/* ------------------------------------------------------------------ */
/*  Network Helpers                                                   */
/* ------------------------------------------------------------------ */

async function fetchJson(url, fetchImpl = globalThis.fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export function buildScoreboardUrl(leagueId, dateYYYYMMDD = null) {
  const league = LEAGUE_BY_ID[leagueId];
  if (!league) throw new Error(`Unknown league: ${leagueId}`);
  const base = league.scoreboardUrl;
  const effectiveDate = dateYYYYMMDD || (league.mode === 'daily' ? getTodayET() : null);
  if (!effectiveDate) return base;
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}dates=${effectiveDate}`;
}

export async function fetchLeagueScoreboard(leagueId, dateYYYYMMDD = null, fetchImpl = globalThis.fetch) {
  const cacheKey = `scoreboard_${leagueId}_${dateYYYYMMDD || 'current'}`;
  const url = buildScoreboardUrl(leagueId, dateYYYYMMDD);

  try {
    const raw = await fetchJson(url, fetchImpl);
    const data = sanitizeScoreboardPayload(raw, leagueId);
    const saved = writeCache(cacheKey, data);
    return {
      data: saved.data,
      updatedAt: saved.updatedAt,
      stale: false,
      error: null,
    };
  } catch (err) {
    const cached = readCache(cacheKey);
    return {
      data: cached?.data || null,
      updatedAt: cached?.updatedAt || null,
      stale: true,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function fetchTeamSchedule(teamConfig, fetchImpl = globalThis.fetch) {
  const cacheKey = `schedule_${teamConfig.league}_${teamConfig.espnId}`;
  try {
    const raw = await fetchJson(teamConfig.scheduleUrl, fetchImpl);
    const data = sanitizeSchedulePayload(raw, teamConfig.league);

    // Offseason fallback (e.g., MLB Cardinals in November): if current schedule has
    // zero completed/live games, fetch the most recent completed season to surface the last game.
    const hasCompletedOrLive = data.events.some(
      (ev) => ev.state === 'post' || ev.state === 'in'
    );
    if (teamConfig.allowOffseasonFallback && !hasCompletedOrLive) {
      const firstEventYear = data.events[0]?.date
        ? Number(isoToYYYYMMDD_ET(data.events[0].date).slice(0, 4))
        : null;
      const currentYearET = Number(getTodayET().slice(0, 4));
      const targetYear =
        firstEventYear && firstEventYear > currentYearET
          ? firstEventYear - 1
          : data.seasonYear && data.seasonYear <= currentYearET
            ? data.seasonYear
            : currentYearET;
      try {
        const sep = teamConfig.scheduleUrl.includes('?') ? '&' : '?';
        const prevRaw = await fetchJson(`${teamConfig.scheduleUrl}${sep}season=${targetYear}`, fetchImpl);
        const prevData = sanitizeSchedulePayload(prevRaw, teamConfig.league);
        const prevCompleted = prevData.events.filter((ev) => ev.state === 'post');
        if (prevCompleted.length > 0) {
          const lastPrev = prevCompleted[prevCompleted.length - 1];
          data.events = [lastPrev, ...data.events];
          if (!data.team.recordSummary && prevData.team.recordSummary) {
            data.team.recordSummary = prevData.team.recordSummary;
          }
        }
        data.offseason = true;
      } catch {
        data.offseason = true;
      }
    }

    const saved = writeCache(cacheKey, data);
    return {
      data: saved.data,
      updatedAt: saved.updatedAt,
      stale: false,
      error: null,
    };
  } catch (err) {
    const cached = readCache(cacheKey);
    return {
      data: cached?.data || null,
      updatedAt: cached?.updatedAt || null,
      stale: true,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/* ------------------------------------------------------------------ */
/*  Favorites Resolver (Merges Scoreboard + Team Schedule)            */
/* ------------------------------------------------------------------ */

function eventInvolvesTeam(event, abbr) {
  const target = abbr.toUpperCase();
  return event.competitors.some((c) => c.abbr.toUpperCase() === target);
}

function mergeGamePair(scheduleGame, scoreboardGame) {
  if (!scoreboardGame) return scheduleGame;
  if (!scheduleGame) return scoreboardGame;

  // Prefer live/richer scoreboard data, keeping broadcasts/venue from schedule if missing
  return {
    ...scoreboardGame,
    broadcasts:
      scoreboardGame.broadcasts.length > 0
        ? scoreboardGame.broadcasts
        : scheduleGame.broadcasts,
    venue: scoreboardGame.venue || scheduleGame.venue,
  };
}

/**
 * Pure resolver that picks live game, last completed game, and next scheduled
 * game for a single favorite team from combined scoreboard + schedule events.
 */
export function resolveFavoriteTeamState(teamConfig, scoreboardEvents = [], scheduleData = null, now = new Date()) {
  const sbMatches = (scoreboardEvents || []).filter((ev) =>
    eventInvolvesTeam(ev, teamConfig.abbr)
  );
  const schedEvents = scheduleData?.events || [];

  const byId = new Map();
  for (const ev of schedEvents) {
    byId.set(ev.id, ev);
  }
  for (const sbEv of sbMatches) {
    const existing = byId.get(sbEv.id);
    byId.set(sbEv.id, mergeGamePair(existing, sbEv));
  }

  const allGames = Array.from(byId.values()).sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );

  const liveGame = allGames.find((g) => g.state === 'in') || null;
  const completedGames = allGames.filter((g) => g.state === 'post');
  const upcomingGames = allGames.filter((g) => g.state === 'pre');

  const lastGame = completedGames.length > 0 ? completedGames[completedGames.length - 1] : null;

  // Prefer the earliest upcoming game not already in the distant past
  const nowMs = now.getTime();
  const nextGame =
    upcomingGames.find((g) => new Date(g.date).getTime() >= nowMs - 6 * 3600_000) ||
    upcomingGames[0] ||
    null;

  // Determine offseason status (e.g., MLB Cardinals when > 21 days from both last & next game)
  let offseason = Boolean(scheduleData?.offseason);
  if (!liveGame && !offseason && teamConfig.allowOffseasonFallback) {
    const twentyOneDaysMs = 21 * 86_400_000;
    const lastFar = !lastGame || nowMs - new Date(lastGame.date).getTime() > twentyOneDaysMs;
    const nextFar = !nextGame || new Date(nextGame.date).getTime() - nowMs > twentyOneDaysMs;
    if (lastFar && nextFar) offseason = true;
  }

  // Extract team info (logo, record) from schedule or matching competitor
  let teamLogo = scheduleData?.team?.logo || '';
  let recordSummary = scheduleData?.team?.recordSummary || '';
  const sampleGame = liveGame || lastGame || nextGame;
  if (sampleGame) {
    const me = sampleGame.competitors.find(
      (c) => c.abbr.toUpperCase() === teamConfig.abbr.toUpperCase()
    );
    if (me) {
      if (!teamLogo && me.logo) teamLogo = me.logo;
      if (!recordSummary && me.records[0]?.summary) recordSummary = me.records[0].summary;
    }
  }

  return {
    teamConfig,
    teamInfo: {
      abbr: teamConfig.abbr,
      displayName: scheduleData?.team?.displayName || teamConfig.groupName || teamConfig.abbr,
      recordSummary,
      logo: teamLogo,
    },
    liveGame,
    lastGame,
    nextGame,
    offseason,
  };
}

/**
 * Fetches all 5 league scoreboards + all 5 favorite team schedules in parallel
 * and assembles the Favorites view data in exact BRIEF.md order.
 */
export async function fetchFavoritesBundle(fetchImpl = globalThis.fetch) {
  const [sbResults, schedResults] = await Promise.all([
    Promise.all(LEAGUES.map((l) => fetchLeagueScoreboard(l.id, null, fetchImpl))),
    Promise.all(ALL_FAVORITE_TEAMS.map((t) => fetchTeamSchedule(t, fetchImpl))),
  ]);

  const scoreboardByLeague = {};
  LEAGUES.forEach((l, i) => {
    scoreboardByLeague[l.id] = sbResults[i];
  });

  const scheduleByKey = {};
  ALL_FAVORITE_TEAMS.forEach((t, i) => {
    scheduleByKey[`${t.league}_${t.espnId}`] = schedResults[i];
  });

  const groups = FAVORITE_GROUPS.map((group) => ({
    ...group,
    entries: group.teams.map((teamConfig) => {
      const sb = scoreboardByLeague[teamConfig.league];
      const sched = scheduleByKey[`${teamConfig.league}_${teamConfig.espnId}`];
      return resolveFavoriteTeamState(
        teamConfig,
        sb?.data?.events || [],
        sched?.data || null
      );
    }),
  }));

  const allResults = [...sbResults, ...schedResults];
  const anyError = allResults.some((r) => r.stale);
  const timestamps = allResults.map((r) => r.updatedAt).filter(Boolean);
  const updatedAt = timestamps.length > 0 ? Math.max(...timestamps) : null;
  const hasAnyData = allResults.some((r) => Boolean(r.data));

  return {
    groups,
    scoreboardByLeague,
    updatedAt,
    stale: anyError,
    hasAnyData,
    errors: allResults.filter((r) => r.error).map((r) => r.error),
  };
}

/**
 * Enriches a game tapped from a team schedule (which lacks linescores/records)
 * by fetching that game's single-day league scoreboard from the listed ESPN endpoint.
 */
export async function enrichGameForDetail(game, fetchImpl = globalThis.fetch) {
  if (!game) return null;
  const hasLinescores = game.competitors.some((c) => c.linescores.length > 0);
  const hasRecords = game.competitors.some((c) => c.records.length > 0);
  if (game.source === 'scoreboard' && (hasLinescores || game.state === 'pre') && hasRecords) {
    return game;
  }

  const gameDateET = isoToYYYYMMDD_ET(game.date);
  const result = await fetchLeagueScoreboard(game.league, gameDateET, fetchImpl);
  const events = result.data?.events || [];

  const match =
    events.find((ev) => ev.id === game.id) ||
    events.find((ev) => {
      const abbrs = new Set(ev.competitors.map((c) => c.abbr));
      return game.competitors.every((c) => abbrs.has(c.abbr));
    });

  return match ? mergeGamePair(game, match) : game;
}

/**
 * Returns true if any displayed game in the Favorites bundle is currently live.
 */
export function hasLiveFavorite(bundle) {
  if (!bundle?.groups) return false;
  return bundle.groups.some((g) => g.entries.some((e) => Boolean(e.liveGame)));
}

/**
 * Returns true if any game in a league scoreboard list is currently live.
 */
export function hasLiveGame(events = []) {
  return events.some((ev) => ev.state === 'in');
}
