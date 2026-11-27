/**
 * Absolute no-odds / no-gambling / no-news sanitizer for ESPN payloads.
 *
 * Every raw ESPN JSON response passes through stripForbiddenDeep() immediately
 * after parsing and is then mapped strictly through an explicit field allowlist.
 * Betting lines, spreads, over/unders, moneylines, sportsbooks, tickets,
 * headlines, articles, and videos never enter app state, cache, or the DOM.
 */

export const FORBIDDEN_KEY_RE =
  /odds|bet|spread|overunder|over_under|moneyline|pickcenter|gambl|wager|parlay|espnbet|draftkings|fanduel|caesars|betmgm|pointsbet|barstool|tickets|headlines|articles|videos|fantasy|shop|store|promo/i;

export const FORBIDDEN_TEXT_RE =
  /\b(espn\s*bet|draftkings|fanduel|caesars\s*sportsbook|betmgm|moneyline|over\/under|point\s*spread|betting\s*odds|parlay|wager)\b/i;

const FORBIDDEN_LINK_RE =
  /odds|bet|spread|gambl|espnbet|draftkings|fanduel|tickets|news|article|video|fantasy|shop|pickcenter/i;

/**
 * Recursively strips all forbidden keys and links from any raw ESPN JSON value.
 */
export function stripForbiddenDeep(value) {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;

  if (Array.isArray(value)) {
    const out = [];
    for (const item of value) {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        // Filter out link entries pointing to odds, tickets, news, or videos
        if (typeof item.href === 'string' || Array.isArray(item.rel)) {
          const linkBlob = [
            item.href || '',
            item.text || '',
            item.shortText || '',
            ...(Array.isArray(item.rel) ? item.rel : []),
          ].join(' ');
          if (FORBIDDEN_LINK_RE.test(linkBlob)) {
            continue;
          }
        }
      }
      out.push(stripForbiddenDeep(item));
    }
    return out;
  }

  const clean = {};
  for (const [key, val] of Object.entries(value)) {
    if (FORBIDDEN_KEY_RE.test(key)) {
      continue;
    }
    clean[key] = stripForbiddenDeep(val);
  }
  return clean;
}

function cleanText(val) {
  if (val === null || val === undefined) return '';
  const str = String(val).trim();
  if (!str || FORBIDDEN_TEXT_RE.test(str)) return '';
  return str;
}

function normalizeScore(rawScore) {
  if (rawScore === null || rawScore === undefined) return '';
  if (typeof rawScore === 'object') {
    if (rawScore.displayValue !== undefined && rawScore.displayValue !== null) {
      return String(rawScore.displayValue);
    }
    if (rawScore.value !== undefined && rawScore.value !== null) {
      return String(Math.round(Number(rawScore.value)));
    }
    return '';
  }
  return String(rawScore);
}

function extractLogo(team) {
  if (!team) return '';
  if (typeof team.logo === 'string' && team.logo) return team.logo;
  if (Array.isArray(team.logos) && team.logos.length > 0) {
    const defaultLogo = team.logos.find((l) => l && typeof l.href === 'string' && l.href);
    if (defaultLogo) return defaultLogo.href;
  }
  return '';
}

function extractRecords(competitor) {
  const rawList = Array.isArray(competitor?.records)
    ? competitor.records
    : Array.isArray(competitor?.record)
      ? competitor.record
      : [];

  const seen = new Set();
  const out = [];
  for (const rec of rawList) {
    if (!rec || typeof rec !== 'object') continue;
    const summary = cleanText(rec.summary || rec.displayValue);
    if (!summary) continue;
    const type = String(rec.type || rec.name || '').toLowerCase();
    let label = 'Overall';
    if (type.includes('home')) label = 'Home';
    else if (type.includes('road') || type.includes('away')) label = 'Away';
    else if (type.includes('conf')) label = 'Conf';
    else if (type === 'total' || type === 'overall' || type === 'ytd') label = 'Overall';
    else if (rec.abbreviation && rec.abbreviation.toLowerCase() !== 'any') label = cleanText(rec.abbreviation);
    else if (rec.name) label = cleanText(rec.name);

    const key = `${label}:${summary}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ label, summary });
  }
  return out;
}

function extractLinescores(competitor) {
  if (!Array.isArray(competitor?.linescores)) return [];
  return competitor.linescores
    .map((ls, idx) => {
      if (ls === null || ls === undefined) return null;
      if (typeof ls === 'object') {
        const val = ls.displayValue ?? ls.value;
        if (val === undefined || val === null) return null;
        return {
          period: Number(ls.period || idx + 1),
          value: String(val),
        };
      }
      return { period: idx + 1, value: String(ls) };
    })
    .filter(Boolean);
}

function extractBroadcasts(comp) {
  const names = [];
  const addName = (raw) => {
    const txt = cleanText(raw);
    if (!txt) return;
    if (!names.includes(txt)) names.push(txt);
  };

  if (Array.isArray(comp?.broadcasts)) {
    // Prefer national broadcasts first
    const sorted = [...comp.broadcasts].sort((a, b) => {
      const aNat = String(a?.market?.type || a?.market || '').toLowerCase() === 'national' ? 0 : 1;
      const bNat = String(b?.market?.type || b?.market || '').toLowerCase() === 'national' ? 0 : 1;
      return aNat - bNat;
    });

    for (const b of sorted) {
      if (Array.isArray(b?.names)) {
        for (const n of b.names) addName(n);
      } else if (b?.media?.shortName) {
        addName(b.media.shortName);
      } else if (b?.shortName) {
        addName(b.shortName);
      }
    }
  }

  if (names.length === 0 && Array.isArray(comp?.geoBroadcasts)) {
    for (const gb of comp.geoBroadcasts) {
      if (gb?.media?.shortName) addName(gb.media.shortName);
    }
  }

  return names;
}

function extractSituation(comp, state) {
  if (state !== 'in') return null;
  const s = comp?.situation;
  if (!s || typeof s !== 'object') return null;

  const downDistance = cleanText(s.shortDownDistanceText || s.downDistanceText);
  const possessionText = cleanText(s.possessionText);
  const lastPlayText = cleanText(s.lastPlay?.text);
  const hasBaseballCount =
    typeof s.outs === 'number' || typeof s.balls === 'number' || typeof s.strikes === 'number';

  const result = {
    downDistance,
    possessionText,
    possessionTeamId: s.possession ? String(s.possession) : '',
    isRedZone: Boolean(s.isRedZone),
    balls: typeof s.balls === 'number' ? s.balls : null,
    strikes: typeof s.strikes === 'number' ? s.strikes : null,
    outs: typeof s.outs === 'number' ? s.outs : null,
    onFirst: Boolean(s.onFirst),
    onSecond: Boolean(s.onSecond),
    onThird: Boolean(s.onThird),
    lastPlayText,
  };

  if (
    !result.downDistance &&
    !result.possessionText &&
    !hasBaseballCount &&
    !result.lastPlayText
  ) {
    return null;
  }
  return result;
}

function extractVenue(comp) {
  const v = comp?.venue;
  if (!v || typeof v !== 'object') return null;
  const name = cleanText(v.fullName || v.shortName);
  const city = cleanText(v.address?.city);
  const state = cleanText(v.address?.state);
  if (!name && !city) return null;
  return { name, city, state };
}

function extractNote(comp) {
  if (!Array.isArray(comp?.notes) || comp.notes.length === 0) return '';
  const first = comp.notes[0];
  return cleanText(first?.headline || first?.text || '');
}

function normalizeCompetitor(raw) {
  const team = raw?.team || {};
  const rankVal = Number(raw?.curatedRank?.current);
  const rank = Number.isFinite(rankVal) && rankVal > 0 && rankVal <= 25 ? rankVal : null;

  return {
    id: String(raw?.id || team.id || ''),
    abbr: cleanText(team.abbreviation || team.shortDisplayName || '').toUpperCase(),
    name: cleanText(team.name || team.shortDisplayName || team.displayName),
    shortName: cleanText(team.shortDisplayName || team.name || team.displayName),
    displayName: cleanText(team.displayName || team.shortDisplayName || team.name),
    logo: extractLogo(team),
    color: cleanText(team.color),
    homeAway: raw?.homeAway === 'home' ? 'home' : 'away',
    score: normalizeScore(raw?.score),
    winner: Boolean(raw?.winner),
    rank,
    records: extractRecords(raw),
    linescores: extractLinescores(raw),
    hits: raw?.statistics ? null : null,
  };
}

/**
 * Normalizes a single ESPN event (from either /scoreboard or /teams/{id}/schedule)
 * using an explicit allowlist after recursive forbidden-field stripping.
 */
export function normalizeEvent(rawEvent, leagueId, source = 'scoreboard') {
  const cleanEvent = stripForbiddenDeep(rawEvent);
  if (!cleanEvent || typeof cleanEvent !== 'object') return null;

  const comp = Array.isArray(cleanEvent.competitions) ? cleanEvent.competitions[0] : null;
  if (!comp || !Array.isArray(comp.competitors) || comp.competitors.length < 2) return null;

  const statusObj = comp.status || cleanEvent.status || {};
  const statusType = statusObj.type || {};
  const rawState = String(statusType.state || 'pre').toLowerCase();
  const state = rawState === 'in' || rawState === 'post' ? rawState : 'pre';

  const competitors = comp.competitors.map(normalizeCompetitor);
  // Always order [away, home] for consistent display
  competitors.sort((a, b) => (a.homeAway === 'away' ? -1 : b.homeAway === 'away' ? 1 : 0));

  return {
    id: String(cleanEvent.id || comp.id || ''),
    league: leagueId,
    source,
    date: cleanText(comp.date || cleanEvent.date),
    name: cleanText(cleanEvent.name),
    shortName: cleanText(cleanEvent.shortName),
    state,
    completed: Boolean(statusType.completed || state === 'post'),
    statusText: cleanText(statusType.shortDetail || statusType.description || statusType.detail),
    statusDetail: cleanText(statusType.detail || statusType.description),
    clock: cleanText(statusObj.displayClock),
    period: typeof statusObj.period === 'number' ? statusObj.period : null,
    competitors,
    broadcasts: extractBroadcasts(comp),
    venue: extractVenue(comp),
    situation: extractSituation(comp, state),
    note: extractNote(comp),
  };
}

/**
 * Sanitizes and normalizes an ESPN /scoreboard JSON payload.
 */
export function sanitizeScoreboardPayload(rawPayload, leagueId) {
  const clean = stripForbiddenDeep(rawPayload);
  const rawEvents = Array.isArray(clean?.events) ? clean.events : [];
  const events = rawEvents
    .map((ev) => normalizeEvent(ev, leagueId, 'scoreboard'))
    .filter(Boolean);

  const weekText = clean?.week?.text
    ? cleanText(clean.week.text)
    : clean?.week?.number
      ? `Week ${clean.week.number}`
      : '';

  return {
    league: leagueId,
    dayDate: cleanText(clean?.day?.date),
    weekLabel: weekText,
    events,
  };
}

/**
 * Sanitizes and normalizes an ESPN /teams/{id}/schedule JSON payload.
 */
export function sanitizeSchedulePayload(rawPayload, leagueId) {
  const clean = stripForbiddenDeep(rawPayload);
  const rawTeam = clean?.team || {};
  const rawEvents = Array.isArray(clean?.events) ? clean.events : [];
  const events = rawEvents
    .map((ev) => normalizeEvent(ev, leagueId, 'schedule'))
    .filter(Boolean);

  return {
    league: leagueId,
    seasonYear: Number(clean?.season?.year) || null,
    team: {
      id: String(rawTeam.id || ''),
      abbr: cleanText(rawTeam.abbreviation).toUpperCase(),
      displayName: cleanText(rawTeam.displayName),
      shortDisplayName: cleanText(rawTeam.shortDisplayName),
      recordSummary: cleanText(rawTeam.recordSummary),
      standingSummary: cleanText(rawTeam.standingSummary),
      logo: cleanText(rawTeam.logo),
      color: cleanText(rawTeam.color),
    },
    events,
  };
}
