import test from 'node:test';
import assert from 'node:assert/strict';
import { projectArenaPoint, objectiveReadout } from '../src/ui/ArenaNavigator.js';
import { MAP_CONFIGS } from '../src/configs/mapConfigs.js';

test('schematic projections center the origin and stay inside the canvas', () => {
  for (const map of Object.values(MAP_CONFIGS)) {
    const center = projectArenaPoint(map, [0, 1, 0]);
    assert.deepEqual([center.x, center.y], [80,80]);
    const east = projectArenaPoint(map, { x: map.bounds.radius, z: 0 });
    assert.ok(east.x > 80 && east.x < 160);
    assert.deepEqual(projectArenaPoint(map, { x: 1e5, z: -1e5 }), { x: 156, y: 4, scale: center.scale });
    assert.equal(projectArenaPoint(map, { x: NaN, z: 0 }), null);
  }
});
test('objective readout is horizontal distance and honest about elevation', () => {
  assert.deepEqual(objectiveReadout([0,0,0], [3,3,4], 0), { distance: 5, bearing: Math.atan2(-3,-4), elevation: 'выше' });
  assert.equal(objectiveReadout([0,5,0], [0,0,-12]).elevation, 'ниже');
  assert.equal(objectiveReadout([0,0,0], null), null);
  assert.ok(Math.abs(objectiveReadout([0,0,0], [-4,0,0], Math.PI/2).bearing) < 1e-10);
});
