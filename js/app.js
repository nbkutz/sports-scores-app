/**
 * Main application controller for Kutz Sports Scores.
 * Manages tab navigation, date stepping, 60-second live auto-refresh,
 * manual + pull-to-refresh, Game Detail modal, and PWA service worker.
 */

import { AUTO_REFRESH_MS, LEAGUE_BY_ID } from './config.js';
import {
  enrichGameForDetail,
  fetchFavoritesBundle,
  fetchLeagueScoreboard,
  formatGameDateTimeET,
  formatUpdatedTimeET,
  getTodayET,
  hasLiveFavorite,
  hasLiveGame,
  shiftDateYYYYMMDD,
} from './api.js';
import {
  renderFavoritesView,
  renderGameDetailBody,
  renderLeagueView,
} from './render.js';

const state = {
  activeTab: 'favorites', // 'favorites' | 'nfl' | 'nhl' | 'mlb' | 'ncaaf' | 'ncaam'
  leagueDates: {
    nfl: null,
    nhl: null,
    mlb: null,
    ncaaf: null,
    ncaam: null,
  },
  favoritesBundle: null,
  leagueResults: {},
  gamesIndex: new Map(), // `${league}:${id}` -> game object
  isLoading: false,
  autoRefreshTimer: null,
  activeDetailKey: null,
  lastUpdatedAt: null,
  isStale: false,
};

const els = {
  main: document.getElementById('main-content'),
  updatedLabel: document.getElementById('updated-label'),
  liveRefreshPill: document.getElementById('live-refresh-pill'),
  refreshBtn: document.getElementById('refresh-btn'),
  staleBanner: document.getElementById('stale-banner'),
  staleBannerText: document.getElementById('stale-banner-text'),
  staleRetryBtn: document.getElementById('stale-retry-btn'),
  pullIndicator: document.getElementById('pull-indicator'),
  pullIndicatorText: document.getElementById('pull-indicator-text'),
  tabButtons: Array.from(document.querySelectorAll('.tab-btn')),
  detailBackdrop: document.getElementById('detail-backdrop'),
  detailLeagueBadge: document.getElementById('detail-league-badge'),
  detailTitle: document.getElementById('detail-title'),
  detailBody: document.getElementById('detail-body'),
  detailCloseBtn: document.getElementById('detail-close-btn'),
};

function indexGamesFromFavorites(bundle) {
  if (!bundle?.groups) return;
  for (const group of bundle.groups) {
    for (const entry of group.entries) {
      for (const g of [entry.liveGame, entry.lastGame, entry.nextGame]) {
        if (g) state.gamesIndex.set(`${g.league}:${g.id}`, g);
      }
    }
  }
}

function indexGamesFromLeague(result) {
  const events = result?.data?.events || [];
  for (const g of events) {
    state.gamesIndex.set(`${g.league}:${g.id}`, g);
  }
}

function updateHeaderStatus() {
  if (state.lastUpdatedAt) {
    els.updatedLabel.textContent = `Updated ${formatUpdatedTimeET(state.lastUpdatedAt)}`;
  } else if (state.isLoading) {
    els.updatedLabel.textContent = 'Updating…';
  } else {
    els.updatedLabel.textContent = 'Not yet updated';
  }

  els.refreshBtn.classList.toggle('is-spinning', state.isLoading);
  els.refreshBtn.disabled = state.isLoading;

  if (state.isStale) {
    els.staleBanner.hidden = false;
    els.staleBannerText.textContent = state.lastUpdatedAt
      ? `Couldn't refresh — showing scores from ${formatUpdatedTimeET(state.lastUpdatedAt)}.`
      : "Couldn't refresh right now. Check your connection and try again.";
  } else {
    els.staleBanner.hidden = true;
  }
}

function isCurrentViewLive() {
  if (state.activeTab === 'favorites') {
    return hasLiveFavorite(state.favoritesBundle);
  }
  const res = state.leagueResults[state.activeTab];
  return hasLiveGame(res?.data?.events || []);
}

function syncAutoRefresh() {
  const shouldRun = !document.hidden && isCurrentViewLive();
  els.liveRefreshPill.hidden = !shouldRun;

  if (shouldRun && !state.autoRefreshTimer) {
    state.autoRefreshTimer = setInterval(() => {
      if (!document.hidden && isCurrentViewLive()) {
        loadActiveView({ silent: true });
      } else {
        syncAutoRefresh();
      }
    }, AUTO_REFRESH_MS);
  } else if (!shouldRun && state.autoRefreshTimer) {
    clearInterval(state.autoRefreshTimer);
    state.autoRefreshTimer = null;
  }
}

function renderActiveView() {
  if (state.activeTab === 'favorites') {
    els.main.innerHTML = renderFavoritesView(state.favoritesBundle);
  } else {
    const res = state.leagueResults[state.activeTab];
    els.main.innerHTML = renderLeagueView(
      state.activeTab,
      res,
      state.leagueDates[state.activeTab]
    );
  }
  updateHeaderStatus();
  syncAutoRefresh();
}

async function loadActiveView({ silent = false } = {}) {
  const tabAtStart = state.activeTab;
  const dateAtStart = tabAtStart === 'favorites' ? null : state.leagueDates[tabAtStart];

  state.isLoading = true;
  updateHeaderStatus();

  if (!silent) {
    const hasExisting =
      tabAtStart === 'favorites'
        ? Boolean(state.favoritesBundle?.hasAnyData)
        : Boolean(state.leagueResults[tabAtStart]?.data);
    if (!hasExisting) {
      els.main.innerHTML = `
        <div class="loading-state">
          <div class="spinner" aria-hidden="true"></div>
          <p>Loading scores…</p>
        </div>
      `;
    }
  }

  try {
    if (tabAtStart === 'favorites') {
      const bundle = await fetchFavoritesBundle();
      if (state.activeTab !== tabAtStart) return;
      state.favoritesBundle = bundle;
      indexGamesFromFavorites(bundle);
      state.lastUpdatedAt = bundle.updatedAt;
      state.isStale = bundle.stale;
    } else {
      const result = await fetchLeagueScoreboard(tabAtStart, dateAtStart);
      if (state.activeTab !== tabAtStart || state.leagueDates[tabAtStart] !== dateAtStart) {
        return;
      }
      state.leagueResults[tabAtStart] = result;
      indexGamesFromLeague(result);
      state.lastUpdatedAt = result.updatedAt;
      state.isStale = result.stale;
    }
  } finally {
    state.isLoading = false;
    renderActiveView();
    // If Game Detail is currently open, refresh its data too
    if (state.activeDetailKey && !els.detailBackdrop.hidden) {
      const updatedGame = state.gamesIndex.get(state.activeDetailKey);
      if (updatedGame) {
        els.detailBody.innerHTML = renderGameDetailBody(updatedGame, false);
      }
    }
  }
}

function setActiveTab(tabId) {
  if (state.activeTab === tabId) return;
  state.activeTab = tabId;

  for (const btn of els.tabButtons) {
    const isSelected = btn.dataset.tab === tabId;
    btn.classList.toggle('active', isSelected);
    btn.setAttribute('aria-selected', String(isSelected));
  }

  window.scrollTo({ top: 0, behavior: 'instant' });
  loadActiveView();
}

function handleDateAction(action) {
  const leagueId = state.activeTab;
  if (leagueId === 'favorites') return;

  const current = state.leagueDates[leagueId] || getTodayET();
  if (action === 'today') {
    state.leagueDates[leagueId] = null;
  } else if (action === 'prev') {
    state.leagueDates[leagueId] = shiftDateYYYYMMDD(current, -1);
  } else if (action === 'next') {
    state.leagueDates[leagueId] = shiftDateYYYYMMDD(current, 1);
  }
  loadActiveView();
}

/* ------------------------------------------------------------------ */
/*  Game Detail Sheet                                                 */
/* ------------------------------------------------------------------ */

async function openGameDetail(leagueId, gameId) {
  const key = `${leagueId}:${gameId}`;
  const game = state.gamesIndex.get(key);
  if (!game) return;

  state.activeDetailKey = key;
  const league = LEAGUE_BY_ID[leagueId];
  els.detailLeagueBadge.textContent = league ? league.label : leagueId.toUpperCase();
  els.detailTitle.textContent =
    game.state === 'pre'
      ? formatGameDateTimeET(game.date)
      : game.statusText || (game.state === 'in' ? 'Live' : 'Final');

  const needsEnrich =
    game.source !== 'scoreboard' ||
    (game.state !== 'pre' && !game.competitors.some((c) => c.linescores.length > 0));

  els.detailBody.innerHTML = renderGameDetailBody(game, needsEnrich);
  els.detailBackdrop.hidden = false;
  document.body.classList.add('modal-open');
  els.detailCloseBtn.focus();

  if (needsEnrich) {
    const enriched = await enrichGameForDetail(game);
    if (enriched && state.activeDetailKey === key && !els.detailBackdrop.hidden) {
      state.gamesIndex.set(key, enriched);
      els.detailBody.innerHTML = renderGameDetailBody(enriched, false);
    }
  }
}

function closeGameDetail() {
  state.activeDetailKey = null;
  els.detailBackdrop.hidden = true;
  document.body.classList.remove('modal-open');
}

/* ------------------------------------------------------------------ */
/*  Pull-to-Refresh (Touch Devices)                                   */
/* ------------------------------------------------------------------ */

function initPullToRefresh() {
  let startY = 0;
  let pulling = false;
  const THRESHOLD = 68;

  window.addEventListener(
    'touchstart',
    (e) => {
      if (window.scrollY === 0 && els.detailBackdrop.hidden && e.touches.length === 1) {
        startY = e.touches[0].clientY;
        pulling = true;
      }
    },
    { passive: true }
  );

  window.addEventListener(
    'touchmove',
    (e) => {
      if (!pulling || state.isLoading) return;
      const dy = e.touches[0].clientY - startY;
      if (dy > 16 && window.scrollY === 0) {
        const clamped = Math.min(dy * 0.5, 64);
        els.pullIndicator.style.height = `${clamped}px`;
        els.pullIndicator.classList.add('visible');
        els.pullIndicatorText.textContent =
          dy >= THRESHOLD ? 'Release to refresh' : 'Pull to refresh';
      } else {
        els.pullIndicator.style.height = '0px';
        els.pullIndicator.classList.remove('visible');
      }
    },
    { passive: true }
  );

  window.addEventListener(
    'touchend',
    (e) => {
      if (!pulling) return;
      pulling = false;
      const dy = (e.changedTouches[0]?.clientY || 0) - startY;
      els.pullIndicator.style.height = '0px';
      els.pullIndicator.classList.remove('visible');
      if (dy >= THRESHOLD && window.scrollY === 0 && !state.isLoading) {
        loadActiveView({ silent: true });
      }
    },
    { passive: true }
  );
}

/* ------------------------------------------------------------------ */
/*  Event Wiring & PWA Service Worker Registration                    */
/* ------------------------------------------------------------------ */

function initEvents() {
  for (const btn of els.tabButtons) {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
  }

  els.refreshBtn.addEventListener('click', () => loadActiveView({ silent: true }));
  els.staleRetryBtn.addEventListener('click', () => loadActiveView({ silent: true }));

  els.main.addEventListener('click', (e) => {
    const dateBtn = e.target.closest('[data-date-action]');
    if (dateBtn) {
      handleDateAction(dateBtn.dataset.dateAction);
      return;
    }

    const trigger = e.target.closest('.game-trigger');
    if (trigger) {
      openGameDetail(trigger.dataset.league, trigger.dataset.gameId);
    }
  });

  els.detailCloseBtn.addEventListener('click', closeGameDetail);
  els.detailBackdrop.addEventListener('click', (e) => {
    if (e.target === els.detailBackdrop) closeGameDetail();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !els.detailBackdrop.hidden) {
      closeGameDetail();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      if (isCurrentViewLive()) {
        loadActiveView({ silent: true });
      }
    }
    syncAutoRefresh();
  });

  window.addEventListener('online', () => {
    if (state.isStale) loadActiveView({ silent: true });
  });

  initPullToRefresh();
}

function registerServiceWorker() {
  const isCapacitorNative = Boolean(window.Capacitor?.isNativePlatform?.());
  if (isCapacitorNative) return;
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Non-fatal if SW cannot register (e.g. insecure context)
      });
    });
  }
}

initEvents();
registerServiceWorker();
loadActiveView();
