import { describe, expect, it } from 'vitest';
import { inventory, guided } from './labs5';
import { experiments } from '../reactions/expansion/registry';
import { adviceMenu } from './advice7';

describe('inventory14 registry inventory', () => {
  it('contains 50 unique ids that all exist in the experiment registry', () => {
    expect(Array.isArray(inventory)).toBe(true);
    expect(inventory).toHaveLength(50);

    const ids = inventory.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(50);

    const registryIds = new Set(Object.keys(experiments));
    expect(registryIds.size).toBe(50);

    for (const id of ids) {
      expect(registryIds.has(id), `missing registry entry for ${id}`).toBe(true);
    }
  });

  it('labels every inventory entry with a valid mode', () => {
    for (const entry of inventory) {
      expect(typeof entry.id).toBe('string');
      expect(entry.id.length).toBeGreaterThan(0);
      expect(['direct', 'guided']).toContain(entry.mode);
    }
  });

  it('splits into 6 direct and 44 guided entries', () => {
    const direct = inventory.filter((entry) => entry.mode === 'direct');
    const guidedEntries = inventory.filter((entry) => entry.mode === 'guided');

    expect(direct).toHaveLength(6);
    expect(guidedEntries).toHaveLength(44);

    const guidedIds = new Set(guided);
    expect(guidedIds.size).toBe(guidedEntries.length);

    for (const entry of guidedEntries) {
      expect(guidedIds.has(entry.id)).toBe(true);
    }
  });

  it('gives every registry experiment a nonempty title', () => {
    for (const experiment of Object.values(experiments)) {
      expect(typeof experiment.title).toBe('string');
      expect(experiment.title.trim().length).toBeGreaterThan(0);
    }
  });

  it('exposes only registered advice fields and prioritizes the selected experiment', () => {
    const ids = adviceMenu([], 100000).split('|').map(line => line.split(' ')[0]!)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) {
      expect(guided).toContain(id)
      expect(adviceMenu([id], 2000).startsWith(id + ' ')).toBe(true)
    }
  })
})
