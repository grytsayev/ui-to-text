import { describe, it, expect } from 'vitest';
import { buildDOMTree } from '../../src/snapshot/capture.js';

describe('buildDOMTree', () => {
  it('reconstructs tree from flattened DOMSnapshot arrays', () => {
    const strings = ['', 'HTML', 'BODY', 'DIV', 'BUTTON', 'Click me'];
    const snapshot = {
      documents: [
        {
          documentURL: 0,
          title: 0,
          baseURL: 0,
          contentLanguage: 0,
          encodingName: 0,
          publicId: 0,
          systemId: 0,
          frameId: 0,
          nodes: {
            parentIndex: [-1, 0, 1, 2],
            nodeType: [1, 1, 1, 1],
            nodeName: [1, 2, 3, 4],
            nodeValue: [0, 0, 0, 5],
            backendNodeId: [1, 2, 3, 4],
            attributes: [[], [], [], []],
            isClickable: { index: [3], value: [] },
          },
          layout: {
            nodeIndex: [0, 1, 2, 3],
            styles: [[], [], [], []],
            bounds: [
              [0, 0, 800, 600],
              [0, 0, 800, 600],
              [10, 10, 780, 580],
              [20, 20, 100, 40],
            ],
            text: [0, 0, 0, 5],
            stackingContexts: { index: [], value: [] },
          },
          textBoxes: { layoutIndex: [], bounds: [], start: [], length: [] },
        },
      ],
      strings,
    };

    const tree = buildDOMTree(snapshot);
    expect(tree).toHaveLength(1);
    expect(tree[0].tag).toBe('HTML');
    expect(tree[0].children).toHaveLength(1);
    expect(tree[0].children[0].tag).toBe('BODY');
    expect(tree[0].children[0].children[0].tag).toBe('DIV');
    expect(tree[0].children[0].children[0].children[0].tag).toBe('BUTTON');
    expect(tree[0].children[0].children[0].children[0].box).toEqual({
      x: 20,
      y: 20,
      width: 100,
      height: 40,
    });
  });

  it('processes multiple documents for iframe support', () => {
    const strings = ['', 'HTML', 'BODY', 'IFRAME', 'DIV'];
    const snapshot = {
      documents: [
        {
          documentURL: 0,
          title: 0,
          baseURL: 0,
          contentLanguage: 0,
          encodingName: 0,
          publicId: 0,
          systemId: 0,
          frameId: 0,
          nodes: {
            parentIndex: [-1, 0, 1],
            nodeType: [1, 1, 1],
            nodeName: [1, 2, 3],
            nodeValue: [0, 0, 0],
            backendNodeId: [1, 2, 3],
            attributes: [[], [], []],
            isClickable: { index: [], value: [] },
          },
          layout: {
            nodeIndex: [0, 1, 2],
            styles: [[], [], []],
            bounds: [
              [0, 0, 800, 600],
              [0, 0, 800, 600],
              [10, 10, 200, 200],
            ],
            text: [0, 0, 0],
            stackingContexts: { index: [], value: [] },
          },
          textBoxes: { layoutIndex: [], bounds: [], start: [], length: [] },
        },
        {
          documentURL: 0,
          title: 0,
          baseURL: 0,
          contentLanguage: 0,
          encodingName: 0,
          publicId: 0,
          systemId: 0,
          frameId: 0,
          nodes: {
            parentIndex: [-1, 0],
            nodeType: [1, 1],
            nodeName: [1, 4],
            nodeValue: [0, 0],
            backendNodeId: [10, 11],
            attributes: [[], []],
            isClickable: { index: [], value: [] },
          },
          layout: {
            nodeIndex: [0, 1],
            styles: [[], []],
            bounds: [
              [0, 0, 200, 200],
              [5, 5, 100, 50],
            ],
            text: [0, 0],
            stackingContexts: { index: [], value: [] },
          },
          textBoxes: { layoutIndex: [], bounds: [], start: [], length: [] },
        },
      ],
      strings,
    };

    const tree = buildDOMTree(snapshot);
    expect(tree).toHaveLength(2);
    expect(tree[0].tag).toBe('HTML');
    expect(tree[0].children[0].children[0].tag).toBe('IFRAME');
    expect(tree[1].tag).toBe('HTML');
    expect(tree[1].children[0].tag).toBe('DIV');
    expect(tree[1].children[0].box).toEqual({ x: 5, y: 5, width: 100, height: 50 });
  });

  it('marks clickable nodes correctly', () => {
    const strings = ['', 'DIV', 'BUTTON'];
    const snapshot = {
      documents: [
        {
          documentURL: 0,
          title: 0,
          baseURL: 0,
          contentLanguage: 0,
          encodingName: 0,
          publicId: 0,
          systemId: 0,
          frameId: 0,
          nodes: {
            parentIndex: [-1, 0],
            nodeType: [1, 1],
            nodeName: [1, 2],
            nodeValue: [0, 0],
            backendNodeId: [1, 2],
            attributes: [[], []],
            isClickable: { index: [1], value: [] },
          },
          layout: {
            nodeIndex: [0, 1],
            styles: [[], []],
            bounds: [
              [0, 0, 800, 600],
              [10, 10, 100, 40],
            ],
            text: [0, 0],
            stackingContexts: { index: [], value: [] },
          },
          textBoxes: { layoutIndex: [], bounds: [], start: [], length: [] },
        },
      ],
      strings,
    };

    const tree = buildDOMTree(snapshot);
    expect(tree[0].isClickable).toBe(false);
    expect(tree[0].children[0].isClickable).toBe(true);
  });

  it('parses attributes correctly', () => {
    const strings = ['', 'DIV', 'class', 'container', 'id', 'main'];
    const snapshot = {
      documents: [
        {
          documentURL: 0,
          title: 0,
          baseURL: 0,
          contentLanguage: 0,
          encodingName: 0,
          publicId: 0,
          systemId: 0,
          frameId: 0,
          nodes: {
            parentIndex: [-1],
            nodeType: [1],
            nodeName: [1],
            nodeValue: [0],
            backendNodeId: [1],
            attributes: [[2, 3, 4, 5]],
            isClickable: { index: [], value: [] },
          },
          layout: {
            nodeIndex: [0],
            styles: [[]],
            bounds: [[0, 0, 800, 600]],
            text: [0],
            stackingContexts: { index: [], value: [] },
          },
          textBoxes: { layoutIndex: [], bounds: [], start: [], length: [] },
        },
      ],
      strings,
    };

    const tree = buildDOMTree(snapshot);
    expect(tree[0].attributes).toEqual({ class: 'container', id: 'main' });
  });
});
