// Mon cycliste, dessiné une seule fois en 3D sur fond transparent et posé sur la photo du lieu.
// La caméra est celle des décors de public/lieux : la changer oblige à les refaire.
import * as THREE from 'three';
import type { Kit } from './avatar';
import { createRider } from './rider3d';

export function drawHero(kit: Kit, size = 1000): string {
  const canvas = document.createElement('canvas');
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  try {
    r.setSize(size, size, false);
    r.setClearColor(0x000000, 0);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(42, 1, 0.1, 50);
    cam.position.set(1.5, 1.1, 3.5);
    cam.lookAt(0, 0.82, 0);
    scene.add(new THREE.HemisphereLight('#e6f2ff', '#8d8877', 1.7));
    const sun = new THREE.DirectionalLight('#fff1d6', 3);
    sun.position.set(3, 8, 3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.ShadowMaterial({ opacity: 0.45 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    const me = createRider(kit, { frame: kit.frame, fine: true });
    for (let i = 0; i < 60; i++) me.update(0.05, 88, 8, 0); // laisse le cycliste prendre sa position
    scene.add(sun, ground, me.group);
    r.render(scene, cam);
    const url = canvas.toDataURL('image/webp', 0.9);
    me.dispose();
    return url;
  } finally { r.dispose(); r.forceContextLoss(); }
}
