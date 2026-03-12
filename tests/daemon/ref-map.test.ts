import { describe, it, expect } from 'vitest';
import { RefMap } from '../../src/daemon/ref-map.js';

describe('RefMap', () => {
  it('assigns refs with s prefix in priority order', () => {
    const rm = new RefMap('s');
    rm.assign([
      { backendNodeId: 1, role: 'button', name: 'Submit' },
      { backendNodeId: 2, role: 'link', name: 'Home' },
      { backendNodeId: 3, role: 'heading', name: 'Title' },
    ]);

    expect(rm.getRef(1)).toBe('s1');
    expect(rm.getRef(2)).toBe('s2');
    expect(rm.getRef(3)).toBe('s3');
  });

  it('resolves ref to backendNodeId', () => {
    const rm = new RefMap('s');
    rm.assign([{ backendNodeId: 42, role: 'button', name: 'OK' }]);
    expect(rm.resolve('s1')).toBe(42);
  });

  it('returns null for unknown ref', () => {
    const rm = new RefMap('s');
    expect(rm.resolve('s99')).toBeNull();
  });

  it('clears on re-assign', () => {
    const rm = new RefMap('s');
    rm.assign([{ backendNodeId: 1, role: 'button', name: 'A' }]);
    expect(rm.resolve('s1')).toBe(1);

    rm.assign([{ backendNodeId: 2, role: 'button', name: 'B' }]);
    expect(rm.resolve('s1')).toBe(2);
    expect(rm.getRef(1)).toBeNull();
  });

  it('uses correct prefix for figma refs', () => {
    const rm = new RefMap('f');
    rm.assign([{ backendNodeId: 10, role: 'frame', name: 'Card' }]);
    expect(rm.getRef(10)).toBe('f1');
  });
});
