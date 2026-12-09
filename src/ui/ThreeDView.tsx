import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { dropoutShape, plateRegions } from '../core/dropoutShapes';
import type { FrameParams, FrameSolution, StayPath, Tube3D } from '../core/types';
import type { Vec3 } from '../core/vec';
import { clearanceClass } from './viewUtils';

/**
 * Real 3D view (three.js). World mapping: app (X fwd, Y up, Z drive) →
 * three (x, y, z) directly — three is y-up too.
 */

const v = (p: Vec3): THREE.Vector3 => new THREE.Vector3(p.x, p.y, p.z);

function metal(color: string, rough = 0.45): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.35 });
}

/** Cylinder between two points. */
function tubeMesh(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, mat: THREE.Material): THREE.Mesh {
  const dir = b.clone().sub(a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(r1, r0, len, 32, 1); // top radius = at b
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(a.clone().add(b).multiplyScalar(0.5));
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

function straightTube(t: Tube3D, mat: THREE.Material): THREE.Mesh {
  return tubeMesh(v(t.a), v(t.b), t.radius, t.radius, mat);
}

/** Tapered stay: cone segments + sphere elbows; mirror for the other side. */
function stayGroup(stay: StayPath, mat: THREE.Material, mirror: boolean): THREE.Group {
  const g = new THREE.Group();
  const pts = stay.points.map((p) => new THREE.Vector3(p.x, p.y, mirror ? -p.z : p.z));
  for (let i = 0; i < pts.length - 1; i++) {
    g.add(tubeMesh(pts[i], pts[i + 1], stay.radii[i], stay.radii[i + 1], mat));
    if (i > 0) {
      const elbow = new THREE.Mesh(new THREE.SphereGeometry(stay.radii[i], 20, 16), mat);
      elbow.position.copy(pts[i]);
      g.add(elbow);
    }
  }
  return g;
}

function wheelGroup(
  axle: THREE.Vector3,
  bsd: number,
  tireWidth: number,
): THREE.Group {
  const g = new THREE.Group();
  const ringR = bsd / 2 + tireWidth / 2;
  const tire = new THREE.Mesh(
    new THREE.TorusGeometry(ringR, tireWidth / 2, 24, 96),
    new THREE.MeshStandardMaterial({ color: '#232326', roughness: 0.92 }),
  );
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(bsd / 2 - 4, 5.5, 12, 96),
    metal('#9a9aa0', 0.3),
  );
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 58, 24), metal('#55555a', 0.35));
  hub.rotation.x = Math.PI / 2;
  const spokeMat = metal('#c0c0c6', 0.3);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const side = i % 2 === 0 ? 1 : -1;
    const rimPt = new THREE.Vector3(Math.cos(a) * (bsd / 2 - 6), Math.sin(a) * (bsd / 2 - 6), 0);
    const hubPt = new THREE.Vector3(Math.cos(a + 0.35) * 14, Math.sin(a + 0.35) * 14, side * 26);
    g.add(tubeMesh(hubPt, rimPt, 1, 1, spokeMat));
  }
  g.add(tire, rim, hub);
  g.position.copy(axle);
  return g;
}

function dropoutMeshes(params: FrameParams, rearAxle: Vec3, angleDeg: number): THREE.Group {
  const g = new THREE.Group();
  const toShape = (pts: [number, number][]): THREE.Shape => {
    const s = new THREE.Shape();
    pts.forEach(([x, y], i) => (i === 0 ? s.moveTo(x, y) : s.lineTo(x, y)));
    s.closePath();
    return s;
  };
  const toPath = (pts: [number, number][]): THREE.Path => {
    const p = new THREE.Path();
    pts.forEach(([x, y], i) => (i === 0 ? p.moveTo(x, y) : p.lineTo(x, y)));
    p.closePath();
    return p;
  };
  const mat = metal('#5a5b62', 0.4);
  for (const side of [1, -1]) {
    const ds = dropoutShape(params.dropout, side > 0 ? 'drive' : 'nondrive');
    const shapes = plateRegions(ds).map((r) => {
      const s = toShape(r.outer);
      s.holes = r.holes.map(toPath);
      return s;
    });
    const geo = new THREE.ExtrudeGeometry(shapes, { depth: 7, bevelEnabled: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(rearAxle.x, rearAxle.y, side * (params.rearSpacing / 2) - (side > 0 ? 0 : 7));
    mesh.rotation.z = THREE.MathUtils.degToRad(angleDeg);
    g.add(mesh);
    for (const b of ds.bosses) {
      const bg = new THREE.ExtrudeGeometry(toShape(b), { depth: 11, bevelEnabled: false });
      const bm = new THREE.Mesh(bg, mat);
      bm.position.set(rearAxle.x, rearAxle.y, side * (params.rearSpacing / 2) - (side > 0 ? 2 : 9));
      bm.rotation.z = THREE.MathUtils.degToRad(angleDeg);
      g.add(bm);
    }
  }
  // Axle rod through both dropouts
  const axleRod = new THREE.Mesh(
    new THREE.CylinderGeometry(params.dropout.axleDiameter / 2 - 1, params.dropout.axleDiameter / 2 - 1, params.rearSpacing + 24, 20),
    metal('#8e8e94', 0.25),
  );
  axleRod.rotation.x = Math.PI / 2;
  axleRod.position.set(rearAxle.x, rearAxle.y, 0);
  g.add(axleRod);
  return g;
}

function buildBike(params: FrameParams, s: FrameSolution): THREE.Group {
  const g = new THREE.Group();
  const c = params.colors;
  const { points: P, tubes: T, derived: D } = s;

  // Main tubes
  g.add(straightTube(T.headTube, metal(c.headTube)));
  g.add(straightTube(T.topTube, metal(c.topTube)));
  g.add(straightTube(T.downTube, metal(c.downTube)));
  g.add(straightTube(T.seatTube, metal(c.seatTube)));

  // BB shell along Z
  const bbMat = metal(c.seatTube);
  const bb = new THREE.Mesh(
    new THREE.CylinderGeometry(params.bbShell.diameter / 2, params.bbShell.diameter / 2, params.bbShell.width, 32),
    bbMat,
  );
  bb.rotation.x = Math.PI / 2;
  g.add(bb);

  // Stays, both sides
  g.add(stayGroup(s.stays.chainstay, metal(c.chainstay), false));
  g.add(stayGroup(s.stays.chainstay, metal(c.chainstay), true));
  g.add(stayGroup(s.stays.seatstay, metal(c.seatstay), false));
  g.add(stayGroup(s.stays.seatstay, metal(c.seatstay), true));

  // Fork: steerer + crown + two blades (bezier tubes)
  const forkMat = metal(c.fork);
  const steerer = tubeMesh(v(P.htTop), v(P.crown), 14, 14, forkMat);
  g.add(steerer);
  for (const side of [1, -1]) {
    const a = new THREE.Vector3(P.crown.x, P.crown.y, side * 24);
    const b = new THREE.Vector3(P.frontAxle.x, P.frontAxle.y, side * 50);
    const mid = new THREE.Vector3(
      P.crown.x + (P.frontAxle.x - P.crown.x) * 0.35,
      P.crown.y + (P.frontAxle.y - P.crown.y) * 0.55,
      side * 40,
    );
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 12, 16), forkMat));
  }
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(19, 23, 42, 24), forkMat);
  crown.position.copy(v(P.crown)).add(new THREE.Vector3(0, 8, 0));
  g.add(crown);

  // Wheels
  g.add(wheelGroup(new THREE.Vector3(P.rearAxle.x, P.rearAxle.y, 0), params.rearWheel.bsd, params.rearWheel.tireWidth));
  g.add(wheelGroup(new THREE.Vector3(P.frontAxle.x, P.frontAxle.y, 0), params.frontWheel.bsd, params.frontWheel.tireWidth));

  // Dropouts
  g.add(dropoutMeshes(params, P.rearAxle, D.dropoutAngle));

  // Clearance pinch markers
  for (const [at, val] of [
    [s.clearances.tireToChainstayAt, s.clearances.tireToChainstay],
    [s.clearances.tireToSeatstayAt, s.clearances.tireToSeatstay],
  ] as const) {
    const cls = clearanceClass(val);
    const color = cls === 'ok' ? '#2da44e' : cls === 'tight' ? '#d4a72c' : '#e5484d';
    for (const side of [1, -1]) {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(4.5, 16, 12),
        new THREE.MeshBasicMaterial({ color }),
      );
      m.position.set(at.x, at.y, side * at.z);
      g.add(m);
    }
  }

  // Ground grid
  const grid = new THREE.GridHelper(3000, 30, 0xb9b9be, 0xd4d4d8);
  grid.position.y = D.groundY;
  g.add(grid);

  return g;
}

function disposeGroup(g: THREE.Object3D): void {
  g.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else if (mat) mat.dispose();
  });
}

export type CameraPreset = 'side' | 'top' | 'rear' | 'threequarter';

export function ThreeDView({ params, solution }: { params: FrameParams; solution: FrameSolution }) {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<{
    scene: THREE.Scene;
    perspective: THREE.PerspectiveCamera;
    ortho: THREE.OrthographicCamera;
    active: THREE.Camera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    bike: THREE.Group | null;
  } | null>(null);
  const [orthoOn, setOrthoOn] = useState(false);

  // One-time scene setup.
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    const perspective = new THREE.PerspectiveCamera(38, 1, 10, 20000);
    perspective.position.set(900, 700, 1500);
    const ortho = new THREE.OrthographicCamera(-1000, 1000, 700, -700, -20000, 20000);
    ortho.position.set(900, 700, 1500);
    ortho.zoom = 0.9;
    ortho.updateProjectionMatrix();

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    mount.appendChild(renderer.domElement);

    const controls = new OrbitControls(perspective, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(280, 350, 0);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8578, 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(600, 1400, 900);
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0xffffff, 0.5);
    fill.position.set(-800, 400, -600);
    scene.add(fill);

    sceneRef.current = { scene, perspective, ortho, active: perspective, renderer, controls, bike: null };

    const resize = () => {
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      if (w === 0 || h === 0) return;
      renderer.setSize(w, h);
      perspective.aspect = w / h;
      perspective.updateProjectionMatrix();
      const halfW = 1100;
      ortho.left = -halfW;
      ortho.right = halfW;
      ortho.top = (halfW * h) / w;
      ortho.bottom = -(halfW * h) / w;
      ortho.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      controls.update();
      const ctx = sceneRef.current;
      if (ctx) renderer.render(scene, ctx.active);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      if (sceneRef.current?.bike) disposeGroup(sceneRef.current.bike);
      renderer.dispose();
      mount.removeChild(renderer.domElement);
      sceneRef.current = null;
    };
  }, []);

  // Rebuild the bike whenever geometry or colors change.
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx) return;
    if (ctx.bike) {
      ctx.scene.remove(ctx.bike);
      disposeGroup(ctx.bike);
    }
    ctx.scene.background = new THREE.Color(params.colors.background);
    const bike = buildBike(params, solution);
    ctx.scene.add(bike);
    ctx.bike = bike;
    // Keep the orbit target on the bike as geometry changes.
    ctx.controls.target.set(
      (solution.points.frontAxle.x + solution.points.rearAxle.x) / 2,
      solution.points.bb.y + 320,
      0,
    );
  }, [params, solution]);

  // Swap projection: rebind controls to the active camera.
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx) return;
    const from = ctx.active as THREE.PerspectiveCamera | THREE.OrthographicCamera;
    const to = orthoOn ? ctx.ortho : ctx.perspective;
    to.position.copy(from.position);
    ctx.active = to;
    ctx.controls.object = to;
    ctx.controls.update();
  }, [orthoOn]);

  const goTo = useCallback(
    (preset: CameraPreset) => {
      const ctx = sceneRef.current;
      if (!ctx) return;
      const t = ctx.controls.target;
      const d = 1800;
      const positions: Record<CameraPreset, THREE.Vector3> = {
        side: new THREE.Vector3(t.x, t.y, d),
        top: new THREE.Vector3(t.x, t.y + d, 0.001), // hair off vertical for stable orbit up-vector
        rear: new THREE.Vector3(t.x - d, t.y + 60, 0),
        threequarter: new THREE.Vector3(t.x + d * 0.55, t.y + d * 0.42, d * 0.75),
      };
      (ctx.active as THREE.PerspectiveCamera).position.copy(positions[preset]);
      ctx.controls.update();
      // Frozen profile reading wants ortho for side/top/rear.
      if (preset !== 'threequarter' && !orthoOn) setOrthoOn(true);
    },
    [orthoOn],
  );

  return (
    <div ref={mountRef} className="three-view">
      <div className="camera-presets">
        {(
          [
            ['side', 'side'],
            ['top', 'top'],
            ['rear', 'rear'],
            ['threequarter', '¾'],
          ] as [CameraPreset, string][]
        ).map(([id, label]) => (
          <button key={id} onClick={() => goTo(id)}>
            {label}
          </button>
        ))}
        <span className="vs-sep" />
        <button className={orthoOn ? 'active' : ''} onClick={() => setOrthoOn(!orthoOn)} title="Orthographic projection — true frozen profiles, no perspective distortion">
          ortho
        </button>
      </div>
    </div>
  );
}
