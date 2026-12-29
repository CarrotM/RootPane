import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Icon } from '../lib/icons';
import { api } from '../api';

const STEP_EXT = new Set(['step', 'stp']);

/**
 * 3D preview for STL / 3MF / STEP.
 * STEP goes through occt-import-js (OpenCascade WASM), STL/3MF through three.js loaders.
 */
export function ModelView({ url, uri, ext, name, onError }: { url: string; uri?: string; ext: string; name: string; onError?: (m: string) => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [info, setInfo] = useState('');
  const [msg, setMsg] = useState('');
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);

  useEffect(() => {
    let disposed = false;
    let anim = 0;
    const host = hostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0d12);
    const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 10000);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    host.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;

    scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const key = new THREE.DirectionalLight(0xffffff, 1.1);
    key.position.set(1, 1.4, 1);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x88aaff, 0.5);
    fill.position.set(-1, -0.6, -1);
    scene.add(fill);
    const grid = new THREE.GridHelper(200, 40, 0x24304a, 0x1a2233);
    grid.position.y = -0.001;
    scene.add(grid);

    const resize = () => {
      const w = host.clientWidth || 640;
      const h = host.clientHeight || 420;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    const fit = (obj: THREE.Object3D) => {
      const box = new THREE.Box3().setFromObject(obj);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      obj.position.sub(center);
      const maxDim = Math.max(size.x, size.y, size.z) || 1;
      const dist = maxDim * 1.9;
      camera.position.set(dist * 0.8, dist * 0.65, dist * 0.9);
      camera.near = maxDim / 1000;
      camera.far = maxDim * 100;
      camera.updateProjectionMatrix();
      controls.target.set(0, 0, 0);
      controls.update();
      const gridSize = maxDim * 2.4;
      grid.scale.setScalar(gridSize / 200);
      setInfo(`${size.x.toFixed(1)} × ${size.y.toFixed(1)} × ${size.z.toFixed(1)} мм`);
    };

    const material = new THREE.MeshStandardMaterial({ color: 0x9fb6d4, metalness: 0.15, roughness: 0.55, flatShading: false });

    const loadStep = async (buf: ArrayBuffer) => {
      const mod: any = await import('occt-import-js');
      let wasmBinary: ArrayBuffer | undefined;
      try {
        if (location.protocol === 'https:') {
          const r = await fetch('occt-import-js.wasm');
          if (r.ok) wasmBinary = await r.arrayBuffer();
        }
      } catch (_) {}
      if (!wasmBinary) {
        try {
          const b64 = await api.app.occtWasm();
          if (b64) {
            const bin = atob(b64);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            wasmBinary = bytes.buffer;
          }
        } catch (_) {
          wasmBinary = undefined;
        }
      }
      const occt = await mod.default(wasmBinary ? { wasmBinary } : {});
      const res = occt.ReadStepFile(new Uint8Array(buf), null);
      if (!res || !res.success || !res.meshes?.length) throw new Error('STEP: не удалось разобрать геометрию');
      const group = new THREE.Group();
      for (const m of res.meshes) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(m.attributes.position.array, 3));
        if (m.attributes.normal) g.setAttribute('normal', new THREE.Float32BufferAttribute(m.attributes.normal.array, 3));
        else g.computeVertexNormals();
        if (m.index) g.setIndex(new THREE.Uint32BufferAttribute(m.index.array, 1));
        group.add(new THREE.Mesh(g, material));
      }
      return group;
    };

    (async () => {
      try {
        let buf: ArrayBuffer;
        if (uri) {
          const b64 = (await api.fs.readBinary(uri)).base64;
          const bin = atob(b64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          buf = bytes.buffer;
        } else {
          const res = await fetch(url);
          buf = await res.arrayBuffer();
        }
        if (disposed) return;
        let obj: THREE.Object3D;
        if (STEP_EXT.has(ext)) {
          obj = await loadStep(buf);
        } else if (ext === '3mf') {
          const { ThreeMFLoader } = await import('three/examples/jsm/loaders/3MFLoader.js');
          obj = new ThreeMFLoader().parse(buf);
        } else {
          const geo = new STLLoader().parse(buf);
          geo.computeVertexNormals();
          obj = new THREE.Mesh(geo, material);
        }
        if (disposed) return;
        scene.add(obj);
        fit(obj);
        setState('ready');
      } catch (e: any) {
        if (disposed) return;
        setState('error');
        setMsg(e?.message || String(e));
        onError?.(e?.message || String(e));
      }
    })();

    const loop = () => {
      anim = requestAnimationFrame(loop);
      controls.update();
      renderer.render(scene, camera);
    };
    loop();

    return () => {
      disposed = true;
      cancelAnimationFrame(anim);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      try { host.removeChild(renderer.domElement); } catch (_) {}
      rendererRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, ext]);

  return (
    <div className="model-view">
      <div className="model-canvas" ref={hostRef} />
      <div className="model-hud">
        {state === 'loading' && (<><div className="spinner" /><span>Загрузка геометрии…</span></>)}
        {state === 'ready' && (<><Icon name="cube" size={13} /><span>{info}</span><span className="muted">ЛКМ — вращать · колесо — масштаб · ПКМ — сдвиг</span></>)}
        {state === 'error' && (<><Icon name="warning" size={13} /><span>{msg || 'Не удалось показать модель'}</span></>)}
      </div>
    </div>
  );
}
