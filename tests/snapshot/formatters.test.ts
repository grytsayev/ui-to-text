import { describe, it, expect } from 'vitest';
import type { UINode } from '../../src/shared/types.js';
import { formatBox, formatColor } from '../../src/shared/format.js';
import { formatMinimal } from '../../src/snapshot/format-minimal.js';
import { formatStandard } from '../../src/snapshot/format-standard.js';
import { formatDetailed } from '../../src/snapshot/format-detailed.js';
import { formatInspect } from '../../src/snapshot/format-inspect.js';

const sampleTree: UINode[] = [
  {
    role: 'navigation', name: 'Main Nav', ref: null, backendNodeId: 1,
    box: { x: 0, y: 0, width: 800, height: 40 },
    styles: { 'background-color': '#FFFFFF' },
    properties: {},
    children: [
      {
        role: 'link', name: 'Home', ref: 's1', backendNodeId: 2,
        box: { x: 0, y: 0, width: 80, height: 40 },
        styles: { color: '#1F2937', 'font-size': '14px', 'font-weight': '500' },
        properties: {},
        children: [],
      },
      {
        role: 'button', name: 'Sign In', ref: 's2', backendNodeId: 3,
        box: { x: 700, y: 0, width: 100, height: 40 },
        styles: { color: '#FFFFFF', 'background-color': '#2563EB', 'border-radius': '6px', 'font-size': '14px', 'font-weight': '500' },
        properties: {},
        children: [],
      },
    ],
  },
];

// ─── formatColor ─────────────────────────────────────────────────────────────

describe('formatColor', () => {
  it('converts rgb() to uppercase hex', () => {
    expect(formatColor('rgb(255, 255, 255)')).toBe('#FFF');
  });

  it('converts rgb() without spaces', () => {
    expect(formatColor('rgb(255,255,255)')).toBe('#FFF');
  });

  it('converts rgb() to non-shortable hex', () => {
    expect(formatColor('rgb(31, 41, 55)')).toBe('#1F2937');
  });

  it('returns transparent for rgba with alpha 0', () => {
    expect(formatColor('rgba(0, 0, 0, 0)')).toBe('transparent');
  });

  it('converts rgba() with non-zero alpha to hex', () => {
    expect(formatColor('rgba(37, 99, 235, 1)')).toBe('#2563EB');
  });

  it('shortens #FFFFFF to #FFF', () => {
    expect(formatColor('#FFFFFF')).toBe('#FFF');
  });

  it('shortens #ffffff (lowercase) to #FFF', () => {
    expect(formatColor('#ffffff')).toBe('#FFF');
  });

  it('shortens #AABBCC to #ABC', () => {
    expect(formatColor('#AABBCC')).toBe('#ABC');
  });

  it('does not shorten #AABBCD (non-shortable)', () => {
    expect(formatColor('#AABBCD')).toBe('#AABBCD');
  });

  it('passes through named colors unchanged', () => {
    expect(formatColor('red')).toBe('red');
  });

  it('uppercases already-hex colors', () => {
    expect(formatColor('#2563eb')).toBe('#2563EB');
  });
});

// ─── formatBox ───────────────────────────────────────────────────────────────

describe('formatBox', () => {
  it('formats a bounding box correctly', () => {
    expect(formatBox({ x: 0, y: 0, width: 800, height: 40 })).toBe('box:0,0,800x40');
  });

  it('formats a box with non-zero origin', () => {
    expect(formatBox({ x: 700, y: 10, width: 100, height: 40 })).toBe('box:700,10,100x40');
  });
});

// ─── formatMinimal ───────────────────────────────────────────────────────────

describe('formatMinimal', () => {
  it('outputs only interactive elements with refs', () => {
    const result = formatMinimal(sampleTree);
    expect(result).toContain('[s1] link "Home"');
    expect(result).toContain('[s2] button "Sign In"');
  });

  it('excludes non-interactive nodes (navigation)', () => {
    const result = formatMinimal(sampleTree);
    expect(result).not.toContain('navigation');
  });

  it('excludes interactive nodes without a ref', () => {
    const tree: UINode[] = [
      {
        role: 'button', name: 'No Ref', ref: null, backendNodeId: 10,
        box: null, styles: {}, properties: {}, children: [],
      },
    ];
    const result = formatMinimal(tree);
    expect(result.trim()).toBe('');
  });

  it('outputs elements space-separated on one line ending with newline', () => {
    const result = formatMinimal(sampleTree);
    const lines = result.split('\n');
    // Last element after split is empty string from trailing newline
    expect(lines.length).toBe(2);
    expect(lines[1]).toBe('');
  });

  it('traverses nested children to find interactive elements', () => {
    const deepTree: UINode[] = [
      {
        role: 'main', name: '', ref: null, backendNodeId: 1,
        box: null, styles: {}, properties: {},
        children: [
          {
            role: 'section', name: '', ref: null, backendNodeId: 2,
            box: null, styles: {}, properties: {},
            children: [
              {
                role: 'button', name: 'Deep Button', ref: 's3', backendNodeId: 3,
                box: null, styles: {}, properties: {}, children: [],
              },
            ],
          },
        ],
      },
    ];
    expect(formatMinimal(deepTree)).toContain('[s3] button "Deep Button"');
  });

  it('handles element without a name', () => {
    const tree: UINode[] = [
      {
        role: 'button', name: '', ref: 's5', backendNodeId: 5,
        box: null, styles: {}, properties: {}, children: [],
      },
    ];
    const result = formatMinimal(tree);
    expect(result.trim()).toBe('[s5] button');
  });
});

// ─── formatStandard ──────────────────────────────────────────────────────────

describe('formatStandard', () => {
  it('includes all nodes (interactive and non-interactive)', () => {
    const result = formatStandard(sampleTree);
    expect(result).toContain('navigation');
    expect(result).toContain('link');
    expect(result).toContain('button');
  });

  it('includes node name in quotes', () => {
    const result = formatStandard(sampleTree);
    expect(result).toContain('"Main Nav"');
    expect(result).toContain('"Home"');
    expect(result).toContain('"Sign In"');
  });

  it('includes ref in brackets', () => {
    const result = formatStandard(sampleTree);
    expect(result).toContain('[s1]');
    expect(result).toContain('[s2]');
  });

  it('includes bounding box', () => {
    const result = formatStandard(sampleTree);
    expect(result).toContain('box:0,0,800x40');
    expect(result).toContain('box:700,0,100x40');
  });

  it('indents children two spaces per level', () => {
    const result = formatStandard(sampleTree);
    const lines = result.split('\n');
    // Root node has no indentation
    expect(lines[0]).toMatch(/^navigation/);
    // Children are indented two spaces
    expect(lines[1]).toMatch(/^  link/);
    expect(lines[2]).toMatch(/^  button/);
  });

  it('ends with a newline', () => {
    expect(formatStandard(sampleTree).endsWith('\n')).toBe(true);
  });

  it('includes level property when present', () => {
    const tree: UINode[] = [
      {
        role: 'heading', name: 'Title', ref: null, backendNodeId: 1,
        box: null, styles: {}, properties: { level: 2 }, children: [],
      },
    ];
    expect(formatStandard(tree)).toContain('level:2');
  });
});

// ─── formatDetailed ──────────────────────────────────────────────────────────

describe('formatDetailed', () => {
  it('includes background color formatted', () => {
    const result = formatDetailed(sampleTree);
    // button has bg:#2563EB (non-shortable)
    expect(result).toContain('bg:#2563EB');
  });

  it('skips transparent/rgba(0,0,0,0) backgrounds', () => {
    const tree: UINode[] = [
      {
        role: 'div', name: '', ref: null, backendNodeId: 1,
        box: null, styles: { 'background-color': 'rgba(0, 0, 0, 0)' },
        properties: {}, children: [],
      },
    ];
    expect(formatDetailed(tree)).not.toContain('bg:');
  });

  it('includes color formatted', () => {
    const result = formatDetailed(sampleTree);
    expect(result).toContain('color:#1F2937');
    expect(result).toContain('color:#FFF');
  });

  it('includes font size and weight', () => {
    const result = formatDetailed(sampleTree);
    expect(result).toContain('font:14px/500');
  });

  it('includes border-radius', () => {
    const result = formatDetailed(sampleTree);
    expect(result).toContain('radius:6px');
  });

  it('omits border-radius when 0px', () => {
    const tree: UINode[] = [
      {
        role: 'div', name: '', ref: null, backendNodeId: 1,
        box: null, styles: { 'border-radius': '0px' }, properties: {}, children: [],
      },
    ];
    expect(formatDetailed(tree)).not.toContain('radius:');
  });

  it('includes padding when present', () => {
    const tree: UINode[] = [
      {
        role: 'div', name: '', ref: null, backendNodeId: 1,
        box: null,
        styles: { 'padding-top': '8px', 'padding-right': '16px', 'padding-bottom': '8px', 'padding-left': '16px' },
        properties: {}, children: [],
      },
    ];
    expect(formatDetailed(tree)).toContain('padding:8px,16px');
  });

  it('includes border when non-zero', () => {
    const tree: UINode[] = [
      {
        role: 'input', name: '', ref: 's1', backendNodeId: 1,
        box: null,
        styles: { 'border-top-width': '1px', 'border-top-color': '#D1D5DB' },
        properties: {}, children: [],
      },
    ];
    expect(formatDetailed(tree)).toContain('border:1px/#D1D5DB');
  });

  it('ends with a newline', () => {
    expect(formatDetailed(sampleTree).endsWith('\n')).toBe(true);
  });

  it('handles rgb() color format from CDP', () => {
    const tree: UINode[] = [
      {
        role: 'div', name: '', ref: null, backendNodeId: 1,
        box: null, styles: { color: 'rgb(31, 41, 55)' }, properties: {}, children: [],
      },
    ];
    expect(formatDetailed(tree)).toContain('color:#1F2937');
  });
});

// ─── formatInspect ───────────────────────────────────────────────────────────

describe('formatInspect', () => {
  const buttonNode = sampleTree[0].children[1]; // 'Sign In' button

  it('outputs header line with role, name, and ref', () => {
    const result = formatInspect(buttonNode);
    expect(result).toContain('button "Sign In" [s2]');
  });

  it('outputs role property', () => {
    expect(formatInspect(buttonNode)).toContain('  role: button');
  });

  it('outputs name property', () => {
    expect(formatInspect(buttonNode)).toContain('  name: "Sign In"');
  });

  it('outputs box', () => {
    expect(formatInspect(buttonNode)).toContain('  box: 700,0,100x40');
  });

  it('outputs color style formatted', () => {
    const result = formatInspect(buttonNode);
    expect(result).toContain('color: #FFF');
  });

  it('outputs bg style with shortened prop name', () => {
    const result = formatInspect(buttonNode);
    expect(result).toContain('bg: #2563EB');
  });

  it('outputs border-radius as radius', () => {
    const result = formatInspect(buttonNode);
    expect(result).toContain('radius: 6px');
  });

  it('outputs parent info when provided', () => {
    const parent = sampleTree[0]; // navigation "Main Nav"
    const result = formatInspect(buttonNode, parent);
    expect(result).toContain('  parent: navigation "Main Nav"');
  });

  it('does not output parent when not provided', () => {
    expect(formatInspect(buttonNode)).not.toContain('parent:');
  });

  it('outputs children list', () => {
    const navNode = sampleTree[0];
    const result = formatInspect(navNode);
    expect(result).toContain('  children: link "Home", button "Sign In"');
  });

  it('omits children line when no children', () => {
    expect(formatInspect(buttonNode)).not.toContain('children:');
  });

  it('skips style values of none, normal, 0px', () => {
    const tree: UINode = {
      role: 'div', name: '', ref: null, backendNodeId: 1,
      box: null,
      styles: { 'border-radius': 'none', 'font-weight': 'normal', 'border-top-width': '0px' },
      properties: {}, children: [],
    };
    const result = formatInspect(tree);
    expect(result).not.toContain('none');
    expect(result).not.toContain('normal');
    expect(result).not.toContain('0px');
  });

  it('outputs custom properties', () => {
    const node: UINode = {
      role: 'heading', name: 'Title', ref: null, backendNodeId: 1,
      box: null, styles: {}, properties: { level: 2, disabled: false }, children: [],
    };
    const result = formatInspect(node);
    expect(result).toContain('  level: 2');
    expect(result).toContain('  disabled: false');
  });

  it('ends with a newline', () => {
    expect(formatInspect(buttonNode).endsWith('\n')).toBe(true);
  });
});
