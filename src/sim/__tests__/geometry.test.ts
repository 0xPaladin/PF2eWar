import { describe, expect, it } from 'vitest';
import { createInitialGameState } from '../engine';
import {
  computeForcedMovement,
  edgeToEdgeDistance,
  evaluateLineOfSight,
  isValidPosition,
} from '../geometry';

describe('2D Geometry & LoS Raycasting', () => {
  it('computes exact edge-to-edge distances between bases', () => {
    // Size 1 radius = 0.63", Size 2 radius = 0.885"
    const d = edgeToEdgeDistance({ x: 0, y: 0 }, 1, { x: 5, y: 0 }, 2);
    expect(d).toBeCloseTo(5 - 0.63 - 0.885, 3);
  });

  it('detects BLOCKED LoS through Blocking terrain polygon', () => {
    const state = createInitialGameState({ shuffleDecks: false });
    // block_north_pillar is x:[14.5..16.5], y:[4.5..8.5]
    const los = evaluateLineOfSight({ x: 12, y: 6.5 }, { x: 19, y: 6.5 }, 2, state.terrain);
    expect(los.blocked).toBe(true);
    expect(los.cover).toBe('BLOCKED');
  });

  it('detects HEAVY (+4) and LIGHT (+2) cover and ignores cover within 1.5" of shooter', () => {
    const state = createInitialGameState({ shuffleDecks: false });
    // heavy_west_bunker is x:[9.8..11.4], y:[10.2..13.8]
    const covered = evaluateLineOfSight({ x: 4, y: 12 }, { x: 14, y: 12 }, 2, state.terrain);
    expect(covered.blocked).toBe(false);
    expect(covered.cover).toBe('HEAVY');
    expect(covered.coverDefBonus).toBe(4);

    // Shooter hugging right behind heavy_west_bunker (x=9.0, distance < 1.5" to x=9.8) shoots east cleanly!
    const shooterInCover = evaluateLineOfSight({ x: 9.0, y: 12 }, { x: 15, y: 12 }, 2, state.terrain);
    expect(shooterInCover.blocked).toBe(false);
    expect(shooterInCover.cover).toBe('NONE');
    expect(shooterInCover.coverDefBonus).toBe(0);

    // Light cover: light_north_median x:[16.5..19.5], y:[9.2..10.7]
    const light = evaluateLineOfSight({ x: 18, y: 7.0 }, { x: 18, y: 12.2 }, 1, state.terrain);
    expect(light.blocked).toBe(false);
    expect(light.cover).toBe('LIGHT');
    expect(light.coverDefBonus).toBe(2);
  });

  it('stops forced movement at Blocking terrain and detects collision', () => {
    const state = createInitialGameState({ shuffleDecks: false });
    // Target at (13.4, 6.5) Size 1 (radius 0.63") pushed east toward block_north_pillar (x=14.5)
    const res = computeForcedMovement(
      { x: 13.4, y: 6.5 },
      1,
      { x: 10.0, y: 6.5 },
      { type: 'PUSH', distanceIn: 3 },
      'vanguard_striker',
      state
    );
    expect(res.collided).toBe(true);
    expect(res.finalPos.x).toBeLessThan(14.5);
    expect(isValidPosition(res.finalPos, 1, 'vanguard_striker', state).valid).toBe(true);
  });
});
