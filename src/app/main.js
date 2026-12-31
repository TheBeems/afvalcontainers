import '../styles.css';
import { createSearch } from './ui/search.js';

let mapAppModulePromise = null;

function loadMapApp(options = {}) {
  if (!mapAppModulePromise) {
    mapAppModulePromise = import('./map-app.js');
  }

  return mapAppModulePromise.then(({ startMapApp }) => startMapApp(options));
}

function handleMapStartError(error) {
  const coverageStatus = document.getElementById('coverage-status');
  if (coverageStatus) {
    coverageStatus.textContent = error.message || 'De kaart kon niet worden gestart.';
    coverageStatus.className = 'status-note error';
  }
}

function start() {
  initDecision();
  const search = createSearch({
    onResultSelected({ placeId, houseId }) {
      return loadMapApp({
        selectedHouseId: houseId,
        selectedPlaceId: placeId
      }).catch(handleMapStartError);
    }
  });

  search.initSearch();
  loadMapApp().catch(handleMapStartError);

  window.requestAnimationFrame(() => {
    window.setTimeout(() => {
      void search.preloadActiveAddressIndex().catch(() => {});
    }, 0);
  });
}

start();

import { initDecision } from '../bezwaar/decision.js';
import '../bezwaar/banner.css';
