/**
 * Lighting up the links and free objects an answer or a chosen node names: their meshes
 * glow, and one box surrounds the highlighted links of each model and each highlighted
 * free object.
 */

import * as THREE from 'three';

import { ownBounds } from './scene-picking.js';

/**
 * The colour of the glow and of the boxes around highlighted links and objects: a light
 * neon blue, apart from the teal box of the part clicked in the 3D view.
 */
export const HIGHLIGHT_COLOR = 0x00c8ff;

/**
 * How strongly a highlighted mesh glows in the highlight colour.
 */
export const GLOW_INTENSITY = 0.45;

/**
 * How strongly a part cut open glows, brighter than a whole part so a thin layer such as
 * a peel stands out against what it encloses.
 */
export const CUT_GLOW_INTENSITY = 0.95;

/**
 * How an object enclosing a highlighted part is seen through: its opacity, and how many
 * times the part's size it may be at most, so walls and floors stay as they are.
 */
export const SeeThrough = Object.freeze({ OPACITY: 0.13, LARGEST_ENCLOSURE: 60 });

// %% matching

/**
 * @param {THREE.Object3D} content The shown scene's models and objects.
 * @param {Array<string>} keys Link names and free-object keys.
 * @returns {Array<THREE.Object3D>} The links and object holders those keys name.
 */
export function highlightedParts(content, keys) {
  const wanted = new Set(keys);
  const parts = [];
  content.traverse((object) => {
    const key = object.userData?.objectKey ?? (object.isURDFLink ? object.urdfName : undefined);
    if (key !== undefined && wanted.has(key)) parts.push(object);
  });
  return parts;
}

/**
 * @param {Array<THREE.Object3D>} parts Highlighted links and object holders.
 * @returns {Array<Array<THREE.Object3D>>} The parts sharing a box: the links of each
 *   model together, each free object alone.
 */
export function boxedGroups(parts) {
  const groups = new Map();
  for (const part of parts) {
    let owner = part;
    while (part.isURDFLink && owner.parent && !owner.isURDFRobot) owner = owner.parent;
    const holder = owner.isURDFRobot ? owner : part;
    if (!groups.has(holder)) groups.set(holder, []);
    groups.get(holder).push(part);
  }
  return [...groups.values()];
}

/**
 * @param {THREE.Object3D} owner A link or a free object.
 * @returns {Array<THREE.Mesh>} Its own meshes; the links below a link are left out.
 */
export function ownMeshes(owner) {
  const meshes = [];
  const visit = (object) => {
    if (object !== owner && (object.isURDFLink || object.isURDFJoint)) return;
    if (object.isMesh) meshes.push(object);
    object.children.forEach(visit);
  };
  visit(owner);
  return meshes;
}

/**
 * @param {THREE.Material} material A mesh's material.
 * @param {number} [intensity=GLOW_INTENSITY] How strongly the copy glows.
 * @returns {THREE.Material} A copy glowing in the highlight colour.
 */
export function glowing(material, intensity = GLOW_INTENSITY) {
  const copy = material.clone();
  if (copy.emissive) {
    copy.emissive.setHex(HIGHLIGHT_COLOR);
    copy.emissiveIntensity = intensity;
  } else if (copy.color) {
    copy.color.lerp(new THREE.Color(HIGHLIGHT_COLOR), intensity);
  }
  return copy;
}

/**
 * @param {THREE.Material} material A mesh's material.
 * @returns {THREE.Material} A faint, see-through copy that hides nothing behind it.
 */
export function ghostly(material) {
  const copy = material.clone();
  copy.transparent = true;
  copy.opacity = SeeThrough.OPACITY;
  copy.depthWrite = false;
  return copy;
}

/**
 * @param {THREE.Object3D} content The shown scene's models and objects.
 * @param {Array<THREE.Object3D>} parts The highlighted links and object holders.
 * @returns {Array<THREE.Object3D>} The other links and objects whose box encloses a
 *   highlighted part's and is at most :data:`SeeThrough.LARGEST_ENCLOSURE` times its
 *   size, such as the peel and flesh around a seed.
 */
export function enclosingParts(content, parts) {
  const lit = new Set(parts);
  const inner = parts.map(ownBounds).filter((box) => !box.isEmpty()).map((box) => ({ box, size: box.getSize(new THREE.Vector3()).length() }));
  const enclosing = [];
  content.traverse((object) => {
    const isPart = object.userData?.objectKey !== undefined || object.isURDFLink;
    if (!isPart || lit.has(object)) return;
    const box = ownBounds(object);
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3()).length();
    if (inner.some((part) => box.containsBox(part.box) && size <= part.size * SeeThrough.LARGEST_ENCLOSURE)) enclosing.push(object);
  });
  return enclosing;
}

/**
 * @param {THREE.Object3D} content The shown scene's models and objects.
 * @returns {Array<THREE.Object3D>} Every link and free-object holder.
 */
function sceneParts(content) {
  const found = [];
  content.traverse((object) => {
    if (object.userData?.objectKey !== undefined || object.isURDFLink) found.push(object);
  });
  return found;
}

/**
 * @param {THREE.Object3D} content The shown scene's models and objects.
 * @param {THREE.Object3D} part A highlighted link or object holder.
 * @param {Set<THREE.Object3D>} lit Every highlighted part.
 * @returns {Array<THREE.Object3D>} The other parts inside the box of the part's own
 *   meshes that do not hang below it, such as the flesh and seeds inside a peel.
 */
export function enclosedParts(content, part, lit) {
  const outer = ownBounds(part);
  if (outer.isEmpty()) return [];
  return sceneParts(content).filter((other) => {
    if (other === part || lit.has(other)) return false;
    let ancestor = other.parent;
    while (ancestor && ancestor !== part) ancestor = ancestor.parent;
    if (ancestor === part) return false;
    const inner = ownBounds(other);
    return !inner.isEmpty() && outer.containsBox(inner);
  });
}

/**
 * @param {THREE.Object3D} part A highlighted part enclosing others.
 * @returns {THREE.Plane} The horizontal plane through the middle of the part that cuts
 *   its upper half away, so what it encloses shows from above.
 */
export function cuttingPlane(part) {
  const centre = ownBounds(part).getCenter(new THREE.Vector3());
  return new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, -1), centre);
}

/**
 * @param {THREE.Plane} plane The plane cutting a part open.
 * @returns {function(THREE.Material): THREE.Material} Makes a copy cut by the plane,
 *   showing both faces of its surfaces where the cut opens them.
 */
export function cutOpen(plane) {
  return (material) => {
    const copy = material.clone();
    copy.clippingPlanes = [plane];
    copy.side = THREE.DoubleSide;
    return copy;
  };
}

// %% highlights

export class SceneHighlights {
  /**
   * The view the boxes are drawn in.
   * @type {import('./scene-view.js').SceneView}
   */
  #view;

  /**
   * The boxes, each with the parts it surrounds.
   * @type {Array<{parts: Array<THREE.Object3D>, box: THREE.Box3Helper}>}
   */
  #boxes = [];

  /**
   * The glowing and see-through meshes with the materials they had before.
   * @type {Array<{mesh: THREE.Mesh, material: THREE.Material|Array<THREE.Material>}>}
   */
  #glows = [];

  /**
   * @param {import('./scene-view.js').SceneView} view The view the boxes are drawn in.
   */
  constructor(view) {
    this.#view = view;
  }

  /**
   * Highlight what the keys name, replacing earlier highlights: a part enclosing others,
   * such as a peel, is cut open with what it encloses, and what encloses a part turns
   * see-through.
   * @param {Array<string>} keys Link names and free-object keys; empty clears.
   * @returns {number} How many parts are highlighted.
   */
  show(keys) {
    this.clear();
    const content = this.#view.content;
    const parts = highlightedParts(content, keys);
    const lit = new Set(parts);
    for (const part of parts) {
      const inside = enclosedParts(content, part, lit);
      if (!inside.length) continue;
      const cut = cutOpen(cuttingPlane(part));
      this.#restyle(ownMeshes(part), (material) => cut(glowing(material, CUT_GLOW_INTENSITY)));
      this.#restyle(inside.flatMap(ownMeshes), cut);
    }
    this.#restyle(parts.flatMap(ownMeshes), (material) => glowing(material));
    this.#restyle(enclosingParts(content, parts).flatMap(ownMeshes), ghostly);
    for (const group of boxedGroups(parts)) {
      const box = new THREE.Box3Helper(this.#bounds(group), HIGHLIGHT_COLOR);
      this.#view.scene.add(box);
      this.#boxes.push({ parts: group, box });
    }
    this.#view.requestRender();
    return parts.length;
  }

  /**
   * Give meshes restyled copies of their materials, keeping the materials they had.
   * @param {Array<THREE.Mesh>} meshes The meshes.
   * @param {function(THREE.Material): THREE.Material} restyled Makes a restyled copy.
   */
  #restyle(meshes, restyled) {
    const done = new Set(this.#glows.map(({ mesh }) => mesh));
    for (const mesh of meshes) {
      if (!mesh.material || done.has(mesh)) continue;
      done.add(mesh);
      this.#glows.push({ mesh, material: mesh.material });
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(restyled) : restyled(mesh.material);
    }
  }

  /**
   * Keep each box around its parts as the parts move.
   */
  update() {
    for (const { parts, box } of this.#boxes) box.box.copy(this.#bounds(parts));
  }

  /**
   * Remove every highlight, giving each mesh back the material it had.
   */
  clear() {
    for (const { box } of this.#boxes) {
      box.removeFromParent();
      box.dispose();
    }
    for (const { mesh, material } of this.#glows) {
      for (const copy of [mesh.material].flat()) copy.dispose();
      mesh.material = material;
    }
    this.#boxes = [];
    this.#glows = [];
    this.#view.requestRender();
  }

  /**
   * @param {Array<THREE.Object3D>} parts Links and object holders.
   * @returns {THREE.Box3} The box around their own meshes.
   */
  #bounds(parts) {
    return parts.reduce((box, part) => box.union(ownBounds(part)), new THREE.Box3());
  }
}
