/**
 * Pure DOM/HTML rendering functions for Favorites, League Scoreboards,
 * and the Game Detail sheet. Strictly scores-only: zero ads, zero odds.
 */

import { isFavoriteTeam, LEAGUE_BY_ID } from './config.js';
import {
  formatGameDateTimeET,
  formatShortDateET,
  formatTimeET,
  formatYYYYMMDDLabel,
  getTodayET,
} from './api.js';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderTeamLogo(team, size = 28) {
  const abbr = escapeHtml(team?.abbr || '?');
  if (team?.logo) {
    return `
      <span class="team-logo-wrap" style="width:${size}px;height:${size}px">
        <img
          src="${escapeHtml(team.logo)}"
          alt="${abbr}"
          width="${size}"
          height="${size}"
          loading="lazy"
          decoding="async"
          onerror="this.hidden=true;this.nextElementSibling.hidden=false"
        />
        <span class="team-monogram" hidden>${abbr}</span>
      </span>
    `;
  }
  return `
    <span class="team-logo-wrap" style="width:${size}px;height:${size}px">
      <span class="team-monogram">${abbr}</span>
    </span>
  `;
}

function formatSituationLine(game) {
  const s = game?.situation;
  if (!s) return '';
  const parts = [];
  if (s.downDistance) parts.push(s.downDistance);
  if (s.isRedZone) parts.push('Red Zone');
  if (s.outs !== null) {
    const outLabel = s.outs === 1 ? '1 Out' : `${s.outs} Outs`;
    parts.push(outLabel);
  }
  if (s.balls !== null && s.strikes !== null) {
    parts.push(`${s.balls}-${s.strikes} count`);
  }
  const bases = [];
  if (s.onFirst) bases.push('1st');
  if (s.onSecond) bases.push('2nd');
  if (s.onThird) bases.push('3rd');
  if (bases.length > 0) parts.push(`On ${bases.join(', ')}`);

  if (parts.length === 0 && s.possessionText) {
    parts.push(s.possessionText);
  }
  return parts.join(' · ');
}

function getGameBadgeText(game) {
  if (game.state === 'in') {
    return game.statusText || (game.clock ? `${game.clock}` : 'LIVE');
  }
  if (game.state === 'post') {
    return game.statusText || 'Final';
  }
  return formatTimeET(game.date) || game.statusText || 'Scheduled';
}

function renderFavoriteTeamBlock(entry, showSportHeading) {
  const { teamConfig, teamInfo, liveGame, lastGame, nextGame, offseason } = entry;
  const abbr = teamConfig.abbr.toUpperCase();
  const league = LEAGUE_BY_ID[teamConfig.league];

  const sportBar = showSportHeading
    ? `<div class="fav-subhead">
         <span class="fav-sport-pill">${escapeHtml(teamConfig.sportLabel)}</span>
         ${teamInfo.recordSummary ? `<span class="fav-sub-record">${escapeHtml(teamInfo.recordSummary)}</span>` : ''}
       </div>`
    : '';

  if (liveGame) {
    const sitLine = formatSituationLine(liveGame);
    const network = liveGame.broadcasts[0] || '';
    const [away, home] = liveGame.competitors;
    return `
      <div class="fav-block">
        ${sportBar}
        <button class="fav-live-card game-trigger" type="button" data-game-id="${escapeHtml(liveGame.id)}" data-league="${escapeHtml(liveGame.league)}">
          <div class="fav-live-top">
            <span class="live-badge"><span class="live-dot"></span>LIVE · ${escapeHtml(getGameBadgeText(liveGame))}</span>
            ${network ? `<span class="network-chip">${escapeHtml(network)}</span>` : ''}
          </div>
          <div class="fav-live-rows">
            ${[away, home]
              .map(
                (c) => `
              <div class="score-row ${c.abbr === abbr ? 'is-fav-team' : ''}">
                <div class="team-cell">
                  ${renderTeamLogo(c, 26)}
                  <span class="team-name">
                    ${c.rank ? `<span class="team-rank">${c.rank}</span>` : ''}
                    ${escapeHtml(c.shortName || c.displayName)}
                  </span>
                  ${c.records[0] ? `<span class="team-rec">${escapeHtml(c.records[0].summary)}</span>` : ''}
                </div>
                <span class="score-num">${escapeHtml(c.score || '0')}</span>
              </div>
            `
              )
              .join('')}
          </div>
          ${sitLine ? `<div class="situation-bar">${escapeHtml(sitLine)}</div>` : ''}
        </button>
      </div>
    `;
  }

  // Idle state: Last Game + Next Game
  let lastHtml = `<div class="fav-slot fav-slot-empty"><span class="slot-label">Last Game</span><span class="slot-muted">No recent result</span></div>`;
  if (lastGame) {
    const me = lastGame.competitors.find((c) => c.abbr === abbr) || lastGame.competitors[0];
    const opp = lastGame.competitors.find((c) => c.abbr !== abbr) || lastGame.competitors[1];
    const vsPrefix = me.homeAway === 'home' ? 'vs' : '@';
    const myScore = Number(me.score);
    const oppScore = Number(opp.score);
    const outcome =
      me.winner || (Number.isFinite(myScore) && Number.isFinite(oppScore) && myScore > oppScore)
        ? 'W'
        : opp.winner || (Number.isFinite(myScore) && Number.isFinite(oppScore) && myScore < oppScore)
          ? 'L'
          : 'T';
    const outcomeClass = outcome === 'W' ? 'outcome-w' : outcome === 'L' ? 'outcome-l' : 'outcome-t';
    const statusShort = lastGame.statusText && lastGame.statusText !== 'Final' ? lastGame.statusText : 'Final';

    lastHtml = `
      <button class="fav-slot game-trigger" type="button" data-game-id="${escapeHtml(lastGame.id)}" data-league="${escapeHtml(lastGame.league)}">
        <div class="slot-top">
          <span class="slot-label">Last Game</span>
          <span class="slot-date">${escapeHtml(formatShortDateET(lastGame.date))} · ${escapeHtml(statusShort)}</span>
        </div>
        <div class="slot-main">
          <div class="slot-matchup">
            <span class="outcome-badge ${outcomeClass}">${outcome}</span>
            ${renderTeamLogo(opp, 22)}
            <span class="slot-opp">${vsPrefix} ${opp.rank ? `<span class="team-rank">${opp.rank}</span> ` : ''}${escapeHtml(opp.shortName || opp.abbr)}</span>
          </div>
          <span class="slot-score">${escapeHtml(me.score)}–${escapeHtml(opp.score)}</span>
        </div>
      </button>
    `;
  }

  let nextHtml = `<div class="fav-slot fav-slot-empty"><span class="slot-label">Next Game</span><span class="slot-muted">No upcoming game scheduled</span></div>`;
  if (nextGame) {
    const me = nextGame.competitors.find((c) => c.abbr === abbr) || nextGame.competitors[0];
    const opp = nextGame.competitors.find((c) => c.abbr !== abbr) || nextGame.competitors[1];
    const vsPrefix = me.homeAway === 'home' ? 'vs' : '@';
    const network = nextGame.broadcasts[0] || '';

    nextHtml = `
      <button class="fav-slot game-trigger" type="button" data-game-id="${escapeHtml(nextGame.id)}" data-league="${escapeHtml(nextGame.league)}">
        <div class="slot-top">
          <span class="slot-label">${offseason ? 'Next Scheduled' : 'Next Game'}</span>
          ${network ? `<span class="network-chip">${escapeHtml(network)}</span>` : ''}
        </div>
        <div class="slot-main">
          <div class="slot-matchup">
            ${renderTeamLogo(opp, 22)}
            <span class="slot-opp">${vsPrefix} ${opp.rank ? `<span class="team-rank">${opp.rank}</span> ` : ''}${escapeHtml(opp.shortName || opp.abbr)}</span>
          </div>
          <span class="slot-time">${escapeHtml(formatGameDateTimeET(nextGame.date))}</span>
        </div>
      </button>
    `;
  }

  return `
    <div class="fav-block" data-league="${escapeHtml(league?.id || '')}">
      ${sportBar}
      <div class="fav-slots">
        ${lastHtml}
        ${nextHtml}
      </div>
    </div>
  `;
}

export function renderFavoritesView(bundle) {
  if (!bundle || !bundle.hasAnyData) {
    return `
      <section class="empty-panel">
        <h2>Couldn't load Favorites right now</h2>
        <p>Check your connection and tap Refresh to try again.</p>
      </section>
    `;
  }

  const cards = bundle.groups
    .map((group) => {
      const isMulti = group.entries.length > 1;
      const primary = group.entries[0];
      const anyLive = group.entries.some((e) => Boolean(e.liveGame));
      const anyOffseason = !isMulti && primary.offseason;

      return `
        <article class="fav-card ${anyLive ? 'has-live' : ''}" style="--team-accent:${escapeHtml(group.accent)}">
          <div class="fav-card-header">
            <div class="fav-identity">
              ${renderTeamLogo(primary.teamInfo, 34)}
              <div>
                <h2 class="fav-team-name">${escapeHtml(group.name)}</h2>
                <div class="fav-meta-row">
                  ${
                    isMulti
                      ? `<span class="league-tag">NCAAF · NCAAM</span>`
                      : `<span class="league-tag">${escapeHtml(primary.teamConfig.sportLabel)}</span>
                         ${primary.teamInfo.recordSummary ? `<span class="fav-record">${escapeHtml(primary.teamInfo.recordSummary)}</span>` : ''}`
                  }
                  ${anyOffseason ? `<span class="offseason-pill">Offseason</span>` : ''}
                </div>
              </div>
            </div>
            ${anyLive ? `<span class="live-chip-sm">LIVE</span>` : ''}
          </div>
          <div class="fav-card-body ${isMulti ? 'fav-multi-body' : ''}">
            ${group.entries.map((entry) => renderFavoriteTeamBlock(entry, isMulti)).join('')}
          </div>
        </article>
      `;
    })
    .join('');

  return `
    <section class="view-section" aria-label="Favorite Teams">
      <div class="section-intro">
        <h2 class="section-heading">My Teams</h2>
        <span class="section-sub">Tap any game for line score &amp; details</span>
      </div>
      <div class="favorites-grid">
        ${cards}
      </div>
    </section>
  `;
}

function renderScoreboardCard(game) {
  const [away, home] = game.competitors;
  const isLive = game.state === 'in';
  const isPost = game.state === 'post';
  const isPre = game.state === 'pre';
  const hasFav =
    isFavoriteTeam(game.league, away.abbr) || isFavoriteTeam(game.league, home.abbr);
  const network = game.broadcasts[0] || '';
  const sitLine = isLive ? formatSituationLine(game) : '';

  const statusBadge = isLive
    ? `<span class="live-badge"><span class="live-dot"></span>${escapeHtml(getGameBadgeText(game))}</span>`
    : isPost
      ? `<span class="final-badge">${escapeHtml(getGameBadgeText(game))}</span>`
      : `<span class="pre-badge">${escapeHtml(formatGameDateTimeET(game.date))}</span>`;

  const rowHtml = (c, opponent) => {
    const isFav = isFavoriteTeam(game.league, c.abbr);
    const loserDim =
      isPost && opponent.winner && !c.winner ? 'is-loser' : '';
    const winnerBold = isPost && c.winner ? 'is-winner' : '';
    const scoreDisplay = isPre ? '' : escapeHtml(c.score || '0');
    const overallRec = c.records[0]?.summary || '';

    return `
      <div class="score-row ${winnerBold} ${loserDim} ${isFav ? 'is-fav-team' : ''}">
        <div class="team-cell">
          ${renderTeamLogo(c, 26)}
          <div class="team-name-block">
            <span class="team-name">
              ${c.rank ? `<span class="team-rank">${c.rank}</span>` : ''}
              ${escapeHtml(c.shortName || c.displayName)}
              ${isFav ? `<span class="fav-inline-star" title="Favorite team">★</span>` : ''}
            </span>
            ${overallRec ? `<span class="team-rec">${escapeHtml(overallRec)}</span>` : ''}
          </div>
        </div>
        <span class="score-num">${scoreDisplay}</span>
      </div>
    `;
  };

  return `
    <button class="game-card game-trigger ${isLive ? 'is-live' : ''} ${hasFav ? 'has-favorite' : ''}" type="button" data-game-id="${escapeHtml(game.id)}" data-league="${escapeHtml(game.league)}">
      <div class="game-card-top">
        ${statusBadge}
        ${network ? `<span class="network-chip">${escapeHtml(network)}</span>` : ''}
      </div>
      <div class="game-card-rows">
        ${rowHtml(away, home)}
        ${rowHtml(home, away)}
      </div>
      ${sitLine ? `<div class="situation-bar">${escapeHtml(sitLine)}</div>` : ''}
    </button>
  `;
}

export function renderLeagueView(leagueId, result, selectedDate) {
  const league = LEAGUE_BY_ID[leagueId];
  const todayET = getTodayET();
  const isDefaultView = !selectedDate;
  const activeDate = selectedDate || todayET;

  let dateTitle = '';
  if (isDefaultView && league.mode === 'weekly') {
    const wk = result?.data?.weekLabel;
    dateTitle = wk ? `This Week · ${wk}` : 'This Week';
  } else if (activeDate === todayET) {
    dateTitle = `Today · ${formatYYYYMMDDLabel(activeDate)}`;
  } else {
    dateTitle = formatYYYYMMDDLabel(activeDate);
  }

  const dateBar = `
    <div class="date-bar">
      <button class="date-nav-btn" type="button" data-date-action="prev" aria-label="Previous day">← Prev</button>
      <div class="date-bar-center">
        <span class="date-bar-label">${escapeHtml(dateTitle)}</span>
        ${
          !isDefaultView
            ? `<button class="date-today-btn" type="button" data-date-action="today">${league.mode === 'weekly' ? 'This Week' : 'Today'}</button>`
            : ''
        }
      </div>
      <button class="date-nav-btn" type="button" data-date-action="next" aria-label="Next day">Next →</button>
    </div>
  `;

  if (!result || !result.data) {
    return `
      <section class="view-section">
        ${dateBar}
        <div class="empty-panel">
          <h2>Couldn't load ${escapeHtml(league.name)} scores</h2>
          <p>Check your connection and tap Refresh to try again.</p>
        </div>
      </section>
    `;
  }

  const events = result.data.events || [];
  if (events.length === 0) {
    return `
      <section class="view-section">
        ${dateBar}
        <div class="empty-panel">
          <h2>No ${escapeHtml(league.name)} games</h2>
          <p>Nothing scheduled for ${escapeHtml(formatYYYYMMDDLabel(activeDate))}. Use Prev or Next to browse other dates.</p>
        </div>
      </section>
    `;
  }

  // Group: Live first, then Upcoming, then Final; within each group float favorite teams to top
  const favFirst = (a, b) => {
    const aFav = a.competitors.some((c) => isFavoriteTeam(leagueId, c.abbr)) ? 0 : 1;
    const bFav = b.competitors.some((c) => isFavoriteTeam(leagueId, c.abbr)) ? 0 : 1;
    if (aFav !== bFav) return aFav - bFav;
    return new Date(a.date).getTime() - new Date(b.date).getTime();
  };

  const live = events.filter((e) => e.state === 'in').sort(favFirst);
  const pre = events.filter((e) => e.state === 'pre').sort(favFirst);
  const post = events.filter((e) => e.state === 'post').sort(favFirst);

  const renderGroup = (title, list, isLiveGroup = false) => {
    if (list.length === 0) return '';
    return `
      <div class="scoreboard-group">
        <h3 class="group-heading ${isLiveGroup ? 'group-heading-live' : ''}">
          ${isLiveGroup ? '<span class="live-dot"></span>' : ''}${escapeHtml(title)}
          <span class="group-count">${list.length}</span>
        </h3>
        <div class="games-grid">
          ${list.map(renderScoreboardCard).join('')}
        </div>
      </div>
    `;
  };

  return `
    <section class="view-section" aria-label="${escapeHtml(league.name)} Scoreboard">
      ${dateBar}
      ${renderGroup('Live Now', live, true)}
      ${renderGroup('Upcoming', pre)}
      ${renderGroup('Final', post)}
    </section>
  `;
}

/* ------------------------------------------------------------------ */
/*  Game Detail Sheet                                                 */
/* ------------------------------------------------------------------ */

function periodHeaderLabel(leagueId, periodNumber) {
  if (leagueId === 'nfl' || leagueId === 'ncaaf') {
    return periodNumber <= 4 ? `Q${periodNumber}` : periodNumber === 5 ? 'OT' : `OT${periodNumber - 4}`;
  }
  if (leagueId === 'nhl') {
    return periodNumber <= 3 ? `P${periodNumber}` : periodNumber === 4 ? 'OT' : 'SO';
  }
  if (leagueId === 'ncaam') {
    return periodNumber <= 2 ? `${periodNumber}H` : periodNumber === 3 ? 'OT' : `OT${periodNumber - 2}`;
  }
  return String(periodNumber);
}

function renderLineScoreTable(game, isEnriching) {
  const [away, home] = game.competitors;
  const maxPeriods = Math.max(away.linescores.length, home.linescores.length);

  if (maxPeriods === 0) {
    if (isEnriching) {
      return `<div class="detail-note">Loading period line score…</div>`;
    }
    if (game.state === 'pre') {
      return `<div class="detail-note">Line score will appear once the game starts.</div>`;
    }
    return `<div class="detail-note">Period-by-period line score not available in this payload.</div>`;
  }

  const cols = Array.from({ length: maxPeriods }, (_, idx) => idx + 1);
  const rowCells = (team) => {
    const byPeriod = new Map(team.linescores.map((ls) => [ls.period, ls.value]));
    return cols.map((p) => `<td>${escapeHtml(byPeriod.get(p) ?? '–')}</td>`).join('');
  };

  return `
    <div class="linescore-wrap">
      <table class="linescore-table" aria-label="Line score by period">
        <thead>
          <tr>
            <th scope="col" class="ls-team-col">Team</th>
            ${cols.map((p) => `<th scope="col">${escapeHtml(periodHeaderLabel(game.league, p))}</th>`).join('')}
            <th scope="col" class="ls-total-col">T</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row" class="ls-team-col">${escapeHtml(away.abbr)}</th>
            ${rowCells(away)}
            <td class="ls-total-col">${escapeHtml(away.score || '0')}</td>
          </tr>
          <tr>
            <th scope="row" class="ls-team-col">${escapeHtml(home.abbr)}</th>
            ${rowCells(home)}
            <td class="ls-total-col">${escapeHtml(home.score || '0')}</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;
}

export function renderGameDetailBody(game, isEnriching = false) {
  const [away, home] = game.competitors;
  const sitLine = game.state === 'in' ? formatSituationLine(game) : '';
  const hasRecords = away.records.length > 0 || home.records.length > 0;

  const teamBanner = (c) => `
    <div class="detail-team">
      ${renderTeamLogo(c, 44)}
      <div class="detail-team-name">
        ${c.rank ? `<span class="team-rank">${c.rank}</span>` : ''}
        ${escapeHtml(c.displayName || c.shortName)}
      </div>
      ${c.records[0] ? `<div class="detail-team-rec">${escapeHtml(c.records[0].summary)}</div>` : ''}
      ${game.state !== 'pre' ? `<div class="detail-team-score ${c.winner ? 'is-winner' : ''}">${escapeHtml(c.score || '0')}</div>` : ''}
    </div>
  `;

  const recordsSection = hasRecords
    ? `
      <div class="detail-section">
        <h4 class="detail-section-title">Team Records</h4>
        <div class="records-grid">
          ${[away, home]
            .map(
              (c) => `
            <div class="record-box">
              <div class="record-box-team">${escapeHtml(c.shortName || c.abbr)}</div>
              ${
                c.records.length > 0
                  ? c.records
                      .map(
                        (r) =>
                          `<div class="record-line"><span>${escapeHtml(r.label)}</span><strong>${escapeHtml(r.summary)}</strong></div>`
                      )
                      .join('')
                  : `<div class="record-line"><span>Overall</span><strong>—</strong></div>`
              }
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `
    : '';

  const broadcastSection = `
    <div class="detail-section">
      <h4 class="detail-section-title">Game Info</h4>
      <dl class="detail-info-list">
        <div class="detail-info-row">
          <dt>Date &amp; Time</dt>
          <dd>${escapeHtml(formatGameDateTimeET(game.date))}</dd>
        </div>
        ${
          game.broadcasts.length > 0
            ? `<div class="detail-info-row">
                 <dt>Broadcast</dt>
                 <dd>${escapeHtml(game.broadcasts.join(' · '))}</dd>
               </div>`
            : ''
        }
        ${
          game.venue
            ? `<div class="detail-info-row">
                 <dt>Venue</dt>
                 <dd>${escapeHtml([game.venue.name, game.venue.city, game.venue.state].filter(Boolean).join(', '))}</dd>
               </div>`
            : ''
        }
        ${
          game.note
            ? `<div class="detail-info-row">
                 <dt>Note</dt>
                 <dd>${escapeHtml(game.note)}</dd>
               </div>`
            : ''
        }
      </dl>
    </div>
  `;

  const situationSection =
    sitLine || game.situation?.lastPlayText
      ? `
      <div class="detail-section">
        <h4 class="detail-section-title">Live Situation</h4>
        <div class="detail-situation-box">
          ${sitLine ? `<div class="detail-sit-headline">${escapeHtml(sitLine)}</div>` : ''}
          ${game.situation?.lastPlayText ? `<p class="detail-last-play">${escapeHtml(game.situation.lastPlayText)}</p>` : ''}
        </div>
      </div>
    `
      : '';

  return `
    <div class="detail-matchup">
      ${teamBanner(away)}
      <div class="detail-vs">
        <span>@</span>
      </div>
      ${teamBanner(home)}
    </div>

    ${situationSection}

    <div class="detail-section">
      <h4 class="detail-section-title">Line Score</h4>
      ${renderLineScoreTable(game, isEnriching)}
    </div>

    ${recordsSection}
    ${broadcastSection}
  `;
}
