import { describe, it, expect } from 'vitest';
import { mergeTrees } from '../../src/snapshot/merge.js';
import type { DOMNode, AXNodeData } from '../../src/snapshot/capture.js';

describe('mergeTrees', () => {
  it('matches AX nodes to DOM nodes via backendDOMNodeId', () => {
    const domNodes: DOMNode[] = [
      {
        index: 0,
        tag: 'BUTTON',
        backendNodeId: 42,
        text: 'Submit',
        attributes: {},
        box: { x: 10, y: 20, width: 100, height: 40 },
        styles: { color: '#FFF', 'background-color': '#2563EB' },
        isClickable: true,
        children: [],
      },
    ];

    const axNodes: AXNodeData[] = [
      {
        nodeId: 'ax1',
        role: 'button',
        name: 'Submit',
        backendDOMNodeId: 42,
        ignored: false,
        properties: { focusable: true },
        childIds: [],
      },
    ];

    const result = mergeTrees(domNodes, axNodes, { showHidden: false });
    expect(result).toHaveLength(1);
    expect(result[0].role).toBe('button');
    expect(result[0].name).toBe('Submit');
    expect(result[0].backendNodeId).toBe(42);
    expect(result[0].box).toEqual({ x: 10, y: 20, width: 100, height: 40 });
    expect(result[0].styles['background-color']).toBe('#2563EB');
  });

  it('prunes invisible nodes by default', () => {
    const domNodes: DOMNode[] = [
      {
        index: 0,
        tag: 'DIV',
        backendNodeId: 1,
        text: '',
        attributes: {},
        box: { x: 0, y: 0, width: 0, height: 0 },
        styles: { display: 'none' },
        isClickable: false,
        children: [],
      },
    ];

    const axNodes: AXNodeData[] = [
      {
        nodeId: 'ax1',
        role: 'generic',
        name: '',
        backendDOMNodeId: 1,
        ignored: true,
        properties: {},
        childIds: [],
      },
    ];

    const result = mergeTrees(domNodes, axNodes, { showHidden: false });
    expect(result).toHaveLength(0);
  });

  it('keeps invisible nodes when showHidden is true', () => {
    const domNodes: DOMNode[] = [
      {
        index: 0,
        tag: 'DIV',
        backendNodeId: 1,
        text: 'hidden text',
        attributes: {},
        box: { x: 0, y: 0, width: 0, height: 0 },
        styles: { display: 'none' },
        isClickable: false,
        children: [],
      },
    ];

    const axNodes: AXNodeData[] = [
      {
        nodeId: 'ax1',
        role: 'generic',
        name: 'hidden',
        backendDOMNodeId: 1,
        ignored: true,
        properties: {},
        childIds: [],
      },
    ];

    const result = mergeTrees(domNodes, axNodes, { showHidden: true });
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe('hidden');
  });

  it('builds parent-child relationships from AX childIds', () => {
    const domNodes: DOMNode[] = [
      {
        index: 0,
        tag: 'NAV',
        backendNodeId: 10,
        text: '',
        attributes: {},
        box: { x: 0, y: 0, width: 800, height: 60 },
        styles: {},
        isClickable: false,
        children: [],
      },
      {
        index: 1,
        tag: 'A',
        backendNodeId: 11,
        text: 'Home',
        attributes: { href: '/' },
        box: { x: 10, y: 10, width: 60, height: 30 },
        styles: {},
        isClickable: true,
        children: [],
      },
      {
        index: 2,
        tag: 'A',
        backendNodeId: 12,
        text: 'About',
        attributes: { href: '/about' },
        box: { x: 80, y: 10, width: 60, height: 30 },
        styles: {},
        isClickable: true,
        children: [],
      },
    ];

    const axNodes: AXNodeData[] = [
      {
        nodeId: 'ax-nav',
        role: 'navigation',
        name: 'Main',
        backendDOMNodeId: 10,
        ignored: false,
        properties: {},
        childIds: ['ax-link1', 'ax-link2'],
      },
      {
        nodeId: 'ax-link1',
        role: 'link',
        name: 'Home',
        backendDOMNodeId: 11,
        ignored: false,
        properties: {},
        childIds: [],
      },
      {
        nodeId: 'ax-link2',
        role: 'link',
        name: 'About',
        backendDOMNodeId: 12,
        ignored: false,
        properties: {},
        childIds: [],
      },
    ];

    const result = mergeTrees(domNodes, axNodes, { showHidden: false });
    expect(result).toHaveLength(1);
    expect(result[0].role).toBe('navigation');
    expect(result[0].name).toBe('Main');
    expect(result[0].children).toHaveLength(2);
    expect(result[0].children[0].role).toBe('link');
    expect(result[0].children[0].name).toBe('Home');
    expect(result[0].children[1].role).toBe('link');
    expect(result[0].children[1].name).toBe('About');
  });

  it('collapses generic nodes with a single child', () => {
    const domNodes: DOMNode[] = [
      {
        index: 0,
        tag: 'DIV',
        backendNodeId: 1,
        text: '',
        attributes: {},
        box: { x: 0, y: 0, width: 200, height: 50 },
        styles: {},
        isClickable: false,
        children: [],
      },
      {
        index: 1,
        tag: 'BUTTON',
        backendNodeId: 2,
        text: 'Click',
        attributes: {},
        box: { x: 10, y: 10, width: 80, height: 30 },
        styles: {},
        isClickable: true,
        children: [],
      },
    ];

    const axNodes: AXNodeData[] = [
      {
        nodeId: 'ax-div',
        role: 'generic',
        name: '',
        backendDOMNodeId: 1,
        ignored: false,
        properties: {},
        childIds: ['ax-btn'],
      },
      {
        nodeId: 'ax-btn',
        role: 'button',
        name: 'Click',
        backendDOMNodeId: 2,
        ignored: false,
        properties: {},
        childIds: [],
      },
    ];

    const result = mergeTrees(domNodes, axNodes, { showHidden: false });
    expect(result).toHaveLength(1);
    // Generic wrapper with single child should be collapsed
    expect(result[0].role).toBe('button');
    expect(result[0].name).toBe('Click');
  });

  it('wraps generic nodes with multiple children as group', () => {
    const domNodes: DOMNode[] = [
      {
        index: 0,
        tag: 'DIV',
        backendNodeId: 1,
        text: '',
        attributes: {},
        box: { x: 0, y: 0, width: 400, height: 100 },
        styles: {},
        isClickable: false,
        children: [],
      },
      {
        index: 1,
        tag: 'BUTTON',
        backendNodeId: 2,
        text: 'Save',
        attributes: {},
        box: { x: 10, y: 10, width: 80, height: 30 },
        styles: {},
        isClickable: true,
        children: [],
      },
      {
        index: 2,
        tag: 'BUTTON',
        backendNodeId: 3,
        text: 'Cancel',
        attributes: {},
        box: { x: 100, y: 10, width: 80, height: 30 },
        styles: {},
        isClickable: true,
        children: [],
      },
    ];

    const axNodes: AXNodeData[] = [
      {
        nodeId: 'ax-div',
        role: 'generic',
        name: '',
        backendDOMNodeId: 1,
        ignored: false,
        properties: {},
        childIds: ['ax-save', 'ax-cancel'],
      },
      {
        nodeId: 'ax-save',
        role: 'button',
        name: 'Save',
        backendDOMNodeId: 2,
        ignored: false,
        properties: {},
        childIds: [],
      },
      {
        nodeId: 'ax-cancel',
        role: 'button',
        name: 'Cancel',
        backendDOMNodeId: 3,
        ignored: false,
        properties: {},
        childIds: [],
      },
    ];

    const result = mergeTrees(domNodes, axNodes, { showHidden: false });
    expect(result).toHaveLength(1);
    expect(result[0].role).toBe('group');
    expect(result[0].children).toHaveLength(2);
    expect(result[0].children[0].name).toBe('Save');
    expect(result[0].children[1].name).toBe('Cancel');
  });

  it('prunes nodes with visibility hidden', () => {
    const domNodes: DOMNode[] = [
      {
        index: 0,
        tag: 'SPAN',
        backendNodeId: 5,
        text: 'hidden',
        attributes: {},
        box: { x: 0, y: 0, width: 100, height: 20 },
        styles: { visibility: 'hidden' },
        isClickable: false,
        children: [],
      },
    ];

    const axNodes: AXNodeData[] = [
      {
        nodeId: 'ax1',
        role: 'text',
        name: 'hidden',
        backendDOMNodeId: 5,
        ignored: false,
        properties: {},
        childIds: [],
      },
    ];

    const result = mergeTrees(domNodes, axNodes, { showHidden: false });
    expect(result).toHaveLength(0);
  });

  it('handles AX nodes without matching DOM nodes', () => {
    const domNodes: DOMNode[] = [];

    const axNodes: AXNodeData[] = [
      {
        nodeId: 'ax1',
        role: 'banner',
        name: 'Site Header',
        backendDOMNodeId: 99,
        ignored: false,
        properties: {},
        childIds: [],
      },
    ];

    const result = mergeTrees(domNodes, axNodes, { showHidden: false });
    expect(result).toHaveLength(1);
    expect(result[0].role).toBe('banner');
    expect(result[0].name).toBe('Site Header');
    expect(result[0].box).toBeNull();
    expect(result[0].styles).toEqual({});
  });

  it('carries backendNodeId from AX backendDOMNodeId', () => {
    const domNodes: DOMNode[] = [
      {
        index: 0,
        tag: 'INPUT',
        backendNodeId: 77,
        text: '',
        attributes: { type: 'text' },
        box: { x: 50, y: 100, width: 200, height: 30 },
        styles: {},
        isClickable: true,
        children: [],
      },
    ];

    const axNodes: AXNodeData[] = [
      {
        nodeId: 'ax-input',
        role: 'textbox',
        name: 'Email',
        backendDOMNodeId: 77,
        ignored: false,
        properties: { focusable: true, required: true },
        childIds: [],
      },
    ];

    const result = mergeTrees(domNodes, axNodes, { showHidden: false });
    expect(result).toHaveLength(1);
    expect(result[0].backendNodeId).toBe(77);
    expect(result[0].properties).toEqual({ focusable: true, required: true });
  });

  it('flattens nested DOM nodes into the lookup map', () => {
    const domNodes: DOMNode[] = [
      {
        index: 0,
        tag: 'DIV',
        backendNodeId: 1,
        text: '',
        attributes: {},
        box: { x: 0, y: 0, width: 800, height: 600 },
        styles: {},
        isClickable: false,
        children: [
          {
            index: 1,
            tag: 'SPAN',
            backendNodeId: 2,
            text: 'Nested',
            attributes: {},
            box: { x: 10, y: 10, width: 50, height: 20 },
            styles: { color: 'red' },
            isClickable: false,
            children: [],
          },
        ],
      },
    ];

    const axNodes: AXNodeData[] = [
      {
        nodeId: 'ax-span',
        role: 'text',
        name: 'Nested',
        backendDOMNodeId: 2,
        ignored: false,
        properties: {},
        childIds: [],
      },
    ];

    const result = mergeTrees(domNodes, axNodes, { showHidden: false });
    expect(result).toHaveLength(1);
    expect(result[0].role).toBe('text');
    expect(result[0].box).toEqual({ x: 10, y: 10, width: 50, height: 20 });
    expect(result[0].styles.color).toBe('red');
  });

  it('sets ref to null on all merged nodes', () => {
    const domNodes: DOMNode[] = [
      {
        index: 0,
        tag: 'BUTTON',
        backendNodeId: 5,
        text: 'Go',
        attributes: {},
        box: { x: 0, y: 0, width: 50, height: 30 },
        styles: {},
        isClickable: true,
        children: [],
      },
    ];

    const axNodes: AXNodeData[] = [
      {
        nodeId: 'ax1',
        role: 'button',
        name: 'Go',
        backendDOMNodeId: 5,
        ignored: false,
        properties: {},
        childIds: [],
      },
    ];

    const result = mergeTrees(domNodes, axNodes, { showHidden: false });
    expect(result[0].ref).toBeNull();
  });

  it('handles AX nodes with undefined backendDOMNodeId', () => {
    const domNodes: DOMNode[] = [];

    const axNodes: AXNodeData[] = [
      {
        nodeId: 'ax-virtual',
        role: 'alert',
        name: 'Warning',
        backendDOMNodeId: undefined,
        ignored: false,
        properties: {},
        childIds: [],
      },
    ];

    const result = mergeTrees(domNodes, axNodes, { showHidden: false });
    expect(result).toHaveLength(1);
    expect(result[0].role).toBe('alert');
    expect(result[0].backendNodeId).toBe(0);
    expect(result[0].box).toBeNull();
  });
});
