import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  Eye,
  Layers,
  RotateCcw,
} from 'lucide-react';
import { localizeText, type Language } from '../core/i18n';
import type { ProjectGraph } from '../core/types';
import { graphicStrokes } from '../core/boardGraphics';
import { nmToMm, getActiveCopperLayers } from '../core/library';
import {
  buildPcb3DAssemblySpec,
  exportPcbToGlb,
  exportPcbToObj,
  exportPcbToStl,
  exportPcbToWrl,
  MASK_3D_PALETTES,
  type Pcb3DMaskFinish,
  type Pcb3DPrimitive,
  type Pcb3DSurfaceFinish,
} from '../core/export3d';

interface Pcb3DViewerProps {
  lang: Language;
  project: ProjectGraph;
  selectedUuid: string | null;
  onSelect: (uuid: string | null) => void;
  onDownloadText?: (filename: string, content: string) => void;
  onDownloadBytes?: (filename: string, bytes: Uint8Array, mimeType?: string) => void;
  onNotify?: (msg: string) => void;
}

type CameraPreset = 'iso' | 'top' | 'bottom' | 'side';

interface HoveredInfo {
  uuid: string;
  refdes: string;
  value: string;
  footprintId: string;
}

// Reusable math scratch objects (zero per-frame allocations)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();

function detectSoftwareWebGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function downloadTextSafe(
  filename: string,
  content: string,
  cb?: (name: string, text: string) => void
): void {
  if (cb) {
    cb(filename, content);
    return;
  }
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function downloadBytesSafe(
  filename: string,
  bytes: Uint8Array,
  mimeType: string,
  cb?: (name: string, data: Uint8Array, mime?: string) => void
): void {
  if (cb) {
    cb(filename, bytes, mimeType);
    return;
  }
  const ab = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(ab).set(bytes);
  const blob = new Blob([ab], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 126);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSilkscreenTexture(
  project: ProjectGraph,
  boardW: number,
  boardH: number,
  silkHex: string,
  maxAniso: number
): THREE.CanvasTexture {
  const pxPerMm = Math.min(24, Math.max(10, Math.floor(1024 / Math.max(boardW, boardH))));
  const w = Math.max(256, Math.round(boardW * pxPerMm));
  const h = Math.max(256, Math.round(boardH * pxPerMm));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = silkHex;
    ctx.fillStyle = silkHex;

    // Board outline margin inside top silkscreen
    const m = 0.6 * pxPerMm;
    ctx.lineWidth = Math.max(1.5, 0.14 * pxPerMm);
    ctx.globalAlpha = 0.85;
    ctx.strokeRect(m, m, Math.max(4, w - 2 * m), Math.max(4, h - 2 * m));

    // Title block along bottom-left corner
    const titlePx = Math.max(11, Math.min(20, Math.round(1.15 * pxPerMm)));
    ctx.font = `600 ${titlePx}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.globalAlpha = 0.78;
    ctx.fillText(`HendeseLab EDA · ${project.name} r${project.revision}`, 1.8 * pxPerMm, h - 1.4 * pxPerMm);

    // Component RefDes & courtyard outlines on F.Cu
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    const refPx = Math.max(10, Math.min(18, Math.round(1.05 * pxPerMm)));
    ctx.font = `700 ${refPx}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    for (const fp of project.pcb.footprints) {
      if (fp.layer === 'B.Cu') continue;
      const fx = nmToMm(fp.xNm) * pxPerMm;
      const fy = nmToMm(fp.yNm) * pxPerMm;
      ctx.save();
      ctx.translate(fx, fy);
      // Pin-1 silkscreen dot offset
      ctx.globalAlpha = 0.92;
      ctx.beginPath();
      ctx.arc(-1.4 * pxPerMm, -1.4 * pxPerMm, Math.max(2, 0.24 * pxPerMm), 0, Math.PI * 2);
      ctx.fill();

      // Label placed just north of component center
      ctx.fillText(fp.refdes, 0, -2.35 * pxPerMm);
      ctx.restore();
    }

    // Custom silkscreen graphics
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = ctx.strokeStyle;
    for (const gfx of project.pcb.graphics ?? []) {
      if (gfx.layer !== 'F.SilkS') continue;
      for (const st of graphicStrokes(gfx)) {
        ctx.beginPath();
        st.points.forEach((p, i) =>
          i === 0 ? ctx.moveTo(p.x * pxPerMm, p.y * pxPerMm) : ctx.lineTo(p.x * pxPerMm, p.y * pxPerMm)
        );
        ctx.lineWidth = st.widthMm * pxPerMm;
        if (st.filled) ctx.fill();
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

function createChipLabelTexture(
  refdes: string,
  value: string,
  maxAniso: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 128);
    ctx.fillStyle = '#CBD5E1';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 40px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(refdes.slice(0, 8), 128, 44);
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 28px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(value.slice(0, 12), 128, 88);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

function disposeObjectTree(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    const matOrArr = mesh.material;
    const matList = Array.isArray(matOrArr) ? matOrArr : matOrArr ? [matOrArr] : [];
    for (const m of matList) {
      materials.add(m);
      const std = m as THREE.MeshStandardMaterial;
      if (std.map) textures.add(std.map);
      if (std.roughnessMap) textures.add(std.roughnessMap);
      if (std.metalnessMap) textures.add(std.metalnessMap);
      if (std.normalMap) textures.add(std.normalMap);
    }
  });

  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
  textures.forEach((t) => t.dispose());
}

export const Pcb3DViewer: React.FC<Pcb3DViewerProps> = ({
  lang,
  project,
  selectedUuid,
  onSelect,
  onDownloadText,
  onDownloadBytes,
  onNotify,
}) => {
  const L = (tr: string, en: string) => localizeText(lang, tr, en);

  const [maskFinish, setMaskFinish] = useState<Pcb3DMaskFinish>('green');
  const [surfaceFinish, setSurfaceFinish] = useState<Pcb3DSurfaceFinish>('enig');
  const [explodePct, setExplodePct] = useState<number>(0);
  const [showComponents, setShowComponents] = useState<boolean>(true);
  const [showCopper, setShowCopper] = useState<boolean>(true);
  const [showSilkscreen, setShowSilkscreen] = useState<boolean>(true);
  const [dockOpen, setDockOpen] = useState<boolean>(true);
  const [activePreset, setActivePreset] = useState<CameraPreset>('iso');
  const [hoveredPart, setHoveredPart] = useState<HoveredInfo | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const mountRef = useRef<HTMLDivElement | null>(null);

  // Mutable refs accessed inside the stable WebGL runtime without tearing down the canvas
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const selectedUuidRef = useRef(selectedUuid);
  selectedUuidRef.current = selectedUuid;
  const explodeTargetRef = useRef(explodePct / 100);
  explodeTargetRef.current = explodePct / 100;

  const sceneRuntimeRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    pcbRoot: THREE.Group;
    layerGroups: {
      topComps: THREE.Group;
      topSilk: THREE.Group;
      topCopper: THREE.Group;
      substrate: THREE.Group;
      botCopper: THREE.Group;
      botComps: THREE.Group;
    };
    selectionRings: Map<string, THREE.Mesh>;
    shadowPlane: THREE.Mesh;
    gridHelper: THREE.GridHelper;
    keyLight: THREE.DirectionalLight;
    requestRender: () => void;
    applyCameraPreset: (preset: CameraPreset, immediate?: boolean) => void;
    isSoftwareGl: boolean;
  } | null>(null);

  const boardW = useMemo(() => Math.max(5, nmToMm(project.pcb.widthNm)), [project.pcb.widthNm]);
  const boardH = useMemo(() => Math.max(5, nmToMm(project.pcb.heightNm)), [project.pcb.heightNm]);
  const boardT = useMemo(
    () => Math.max(0.6, project.pcb.stackup.thicknessMm || 1.6),
    [project.pcb.stackup.thicknessMm]
  );

  // 1. Initialize WebGLRenderer, Scene, Lights, RoomEnvironment, OrbitControls ONCE
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGl();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch (err) {
      setWebglError(
        err instanceof Error
          ? err.message
          : 'WebGL 3D context initialization failed.'
      );
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#09101C');
    scene.fog = new THREE.FogExp2('#09101C', 0.0022);

    // Procedural Studio Reflection Environment
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(240, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.25, 1800);
    renderer.setSize(width, height, false);

    // Balanced 3-Point Warm/Cool Studio Rig
    const hemiLight = new THREE.HemisphereLight('#93C5FD', '#101827', 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFF3E0', 1.85);
    keyLight.position.set(60, 105, 55);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#60A5FA', 0.68);
    rimLight.position.set(-70, 52, -65);
    scene.add(rimLight);

    // Contact Grounding Shadow + Studio Grid
    const shadowTex = createContactShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.52,
    });
    const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -5.2;
    scene.add(shadowPlane);

    const gridHelper = new THREE.GridHelper(260, 26, 0x1e334f, 0x132136);
    gridHelper.position.y = -5.26;
    const gridMats = Array.isArray(gridHelper.material)
      ? gridHelper.material
      : [gridHelper.material];
    gridMats.forEach((gm) => {
      gm.transparent = true;
      gm.opacity = 0.45;
    });
    scene.add(gridHelper);

    // Root & Exploded-Stackup Layer Groups
    const pcbRoot = new THREE.Group();
    scene.add(pcbRoot);
    const layerGroups = {
      topComps: new THREE.Group(),
      topSilk: new THREE.Group(),
      topCopper: new THREE.Group(),
      substrate: new THREE.Group(),
      botCopper: new THREE.Group(),
      botComps: new THREE.Group(),
    };
    pcbRoot.add(
      layerGroups.substrate,
      layerGroups.topCopper,
      layerGroups.botCopper,
      layerGroups.topSilk,
      layerGroups.topComps,
      layerGroups.botComps
    );

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 12;
    controls.maxDistance = 420;
    controls.maxPolarAngle = Math.PI * 0.96;

    // On-Demand Render Loop + Software WebGL Fence Pacing + Smooth Damping
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let lastTimestamp = performance.now();
    let currentExplode = explodeTargetRef.current;

    const cameraAnim = {
      active: false,
      targetPos: new THREE.Vector3(60, 62, 74),
      targetLook: new THREE.Vector3(0, 0, 0),
    };

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        if (disposed) return;
        renderDirty = false;
        const dt = Math.min(0.08, Math.max(0.001, (now - lastTimestamp) / 1000));
        lastTimestamp = now;

        // Smooth Exploded Stackup Separation
        const explodeTarget = explodeTargetRef.current;
        let animating = false;
        if (Math.abs(currentExplode - explodeTarget) > 0.002) {
          currentExplode = isSoftwareGl
            ? explodeTarget
            : THREE.MathUtils.damp(currentExplode, explodeTarget, 10, dt);
          if (!isSoftwareGl && Math.abs(currentExplode - explodeTarget) > 0.002) {
            animating = true;
          } else {
            currentExplode = explodeTarget;
          }
        }
        layerGroups.topComps.position.y = currentExplode * 16;
        layerGroups.topSilk.position.y = currentExplode * 8;
        layerGroups.topCopper.position.y = currentExplode * 4;
        layerGroups.botCopper.position.y = -currentExplode * 4;
        layerGroups.botComps.position.y = -currentExplode * 14;

        // Smooth Camera Preset Transition (cancelled on manual control start)
        if (cameraAnim.active) {
          if (isSoftwareGl) {
            camera.position.copy(cameraAnim.targetPos);
            controls.target.copy(cameraAnim.targetLook);
            cameraAnim.active = false;
          } else {
            camera.position.x = THREE.MathUtils.damp(camera.position.x, cameraAnim.targetPos.x, 8, dt);
            camera.position.y = THREE.MathUtils.damp(camera.position.y, cameraAnim.targetPos.y, 8, dt);
            camera.position.z = THREE.MathUtils.damp(camera.position.z, cameraAnim.targetPos.z, 8, dt);
            controls.target.x = THREE.MathUtils.damp(controls.target.x, cameraAnim.targetLook.x, 8, dt);
            controls.target.y = THREE.MathUtils.damp(controls.target.y, cameraAnim.targetLook.y, 8, dt);
            controls.target.z = THREE.MathUtils.damp(controls.target.z, cameraAnim.targetLook.z, 8, dt);
            if (
              camera.position.distanceTo(cameraAnim.targetPos) < 0.08 &&
              controls.target.distanceTo(cameraAnim.targetLook) < 0.05
            ) {
              camera.position.copy(cameraAnim.targetPos);
              controls.target.copy(cameraAnim.targetLook);
              cameraAnim.active = false;
            } else {
              animating = true;
            }
          }
        }

        const controlsMoving = controls.update();
        // Copper and mask are only hundredths of a millimetre apart: keep the depth range tight
        const near = Math.min(8, Math.max(0.25, camera.position.distanceTo(controls.target) * 0.03));
        if (Math.abs(near - camera.near) > camera.near * 0.1) {
          camera.near = near;
          camera.updateProjectionMatrix();
        }
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (disposed) return;
          if (renderDirty || animating || (!isSoftwareGl && controlsMoving)) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const applyCameraPreset = (preset: CameraPreset, immediate = false) => {
      const span = Math.max(boardW, boardH, 32);
      const dist = span * 1.38;
      // Offset lookAt slightly negative on Y so PCB visually sits higher in the open center above the bottom dock
      cameraAnim.targetLook.set(0, -span * 0.04, 0);
      if (preset === 'iso') {
        cameraAnim.targetPos.set(dist * 0.62, dist * 0.66, dist * 0.78);
      } else if (preset === 'top') {
        cameraAnim.targetPos.set(0, dist * 1.18, 0.05);
      } else if (preset === 'bottom') {
        cameraAnim.targetPos.set(0, -dist * 1.18, 0.05);
      } else {
        cameraAnim.targetPos.set(dist * 1.15, dist * 0.16, dist * 0.28);
      }
      if (immediate || isSoftwareGl) {
        camera.position.copy(cameraAnim.targetPos);
        controls.target.copy(cameraAnim.targetLook);
        cameraAnim.active = false;
        controls.update();
      } else {
        cameraAnim.active = true;
      }
      requestRender();
    };

    const handleControlStart = () => {
      cameraAnim.active = false;
    };
    const handleControlChange = () => {
      requestRender();
    };
    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('change', handleControlChange);

    // Raycasting: Click to Select & Throttled Hover
    let downX = 0;
    let downY = 0;
    let lastMoveTs = 0;
    let pointerInteracting = false;

    const raycastAt = (clientX: number, clientY: number): THREE.Object3D | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.layers.set(1);
      _raycaster.setFromCamera(_ndc, camera);
      const hits = _raycaster.intersectObjects(
        [layerGroups.topComps, layerGroups.botComps],
        true
      );
      for (const hit of hits) {
        if (hit.object.userData?.componentUuid) {
          return hit.object;
        }
      }
      return null;
    };

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
      pointerInteracting = true;
    };
    const onPointerUp = (ev: PointerEvent) => {
      pointerInteracting = false;
      const moved = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (moved > 5) return;
      const hitObj = raycastAt(ev.clientX, ev.clientY);
      onSelectRef.current(hitObj?.userData?.componentUuid ?? null);
    };
    const onPointerMove = (ev: PointerEvent) => {
      if (pointerInteracting) return;
      const now = performance.now();
      if (now - lastMoveTs < 55) return;
      lastMoveTs = now;
      const hitObj = raycastAt(ev.clientX, ev.clientY);
      if (hitObj?.userData?.componentUuid) {
        setHoveredPart({
          uuid: hitObj.userData.componentUuid,
          refdes: hitObj.userData.refdes ?? '',
          value: hitObj.userData.value ?? '',
          footprintId: hitObj.userData.footprintId ?? '',
        });
      } else {
        setHoveredPart((prev) => (prev ? null : prev));
      }
    };
    const onPointerLeave = () => {
      pointerInteracting = false;
      setHoveredPart(null);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    const resizeObserver = new ResizeObserver(() => {
      if (!container || disposed) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      requestRender();
    });
    resizeObserver.observe(container);

    const selectionRings = new Map<string, THREE.Mesh>();
    sceneRuntimeRef.current = {
      renderer,
      scene,
      camera,
      controls,
      pcbRoot,
      layerGroups,
      selectionRings,
      shadowPlane,
      gridHelper,
      keyLight,
      requestRender,
      applyCameraPreset,
      isSoftwareGl,
    };

    applyCameraPreset('iso', true);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('change', handleControlChange);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);

      disposeObjectTree(pcbRoot);
      shadowPlane.geometry.dispose();
      (shadowPlane.material as THREE.Material).dispose();
      shadowTex.dispose();
      gridHelper.geometry.dispose();
      gridMats.forEach((m) => m.dispose());
      envTarget.dispose();
      renderer.dispose();
      sceneRuntimeRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Rebuild PCB Geometry & PBR Materials whenever project, finishes, or layer toggles change
  useEffect(() => {
    const rt = sceneRuntimeRef.current;
    if (!rt) return;

    const { pcbRoot, layerGroups, selectionRings, shadowPlane, gridHelper, keyLight, renderer, isSoftwareGl } = rt;

    // Cleanly dispose previous PCB geometry/textures without recreating renderer or resetting user camera
    Object.values(layerGroups).forEach((grp) => {
      disposeObjectTree(grp);
      grp.clear();
    });
    selectionRings.clear();

    const spec = buildPcb3DAssemblySpec(project, {
      maskFinish,
      surfaceFinish,
      includeComponents: true,
      includeCopper: true,
      includeVias: true,
    });

    const palette = MASK_3D_PALETTES[maskFinish];
    const halfT = spec.boardThicknessMm / 2;
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // Update contact shadow & lighting shadow bounds to match current board dimensions
    const span = Math.max(spec.boardWidthMm, spec.boardHeightMm, 24);
    shadowPlane.scale.set(spec.boardWidthMm * 1.48, spec.boardHeightMm * 1.48, 1);
    shadowPlane.position.y = -halfT - 4.4;
    gridHelper.position.y = -halfT - 4.46;
    const dShadow = span * 0.85;
    keyLight.shadow.camera.left = -dShadow;
    keyLight.shadow.camera.right = dShadow;
    keyLight.shadow.camera.top = dShadow;
    keyLight.shadow.camera.bottom = -dShadow;
    keyLight.shadow.camera.near = 10;
    keyLight.shadow.camera.far = span * 4.5;
    keyLight.shadow.camera.updateProjectionMatrix();

    // Shared PBR Material Library
    const matMap = new Map<string, THREE.MeshStandardMaterial>();
    for (const [id, mSpec] of Object.entries(spec.materials)) {
      const isTransparent = mSpec.opacity !== undefined && mSpec.opacity < 1;
      const mat =
        id === 'solder_mask'
          ? new THREE.MeshPhysicalMaterial({
              color: mSpec.colorHex,
              metalness: mSpec.metallic,
              roughness: maskFinish === 'black' ? 0.68 : 0.3,
              clearcoat: maskFinish === 'black' ? 0.05 : 0.42,
              clearcoatRoughness: maskFinish === 'black' ? 0.55 : 0.25,
            })
          : new THREE.MeshStandardMaterial({
              color: mSpec.colorHex,
              metalness: mSpec.metallic,
              roughness: mSpec.roughness,
              transparent: isTransparent,
              opacity: mSpec.opacity ?? 1,
            });
      matMap.set(id, mat);
    }

    // Build Extruded Board Shape with real polygon outline + circular/rectangular cutouts
    const shape = new THREE.Shape();
    spec.outlineCenteredMm.forEach((pt, idx) => {
      if (idx === 0) shape.moveTo(pt.xMm, -pt.zMm);
      else shape.lineTo(pt.xMm, -pt.zMm);
    });
    shape.closePath();

    for (const cut of spec.cutoutsCenteredMm) {
      const hole = new THREE.Path();
      if (cut.shape === 'circle') {
        hole.absarc(cut.cxMm, -cut.czMm, Math.max(0.2, cut.radiusMm), 0, Math.PI * 2, true);
      } else if (cut.shape === 'polygon') {
        cut.pointsMm.forEach((p, i) => (i === 0 ? hole.moveTo(p.xMm, -p.zMm) : hole.lineTo(p.xMm, -p.zMm)));
        hole.closePath();
      } else {
        const x0 = cut.xMm;
        const x1 = cut.xMm + cut.wMm;
        const y0 = -cut.zMm;
        const y1 = -(cut.zMm + cut.hMm);
        hole.moveTo(x0, y0);
        hole.lineTo(x1, y0);
        hole.lineTo(x1, y1);
        hole.lineTo(x0, y1);
        hole.closePath();
      }
      shape.holes.push(hole);
    }

    // FR-4 Fiberglass Dielectric Core
    // The bevel adds 0.04 on both sides; the core ends well below the mask so the two never flicker
    const coreThick = Math.max(0.3, spec.boardThicknessMm - 0.16);
    const coreGeom = new THREE.ExtrudeGeometry(shape, {
      depth: coreThick,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 2,
      curveSegments: 20,
    });
    coreGeom.translate(0, 0, -coreThick / 2);
    coreGeom.rotateX(-Math.PI / 2);
    const coreMesh = new THREE.Mesh(coreGeom, matMap.get('fr4_core'));
    coreMesh.castShadow = !isSoftwareGl;
    coreMesh.receiveShadow = !isSoftwareGl;
    layerGroups.substrate.add(coreMesh);

    // Top & Bottom Solder Mask Skins (slight offset avoids Z-fighting)
    const skinThick = 0.04;
    const makeSkin = (yCenter: number) => {
      const g = new THREE.ExtrudeGeometry(shape, {
        depth: skinThick,
        bevelEnabled: false,
        curveSegments: 20,
      });
      g.translate(0, 0, -skinThick / 2);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, matMap.get('solder_mask'));
      m.position.y = yCenter;
      m.castShadow = !isSoftwareGl;
      m.receiveShadow = !isSoftwareGl;
      return m;
    };
    layerGroups.substrate.add(makeSkin(halfT - 0.015), makeSkin(-halfT + 0.015));

    // Inner Copper Reference Planes preview for 4/6/8-layer stackups
    const copperLayers = getActiveCopperLayers(project.pcb.stackup);
    if (copperLayers.length > 2) {
      const innerMat = new THREE.MeshStandardMaterial({
        color: '#D97706',
        metalness: 0.88,
        roughness: 0.3,
        transparent: true,
        opacity: 0.85,
      });
      for (let li = 1; li < copperLayers.length - 1; li++) {
        const frac = li / (copperLayers.length - 1);
        const yIn = halfT - frac * spec.boardThicknessMm;
        const inMesh = new THREE.Mesh(
          new THREE.BoxGeometry(spec.boardWidthMm * 0.94, 0.035, spec.boardHeightMm * 0.94),
          innerMat
        );
        inMesh.position.y = yIn;
        layerGroups.substrate.add(inMesh);
      }
    }

    // Silkscreen Overlay Plane (Top)
    const silkTex = createSilkscreenTexture(
      project,
      spec.boardWidthMm,
      spec.boardHeightMm,
      palette.silkHex,
      maxAniso
    );
    const silkMat = new THREE.MeshBasicMaterial({
      map: silkTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const silkMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(spec.boardWidthMm, spec.boardHeightMm),
      silkMat
    );
    silkMesh.rotation.x = -Math.PI / 2;
    silkMesh.position.y = halfT + 0.025;
    layerGroups.topSilk.add(silkMesh);

    // Map footprint metadata for raycasting & selection highlight rings
    const fpByUuid = new Map(project.pcb.footprints.map((fp) => [fp.uuid, fp]));
    const compGroups = new Map<string, THREE.Group>();

    const getPrimGeometry = (prim: Pcb3DPrimitive): THREE.BufferGeometry => {
      if (prim.kind === 'box') {
        return new THREE.BoxGeometry(prim.sxMm, prim.syMm, prim.szMm);
      }
      return new THREE.CylinderGeometry(
        prim.radiusTopMm,
        prim.radiusBottomMm,
        prim.heightMm,
        prim.segments
      );
    };

    for (const prim of spec.primitives) {
      const mat = matMap.get(prim.materialId) ?? matMap.get('ic_epoxy')!;
      const geom = getPrimGeometry(prim);
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(prim.cxMm, prim.cyMm, prim.czMm);
      if (prim.kind === 'box') {
        mesh.rotation.y = prim.rotYRad;
      } else {
        mesh.rotation.order = 'YXZ';
        mesh.rotation.y = prim.rotYRad ?? 0;
        mesh.rotation.z = prim.rotZRad ?? 0;
        mesh.rotation.x = prim.rotXRad ?? 0;
      }
      mesh.castShadow = !isSoftwareGl && prim.group === 'component';
      mesh.receiveShadow = !isSoftwareGl;

      if (prim.group === 'via') {
        layerGroups.substrate.add(mesh);
      } else if (prim.group === 'copper' || prim.group === 'pad') {
        if (prim.cyMm >= 0) layerGroups.topCopper.add(mesh);
        else layerGroups.botCopper.add(mesh);
      } else if (prim.group === 'component' && prim.componentUuid) {
        const fp = fpByUuid.get(prim.componentUuid);
        const isBot = fp?.layer === 'B.Cu';
        let cg = compGroups.get(prim.componentUuid);
        if (!cg) {
          cg = new THREE.Group();
          cg.name = `Comp_${prim.refdes ?? prim.componentUuid}`;
          compGroups.set(prim.componentUuid, cg);
          if (isBot) layerGroups.botComps.add(cg);
          else layerGroups.topComps.add(cg);
        }
        mesh.layers.enable(1);
        mesh.userData = {
          componentUuid: prim.componentUuid,
          refdes: fp?.refdes ?? prim.refdes ?? '',
          value: fp?.value ?? '',
          footprintId: fp?.footprintId ?? '',
        };
        cg.add(mesh);
      }
    }

    // Add Crisp Laser-Marked IC/Package Labels & Selection Ring per Component
    for (const fp of project.pcb.footprints) {
      const cg = compGroups.get(fp.uuid);
      if (!cg) continue;
      const box = new THREE.Box3().setFromObject(cg);
      const size = box.getSize(_vA);
      const center = box.getCenter(_vB);
      const isBot = fp.layer === 'B.Cu';

      // Laser package top marking for larger bodies (>= 2.2mm)
      if (size.x >= 2.2 && size.z >= 1.8) {
        const labelTex = createChipLabelTexture(fp.refdes, fp.value, maxAniso);
        const labelMat = new THREE.MeshBasicMaterial({
          map: labelTex,
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        const lw = Math.min(size.x * 0.78, 8.5);
        const lh = lw * 0.5;
        const labelMesh = new THREE.Mesh(new THREE.PlaneGeometry(lw, lh), labelMat);
        labelMesh.rotation.x = isBot ? Math.PI / 2 : -Math.PI / 2;
        labelMesh.rotation.z = -(fp.rotation * Math.PI) / 180;
        labelMesh.position.set(center.x, isBot ? box.min.y - 0.015 : box.max.y + 0.015, center.z);
        cg.add(labelMesh);
      }

      // Selection Highlight Ring on board surface
      const ringRadius = Math.max(1.6, Math.hypot(size.x, size.z) * 0.56);
      const ringGeom = new THREE.RingGeometry(ringRadius * 0.86, ringRadius, 32);
      ringGeom.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: '#20B1C8',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      });
      const ringMesh = new THREE.Mesh(ringGeom, ringMat);
      ringMesh.position.set(center.x, isBot ? -halfT - 0.14 : halfT + 0.14, center.z);
      ringMesh.visible = selectedUuidRef.current === fp.uuid;
      cg.add(ringMesh);
      selectionRings.set(fp.uuid, ringMesh);
    }

    // Apply layer visibility flags
    layerGroups.topComps.visible = showComponents;
    layerGroups.botComps.visible = showComponents;
    layerGroups.topCopper.visible = showCopper;
    layerGroups.botCopper.visible = showCopper;
    layerGroups.topSilk.visible = showSilkscreen;

    if (!isSoftwareGl) {
      renderer.compile(rt.scene, rt.camera);
    }
    pcbRoot.updateMatrixWorld(true);
    rt.requestRender();
  }, [project, maskFinish, surfaceFinish, showComponents, showCopper, showSilkscreen]);

  // 3. Fast sync for selection rings & explode slider without rebuilding meshes
  useEffect(() => {
    const rt = sceneRuntimeRef.current;
    if (!rt) return;
    rt.selectionRings.forEach((ring, uuid) => {
      ring.visible = uuid === selectedUuid;
    });
    rt.requestRender();
  }, [selectedUuid]);

  useEffect(() => {
    const rt = sceneRuntimeRef.current;
    if (!rt) return;
    rt.requestRender();
  }, [explodePct]);

  // Keyboard shortcut 'H' to toggle dock (Zen mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleCameraPreset = (preset: CameraPreset) => {
    setActivePreset(preset);
    sceneRuntimeRef.current?.applyCameraPreset(preset, false);
  };

  const handleExportGlb = () => {
    const glb = exportPcbToGlb(project, { maskFinish, surfaceFinish });
    downloadBytesSafe(`${project.name}_3D.glb`, glb, 'model/gltf-binary', onDownloadBytes);
    onNotify?.(L('3D glTF (.glb) modeli indirildi.', '3D glTF (.glb) model downloaded.'));
  };

  const handleExportStl = () => {
    const stl = exportPcbToStl(project, { maskFinish, surfaceFinish });
    downloadBytesSafe(`${project.name}_3D.stl`, stl, 'model/stl', onDownloadBytes);
    onNotify?.(L('3D STL (.stl) mesh dosyası indirildi.', '3D STL (.stl) mesh file downloaded.'));
  };

  const handleExportObj = () => {
    const obj = exportPcbToObj(project, { maskFinish, surfaceFinish });
    downloadTextSafe(`${project.name}_3D.obj`, obj, onDownloadText);
    onNotify?.(L('3D Wavefront (.obj) dosyası indirildi.', '3D Wavefront (.obj) file downloaded.'));
  };

  const handleExportWrl = () => {
    const wrl = exportPcbToWrl(project, { maskFinish, surfaceFinish });
    downloadTextSafe(`${project.name}_3D.wrl`, wrl, onDownloadText);
    onNotify?.(L('KiCad / FreeCAD VRML (.wrl) dosyası indirildi.', 'KiCad / FreeCAD VRML (.wrl) file downloaded.'));
  };

  const handleExportPng = () => {
    const rt = sceneRuntimeRef.current;
    if (!rt) return;
    // Render synchronously immediately before toDataURL so drawing buffer contains current frame
    rt.renderer.render(rt.scene, rt.camera);
    const dataUrl = rt.renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${project.name}_3D_render.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    onNotify?.(L('3D sahne PNG görüntüsü kaydedildi.', '3D render PNG snapshot saved.'));
  };

  const selectedFp = useMemo(
    () => project.pcb.footprints.find((f) => f.uuid === selectedUuid) ?? null,
    [project.pcb.footprints, selectedUuid]
  );

  const inspectTarget = hoveredPart
    ? hoveredPart
    : selectedFp
    ? {
        uuid: selectedFp.uuid,
        refdes: selectedFp.refdes,
        value: selectedFp.value,
        footprintId: selectedFp.footprintId,
      }
    : null;

  return (
    <div
      data-testid="pcb-3d-viewer"
      className="relative w-full h-full flex flex-col bg-[#09101C] select-none overflow-hidden"
    >
      {/* Top Compact Engineering Bar & 3D Export Actions (solid fill, no backdrop-blur) */}
      <div className="h-9 shrink-0 px-2.5 border-b border-[#1E2B42] bg-[#0B121F] flex items-center justify-between gap-2 z-20">
        <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
          <span className="text-[11px] font-semibold text-[#E2E8F0] whitespace-nowrap shrink-0">
            {L('3B PBR PCB', '3D PBR PCB')}
          </span>
          <span className="hidden 2xl:inline-block text-[11px] font-mono tabular-nums text-[#8DA2C0] whitespace-nowrap shrink-0">
            {boardW.toFixed(0)}×{boardH.toFixed(0)}×{boardT.toFixed(1)}mm · {project.pcb.stackup.layers}L
          </span>
          {inspectTarget && (
            <span
              data-testid="pcb-3d-inspect-badge"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-[#20B1C8]/45 bg-[#10253A] text-[10px] font-mono text-[#7CE7F7] truncate min-w-0 max-w-[175px]"
            >
              <Cpu className="w-3 h-3 shrink-0 text-[#20B1C8]" />
              <span className="truncate">
                {inspectTarget.refdes} · {inspectTarget.value || inspectTarget.footprintId}
              </span>
            </span>
          )}
        </div>

        {/* Direct 3D Mechanical / CAD Exports */}
        <div className="flex items-center gap-1 shrink-0">
          <span className="hidden xl:inline-block text-[10px] font-mono uppercase tracking-wider text-[#647B99] mr-0.5">
            {L('3B:', '3D:')}
          </span>
          <button
            type="button"
            data-testid="pcb-3d-export-glb"
            onClick={handleExportGlb}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-[#20B1C8] text-[#07101C] hover:brightness-110 whitespace-nowrap"
            title={L('Tam PBR 3B sahneyi glTF Binary (.glb) olarak indir', 'Export full PBR 3D board as glTF Binary (.glb)')}
          >
            <Download className="w-3 h-3" />
            GLB
          </button>
          <button
            type="button"
            data-testid="pcb-3d-export-stl"
            onClick={handleExportStl}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono font-medium border border-[#24344F] bg-[#101B2E] text-[#E2E8F0] hover:border-[#20B1C8] whitespace-nowrap"
            title={L('3B baskı ve mekanik montaj için ikili .stl mesh', 'Export binary .stl mesh for 3D printing & CAD')}
          >
            STL
          </button>
          <button
            type="button"
            data-testid="pcb-3d-export-obj"
            onClick={handleExportObj}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono font-medium border border-[#24344F] bg-[#101B2E] text-[#E2E8F0] hover:border-[#20B1C8] whitespace-nowrap"
            title={L('Wavefront .obj 3B geometri', 'Export Wavefront .obj 3D mesh')}
          >
            OBJ
          </button>
          <button
            type="button"
            data-testid="pcb-3d-export-wrl"
            onClick={handleExportWrl}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono font-medium border border-[#24344F] bg-[#101B2E] text-[#E2E8F0] hover:border-[#20B1C8] whitespace-nowrap"
            title={L('KiCad & FreeCAD uyumlu VRML97 (.wrl) modeli', 'Export KiCad & FreeCAD VRML97 (.wrl) model')}
          >
            WRL
          </button>
          <button
            type="button"
            data-testid="pcb-3d-export-png"
            onClick={handleExportPng}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono font-medium border border-[#24344F] bg-[#101B2E] text-[#E6A444] hover:border-[#E6A444] whitespace-nowrap"
            title={L('Mevcut 3B kameradan yüksek çözünürlüklü PNG kaydet', 'Save high-resolution PNG render from current camera')}
          >
            <Camera className="w-3 h-3" />
            PNG
          </button>
        </div>
      </div>

      {/* Dedicated WebGL Mount Container (100% Unobstructed Center) */}
      <div className="relative flex-1 min-h-0 overflow-hidden">
        <div ref={mountRef} className="w-full h-full" />

        {webglError && (
          <div
            data-testid="pcb-3d-fallback"
            className="absolute inset-0 flex items-center justify-center bg-[#09101C] p-6"
          >
            <div className="max-w-md rounded-xl border border-rose-500/40 bg-[#101827] p-5 text-center space-y-2">
              <div className="text-sm font-semibold text-rose-300">
                {L('WebGL 3B Oluşturucu Başlatılamadı', 'Unable to Initialize WebGL 3D Renderer')}
              </div>
              <p className="text-xs text-[#94A3B8]">{webglError}</p>
            </div>
          </div>
        )}

        {/* Collapsible Bottom Control Dock (Zero Side-Panel Occlusion, No backdrop-blur) */}
        <div
          className="absolute left-1/2 -translate-x-1/2 bottom-2.5 z-20 flex flex-col items-center pointer-events-none"
          style={{ maxWidth: 'min(880px, 95%)' }}
        >
          <button
            type="button"
            data-testid="pcb-3d-dock-toggle"
            onClick={() => setDockOpen((v) => !v)}
            className="pointer-events-auto inline-flex items-center gap-1 px-2.5 py-0.5 rounded-t-md border border-b-0 border-[#24344F] bg-[#0B121F] text-[10px] font-medium text-[#CBD5E1] hover:text-white"
          >
            {dockOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
            {dockOpen ? L('Gizle', 'Hide') : L('3B Kontroller', '3D Controls')}
          </button>

          {dockOpen && (
            <div
              data-testid="pcb-3d-dock"
              className="pointer-events-auto w-full rounded-xl border border-[#24344F] bg-[#0B121F]/95 px-2.5 py-1.5 shadow-2xl flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 text-[10px]"
            >
              {/* Camera Presets */}
              <div className="flex items-center gap-1">
                {(['iso', 'top', 'bottom', 'side'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    data-testid={`pcb-3d-preset-${preset}`}
                    onClick={() => handleCameraPreset(preset)}
                    className={`px-1.5 py-0.5 rounded font-medium transition-colors whitespace-nowrap ${
                      activePreset === preset
                        ? 'bg-[#20B1C8] text-[#07101C] font-semibold'
                        : 'bg-[#131E32] text-[#CBD5E1] hover:bg-[#1C2A45]'
                    }`}
                  >
                    {preset === 'iso'
                      ? L('Iso', 'Iso')
                      : preset === 'top'
                      ? L('Üst', 'Top')
                      : preset === 'bottom'
                      ? L('Alt', 'Bot')
                      : L('Yan', 'Side')}
                  </button>
                ))}
                <button
                  type="button"
                  data-testid="pcb-3d-reset-camera"
                  onClick={() => {
                    setExplodePct(0);
                    handleCameraPreset('iso');
                  }}
                  title={L('Kamerayı ve katman aralığını sıfırla', 'Reset camera and exploded stackup')}
                  className="p-1 rounded bg-[#131E32] text-[#94A3B8] hover:text-white"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              </div>

              {/* Exploded Stackup Slider */}
              <label className="flex items-center gap-1.5 text-[#CBD5E1] whitespace-nowrap">
                <Layers className="w-3 h-3 text-[#E6A444]" />
                <span>{L('Ayrım', 'Explode')}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={explodePct}
                  data-testid="pcb-3d-explode-slider"
                  onChange={(e) => setExplodePct(Number(e.target.value))}
                  className="w-16 accent-[#E6A444] cursor-pointer"
                />
                <span className="font-mono tabular-nums w-7 text-right text-[#E6A444]">
                  {explodePct}%
                </span>
              </label>

              {/* Solder Mask Swatches */}
              <div className="flex items-center gap-1">
                {(Object.keys(MASK_3D_PALETTES) as Pcb3DMaskFinish[]).map((key) => {
                  const pal = MASK_3D_PALETTES[key];
                  const active = maskFinish === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      data-testid={`pcb-3d-mask-${key}`}
                      onClick={() => setMaskFinish(key)}
                      title={lang === 'tr' ? pal.labelTr : pal.labelEn}
                      className={`w-3.5 h-3.5 rounded-full border transition-transform ${
                        active ? 'border-[#20B1C8] scale-125' : 'border-[#475569] opacity-85 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: pal.swatch }}
                    />
                  );
                })}
              </div>

              {/* Surface Finish Pills */}
              <div className="flex items-center rounded border border-[#24344F] overflow-hidden">
                {(['enig', 'hasl'] as const).map((fin) => (
                  <button
                    key={fin}
                    type="button"
                    data-testid={`pcb-3d-finish-${fin}`}
                    onClick={() => setSurfaceFinish(fin)}
                    className={`px-1.5 py-0.5 text-[10px] font-mono uppercase transition-colors ${
                      surfaceFinish === fin
                        ? 'bg-[#E6A444] text-[#07101C] font-bold'
                        : 'bg-[#101B2E] text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    {fin}
                  </button>
                ))}
              </div>

              {/* Layer Visibility Toggles */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="pcb-3d-toggle-components"
                  onClick={() => setShowComponents((v) => !v)}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium ${
                    showComponents
                      ? 'border-[#20B1C8]/50 bg-[#12293D] text-[#7CE7F7]'
                      : 'border-[#24344F] bg-[#101B2E] text-[#647B99]'
                  }`}
                >
                  <Eye className="w-2.5 h-2.5" />
                  {L('Parça', 'Parts')}
                </button>
                <button
                  type="button"
                  data-testid="pcb-3d-toggle-copper"
                  onClick={() => setShowCopper((v) => !v)}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium ${
                    showCopper
                      ? 'border-[#E6A444]/50 bg-[#2C2214] text-[#F7C67E]'
                      : 'border-[#24344F] bg-[#101B2E] text-[#647B99]'
                  }`}
                >
                  {L('Bakır', 'Copper')}
                </button>
                <button
                  type="button"
                  data-testid="pcb-3d-toggle-silk"
                  onClick={() => setShowSilkscreen((v) => !v)}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium ${
                    showSilkscreen
                      ? 'border-[#94A3B8]/50 bg-[#1B263B] text-[#E2E8F0]'
                      : 'border-[#24344F] bg-[#101B2E] text-[#647B99]'
                  }`}
                >
                  {L('Yazı', 'Silk')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
