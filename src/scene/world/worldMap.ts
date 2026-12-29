import type * as THREE from 'three';
import type { VirtualPointLight } from '../LightPool';
import type { TownEnvironment } from '../TownEnvironment';
import type { MountainOffroad } from '../MountainOffroad';
import { CellState, WorldCell, worldToCellCoord } from './WorldCell';
import { CellManager } from './CellManager';
import { createProxySilhouette } from './LODAndBatching';
import type { RailNetwork } from './RailNetwork';
import { createRailStationCell } from './cells/RailStationCell';
import { createExpandedCityCells } from './cells/CityExpansionCell';

export interface WorldMapDeps {
  scene?: THREE.Scene;
  bakeryInterior: THREE.Group;
  bakeryLampLight: VirtualPointLight | null;
  town: TownEnvironment;
  mountain: MountainOffroad;
  railNetwork?: RailNetwork;
}

/**
 * PHASE P1: SINGLE READABLE WORLD MAP REGISTRY
 * Wraps existing buildings & biomes as WorldCell adapters with zero behaviour change.
 * Adding a future building only requires creating a cell file and registering it here.
 */
export function registerWorldCells(manager: CellManager, deps: WorldMapDeps): void {
  // 1. Le Croissant Doré Bakery (Case 1 incident interior — legacy radius 21 m)
  manager.register(createBakeryCell(deps.bakeryInterior, deps.bakeryLampLight, deps.scene));

  // 2. Apex Auto Garage (modern glass service bay — legacy radius 28 m)
  if (deps.town.garage) {
    manager.register(createGarageCell(deps.town, deps.scene));
  }

  // 3. Hawthorne Residence + Attached Garage (two-story enterable home — legacy radius 32 m)
  if (deps.town.house) {
    manager.register(createHouseCell(deps.town, deps.scene));
  }

  // 4. Auto Gallery Car Dealership (showroom, turntable & planar reflector — legacy radius 42 m)
  if (deps.town.dealership) {
    manager.register(createDealershipCell(deps.town, deps.scene));
  }

  // 4b. Corner Bite Street-Food Cafe & Patio (PLOT 01 — Burgers, Pizza, Tacos & Drinks)
  if (deps.town.cafe) {
    manager.register(createCafeCell(deps.town, deps.scene));
  }

  // 5. City Street Detail & Breakable Poles (matches legacy focusPos.x < 105)
  manager.register(createCityDetailCell(deps.town));

  // 6. Silverpine Camping Area & Pinecrest Mountain Biome (observed by F3 map; terrain chunks managed internally)
  manager.register(createCampingObserverCell(deps.mountain));

  // 7. Three Lazy Scenic Railway Stations (Showroom, Hillstation & Pond — full P3–P7 lazy load/unload + proxy LOD!)
  if (deps.railNetwork) {
    for (const anchor of deps.railNetwork.stations) {
      manager.register(createRailStationCell(anchor, deps.scene));
    }
  }

  // 8. Expanded City Roadway Zones: Level Crossings & Dynamic-Size Empty Plots (NO placeholder boxes!)
  for (const districtCell of createExpandedCityCells(deps.scene, deps.railNetwork)) {
    manager.register(districtCell);
  }
}

function attachProxy(
  scene: THREE.Scene | undefined,
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  height: number,
  bodyColor: number,
  roofColor: number,
  name: string
): THREE.Mesh | null {
  if (!scene) return null;
  const proxy = createProxySilhouette(bounds, height, bodyColor, roofColor, name);
  scene.add(proxy);
  return proxy;
}

function createBakeryCell(
  interiorGroup: THREE.Group,
  lampLight: VirtualPointLight | null,
  scene?: THREE.Scene
): WorldCell {
  const bounds = { minX: -5.2, maxX: 5.2, minZ: 0.8, maxZ: 9.2 };
  const proxy = attachProxy(scene, bounds, 3.2, 0xe2e8f0, 0x334155, 'Proxy_Bakery');
  return {
    id: 'bakery_0_0',
    label: 'Bakery Interior',
    cx: worldToCellCoord(0),
    cz: worldToCellCoord(5),
    bounds,
    activeRadius: 21,
    visibleRadius: 48,
    proxyRadius: 140,
    preloaded: true,
    async load() {},
    setState(state: CellState) {
      const loaded = state === 'active';
      if (interiorGroup.visible !== loaded) {
        interiorGroup.visible = loaded;
      }
      if (lampLight) {
        lampLight.visible = loaded;
        lampLight.intensity = loaded ? 1.3 : 0;
      }
      if (proxy) proxy.visible = state === 'proxy';
    },
    unload() {
      interiorGroup.visible = false;
      if (proxy) proxy.visible = false;
      if (lampLight) {
        lampLight.visible = false;
        lampLight.intensity = 0;
      }
    },
    getPersistentState() {
      return {};
    },
    applyPersistentState() {}
  };
}

function createGarageCell(town: TownEnvironment, scene?: THREE.Scene): WorldCell {
  const bounds = { minX: -1.5, maxX: 7.2, minZ: -21.5, maxZ: -13.0 };
  const proxy = attachProxy(scene, bounds, 3.8, 0x334155, 0x0f172a, 'Proxy_Garage');
  return {
    id: 'garage_0_-1',
    label: 'Apex Auto Garage',
    cx: worldToCellCoord(2.8),
    cz: worldToCellCoord(-17.2),
    bounds,
    activeRadius: 28,
    visibleRadius: 64,
    proxyRadius: 150,
    preloaded: true,
    async load() {},
    setState(state: CellState) {
      town.garage?.setInteriorLoaded(state === 'active');
      if (proxy) proxy.visible = state === 'proxy';
    },
    unload() {
      town.garage?.setInteriorLoaded(false);
      if (proxy) proxy.visible = false;
    },
    getPersistentState() {
      return {};
    },
    applyPersistentState() {}
  };
}

function createHouseCell(town: TownEnvironment, scene?: THREE.Scene): WorldCell {
  const b = town.house.bounds;
  const bounds = { minX: b.lotMinX, maxX: b.lotMaxX, minZ: b.lotMinZ, maxZ: b.lotMaxZ };
  const proxy = attachProxy(
    scene,
    { minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ },
    5.8,
    0x526d5a,
    0x334155,
    'Proxy_HawthorneHouse'
  );
  return {
    id: 'house_-1_-1',
    label: 'Hawthorne House',
    cx: worldToCellCoord(-11.3),
    cz: worldToCellCoord(-17.8),
    bounds,
    activeRadius: 32,
    visibleRadius: 72,
    proxyRadius: 160,
    preloaded: true,
    async load() {},
    setState(state: CellState) {
      town.house?.setInteriorLoaded(state === 'active');
      if (proxy) proxy.visible = state === 'proxy';
    },
    unload() {
      town.house?.setInteriorLoaded(false);
      if (proxy) proxy.visible = false;
    },
    update(elapsedSeconds: number, delta: number) {
      town.house?.update(elapsedSeconds, delta);
    },
    getPersistentState() {
      return { openDoorIds: town.house?.getOpenDoorIds() ?? [] };
    },
    applyPersistentState(state) {
      const ids = state.openDoorIds;
      if (!Array.isArray(ids) || !town.house) return;
      for (const id of ids) {
        if (typeof id === 'string') town.house.setDoorState(id, true);
      }
    }
  };
}

function createDealershipCell(town: TownEnvironment, scene?: THREE.Scene): WorldCell {
  const b = town.dealership.bounds;
  const bounds = { minX: b.plazaMinX, maxX: b.plazaMaxX, minZ: b.minZ, maxZ: b.plazaMaxZ };
  const proxy = attachProxy(
    scene,
    { minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ },
    4.6,
    0x1e293b,
    0x0284c7,
    'Proxy_Dealership'
  );
  return {
    id: 'dealership_-1_-1',
    label: 'Auto Gallery',
    cx: worldToCellCoord(-5.0),
    cz: worldToCellCoord(-57.3),
    bounds,
    activeRadius: 42,
    visibleRadius: 72,
    proxyRadius: 170,
    preloaded: true,
    async load() {},
    setState(state: CellState) {
      town.dealership?.setInteriorLoaded(state === 'active');
      if (proxy) proxy.visible = state === 'proxy';
    },
    unload() {
      town.dealership?.setInteriorLoaded(false);
      if (proxy) proxy.visible = false;
    },
    update(_elapsedSeconds: number, delta: number, focusPos: THREE.Vector3) {
      town.dealership?.updateReflectorProximity(focusPos);
      town.dealership?.update(delta);
    },
    updateVisible(_elapsedSeconds: number, _delta: number, focusPos: THREE.Vector3) {
      town.dealership?.updateReflectorProximity(focusPos);
    },
    getPersistentState() {
      return {};
    },
    applyPersistentState() {}
  };
}

function createCafeCell(town: TownEnvironment, scene?: THREE.Scene): WorldCell {
  const b = town.cafe.bounds;
  const bounds = { minX: b.lotMinX, maxX: b.lotMaxX, minZ: b.lotMinZ, maxZ: b.lotMaxZ };
  const proxy = attachProxy(
    scene,
    { minX: b.kioskMinX, maxX: b.kioskMaxX, minZ: b.kioskMinZ, maxZ: b.kioskMaxZ },
    3.6,
    0x9f3a2a,
    0x1e293b,
    'Proxy_StreetCafe'
  );
  return {
    id: 'cafe_-1_-1',
    label: 'Corner Bite Cafe',
    cx: worldToCellCoord((b.lotMinX + b.lotMaxX) * 0.5),
    cz: worldToCellCoord((b.lotMinZ + b.lotMaxZ) * 0.5),
    bounds,
    activeRadius: 42,
    visibleRadius: 92,
    proxyRadius: 170,
    preloaded: true,
    async load() {},
    setState(state: CellState) {
      town.cafe?.setDetailVisible(state === 'active' || state === 'visible');
      if (proxy) proxy.visible = state === 'proxy';
    },
    unload() {
      town.cafe?.setDetailVisible(false);
      if (proxy) proxy.visible = false;
    },
    getPersistentState() {
      return {};
    },
    applyPersistentState() {}
  };
}

function createCityDetailCell(town: TownEnvironment): WorldCell {
  const bounds = { minX: -54, maxX: 52, minZ: -52, maxZ: 48 };
  return {
    id: 'city_core_0_0',
    label: 'City Core & Poles',
    cx: 0,
    cz: 0,
    bounds,
    activeRadius: 106,
    visibleRadius: 155,
    proxyRadius: 230,
    preloaded: true,
    async load() {},
    setState(state: CellState) {
      town.setNearCity(state === 'active');
    },
    unload() {
      town.setNearCity(false);
    },
    update(_elapsedSeconds: number, delta: number) {
      town.update(delta);
    },
    getPersistentState() {
      return { brokenFenceIds: town.fences?.getBrokenFenceIds() ?? [] };
    },
    applyPersistentState(state) {
      const ids = state.brokenFenceIds;
      if (!Array.isArray(ids) || !town.fences) return;
      for (const id of ids) {
        if (typeof id === 'string') town.fences.breakById(id);
      }
    }
  };
}

function createCampingObserverCell(mountain: MountainOffroad): WorldCell {
  const bounds = { minX: -12, maxX: 44, minZ: 48, maxZ: 96 };
  return {
    id: 'camp_0_1',
    label: 'Silverpine Camp',
    cx: worldToCellCoord(16),
    cz: worldToCellCoord(72),
    bounds,
    activeRadius: 95,
    visibleRadius: 145,
    proxyRadius: 220,
    preloaded: true,
    async load() {},
    setState(state: CellState) {
      if (mountain.campingArea) {
        mountain.campingArea.group.visible = state === 'active';
      }
    },
    unload() {
      if (mountain.campingArea) {
        mountain.campingArea.group.visible = false;
      }
    },
    getPersistentState() {
      return {};
    },
    applyPersistentState() {}
  };
}
