/**
 * Static configuration for Kutz Sports Scores.
 * All endpoints use ESPN's public site.api.espn.com host (no API key required).
 */

export const TIMEZONE = 'America/New_York';
export const AUTO_REFRESH_MS = 60_000;
export const CACHE_PREFIX = 'kutz_scores_v1_';

export const LEAGUES = [
  {
    id: 'nfl',
    label: 'NFL',
    name: 'NFL',
    mode: 'weekly',
    scoreboardUrl: 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard',
    periodLabel: 'Q',
  },
  {
    id: 'nhl',
    label: 'NHL',
    name: 'NHL',
    mode: 'daily',
    scoreboardUrl: 'https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard',
    periodLabel: 'P',
  },
  {
    id: 'mlb',
    label: 'MLB',
    name: 'MLB',
    mode: 'daily',
    scoreboardUrl: 'https://site.api.espn.com/apis/site/v2/sports/baseball/mlb/scoreboard',
    periodLabel: '',
  },
  {
    id: 'ncaaf',
    label: 'NCAAF',
    name: 'NCAA Football',
    mode: 'weekly',
    scoreboardUrl: 'https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?groups=80&limit=300',
    periodLabel: 'Q',
  },
  {
    id: 'ncaam',
    label: 'NCAAM',
    name: "NCAA Men's Basketball",
    mode: 'daily',
    scoreboardUrl: 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?groups=50&limit=300',
    periodLabel: 'H',
  },
];

export const LEAGUE_BY_ID = Object.fromEntries(LEAGUES.map((l) => [l.id, l]));

/**
 * Nic's favorite teams in exact display order from BRIEF.md.
 * Clean array structure so future additions are straightforward.
 */
export const FAVORITE_GROUPS = [
  {
    id: 'kc-chiefs',
    name: 'Kansas City Chiefs',
    shortName: 'Chiefs',
    accent: '#E31837',
    teams: [
      {
        league: 'nfl',
        abbr: 'KC',
        espnId: 'kc',
        sportLabel: 'NFL',
        scheduleUrl: 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/kc/schedule',
        allowOffseasonFallback: false,
      },
    ],
  },
  {
    id: 'stl-blues',
    name: 'St. Louis Blues',
    shortName: 'Blues',
    accent: '#002F87',
    teams: [
      {
        league: 'nhl',
        abbr: 'STL',
        espnId: 'stl',
        sportLabel: 'NHL',
        scheduleUrl: 'https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/teams/stl/schedule',
        allowOffseasonFallback: false,
      },
    ],
  },
  {
    id: 'stl-cardinals',
    name: 'St. Louis Cardinals',
    shortName: 'Cardinals',
    accent: '#C41E3A',
    teams: [
      {
        league: 'mlb',
        abbr: 'STL',
        espnId: 'stl',
        sportLabel: 'MLB',
        scheduleUrl: 'https://site.api.espn.com/apis/site/v2/sports/baseball/mlb/teams/stl/schedule',
        allowOffseasonFallback: true,
      },
    ],
  },
  {
    id: 'mizzou-tigers',
    name: 'Missouri Tigers',
    shortName: 'Mizzou',
    accent: '#F1B82D',
    teams: [
      {
        league: 'ncaaf',
        abbr: 'MIZ',
        espnId: '142',
        sportLabel: 'Football',
        scheduleUrl: 'https://site.api.espn.com/apis/site/v2/sports/football/college-football/teams/142/schedule',
        allowOffseasonFallback: false,
      },
      {
        league: 'ncaam',
        abbr: 'MIZ',
        espnId: '142',
        sportLabel: "Men's Basketball",
        scheduleUrl: 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams/142/schedule',
        allowOffseasonFallback: false,
      },
    ],
  },
];

export const ALL_FAVORITE_TEAMS = FAVORITE_GROUPS.flatMap((group) =>
  group.teams.map((team) => ({ ...team, groupId: group.id, groupName: group.name }))
);

export function isFavoriteTeam(leagueId, abbr) {
  if (!leagueId || !abbr) return false;
  const upper = String(abbr).toUpperCase();
  return ALL_FAVORITE_TEAMS.some(
    (t) => t.league === leagueId && t.abbr.toUpperCase() === upper
  );
}
