/**
 * Lays a class diagram out in layers: every class sits below the classes it
 * specializes, a mixin sits just above the highest class that mixes it in, and the
 * classes of a layer are ordered to keep the lines between layers short.
 */

import { GraphEdgeKey, GraphEdgeKind, GraphNodeKey } from '../../protocol.js';

/**
 * The sizes of a class box and the space around it, in drawing units.
 */
export const BoxSize = Object.freeze({
  CHARACTER: 6.6,
  PADDING: 10,
  HEADER: 24,
  STEREOTYPE: 12,
  ROW: 15,
  MINIMUM_WIDTH: 92,
  COLUMN_GAP: 34,
  LAYER_GAP: 74,
  ROW_GAP: 26,
  WIDEST_ROW: 1500,
});

/**
 * How many times the layers are swept to order them.
 */
const ORDERING_SWEEPS = 8;

// %% boxes

/**
 * Where one class box is drawn: its centre and its size.
 */
export class Box {
  /**
   * @param {Object} node The class's node.
   */
  constructor(node) {
    this.node = node;
    this.stereotype = node[GraphNodeKey.STEREOTYPE] ?? null;
    const lines = [node[GraphNodeKey.LABEL], ...(node[GraphNodeKey.ATTRIBUTES] ?? [])];
    const longest = Math.max(...lines.map((line) => line.length));
    this.width = Math.max(BoxSize.MINIMUM_WIDTH, longest * BoxSize.CHARACTER + 2 * BoxSize.PADDING);
    this.headerHeight = BoxSize.HEADER + (this.stereotype ? BoxSize.STEREOTYPE : 0);
    const rows = (node[GraphNodeKey.ATTRIBUTES] ?? []).length;
    this.height = this.headerHeight + (rows ? rows * BoxSize.ROW + BoxSize.PADDING : 0);
    this.x = 0;
    this.y = 0;
    this.layer = 0;
  }

  /**
   * @param {{x: number, y: number}} toward A point outside the box.
   * @returns {{x: number, y: number}} Where the line from the box's centre toward the
   *     point leaves the box.
   */
  borderPoint(toward) {
    const dx = toward.x - this.x;
    const dy = toward.y - this.y;
    if (dx === 0 && dy === 0) return { x: this.x, y: this.y };
    const scale = Math.min(
      dx === 0 ? Infinity : this.width / 2 / Math.abs(dx),
      dy === 0 ? Infinity : this.height / 2 / Math.abs(dy),
    );
    return { x: this.x + dx * scale, y: this.y + dy * scale };
  }
}

// %% layout

/**
 * @param {Array<Object>} nodes The class nodes.
 * @param {Array<Object>} edges The diagram's edges.
 * @returns {Map<string, Box>} The box of each class by its identity, placed.
 */
export function layClassesOut(nodes, edges) {
  const boxes = new Map(nodes.map((node) => [node[GraphNodeKey.IDENTIFIER], new Box(node)]));
  const generalizations = edges.filter((edge) => edge[GraphEdgeKey.KIND] === GraphEdgeKind.GENERALIZATION && boxes.has(edge[GraphEdgeKey.SOURCE]) && boxes.has(edge[GraphEdgeKey.DESTINATION]));
  assignLayers(boxes, generalizations);
  const layers = orderLayers(boxes, edges);
  placeLayers(layers);
  return boxes;
}

/**
 * Put every class one layer below the lowest class it specializes, then lower each
 * class nothing above it needs to just above the highest class specializing it.
 * @param {Map<string, Box>} boxes The boxes by identity.
 * @param {Array<Object>} generalizations The generalization edges, from the special to the general class.
 */
function assignLayers(boxes, generalizations) {
  const parents = new Map([...boxes.keys()].map((identity) => [identity, []]));
  const children = new Map([...boxes.keys()].map((identity) => [identity, []]));
  for (const edge of generalizations) {
    parents.get(edge[GraphEdgeKey.SOURCE]).push(edge[GraphEdgeKey.DESTINATION]);
    children.get(edge[GraphEdgeKey.DESTINATION]).push(edge[GraphEdgeKey.SOURCE]);
  }
  const depth = new Map();
  const layerOf = (identity, visiting = new Set()) => {
    if (depth.has(identity)) return depth.get(identity);
    if (visiting.has(identity)) return 0;
    visiting.add(identity);
    const layer = Math.max(-1, ...parents.get(identity).map((parent) => layerOf(parent, visiting))) + 1;
    depth.set(identity, layer);
    return layer;
  };
  for (const identity of boxes.keys()) boxes.get(identity).layer = layerOf(identity);
  const byLayerDescending = [...boxes.keys()].sort((first, second) => boxes.get(second).layer - boxes.get(first).layer);
  for (const identity of byLayerDescending) {
    const below = children.get(identity).map((child) => boxes.get(child).layer);
    if (parents.get(identity).length === 0 && below.length) boxes.get(identity).layer = Math.min(...below) - 1;
  }
}

/**
 * Order the classes of each layer by the mean position of their neighbours in the
 * layers next to it, sweeping down and up.
 * @param {Map<string, Box>} boxes The boxes by identity, with their layers.
 * @param {Array<Object>} edges The diagram's edges.
 * @returns {Array<Array<Box>>} The layers, top first, each ordered left to right.
 */
function orderLayers(boxes, edges) {
  const neighbours = new Map([...boxes.keys()].map((identity) => [identity, []]));
  for (const edge of edges) {
    const source = edge[GraphEdgeKey.SOURCE];
    const destination = edge[GraphEdgeKey.DESTINATION];
    if (!boxes.has(source) || !boxes.has(destination)) continue;
    neighbours.get(source).push(destination);
    neighbours.get(destination).push(source);
  }
  const lowest = Math.min(...[...boxes.values()].map((box) => box.layer));
  const layers = [];
  for (const [identity, box] of boxes) {
    box.layer -= lowest;
    (layers[box.layer] ??= []).push(identity);
  }
  const filled = layers.filter(Boolean);
  const position = new Map();
  const number = () => filled.forEach((layer) => layer.forEach((identity, index) => position.set(identity, index / Math.max(layer.length - 1, 1))));
  number();
  for (let sweep = 0; sweep < ORDERING_SWEEPS; sweep++) {
    const order = sweep % 2 === 0 ? filled : [...filled].reverse();
    for (const layer of order) {
      const meanOf = (identity) => {
        const placed = neighbours.get(identity).filter((neighbour) => boxes.get(neighbour).layer !== boxes.get(identity).layer);
        return placed.length ? placed.reduce((sum, neighbour) => sum + position.get(neighbour), 0) / placed.length : position.get(identity);
      };
      const means = new Map(layer.map((identity) => [identity, meanOf(identity)]));
      layer.sort((first, second) => means.get(first) - means.get(second));
      number();
    }
  }
  return filled.map((layer) => layer.map((identity) => boxes.get(identity)));
}

/**
 * Place each layer's boxes side by side, centred under one another; a layer wider than
 * :data:`BoxSize.WIDEST_ROW` continues in rows below it.
 * @param {Array<Array<Box>>} layers The ordered layers, top first.
 */
function placeLayers(layers) {
  let top = 0;
  for (const layer of layers) {
    const rows = [[]];
    let rowWidth = 0;
    for (const box of layer) {
      if (rows.at(-1).length && rowWidth + box.width > BoxSize.WIDEST_ROW) {
        rows.push([]);
        rowWidth = 0;
      }
      rows.at(-1).push(box);
      rowWidth += box.width + BoxSize.COLUMN_GAP;
    }
    for (const row of rows) {
      const width = row.reduce((sum, box) => sum + box.width, 0) + BoxSize.COLUMN_GAP * (row.length - 1);
      const height = Math.max(...row.map((box) => box.height));
      let left = -width / 2;
      for (const box of row) {
        box.x = left + box.width / 2;
        box.y = top + box.height / 2;
        left += box.width + BoxSize.COLUMN_GAP;
      }
      top += height + BoxSize.ROW_GAP;
    }
    top += BoxSize.LAYER_GAP - BoxSize.ROW_GAP;
  }
}
