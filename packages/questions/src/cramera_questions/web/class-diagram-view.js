/**
 * A class diagram drawn as SVG in the shapes of UML: a box per class with its name,
 * stereotype, attributes and how many of the scene's entities it has; generalizations
 * end in a hollow triangle, compositions start at a filled diamond, associations end in
 * an open arrow. Choosing a class lights up its relatives and asks for its instances.
 */

import { GraphDetailKey, GraphEdgeKey, GraphEdgeKind, GraphNodeKey, GraphViewKey, LegendEntryKey } from '../../protocol.js';
import { BoxSize, layClassesOut } from './class-diagram-layout.js';
import { PALETTE_SIZE } from './graph-view.js';

/**
 * The SVG namespace.
 */
const SVG = 'http://www.w3.org/2000/svg';

/**
 * The margin around the drawing, in drawing units.
 */
const MARGIN = 60;

/**
 * How much one wheel step and one zoom button press zoom.
 */
const Zoom = Object.freeze({ WHEEL: 1.1, BUTTON: 1.4 });

/**
 * How far a drag may move before it counts as panning rather than a click, in pixels.
 */
const CLICK_SLOP = 4;

/**
 * The markers the edges end in, by edge kind: the marker's identity, and whether it
 * sits at the edge's start rather than its end.
 */
const EDGE_MARKERS = Object.freeze({
  [GraphEdgeKind.GENERALIZATION]: { ID: 'uml-generalization', AT_START: false },
  [GraphEdgeKind.COMPOSITION]: { ID: 'uml-composition', AT_START: true },
  [GraphEdgeKind.ASSOCIATION]: { ID: 'uml-association', AT_START: false },
});

/**
 * The view's buttons: their text and what they are for.
 */
const CONTROLS = Object.freeze({
  FULLSCREEN: { TEXT: '⛶', LABEL: 'Show the diagram over the whole window' },
  ZOOM_IN: { TEXT: '+', LABEL: 'Zoom in' },
  ZOOM_OUT: { TEXT: '−', LABEL: 'Zoom out' },
  FIT: { TEXT: '⤡', LABEL: 'Fit the diagram' },
});

/**
 * What the search box offers.
 */
const SEARCH_PLACEHOLDER = 'Find a class…';

// %% view

export class ClassDiagramView {
  /**
   * The view's element.
   * @type {HTMLElement}
   */
  element;

  /**
   * The drawing.
   * @type {SVGSVGElement}
   */
  #drawing;

  /**
   * The legend, whose entries show and hide their groups.
   * @type {HTMLElement}
   */
  #legend;

  /**
   * The details of the chosen class.
   * @type {HTMLElement}
   */
  #details;

  /**
   * The search box.
   * @type {HTMLInputElement}
   */
  #search;

  /**
   * Called with a chosen class's node.
   * @type {function(Object): void}
   */
  #onChoose;

  /**
   * The drawn view.
   * @type {Object|null}
   */
  #view = null;

  /**
   * The groups hidden from the drawing.
   * @type {Set<string>}
   */
  #hidden = new Set();

  /**
   * The drawn class boxes and edges, to light up a class's relatives.
   * @type {{boxes: Map<string, SVGGElement>, edges: Array<{line: SVGGElement, source: string, destination: string}>}}
   */
  #drawn = { boxes: new Map(), edges: [] };

  /**
   * The drawing's view box: left, top, width, height.
   * @type {Array<number>}
   */
  #box = [0, 0, 1, 1];

  /**
   * The extent of the drawn diagram: left, top, width, height.
   * @type {Array<number>}
   */
  #extent = [0, 0, 1, 1];

  /**
   * @param {Document} document The page.
   * @param {function(Object): void} onChoose Called with a chosen class's node.
   */
  constructor(document, onChoose) {
    this.#onChoose = onChoose;
    this.element = document.createElement('div');
    this.element.className = 'graph class-diagram';
    this.#drawing = document.createElementNS(SVG, 'svg');
    this.#drawing.setAttribute('role', 'img');
    this.#drawing.setAttribute('aria-label', 'Class diagram');
    this.#legend = document.createElement('ul');
    this.#legend.className = 'legend';
    this.#details = document.createElement('div');
    this.#details.className = 'graph-details';
    this.#search = document.createElement('input');
    this.#search.type = 'search';
    this.#search.className = 'class-search';
    this.#search.placeholder = SEARCH_PLACEHOLDER;
    this.#search.setAttribute('aria-label', SEARCH_PLACEHOLDER);
    this.#search.addEventListener('input', () => this.#find(this.#search.value));
    this.element.append(this.#drawing, this.#controls(document), this.#search, this.#legend, this.#details);
    this.#addNavigation();
  }

  /**
   * Draw a class diagram.
   * @param {Object} view A graph view of the classes.
   */
  show(view) {
    this.#view = view;
    this.#hidden.clear();
    this.#draw();
    this.#fit();
    this.#details.replaceChildren();
  }

  /**
   * Remove the drawing, the legend and the details.
   */
  clear() {
    this.#view = null;
    this.#drawing.replaceChildren();
    this.#legend.replaceChildren();
    this.#details.replaceChildren();
    this.#drawn = { boxes: new Map(), edges: [] };
  }

  /**
   * Zoom around the middle of the drawing.
   * @param {number} factor How much wider the shown region becomes: below one zooms in.
   */
  zoom(factor) {
    const [left, top, width, height] = this.#box;
    this.#box = [left + (width * (1 - factor)) / 2, top + (height * (1 - factor)) / 2, width * factor, height * factor];
    this.#drawing.setAttribute('viewBox', this.#box.join(' '));
  }

  // %% drawing

  /**
   * Draw the view's classes of the shown groups.
   */
  #draw() {
    const document = this.element.ownerDocument;
    const view = this.#view;
    const legend = view[GraphViewKey.LEGEND] ?? [];
    const groups = legend.map((entry) => entry[LegendEntryKey.GROUP]);
    const nodes = (view[GraphViewKey.NODES] ?? []).filter((node) => !this.#hidden.has(node[GraphNodeKey.GROUP]));
    const edges = view[GraphViewKey.EDGES] ?? [];
    const boxes = layClassesOut(nodes, edges);
    const edgeLayer = document.createElementNS(SVG, 'g');
    const boxLayer = document.createElementNS(SVG, 'g');
    this.#drawn = { boxes: new Map(), edges: [] };
    for (const edge of edges) {
      const source = boxes.get(edge[GraphEdgeKey.SOURCE]);
      const destination = boxes.get(edge[GraphEdgeKey.DESTINATION]);
      if (!source || !destination) continue;
      const line = this.#edge(document, edge, source, destination);
      edgeLayer.append(line);
      this.#drawn.edges.push({ line, source: edge[GraphEdgeKey.SOURCE], destination: edge[GraphEdgeKey.DESTINATION] });
    }
    for (const [identity, box] of boxes) {
      const mark = this.#classBox(document, box, groups.indexOf(box.node[GraphNodeKey.GROUP]));
      boxLayer.append(mark);
      this.#drawn.boxes.set(identity, mark);
    }
    this.#drawing.replaceChildren(this.#markers(document), edgeLayer, boxLayer);
    const placed = [...boxes.values()];
    const left = Math.min(0, ...placed.map((box) => box.x - box.width / 2)) - MARGIN;
    const top = Math.min(0, ...placed.map((box) => box.y - box.height / 2)) - MARGIN;
    const right = Math.max(0, ...placed.map((box) => box.x + box.width / 2)) + MARGIN;
    const bottom = Math.max(0, ...placed.map((box) => box.y + box.height / 2)) + MARGIN;
    this.#extent = [left, top, right - left, bottom - top];
    this.#showLegend(legend, document);
  }

  /**
   * @param {Document} document The page.
   * @returns {SVGDefsElement} The UML arrowheads the edges end in.
   */
  #markers(document) {
    const definitions = document.createElementNS(SVG, 'defs');
    const marker = (id, path, filled, width) => {
      const element = document.createElementNS(SVG, 'marker');
      element.setAttribute('id', id);
      element.setAttribute('viewBox', `0 0 ${width} 12`);
      element.setAttribute('refX', String(width));
      element.setAttribute('refY', '6');
      element.setAttribute('markerWidth', String(width));
      element.setAttribute('markerHeight', '12');
      element.setAttribute('markerUnits', 'userSpaceOnUse');
      element.setAttribute('orient', 'auto-start-reverse');
      const shape = document.createElementNS(SVG, 'path');
      shape.setAttribute('d', path);
      shape.setAttribute('class', `uml-marker ${filled ? 'filled' : 'hollow'}`);
      element.append(shape);
      return element;
    };
    definitions.append(
      marker(EDGE_MARKERS[GraphEdgeKind.GENERALIZATION].ID, 'M0,0 L14,6 L0,12 Z', false, 14),
      marker(EDGE_MARKERS[GraphEdgeKind.COMPOSITION].ID, 'M0,6 L9,0 L18,6 L9,12 Z', true, 18),
      marker(EDGE_MARKERS[GraphEdgeKind.ASSOCIATION].ID, 'M0,0 L12,6 L0,12', false, 12),
    );
    return definitions;
  }

  /**
   * @param {Document} document The page.
   * @param {Object} edge The edge.
   * @param {import('./class-diagram-layout.js').Box} source The box it starts at.
   * @param {import('./class-diagram-layout.js').Box} destination The box it ends at.
   * @returns {SVGGElement} The edge drawn between the boxes' borders, with its label.
   */
  #edge(document, edge, source, destination) {
    const kind = edge[GraphEdgeKey.KIND];
    const start = source.borderPoint(destination);
    const end = destination.borderPoint(source);
    const group = document.createElementNS(SVG, 'g');
    group.setAttribute('class', `uml-edge ${kind}`);
    const line = document.createElementNS(SVG, 'line');
    line.setAttribute('x1', start.x);
    line.setAttribute('y1', start.y);
    line.setAttribute('x2', end.x);
    line.setAttribute('y2', end.y);
    const marker = EDGE_MARKERS[kind];
    if (marker) line.setAttribute(marker.AT_START ? 'marker-start' : 'marker-end', `url(#${marker.ID})`);
    group.append(line);
    const text = edge[GraphEdgeKey.LABEL];
    if (text) {
      const label = document.createElementNS(SVG, 'text');
      label.setAttribute('class', 'uml-edge-label');
      label.setAttribute('x', String(start.x + (end.x - start.x) * 0.55));
      label.setAttribute('y', String(start.y + (end.y - start.y) * 0.55 - 4));
      label.textContent = text;
      group.append(label);
    }
    return group;
  }

  /**
   * @param {Document} document The page.
   * @param {import('./class-diagram-layout.js').Box} box The class's box.
   * @param {number} series The class's colour group's position in the legend.
   * @returns {SVGGElement} The class drawn as a UML box.
   */
  #classBox(document, box, series) {
    const node = box.node;
    const mark = document.createElementNS(SVG, 'g');
    const instances = node[GraphNodeKey.INSTANCES] ?? 0;
    mark.setAttribute('class', `uml-class series-${series % PALETTE_SIZE}${instances ? ' instantiated' : ''}`);
    mark.setAttribute('transform', `translate(${box.x - box.width / 2} ${box.y - box.height / 2})`);
    mark.setAttribute('tabindex', '0');
    const element = (name, attributes, text = null) => {
      const shape = document.createElementNS(SVG, name);
      for (const [key, value] of Object.entries(attributes)) shape.setAttribute(key, String(value));
      if (text !== null) shape.textContent = text;
      mark.append(shape);
      return shape;
    };
    element('rect', { class: 'uml-body', width: box.width, height: box.height, rx: 5 });
    element('rect', { class: 'uml-header', width: box.width, height: box.headerHeight, rx: 5 });
    let baseline = BoxSize.HEADER * 0.68;
    if (box.stereotype) {
      element('text', { class: 'uml-stereotype', x: box.width / 2, y: BoxSize.STEREOTYPE }, `«${box.stereotype}»`);
      baseline += BoxSize.STEREOTYPE - 2;
    }
    element('text', { class: 'uml-name', x: box.width / 2, y: baseline }, node[GraphNodeKey.LABEL]);
    const attributes = node[GraphNodeKey.ATTRIBUTES] ?? [];
    if (attributes.length) element('line', { class: 'uml-divider', x1: 0, y1: box.headerHeight, x2: box.width, y2: box.headerHeight });
    attributes.forEach((attribute, row) => {
      element('text', { class: 'uml-attribute', x: BoxSize.PADDING, y: box.headerHeight + BoxSize.ROW * (row + 1) }, attribute);
    });
    if (instances) {
      element('circle', { class: 'uml-count', cx: box.width, cy: 0, r: 9 });
      element('text', { class: 'uml-count-text', x: box.width, y: 3.5 }, instances);
    }
    element('title', {}, [node[GraphNodeKey.TITLE], node[GraphNodeKey.QUERY]].filter(Boolean).join('\n'));
    const choose = () => this.#choose(node);
    mark.addEventListener('click', (event) => {
      if (!event.defaultPrevented) choose();
    });
    mark.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') choose();
    });
    mark.addEventListener('pointerenter', () => this.#lightUp(node[GraphNodeKey.IDENTIFIER]));
    mark.addEventListener('pointerleave', () => this.#lightUp(this.#chosen));
    return mark;
  }

  // %% choosing

  /**
   * The chosen class's identity, or null.
   * @type {string|null}
   */
  #chosen = null;

  /**
   * Light the chosen class and its relatives up, describe it and ask for its instances.
   * @param {Object} node The chosen class's node.
   */
  #choose(node) {
    this.#chosen = node[GraphNodeKey.IDENTIFIER];
    this.#lightUp(this.#chosen);
    this.#showDetails(node);
    this.#onChoose(node);
  }

  /**
   * Light up a class, every class it specializes or that specializes it, and the classes
   * of its parts and qualities; dim the rest.
   * @param {string|null} identity The class, or null to light everything.
   */
  #lightUp(identity) {
    const { boxes, edges } = this.#drawn;
    this.#drawing.classList.toggle('focused', identity !== null);
    if (identity === null) return;
    const related = new Set([identity]);
    const follow = (start, forward) => {
      const pending = [start];
      while (pending.length) {
        const current = pending.pop();
        for (const edge of edges) {
          const isGeneralization = edge.line.classList.contains(GraphEdgeKind.GENERALIZATION);
          const [from, to] = forward ? [edge.source, edge.destination] : [edge.destination, edge.source];
          if (from !== current || related.has(to) || !isGeneralization) continue;
          related.add(to);
          pending.push(to);
        }
      }
    };
    follow(identity, true);
    follow(identity, false);
    const lineage = new Set(related);
    for (const edge of edges) {
      const isGeneralization = edge.line.classList.contains(GraphEdgeKind.GENERALIZATION);
      if (!isGeneralization && lineage.has(edge.source)) related.add(edge.destination);
    }
    for (const [key, mark] of boxes) {
      mark.classList.toggle('related', related.has(key));
      mark.classList.toggle('chosen', key === identity);
    }
    for (const edge of edges) edge.line.classList.toggle('related', related.has(edge.source) && related.has(edge.destination) && (lineage.has(edge.source) || lineage.has(edge.destination)));
  }

  /**
   * @param {Object} node The chosen class's node.
   */
  #showDetails(node) {
    const document = this.element.ownerDocument;
    const detail = this.#view?.[GraphViewKey.DETAILS]?.[node[GraphNodeKey.IDENTIFIER]];
    const heading = document.createElement('h2');
    heading.textContent = detail?.[GraphDetailKey.LABEL] ?? node[GraphNodeKey.LABEL];
    const lines = (detail?.[GraphDetailKey.LINES] ?? []).map((text) => {
      const line = document.createElement('p');
      line.textContent = text;
      return line;
    });
    this.#details.replaceChildren(heading, ...lines);
  }

  /**
   * Choose the first class whose name holds the searched text, and glide onto it.
   * @param {string} text The searched text.
   */
  #find(text) {
    const wanted = text.trim().toLowerCase();
    if (!wanted || !this.#view) {
      this.#chosen = null;
      this.#lightUp(null);
      return;
    }
    const node = (this.#view[GraphViewKey.NODES] ?? []).find((candidate) => !this.#hidden.has(candidate[GraphNodeKey.GROUP]) && candidate[GraphNodeKey.LABEL].toLowerCase().includes(wanted));
    if (!node) return;
    this.#chosen = node[GraphNodeKey.IDENTIFIER];
    this.#lightUp(this.#chosen);
    this.#showDetails(node);
    const mark = this.#drawn.boxes.get(this.#chosen);
    const bounds = mark.getBBox();
    const matrix = mark.transform.baseVal.consolidate()?.matrix;
    const centre = { x: (matrix?.e ?? 0) + bounds.width / 2, y: (matrix?.f ?? 0) + bounds.height / 2 };
    const [, , width, height] = this.#box;
    this.#box = [centre.x - width / 2, centre.y - height / 2, width, height];
    this.#drawing.setAttribute('viewBox', this.#box.join(' '));
  }

  // %% legend and navigation

  /**
   * @param {Array<Object>} legend The legend entries.
   * @param {Document} document The page.
   */
  #showLegend(legend, document) {
    this.#legend.replaceChildren(
      ...legend.map((entry, position) => {
        const group = entry[LegendEntryKey.GROUP];
        const item = document.createElement('li');
        item.className = `series-${position % PALETTE_SIZE}${this.#hidden.has(group) ? ' hidden-group' : ''}`;
        item.textContent = entry[LegendEntryKey.LABEL];
        item.title = 'Show or hide these classes';
        item.addEventListener('click', () => {
          if (this.#hidden.has(group)) this.#hidden.delete(group);
          else this.#hidden.add(group);
          this.#draw();
          this.#lightUp(this.#drawn.boxes.has(this.#chosen) ? this.#chosen : null);
        });
        return item;
      }),
    );
  }

  /**
   * @param {Document} document The page.
   * @returns {HTMLElement} The fullscreen, zoom and fit buttons.
   */
  #controls(document) {
    const controls = document.createElement('div');
    controls.className = 'graph-controls';
    const button = (control, action) => {
      const element = document.createElement('button');
      element.type = 'button';
      element.textContent = control.TEXT;
      element.title = control.LABEL;
      element.setAttribute('aria-label', control.LABEL);
      element.addEventListener('click', action);
      return element;
    };
    controls.append(
      button(CONTROLS.FULLSCREEN, () => this.element.classList.toggle('graph-fullscreen')),
      button(CONTROLS.ZOOM_IN, () => this.zoom(1 / Zoom.BUTTON)),
      button(CONTROLS.ZOOM_OUT, () => this.zoom(Zoom.BUTTON)),
      button(CONTROLS.FIT, () => this.#fit()),
    );
    return controls;
  }

  /**
   * Show the whole diagram.
   */
  #fit() {
    this.#box = [...this.#extent];
    this.#drawing.setAttribute('viewBox', this.#box.join(' '));
  }

  /**
   * Pan by dragging, zoom by the wheel, and let go of the chosen class by clicking the
   * background.
   */
  #addNavigation() {
    let dragging = null;
    this.#drawing.addEventListener('pointerdown', (event) => {
      dragging = { x: event.clientX, y: event.clientY, moved: 0 };
    });
    this.#drawing.addEventListener('pointermove', (event) => {
      if (!dragging) return;
      const scale = this.#box[2] / Math.max(this.#drawing.clientWidth, 1);
      dragging.moved += Math.abs(event.clientX - dragging.x) + Math.abs(event.clientY - dragging.y);
      this.#box[0] -= (event.clientX - dragging.x) * scale;
      this.#box[1] -= (event.clientY - dragging.y) * scale;
      dragging.x = event.clientX;
      dragging.y = event.clientY;
      this.#drawing.setAttribute('viewBox', this.#box.join(' '));
    });
    this.#drawing.addEventListener('pointerup', () => {
      this.#dragged = (dragging?.moved ?? 0) > CLICK_SLOP;
      dragging = null;
    });
    this.#drawing.addEventListener('click', (event) => {
      if (this.#dragged) {
        event.preventDefault();
        return;
      }
      if (event.target === this.#drawing) {
        this.#chosen = null;
        this.#lightUp(null);
      }
    }, true);
    this.#drawing.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.zoom(event.deltaY > 0 ? Zoom.WHEEL : 1 / Zoom.WHEEL);
    });
  }

  /**
   * Whether the last press of the pointer panned the drawing, so its click chooses
   * nothing.
   * @type {boolean}
   */
  #dragged = false;
}
