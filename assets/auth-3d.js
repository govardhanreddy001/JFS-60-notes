// Interactive 3D Knowledge Crystal Engine — 100% offline HTML5 Canvas 3D projection
// Renders a translucent faceted icosahedron, 3 tilted orbital rings with 7 track nodes,
// a depth-sorted 3D particle lattice, and smooth mouse/drag camera parallax.

const TRACK_ORBS = [
  { label: 'Core Java', color: '#F59E0B', ring: 0, phase: 0.2, speed: 0.55 },
  { label: 'SQL',       color: '#14B8A6', ring: 0, phase: 3.35, speed: 0.55 },
  { label: 'Hibernate', color: '#8B5CF6', ring: 1, phase: 1.0, speed: -0.44 },
  { label: 'Adv. Java', color: '#3B82F6', ring: 1, phase: 3.8, speed: -0.44 },
  { label: 'Gen AI',    color: '#F43F5E', ring: 1, phase: 5.5, speed: -0.44 },
  { label: 'Notes',     color: '#10B981', ring: 2, phase: 0.8, speed: 0.36 },
  { label: 'Examples',  color: '#6366F1', ring: 2, phase: 3.9, speed: 0.36 },
];

function createIcosahedron() {
  const phi = (1 + Math.sqrt(5)) / 2;
  const rawVerts = [
    [-1,  phi,  0], [ 1,  phi,  0], [-1, -phi,  0], [ 1, -phi,  0],
    [ 0, -1,  phi], [ 0,  1,  phi], [ 0, -1, -phi], [ 0,  1, -phi],
    [ phi,  0, -1], [ phi,  0,  1], [-phi,  0, -1], [-phi,  0,  1],
  ];
  // Normalize to unit sphere
  const verts = rawVerts.map(([x, y, z]) => {
    const l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l];
  });
  const faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  const edgeSet = new Set();
  const edges = [];
  for (const [a, b, c] of faces) {
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const key = u < v ? `${u}-${v}` : `${v}-${u}`;
      if (!edgeSet.has(key)) { edgeSet.add(key); edges.push([u, v]); }
    }
  }
  return { verts, faces, edges };
}

function rotX(p, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c];
}
function rotY(p, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
}
function rotZ(p, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]];
}
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

export function mountAuth3D(canvas, tiltCardEl = null) {
  if (!canvas) return () => {};
  const ctx = canvas.getContext('2d');
  const ico = createIcosahedron();
  const lightDir = norm([-0.45, -0.65, 0.85]);

  // Tilted 3D orbital rings
  const rings = [
    { rx: 1.18, rz: 0.35, radius: 1.62, color: 'rgba(245, 158, 11, 0.32)' },
    { rx: 0.92, rz: -0.68, radius: 1.98, color: 'rgba(139, 92, 246, 0.28)' },
    { rx: 1.42, rz: 0.88, radius: 2.34, color: 'rgba(20, 184, 166, 0.24)' },
  ];

  // Ambient 3D floating particles
  const particles = Array.from({ length: 78 }, (_, i) => {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const r = 1.7 + Math.random() * 2.5;
    const hues = ['#F59E0B', '#14B8A6', '#8B5CF6', '#3B82F6', '#F43F5E', '#10B981', '#E2E8F0'];
    return {
      pos: [r * Math.sin(phi) * Math.cos(theta), r * Math.sin(phi) * Math.sin(theta), r * Math.cos(phi)],
      size: 1.1 + Math.random() * 2.1,
      alpha: 0.25 + Math.random() * 0.55,
      color: hues[i % hues.length],
      speed: 0.08 + Math.random() * 0.14,
      phase: Math.random() * Math.PI * 2,
    };
  });

  // Floating mini polyhedra cubes around the core
  const floaters = [
    { offset: [-2.4, -1.25, -0.5], size: 0.18, color: '#F59E0B', speed: 0.8 },
    { offset: [2.35, 1.15, -0.35], size: 0.16, color: '#14B8A6', speed: -0.7 },
    { offset: [-1.85, 1.65, 0.4], size: 0.13, color: '#F43F5E', speed: 1.0 },
    { offset: [2.0, -1.55, 0.3], size: 0.14, color: '#6366F1', speed: -0.95 },
  ];

  let width = 0, height = 0, dpr = 1;
  let rafId = null;
  let destroyed = false;

  // Smooth interactive camera
  let targetMX = 0, targetMY = 0;
  let curMX = 0, curMY = 0;
  let dragRotX = 0, dragRotY = 0;
  let dragging = false, lastX = 0, lastY = 0;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    width = Math.max(300, rect.width);
    height = Math.max(300, rect.height);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();

  const onPointerMove = (e) => {
    const nx = (e.clientX / window.innerWidth - 0.5) * 2;
    const ny = (e.clientY / window.innerHeight - 0.5) * 2;
    targetMX = nx;
    targetMY = ny;

    if (dragging) {
      dragRotY += (e.clientX - lastX) * 0.008;
      dragRotX += (e.clientY - lastY) * 0.008;
      lastX = e.clientX;
      lastY = e.clientY;
    }

    if (tiltCardEl && window.innerWidth > 960) {
      const rx = (-ny * 3.8).toFixed(2);
      const ry = (nx * 4.5).toFixed(2);
      tiltCardEl.style.transform = `perspective(1200px) rotateX(${rx}deg) rotateY(${ry}deg)`;
    }
  };
  const onPointerDown = (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
  };
  const onPointerUp = () => { dragging = false; };

  window.addEventListener('resize', resize);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);

  const fov = 5.4;
  function project(p, scale, cx, cy) {
    const z = p[2] + fov;
    const factor = (fov / Math.max(0.8, z)) * scale;
    return { x: cx + p[0] * factor, y: cy + p[1] * factor, z: p[2], factor };
  }

  function applyCamera(p, t) {
    let q = rotY(p, curMX * 0.45 + dragRotY + t * 0.06);
    q = rotX(q, curMY * 0.35 + dragRotX);
    return q;
  }

  function drawRingSegment(ring, t, cx, cy, scale, half) {
    const segs = 96;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      let p = [Math.cos(a) * ring.radius, 0, Math.sin(a) * ring.radius];
      p = rotX(p, ring.rx);
      p = rotZ(p, ring.rz + t * 0.05);
      p = applyCamera(p, t);
      const isBack = p[2] < 0;
      if ((half === 'back' && isBack) || (half === 'front' && !isBack)) {
        const pr = project(p, scale, cx, cy);
        if (!started) { ctx.moveTo(pr.x, pr.y); started = true; }
        else ctx.lineTo(pr.x, pr.y);
      } else {
        started = false;
      }
    }
    ctx.strokeStyle = half === 'front' ? ring.color : ring.color.replace(/[\d.]+\)$/, '0.13)');
    ctx.lineWidth = half === 'front' ? 1.5 : 1;
    ctx.stroke();
  }

  function drawOrb(orb, pr, isFront) {
    const r = Math.max(4.5, 6.8 * (fov / (pr.z + fov)));
    // Soft glow
    const grad = ctx.createRadialGradient(pr.x, pr.y, 0, pr.x, pr.y, r * 3.8);
    grad.addColorStop(0, orb.color + (isFront ? 'AA' : '55'));
    grad.addColorStop(0.45, orb.color + '28');
    grad.addColorStop(1, 'transparent');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(pr.x, pr.y, r * 3.8, 0, Math.PI * 2);
    ctx.fill();

    // Specular sphere core
    const sg = ctx.createRadialGradient(pr.x - r * 0.3, pr.y - r * 0.3, r * 0.1, pr.x, pr.y, r);
    sg.addColorStop(0, '#FFFFFF');
    sg.addColorStop(0.45, orb.color);
    sg.addColorStop(1, '#0F172A');
    ctx.globalAlpha = isFront ? 1 : 0.62;
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(pr.x, pr.y, r, 0, Math.PI * 2);
    ctx.fill();

    // Crisp pill label on front orbs
    if (isFront && width > 420) {
      ctx.font = '600 10.5px Inter, system-ui, sans-serif';
      const tw = ctx.measureText(orb.label).width;
      const lx = pr.x + r + 8;
      const ly = pr.y - 9;
      ctx.fillStyle = 'rgba(10, 15, 28, 0.72)';
      ctx.strokeStyle = orb.color + '80';
      ctx.lineWidth = 1;
      roundRect(ctx, lx, ly, tw + 12, 18, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(orb.label, lx + 6, ly + 12.5);
    }
    ctx.globalAlpha = 1;
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  const startTime = performance.now();
  function frame(now) {
    if (destroyed) return;
    const t = (now - startTime) * 0.001;

    // Smoothly damp mouse parallax
    curMX += (targetMX - curMX) * 0.05;
    curMY += (targetMY - curMY) * 0.05;

    ctx.clearRect(0, 0, width, height);

    const cx = width * 0.5;
    const cy = height * 0.48;
    const scale = Math.min(width, height) * 0.205;

    // Central luminous ambient halo
    const halo = ctx.createRadialGradient(cx, cy, scale * 0.1, cx, cy, scale * 3.1);
    halo.addColorStop(0, 'rgba(217, 119, 6, 0.20)');
    halo.addColorStop(0.38, 'rgba(124, 58, 237, 0.14)');
    halo.addColorStop(0.72, 'rgba(20, 184, 166, 0.06)');
    halo.addColorStop(1, 'transparent');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, width, height);

    // Subtle 3D constellation particles (back layer)
    const projParticles = particles.map(pt => {
      let p = rotY(pt.pos, t * pt.speed + pt.phase * 0.1);
      p[1] += Math.sin(t * 0.8 + pt.phase) * 0.1;
      p = applyCamera(p, t);
      return { ...pt, p, pr: project(p, scale, cx, cy) };
    });

    // Subtle connecting lines between nearby particles
    ctx.lineWidth = 0.7;
    for (let i = 0; i < projParticles.length; i += 2) {
      for (let j = i + 1; j < projParticles.length; j += 3) {
        const a = projParticles[i].pr, b = projParticles[j].pr;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < 78) {
          ctx.strokeStyle = `rgba(148, 163, 184, ${(1 - d / 78) * 0.14})`;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }

    for (const pt of projParticles) {
      if (pt.p[2] >= 0) continue;
      ctx.globalAlpha = pt.alpha * 0.55;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.pr.x, pt.pr.y, Math.max(0.8, pt.size * (fov / (pt.p[2] + fov))), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Back half of orbital rings
    for (const r of rings) drawRingSegment(r, t, cx, cy, scale, 'back');

    // Compute orbital track orbs
    const orbsProjected = TRACK_ORBS.map(orb => {
      const ring = rings[orb.ring];
      const a = orb.phase + t * orb.speed;
      let p = [Math.cos(a) * ring.radius, 0, Math.sin(a) * ring.radius];
      p = rotX(p, ring.rx);
      p = rotZ(p, ring.rz + t * 0.05);
      p = applyCamera(p, t);
      return { orb, p, pr: project(p, scale, cx, cy) };
    }).sort((a, b) => a.p[2] - b.p[2]);

    // Draw back orbs (behind crystal)
    for (const o of orbsProjected) if (o.p[2] < 0) drawOrb(o.orb, o.pr, false);

    // Floating wireframe diamonds
    for (const fl of floaters) {
      const bob = Math.sin(t * 1.4 + fl.offset[0]) * 0.14;
      const center = applyCamera([fl.offset[0], fl.offset[1] + bob, fl.offset[2]], t);
      const pts = [[0, -1, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0, 1, 0]].map(v => {
        let q = rotY(rotX([v[0] * fl.size, v[1] * fl.size, v[2] * fl.size], t * fl.speed), t * fl.speed * 0.7);
        return project([q[0] + center[0], q[1] + center[1], q[2] + center[2]], scale, cx, cy);
      });
      const edges = [[0,1],[0,2],[0,3],[0,4],[5,1],[5,2],[5,3],[5,4],[1,2],[2,3],[3,4],[4,1]];
      ctx.strokeStyle = fl.color + '88';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (const [u, v] of edges) { ctx.moveTo(pts[u].x, pts[u].y); ctx.lineTo(pts[v].x, pts[v].y); }
      ctx.stroke();
    }

    // Inner glowing energy core inside crystal
    const pulse = 0.85 + Math.sin(t * 2.2) * 0.12;
    const coreGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, scale * 0.56 * pulse);
    coreGrad.addColorStop(0, 'rgba(254, 243, 199, 0.92)');
    coreGrad.addColorStop(0.32, 'rgba(245, 158, 11, 0.55)');
    coreGrad.addColorStop(0.7, 'rgba(139, 92, 246, 0.25)');
    coreGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, scale * 0.56 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Central 3D glassmorphic icosahedron crystal
    const transformedVerts = ico.verts.map(v => {
      let q = rotY(v, t * 0.34);
      q = rotX(q, t * 0.21 + 0.3);
      q = [q[0] * 1.08, q[1] * 1.08, q[2] * 1.08];
      return applyCamera(q, t);
    });
    const projVerts = transformedVerts.map(v => project(v, scale, cx, cy));

    const sortedFaces = ico.faces.map(([a, b, c]) => {
      const va = transformedVerts[a], vb = transformedVerts[b], vc = transformedVerts[c];
      const n = norm(cross(sub(vb, va), sub(vc, va)));
      const avgZ = (va[2] + vb[2] + vc[2]) / 3;
      return { a, b, c, n, avgZ };
    }).sort((f1, f2) => f1.avgZ - f2.avgZ);

    for (const f of sortedFaces) {
      const pa = projVerts[f.a], pb = projVerts[f.b], pc = projVerts[f.c];
      const shade = Math.max(0, dot(f.n, lightDir));
      const facing = f.avgZ > 0;
      const hue = 25 + shade * 240; // warm amber ↔ luminous violet/cyan refraction
      const alpha = facing ? (0.14 + shade * 0.28) : 0.05;

      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.lineTo(pc.x, pc.y);
      ctx.closePath();
      ctx.fillStyle = facing
        ? `hsla(${hue}, 82%, ${46 + shade * 24}%, ${alpha})`
        : `rgba(148, 163, 184, ${alpha})`;
      ctx.fill();

      ctx.strokeStyle = facing
        ? `rgba(255, 255, 255, ${0.18 + shade * 0.38})`
        : 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = facing ? 1.15 : 0.7;
      ctx.stroke();
    }

    // Front half of orbital rings
    for (const r of rings) drawRingSegment(r, t, cx, cy, scale, 'front');

    // Draw front orbs (in front of crystal)
    for (const o of orbsProjected) if (o.p[2] >= 0) drawOrb(o.orb, o.pr, true);

    // Front ambient particles
    for (const pt of projParticles) {
      if (pt.p[2] < 0) continue;
      ctx.globalAlpha = pt.alpha * 0.9;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.pr.x, pt.pr.y, Math.max(1.0, pt.size * 1.15 * (fov / (pt.p[2] + fov))), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    rafId = requestAnimationFrame(frame);
  }

  rafId = requestAnimationFrame(frame);

  return () => {
    destroyed = true;
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
    window.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointerup', onPointerUp);
  };
}
