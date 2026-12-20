import * as THREE from 'three';
import type { RingDefinition } from './types';

export const IRON = '#525057';
export const AMBER = '#d97706';
export const WHITE_GOLD = '#fef3c7';

export const BRONZE = new THREE.Color('#695034');
export const TRIM = new THREE.Color('#b38b54');

type Resource = { dispose(): void };

export function bronzeMaterial(color: THREE.Color, roughnessMap?: THREE.Texture): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    metalness: 0.52,
    roughness: 0.52,
    roughnessMap: roughnessMap ?? null,
  });
}

/** Small deterministic scalar texture: directional wear on the forged metal. */
export function brushedTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  let seed = 8371;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const value = Math.round(180 + Math.sin(y * 2.2) * 28 + (seed % 33));
      const index = (y * size + x) * 4;
      data.set([value, value, value, 255], index);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 3);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function torus(radius: number, thickness: number, segments = 96): THREE.TorusGeometry {
  return new THREE.TorusGeometry(radius, thickness, 6, segments).rotateX(-Math.PI / 2);
}

/** Original engraved wheel; all detail is geometry, not a background image. */
export function forgeWheel(
  parent: THREE.Group,
  rings: RingDefinition[],
  outer: number,
  roughnessMap: THREE.Texture,
  resources: Resource[],
): void {
  const metal = bronzeMaterial(BRONZE, roughnessMap);
  const bright = bronzeMaterial(TRIM, roughnessMap);
  const recess = bronzeMaterial(new THREE.Color('#241c16'), roughnessMap);
  resources.push(metal, bright, recess);

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = y;
    parent.add(mesh);
    resources.push(geo);
  };

  // Dark infill keeps the wheel visible on transparent hosts.
  const floor = new THREE.MeshBasicMaterial({
    color: '#100e0e', transparent: true, opacity: 0.30, depthWrite: false, side: THREE.DoubleSide,
  });
  resources.push(floor);
  add(new THREE.CircleGeometry(outer, 128).rotateX(-Math.PI / 2), floor, -0.54);

  const engraving: number[] = [];
  const line = (a: number, r1: number, b: number, r2: number, y = -0.29) => {
    engraving.push(Math.cos(a) * r1, y, Math.sin(a) * r1, Math.cos(b) * r2, y, Math.sin(b) * r2);
  };

  const tracks = [...rings.filter(ring => ring.radius >= .5), { id: 'outer-rim', label: '', radius: outer }];
  for (const ring of tracks) {
    const radius = ring.radius;
    const rim = Math.abs(radius - outer) < 0.01;
    const trackMetal = ring.color ? bronzeMaterial(BRONZE.clone().lerp(new THREE.Color(ring.color), .10), roughnessMap) : metal;
    if (trackMetal !== metal) resources.push(trackMetal);
    const width = rim ? 0.44 : 0.16;
    add(new THREE.RingGeometry(radius - width, radius + width, 128).rotateX(-Math.PI / 2), recess, -0.36);
    add(torus(radius - width, rim ? 0.055 : 0.028), trackMetal, -0.31);
    add(torus(radius + width, rim ? 0.070 : 0.035), rim ? bright : trackMetal, -0.31);
    const marks = Math.max(16, Math.round(radius * 5 / 4) * 4);
    for (let i = 0; i < marks; i++) {
      const a = i / marks * Math.PI * 2;
      line(a, radius - width * 0.7, a, radius + width * (i % 4 === 0 ? 0.8 : 0.2));
      if (rim && i % 4 === 0) {
        const da = 0.024;
        line(a - da, radius, a, radius + width * .78);
        line(a, radius + width * .78, a + da, radius);
      }
    }
  }

  // Central compass rose, forged disk, inset metal and twelve raised ridges.
  add(new THREE.CylinderGeometry(1.68, 1.85, .28, 64), recess, -.31);
  add(torus(1.69, .105, 64), metal, -.13);
  add(torus(1.49, .034, 64), bright, -.11);
  add(torus(1.14, .052, 64), metal, -.10);
  const rose: number[] = [];
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const tip = i % 2 === 0 ? 2.06 : 1.55;
    const p = (angle: number, r: number, y: number) => [Math.cos(angle) * r, y, Math.sin(angle) * r];
    const left = p(a - .20, .99, -.07);
    const center = p(a, .64, -.035);
    const point = p(a, tip, -.055);
    const right = p(a + .20, .99, -.07);
    rose.push(...center, ...point, ...left, ...center, ...right, ...point);
    line(a, .79, a, tip, .0);
  }
  const roseGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(rose, 3));
  roseGeo.computeVertexNormals();
  const roseMat = bright.clone();
  roseMat.side = THREE.DoubleSide;
  resources.push(roseMat);
  add(roseGeo, roseMat, 0);

  const etchedGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(engraving, 3));
  const etchedMat = new THREE.LineBasicMaterial({ color: '#866b46', transparent: true, opacity: .58, depthWrite: false });
  parent.add(new THREE.LineSegments(etchedGeo, etchedMat));
  resources.push(etchedGeo, etchedMat);
}

/** Shared socket shapes. Larger medallions reuse these and add their own filigree. */
export function forgeSocketGeometries() {
  const socket = new THREE.LatheGeometry([
    new THREE.Vector2(0, -.14), new THREE.Vector2(.79, -.14),
    new THREE.Vector2(.87, -.025), new THREE.Vector2(.82, .09),
    new THREE.Vector2(.65, .17), new THREE.Vector2(.49, .14),
    new THREE.Vector2(.46, -.01), new THREE.Vector2(0, -.01),
  ], 40);
  const jewel = new THREE.LatheGeometry([
    new THREE.Vector2(0, .04), new THREE.Vector2(.39, .04),
    new THREE.Vector2(.53, .20), new THREE.Vector2(.34, .42),
    new THREE.Vector2(0, .44),
  ], 10);
  const bezel = torus(.68, .052, 40);
  const outerRing = torus(.99, .055, 48);
  const innerRing = torus(.87, .026, 40);
  // Small geometric bevels distinguish categories without changing the silhouette.
  const coreTrim = torus(.78, .035, 6);
  const personalTrim = torus(.78, .035, 40);
  const hackathonTrim = torus(.78, .035, 8);

  // Eight raised bronze clasps with a bevel-like ridge.
  const clasps: number[] = [];
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const p = (angle: number, radius: number, y: number) => [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
    const tip = p(a, 1.23, .045), left = p(a - .11, .91, .06);
    const right = p(a + .11, .91, .06), ridge = p(a, .96, .22);
    clasps.push(...tip, ...left, ...ridge, ...tip, ...ridge, ...right);
  }
  const claspGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(clasps, 3));
  claspGeo.computeVertexNormals();
  return { socket, jewel, bezel, outerRing, innerRing, claspGeo, coreTrim, personalTrim, hackathonTrim };
}
