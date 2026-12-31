import { loadJson } from '../data/load-json.js';
import {
  getRequestedPlaceId,
  loadPlacesCatalog,
  loadPlacesManifest
} from './place-metadata.js';
import { escapeHtml } from '../../shared/html.js';
import {
  getPlaceDescription,
  getPlaceOgDescription,
  getPlaceSlug,
  getPlaceTitle,
  getPlaceUrl,
  SOCIAL_IMAGE_URL
} from '../../shared/seo.js';

function buildHouseDetailPath(place, detailBundle) {
  const basePath = place?.paths?.houseDetailsBase;
  if (!basePath || !detailBundle) {
    return null;
  }
  return `${basePath.replace(/\/$/, '')}/${encodeURIComponent(detailBundle)}.json`;
}

function getRequestedContainerId() {
  return new URLSearchParams(window.location.search).get('container') || null;
}

function getContainerIdPatternForPlace(place) {
  const prefix = place?.containerIdPrefix || '';
  return prefix
    ? new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\d{2}$`)
    : /^[A-Z]+\d{2}$/;
}

function isContainerIdForPlace(place, containerId) {
  return typeof containerId === 'string' && getContainerIdPatternForPlace(place).test(containerId.trim());
}

function updateMetaContent(selector, value) {
  const meta = document.querySelector(selector);
  if (meta) {
    meta.setAttribute('content', value);
  }
}

function updateLinkHref(selector, value) {
  const link = document.querySelector(selector);
  if (link) {
    link.setAttribute('href', value);
  }
}

function updateIconLinks() {
  updateLinkHref('link[rel="icon"][type="image/svg+xml"]', getRuntimePath('favicon.svg'));
  updateLinkHref('link[rel="icon"][type="image/png"]', getRuntimePath('favicon.png'));
}

let runtimeBaseUrl = null;

function getRuntimeBaseUrl() {
  if (runtimeBaseUrl) {
    return runtimeBaseUrl;
  }

  const basePath = document.querySelector('meta[name="app-base-path"]')?.getAttribute('content') || './';
  runtimeBaseUrl = new URL(basePath, document.baseURI);
  return runtimeBaseUrl;
}

function getRuntimePath(path) {
  return new URL(path, getRuntimeBaseUrl()).toString();
}

function getCleanPlaceUrl(place, places) {
  const url = new URL(window.location.href);
  const slug = getPlaceSlug(place);
  const placeSlugs = new Set(places.map((candidate) => getPlaceSlug(candidate)).filter(Boolean));
  const pathSegments = url.pathname.split('/').filter(Boolean);
  const placeSegmentIndex = pathSegments.findIndex((segment) => placeSlugs.has(segment));

  if (placeSegmentIndex >= 0) {
    pathSegments[placeSegmentIndex] = slug;
    pathSegments.length = placeSegmentIndex + 1;
  } else {
    pathSegments.push(slug);
  }

  url.pathname = `/${pathSegments.join('/')}/`;
  url.searchParams.delete('plaats');
  return url;
}

function updatePlaceUrl(place, places, options = {}) {
  if (!place || typeof window.history?.replaceState !== 'function') {
    return;
  }

  const url = getCleanPlaceUrl(place, places);
  const selectedContainerId = String(options.selectedContainerId || '').trim();
  if (selectedContainerId && isContainerIdForPlace(place, selectedContainerId)) {
    url.searchParams.set('container', selectedContainerId);
  } else {
    url.searchParams.delete('container');
  }
  window.history.replaceState({}, '', url);
}

export function createPlaceLoader(context, api) {
  const { elements, mapContext, state } = context;
  const {
    containerLayer,
    coverageLayer,
    coverageOverviewLayer,
    houseLayer,
    map,
    resultLayer,
    routeLayer,
    selectionLayer
  } = mapContext;

  // Place loads can overlap when search results switch villages; selection ids discard stale results.
  let activePlaceLoadPromise = null;

  function getPlaceById(placeId) {
    return state.placesById.get(placeId) || null;
  }

  function getActivePlaceName() {
    return state.activePlace?.name || 'dit dorp';
  }

  function getActivePlaceCity() {
    return state.activePlace?.name || '';
  }

  function getContainerEditorPlace() {
    return state.containerEditorPlace || state.activePlace;
  }

  function getContainerEditorPlaceName() {
    return getContainerEditorPlace()?.name || getActivePlaceName();
  }

  function getContainerIdPrefix() {
    return getContainerEditorPlace()?.containerIdPrefix || '';
  }

  function getContainerIdFormat() {
    return `${getContainerIdPrefix() || 'XX'}NN`;
  }

  function getContainerIdExample() {
    return `${getContainerIdPrefix() || 'XX'}33`;
  }

  function getContainerDownloadFilename() {
    return getContainerEditorPlace()?.id
      ? `${getContainerEditorPlace().id}-container-locations.json`
      : 'container-locations.json';
  }

  function getContainerIdPattern() {
    return getContainerIdPatternForPlace(getContainerEditorPlace());
  }

  function renderContainerEditorPlaceSelector() {
    if (!elements.containerEditorPlaceSelect) {
      return;
    }

    const places = state.placeCatalog.length ? state.placeCatalog : state.places;
    elements.containerEditorPlaceSelect.innerHTML = places.map((place) => `
      <option value="${escapeHtml(place.id)}"${place.id === getContainerEditorPlace()?.id ? ' selected' : ''}>${escapeHtml(place.name)}</option>
    `).join('');
    elements.containerEditorPlaceSelect.disabled = places.length === 0 || state.placeLoadStatus === 'loading';
  }

  function renderPlaceSelector() {
    if (!elements.placeSelect) {
      return;
    }

    elements.placeSelect.innerHTML = state.places.map((place) => `
      <option value="${escapeHtml(place.id)}"${place.id === state.activePlace?.id ? ' selected' : ''}>${escapeHtml(place.name)}</option>
    `).join('');
    elements.placeSelect.disabled = state.places.length === 0 || state.placeLoadStatus === 'loading';
    elements.placeSelect.onchange = async () => {
      api.closeMobileSidebarIfMobile?.();
      await selectPlace(elements.placeSelect.value);
    };
  }

  function updatePlaceText(place) {
    const title = getPlaceTitle(place);
    const description = getPlaceDescription(place);
    const ogDescription = getPlaceOgDescription(place);
    const url = getPlaceUrl(place);
    document.title = title;

    updateMetaContent('meta[name="description"]', description);
    updateLinkHref('link[rel="canonical"]', url);
    updateMetaContent('meta[property="og:title"]', title);
    updateMetaContent('meta[property="og:description"]', ogDescription);
    updateMetaContent('meta[property="og:url"]', url);
    updateMetaContent('meta[property="og:image"]', SOCIAL_IMAGE_URL);
    updateMetaContent('meta[name="twitter:title"]', title);
    updateMetaContent('meta[name="twitter:description"]', ogDescription);
    updateMetaContent('meta[name="twitter:image"]', SOCIAL_IMAGE_URL);
    updateIconLinks();

    if (elements.appTitle) {
      document.body.classList.toggle('other-place', place.id !== 'warmenhuizen');
      elements.appTitle.textContent = place.id === 'warmenhuizen' ? 'Wat betekent dit voor jou?' : title;
      window.dispatchEvent(new Event('resize'));
    }

    elements.placeNameElements?.forEach((element) => {
      element.textContent = place.name;
    });

    if (elements.placeSourceReference) {
      elements.placeSourceReference.innerHTML = place.sourceUrl
        ? `<a id="place-source-link" href="${escapeHtml(place.sourceUrl)}">aangekondigd</a>`
        : '<span id="place-source-link">aangekondigd</span>';
      elements.placeSourceLink = document.getElementById('place-source-link');
    }

    if (elements.methodologyLink) {
      elements.methodologyLink.href = getRuntimePath('methodiek/');
    }

    if (elements.analysesLink) {
      elements.analysesLink.href = getRuntimePath('analyses/');
    }

    if (elements.mapShell) {
      elements.mapShell.setAttribute('aria-label', `Kaart van ${place.name} met containerlocaties en batchanalyse`);
    }
  }

  function setHouseMap(houses) {
    state.houses = houses;
    state.nearestHouseCountsByContainerId.clear();

    for (const { nearestContainerId } of houses) {
      if (nearestContainerId) {
        const count = state.nearestHouseCountsByContainerId.get(nearestContainerId) ?? 0;
        state.nearestHouseCountsByContainerId.set(nearestContainerId, count + 1);
      }
    }
  }

  function resetPlaceDataState() {
    api.lockUnlockedContainer?.();
    map.closePopup();
    if (map.hasLayer(houseLayer)) {
      map.removeLayer(houseLayer);
    }

    containerLayer.clearLayers();
    coverageLayer.clearLayers();
    coverageOverviewLayer.clearLayers();
    houseLayer.clearLayers();
    resultLayer.clearLayers();
    routeLayer.clearLayers();
    selectionLayer.clearLayers();

    state.containers = [];
    state.originalContainers = [];
    state.containerEditorPlace = state.activePlace;
    state.containerEditorSelectionId += 1;
    setHouseMap([]);
    state.coverage = null;
    state.addressIndex = [];
    state.addressIndexPlaceId = null;
    state.containersById = new Map();
    state.containersByKey = new Map();
    state.originalContainersById = new Map();
    state.originalContainersByKey = new Map();
    state.activeContainerIndex = null;
    state.activeContainerKey = null;
    state.selectedHouse = null;
    state.selectedHouseMarker = null;
    state.containerMarkers = [];
    state.containerButtons = [];
    state.liveRouteCache.clear();
    state.houseSelectionId += 1;
    state.containerInfoCollapsed = false;
    state.houseInfoCollapsed = false;
    state.containerEditorExpanded = false;
    state.addContainerMode = false;
    state.pendingNewContainer = null;
    state.editingContainerKey = null;
    state.unlockedContainerKey = null;
    state.containerDragStart = null;
    state.suppressContainerClickUntil = 0;

    map.getContainer().classList.remove('adding-container');

    if (elements.coverageSummary) {
      elements.coverageSummary.hidden = true;
      elements.coverageSummary.innerHTML = '';
    }
    if (elements.houseDetails) {
      elements.houseDetails.hidden = false;
      elements.houseDetails.innerHTML = '<div class="empty-state">Klik op een huispunt of zoek je adres om de dekking en routes te bekijken.</div>';
    }
    if (elements.containerList) {
      elements.containerList.innerHTML = '';
    }

    api.renderContainerMapInfo?.(null);
    api.renderHouseMapInfo?.(null);
    api.renderContainerMarkerLegend?.();
    api.updateContainerEditorControls?.();
    renderContainerEditorPlaceSelector();
  }

  function loadPlaceContainers(containers, currentContainers = containers) {
    const loadedContainers = Array.isArray(containers) ? containers : [];
    const loadedCurrentContainers = Array.isArray(currentContainers) ? currentContainers : loadedContainers;
    api.setOriginalContainers(loadedContainers);
    state.containers = loadedCurrentContainers.map((container) => {
      const original = state.originalContainersById.get(container.id);
      return api.cloneContainerForState(container, original?.clientKey);
    });
    api.syncContainerIndex();
  }

  function cacheContainerEditorDataset() {
    const placeId = getContainerEditorPlace()?.id;
    if (!placeId || !api.serializeOriginalContainersForDownload || !api.serializeContainersForDownload) {
      return;
    }

    state.containerEditorDatasetsByPlaceId.set(placeId, {
      originalContainers: api.serializeOriginalContainersForDownload(),
      containers: api.serializeContainersForDownload()
    });
  }

  function clearContainerEditorMapState() {
    api.lockUnlockedContainer?.();
    map.closePopup();
    if (map.hasLayer(houseLayer)) {
      map.removeLayer(houseLayer);
    }

    containerLayer.clearLayers();
    coverageLayer.clearLayers();
    coverageOverviewLayer.clearLayers();
    houseLayer.clearLayers();
    resultLayer.clearLayers();
    routeLayer.clearLayers();
    selectionLayer.clearLayers();

    setHouseMap([]);
    state.coverage = null;
    state.addressIndex = [];
    state.addressIndexPlaceId = null;
    state.activeContainerIndex = null;
    state.activeContainerKey = null;
    state.selectedHouse = null;
    state.selectedHouseMarker = null;
    state.containerMarkers = [];
    state.containerButtons = [];
    state.liveRouteCache.clear();
    state.houseSelectionId += 1;
    state.containerInfoCollapsed = false;
    state.houseInfoCollapsed = false;
    state.addContainerMode = false;
    state.pendingNewContainer = null;
    state.editingContainerKey = null;
    state.unlockedContainerKey = null;
    state.containerDragStart = null;
    state.suppressContainerClickUntil = 0;

    map.getContainer().classList.remove('adding-container');

    if (elements.coverageSummary) {
      elements.coverageSummary.hidden = true;
      elements.coverageSummary.innerHTML = '';
    }
    if (elements.houseDetails) {
      elements.houseDetails.hidden = false;
      elements.houseDetails.innerHTML = '<div class="empty-state">Deze editor toont alleen containerlocaties. Genereer de analyse om huizen en loopafstanden te bekijken.</div>';
    }

    api.renderContainerMapInfo?.(null);
    api.renderHouseMapInfo?.(null);
    api.refreshCoverageFilters();
  }

  async function loadOptionalContainers(place) {
    try {
      const containers = await loadJson(place.paths.containers, `Containerdataset ${place.name} laden`);
      return Array.isArray(containers) ? containers : [];
    } catch (error) {
      if (String(error.message || '').includes('(404)')) {
        return [];
      }
      throw error;
    }
  }

  async function loadHouseDetail(place, houseId, detailBundle) {
    const placeId = place?.id;
    const detailPath = buildHouseDetailPath(place, detailBundle);
    if (!placeId || !detailPath) {
      throw new Error('Adresdetailpad ontbreekt.');
    }

    if (!state.houseDetailBundlesByPlaceId.has(placeId)) {
      state.houseDetailBundlesByPlaceId.set(placeId, new Map());
    }

    const cache = state.houseDetailBundlesByPlaceId.get(placeId);
    let bundle = cache.get(detailBundle);

    if (!bundle) {
      bundle = await loadJson(detailPath, 'Adresdetails laden');
      cache.set(detailBundle, bundle);
    }

    const houses = Array.isArray(bundle?.houses) ? bundle.houses : [];
    const house = houses.find((candidate) => candidate.id === houseId);
    if (!house) {
      throw new Error('Adresdetail niet gevonden in detailbundel.');
    }

    return house;
  }

  async function selectLoadedHouseById(houseId, { focusMap = true } = {}) {
    if (!houseId) {
      return false;
    }

    const houseMarker = state.houses.find((candidate) => candidate.id === houseId);
    if (!houseMarker) {
      api.setCoverageStatus(`Adres niet gevonden in ${getActivePlaceName()}.`, 'error');
      return false;
    }

    state.houseSelectionId += 1;
    const selectionId = state.houseSelectionId;
    const placeSelectionId = state.placeSelectionId;
    api.setCoverageStatus('Adresdetail wordt geladen...', 'loading');

    let house = null;
    try {
      house = await loadHouseDetail(state.activePlace, houseId, houseMarker.detailBundle);
      if (selectionId !== state.houseSelectionId || placeSelectionId !== state.placeSelectionId) {
        return false;
      }
    } catch (error) {
      if (selectionId === state.houseSelectionId && placeSelectionId === state.placeSelectionId) {
        api.setCoverageStatus(error.message || 'Adresdetail kon niet worden geladen.', 'error');
      }
      return false;
    }

    api.selectHouse(house, { focusMap });
    return true;
  }

  function selectLoadedContainerById(containerId, { focusMap = true, collapseIntro = false } = {}) {
    if (!containerId) {
      return false;
    }

    const containerIndex = api.getContainerIndexById(containerId);
    if (containerIndex < 0) {
      api.setCoverageStatus(`Container ${containerId} niet gevonden in ${getActivePlaceName()}.`, 'error');
      return false;
    }

    if (collapseIntro && elements.sidebarHeaderPanel) {
      elements.sidebarHeaderPanel.open = false;
    }

    api.selectContainer(containerIndex, { focusMap });
    return true;
  }

  function renderLoadedPlace({
    selectedHouseId = null,
    selectedContainerId = null,
    focusMap = true,
    collapseIntroForSelectedContainer = false
  } = {}) {
    api.renderContainers({ fitBounds: false });
    api.fitCoverageOverview();

    if (!state.coverage || state.houses.length === 0) {
      if (elements.coverageSummary) {
        elements.coverageSummary.hidden = true;
        elements.coverageSummary.innerHTML = '';
      }
      if (elements.houseDetails) {
        elements.houseDetails.hidden = false;
        elements.houseDetails.innerHTML = '<div class="empty-state">Voor dit dorp is nog geen vooraf berekende huizenanalyse beschikbaar.</div>';
      }
      api.setCoverageStatus(`Containerlocaties voor ${getActivePlaceName()} geladen. Er is nog geen huizenanalyse voor dit dorp beschikbaar.`);
      return;
    }

    api.renderCoverageSummary();
    api.renderHouseMarkers();
    api.syncHouseLayerVisibility();

    if (selectedHouseId) {
      void selectLoadedHouseById(selectedHouseId, { focusMap });
      return;
    }

    if (selectedContainerId && selectLoadedContainerById(selectedContainerId, {
      focusMap,
      collapseIntro: collapseIntroForSelectedContainer
    })) {
      return;
    }

    api.renderIdleHouseState();
  }

  async function loadAddressIndexForPlace(place) {
    if (!place?.paths?.addressIndex) {
      return [];
    }

    if (state.addressIndexByPlaceId.has(place.id)) {
      return state.addressIndexByPlaceId.get(place.id);
    }

    const addressIndex = await loadJson(place.paths.addressIndex, `Adresindex ${place.name} laden`);
    const normalizedIndex = Array.isArray(addressIndex) ? addressIndex : [];
    state.addressIndexByPlaceId.set(place.id, normalizedIndex);
    return normalizedIndex;
  }

  async function loadActiveAddressIndex() {
    const place = state.activePlace;
    if (!place) {
      return [];
    }

    const addressIndex = await loadAddressIndexForPlace(place);
    state.addressIndex = addressIndex;
    state.addressIndexPlaceId = place.id;
    return addressIndex;
  }

  async function loadPlaceData(place, selectionId, options = {}) {
    state.placeLoadStatus = 'loading';
    api.refreshCoverageFilters();
    renderPlaceSelector();
    api.setCoverageStatus(`Data voor ${place.name} wordt geladen...`, 'loading');

    try {
      const [containers, coverage] = await Promise.all([
        loadJson(place.paths.containers, `Containerdataset ${place.name} laden`),
        place.paths.coverageSummary && place.paths.houseMap
          ? Promise.all([
            loadJson(place.paths.coverageSummary, `Samenvatting ${place.name} laden`),
            loadJson(place.paths.houseMap, `Huizenkaart ${place.name} laden`)
          ])
          : Promise.resolve(null)
      ]);

      if (selectionId !== state.placeSelectionId) {
        return;
      }

      state.containerEditorPlace = place;
      loadPlaceContainers(containers);
      cacheContainerEditorDataset();
      const [coverageSummary, houseMap] = Array.isArray(coverage) ? coverage : [null, []];
      state.coverage = coverageSummary && typeof coverageSummary === 'object' ? coverageSummary : null;
      setHouseMap(Array.isArray(houseMap) ? houseMap : []);
      state.placeLoadStatus = 'ready';
      api.refreshCoverageFilters('houses');
      renderPlaceSelector();
      renderContainerEditorPlaceSelector();
      renderLoadedPlace(options);
    } catch (error) {
      if (selectionId !== state.placeSelectionId) {
        return;
      }

      state.placeLoadStatus = 'error';
      api.refreshCoverageFilters();
      renderPlaceSelector();
      elements.coverageSummary.hidden = true;
      elements.houseDetails.hidden = false;
      elements.houseDetails.innerHTML = '<div class="empty-state">De batchlaag kon niet worden geladen.</div>';
      api.setCoverageStatus(error.message || `De viewer kon de batchlaag voor ${place.name} niet laden.`, 'error');
    }
  }

  async function selectContainerEditorPlace(placeId) {
    const place = state.placeCatalogById.get(placeId) || state.placesById.get(placeId);
    if (!place) {
      api.setContainerEditorStatus?.(`Onbekend dorp: ${placeId}`, 'error');
      renderContainerEditorPlaceSelector();
      return;
    }

    if (getContainerEditorPlace()?.id === place.id) {
      renderContainerEditorPlaceSelector();
      return;
    }

    cacheContainerEditorDataset();
    state.containerEditorSelectionId += 1;
    const selectionId = state.containerEditorSelectionId;
    state.containerEditorPlace = place;
    clearContainerEditorMapState();

    try {
      const cachedDataset = state.containerEditorDatasetsByPlaceId.get(place.id);
      if (cachedDataset) {
        loadPlaceContainers(cachedDataset.originalContainers, cachedDataset.containers);
      } else {
        const containers = await loadOptionalContainers(place);
        if (selectionId !== state.containerEditorSelectionId || getContainerEditorPlace()?.id !== place.id) {
          return;
        }

        loadPlaceContainers(containers);
        cacheContainerEditorDataset();
      }

      if (selectionId !== state.containerEditorSelectionId || getContainerEditorPlace()?.id !== place.id) {
        return;
      }

      map.setView(place.map.center, place.map.zoom);
      api.renderContainers({ fitBounds: false });
      api.fitCoverageOverview();
      api.setCoverageStatus(`Containereditor voor ${place.name}. Genereer de analyse om huizen en loopafstanden te bekijken.`);
      api.setContainerEditorStatus?.(
        state.originalContainers.length === 0
          ? `Nieuwe containerdataset voor ${place.name}. Klik op Nieuwe container om te beginnen.`
          : `Containerdataset voor ${place.name} geladen.`,
        state.originalContainers.length === 0 ? 'active' : 'success'
      );
    } catch (error) {
      if (selectionId !== state.containerEditorSelectionId || getContainerEditorPlace()?.id !== place.id) {
        return;
      }

      loadPlaceContainers([]);
      api.renderContainers({ fitBounds: false });
      api.setContainerEditorStatus?.(error.message || `Containerdataset voor ${place.name} kon niet worden geladen.`, 'error');
    } finally {
      if (selectionId === state.containerEditorSelectionId && getContainerEditorPlace()?.id === place.id) {
        renderContainerEditorPlaceSelector();
        api.updateContainerEditorControls?.();
      }
    }
  }

  async function selectPlace(placeId, options = {}) {
    const place = getPlaceById(placeId);
    if (!place) {
      api.setCoverageStatus(`Onbekend dorp: ${placeId}`, 'error');
      return;
    }
    const shouldUpdateUrl = options.updateUrl !== false;

    if (state.activePlace?.id === place.id) {
      if (shouldUpdateUrl) {
        updatePlaceUrl(place, state.places, { selectedContainerId: options.selectedContainerId });
      }
      if (state.placeLoadStatus === 'loading' && activePlaceLoadPromise) {
        await activePlaceLoadPromise;
      }
      if (state.placeLoadStatus === 'ready' && options.selectedHouseId) {
        await selectLoadedHouseById(options.selectedHouseId, { focusMap: options.focusMap !== false });
      }
      if (state.placeLoadStatus === 'ready' && options.selectedContainerId) {
        selectLoadedContainerById(options.selectedContainerId, {
          focusMap: options.focusMap !== false,
          collapseIntro: options.collapseIntroForSelectedContainer === true
        });
      }
      return;
    }

    state.placeSelectionId += 1;
    const selectionId = state.placeSelectionId;
    state.activePlace = place;
    updatePlaceText(place);
    if (shouldUpdateUrl) {
      updatePlaceUrl(place, state.places, { selectedContainerId: options.selectedContainerId });
    }
    resetPlaceDataState();
    renderPlaceSelector();
    map.setView(place.map.center, place.map.zoom);

    activePlaceLoadPromise = loadPlaceData(place, selectionId, options);
    await activePlaceLoadPromise;
  }

  async function initPlaces(options = {}) {
    state.places = await loadPlacesManifest();
    state.placesById = new Map(state.places.map((place) => [place.id, place]));
    state.placeCatalog = await loadPlacesCatalog();
    state.placeCatalogById = new Map(state.placeCatalog.map((place) => [place.id, place]));

    if (state.places.length === 0) {
      throw new Error('Er zijn geen dorpen geconfigureerd.');
    }

    const requestedPlace = getRequestedPlaceId(state.places);
    const requestedContainerId = getRequestedContainerId();
    const selectedPlaceId = options.selectedPlaceId || requestedPlace.placeId;
    await selectPlace(selectedPlaceId, {
      updateUrl: requestedPlace.shouldUseCleanUrl || Boolean(options.selectedPlaceId),
      selectedHouseId: options.selectedHouseId,
      selectedContainerId: options.selectedPlaceId ? null : requestedContainerId,
      collapseIntroForSelectedContainer: Boolean(requestedContainerId) && !options.selectedPlaceId
    });
    renderContainerEditorPlaceSelector();
  }

  return {
    getPlaceById,
    getActivePlaceName,
    getActivePlaceCity,
    getContainerEditorPlaceName,
    getContainerIdPrefix,
    getContainerIdFormat,
    getContainerIdExample,
    getContainerDownloadFilename,
    getContainerIdPattern,
    renderPlaceSelector,
    renderContainerEditorPlaceSelector,
    updatePlaceText,
    resetPlaceDataState,
    loadPlaceContainers,
    loadHouseDetail,
    selectLoadedHouseById,
    selectLoadedContainerById,
    renderLoadedPlace,
    loadAddressIndexForPlace,
    loadActiveAddressIndex,
    loadPlaceData,
    selectContainerEditorPlace,
    selectPlace,
    initPlaces
  };
}
