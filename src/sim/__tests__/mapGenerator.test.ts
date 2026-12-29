import { describe, expect, it } from 'vitest';
import { minDistanceToPolygon } from '../geometry';
import { generateProceduralScenario, mirrorPolygon } from '../mapGenerator';
import { TerrainPolygon } from '../types';

describe('Procedural Map Generator & Symmetry', () => {
  it('generates identical maps for the same seed and distinct maps for different seeds', () => {
    const mapA1 = generateProceduralScenario({
      seed: 'deterministic-seed-01',
      archetype: 'CROSSFIRE_OVERPASS',
      density: 'STANDARD',
      symmetry: 'ROTATIONAL_180',
      objectiveCount: 3,
    });
    const mapA2 = generateProceduralScenario({
      seed: 'deterministic-seed-01',
      archetype: 'CROSSFIRE_OVERPASS',
      density: 'STANDARD',
      symmetry: 'ROTATIONAL_180',
      objectiveCount: 3,
    });
    const mapB = generateProceduralScenario({
      seed: 'different-seed-99',
      archetype: 'CROSSFIRE_OVERPASS',
      density: 'STANDARD',
      symmetry: 'ROTATIONAL_180',
      objectiveCount: 3,
    });

    expect(mapA1).toEqual(mapA2);
    expect(mapA1.terrain).not.toEqual(mapB.terrain);
  });

  it('enforces symmetry, deployment zone clearance, and objective clearance invariants', () => {
    const archetypes = [
      'CROSSFIRE_OVERPASS',
      'SHATTERED_RUINS',
      'FORTIFIED_CENTER',
      'CORRIDOR_MAZE',
    ] as const;

    for (const archetype of archetypes) {
      const scenario = generateProceduralScenario({
        seed: `verify-${archetype}`,
        archetype,
        density: 'DENSE',
        symmetry: 'ROTATIONAL_180',
        objectiveCount: 5,
      });

      expect(scenario.objectives.length).toBe(5);
      // ROTATIONAL_180 always produces terrain in primary+mirrored pairs
      expect(scenario.terrain.length % 2).toBe(0);
      expect(scenario.terrain.length).toBeGreaterThanOrEqual(4);

      const deployWidth = scenario.deployZoneWidthIn ?? 0;
      expect(deployWidth).toBe(7);
      for (const poly of scenario.terrain) {
        for (const pt of poly.points) {
          expect(pt.x).toBeGreaterThanOrEqual(deployWidth + 0.5);
          expect(pt.x).toBeLessThanOrEqual(scenario.widthIn - deployWidth - 0.5);
          expect(pt.y).toBeGreaterThanOrEqual(0.5);
          expect(pt.y).toBeLessThanOrEqual(scenario.heightIn - 0.5);
        }

        if (poly.type === 'BLOCKING') {
          for (const obj of scenario.objectives) {
            expect(minDistanceToPolygon(obj.pos, poly.points)).toBeGreaterThanOrEqual(
              obj.radiusIn + 0.5
            );
          }
        }
      }
    }
  });

  it('mirrors polygons accurately for ROTATIONAL_180 and MIRROR_X', () => {
    const sample: TerrainPolygon = {
      id: 'wall_1',
      name: 'West Wall',
      type: 'HEAVY',
      points: [
        { x: 10, y: 4 },
        { x: 12, y: 4 },
        { x: 12, y: 8 },
        { x: 10, y: 8 },
      ],
    };

    const rot = mirrorPolygon(sample, 'ROTATIONAL_180', 36, 24);
    expect(rot).not.toBeNull();
    expect(rot!.points[0]).toEqual({ x: 26, y: 20 });

    const mir = mirrorPolygon(sample, 'MIRROR_X', 36, 24);
    expect(mir).not.toBeNull();
    expect(mir!.points.some((p) => p.x === 24 && p.y === 4)).toBe(true);

    expect(mirrorPolygon(sample, 'ASYMMETRIC', 36, 24)).toBeNull();
  });

  it('supports optional deployment zones (omitted when disabled)', () => {
    const withZones = generateProceduralScenario({
      seed: 'deploy-zones',
      archetype: 'CROSSFIRE_OVERPASS',
      density: 'STANDARD',
      symmetry: 'ROTATIONAL_180',
      objectiveCount: 3,
    });
    expect(withZones.deployZoneWidthIn).toBe(7);

    const withoutZones = generateProceduralScenario({
      seed: 'deploy-zones',
      archetype: 'CROSSFIRE_OVERPASS',
      density: 'STANDARD',
      symmetry: 'ROTATIONAL_180',
      objectiveCount: 3,
      deployZoneWidthIn: null,
    });
    expect('deployZoneWidthIn' in withoutZones).toBe(false);
    expect(withoutZones.terrain.length).toBeGreaterThan(0);
    // Without deployment zones terrain is allowed in the former 7" edge strips.
    expect(withoutZones.terrain.some((poly) => poly.points.some((pt) => pt.x < 7))).toBe(true);
  });
});
