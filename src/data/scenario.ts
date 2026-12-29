import {
  BOARD_HEIGHT_IN,
  BOARD_WIDTH_IN,
  ObjectiveMarker,
  ScenarioDef,
  TerrainPolygon,
} from '../sim/types';

export const SCENARIO_NAME = 'Tactical Sandbox Arena';

export const SCENARIO_TERRAIN: TerrainPolygon[] = [
  {
    id: 'block_north_pillar',
    name: 'North Blocking Pillar',
    type: 'BLOCKING',
    points: [
      { x: 14.5, y: 4.5 },
      { x: 16.5, y: 4.5 },
      { x: 16.5, y: 8.5 },
      { x: 14.5, y: 8.5 },
    ],
  },
  {
    id: 'block_south_pillar',
    name: 'South Blocking Pillar',
    type: 'BLOCKING',
    points: [
      { x: 19.5, y: 15.5 },
      { x: 21.5, y: 15.5 },
      { x: 21.5, y: 19.5 },
      { x: 19.5, y: 19.5 },
    ],
  },
  {
    id: 'heavy_west_bunker',
    name: 'West Heavy Barricade',
    type: 'HEAVY',
    points: [
      { x: 9.8, y: 10.2 },
      { x: 11.4, y: 10.2 },
      { x: 11.4, y: 13.8 },
      { x: 9.8, y: 13.8 },
    ],
  },
  {
    id: 'heavy_east_ridge',
    name: 'East Heavy Ridge',
    type: 'HEAVY',
    points: [
      { x: 24.6, y: 10.2 },
      { x: 26.2, y: 10.2 },
      { x: 26.2, y: 13.8 },
      { x: 24.6, y: 13.8 },
    ],
  },
  {
    id: 'light_north_median',
    name: 'North Light Cover Wall',
    type: 'LIGHT',
    points: [
      { x: 16.5, y: 9.2 },
      { x: 19.5, y: 9.2 },
      { x: 19.5, y: 10.7 },
      { x: 16.5, y: 10.7 },
    ],
  },
  {
    id: 'light_south_wreckage',
    name: 'South Light Cover Wall',
    type: 'LIGHT',
    points: [
      { x: 16.5, y: 13.3 },
      { x: 19.5, y: 13.3 },
      { x: 19.5, y: 14.8 },
      { x: 16.5, y: 14.8 },
    ],
  },
];

export const SCENARIO_OBJECTIVES: ObjectiveMarker[] = [
  {
    id: 'obj_north',
    name: 'North Beacon',
    pos: { x: 18, y: 4.5 },
    radiusIn: 2.0,
    controlledBy: null,
  },
  {
    id: 'obj_center',
    name: 'Central Objective',
    pos: { x: 18, y: 12.0 },
    radiusIn: 2.0,
    controlledBy: null,
  },
  {
    id: 'obj_south',
    name: 'South Beacon',
    pos: { x: 18, y: 19.5 },
    radiusIn: 2.0,
    controlledBy: null,
  },
];

export const DEFAULT_SCENARIO: ScenarioDef = {
  id: 'sandbox_arena',
  name: SCENARIO_NAME,
  widthIn: BOARD_WIDTH_IN,
  heightIn: BOARD_HEIGHT_IN,
  deployZoneWidthIn: 7,
  terrain: SCENARIO_TERRAIN,
  objectives: SCENARIO_OBJECTIVES,
};
