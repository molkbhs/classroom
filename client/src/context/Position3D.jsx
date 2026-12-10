import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import readXlsxFile from 'read-excel-file';
import campus from './campus.json';
import { parseRows } from './positions.js';

function label(text, w = 3, size = 30) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d'); g.font = `bold ${size}px sans-serif`; g.textAlign = 'center';
  g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#101828'; g.fillText(text, 128, 42);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c) }));
  s.scale.set(w, w / 4, 1); return s;
}
const box = (w, h, d, color, x, y, z, opacity = 1) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color, transparent: opacity < 1, opacity }));
  m.position.set(x, y, z); return m;
};
const MX = campus.width / 2, MZ = campus.depth / 2;
const SIDE = campus.width + 7; // en vue « tous les étages », les étages sont posés côte à côte (RDC à gauche)
export const FLOOR_NAMES = ['RDC', '1er étage', '2e étage'];

// rows : { student, x, y, floor, confidence, role?, mine? }, coordonnées en mètres
// floor : null = tous les étages, sinon n'affiche que cet étage (posé au sol, vu de plus près)
// economy : rendu allégé (sans anticrénelage, résolution 1x) quand la règle « économie » est appliquée
export function Scene({ rows, economy = false, floor = null, height = 420 }) {
  const host = useRef(), world = useRef();
  useEffect(() => {
    const el = host.current, w = el.clientWidth || 600, h = height;
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 300);
    const single = floor !== null;
    const floors = [...new Set(campus.rooms.map((r) => r.floor))].sort();
    const levelX = (f) => (single ? 0 : (floors.indexOf(f) - (floors.length - 1) / 2) * SIDE);
    const target = new THREE.Vector3(0, 0, 1);
    // recul calculé pour que tout le plan tienne dans la largeur du cadre
    const halfW = single ? MX + 2 : (floors.length * SIDE) / 2, hfov = Math.atan(Math.tan((45 / 2) * Math.PI / 180) * (w / h));
    let dist = Math.max(18, (halfW / Math.tan(hfov)) * 1.08);
    const place = () => { camera.position.set(0, target.y + dist * 0.85, dist * 0.52); camera.lookAt(target); };
    place();
    const renderer = new THREE.WebGLRenderer({ antialias: !economy, alpha: true });
    renderer.setPixelRatio(economy ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h); el.appendChild(renderer.domElement);
    const plan = new THREE.Group(), people = new THREE.Group();
    floors.filter((f) => !single || f === floor).forEach((f) => {
      const x = levelX(f);
      plan.add(box(campus.width + 0.8, 0.15, campus.depth + 0.8, f ? 0xdfe7f5 : 0xe9e4da, x, -0.15, 0)); // dalle de l'étage
      const tag = label(FLOOR_NAMES[f] || `Étage ${f}`, single ? 6 : 8, 44); tag.position.set(x, 1.5, -MZ - 2.4); plan.add(tag);
    });
    campus.rooms.filter((r) => !single || r.floor === floor).forEach((r) => {
      const ox = levelX(r.floor), rw = r.x[1] - r.x[0], rd = r.y[1] - r.y[0], cx = ox + r.x[0] + rw / 2 - MX, cz = r.y[0] + rd / 2 - MZ, y = 0;
      plan.add(box(rw - 0.1, 0.2, rd - 0.1, r.color, cx, y, cz),
        box(rw, 1.1, 0.12, 0x475467, cx, y + 0.55, r.y[0] - MZ), box(0.12, 1.1, rd, 0x475467, ox + r.x[0] - MX, y + 0.55, cz),
        box(rw, 1.1, 0.12, 0x475467, cx, y + 0.55, r.y[1] - MZ, 0.5), box(0.12, 1.1, rd, 0x475467, ox + r.x[1] - MX, y + 0.55, cz, 0.5));
      const name = label(r.name, single ? 4 : 4.6, 36); name.position.set(cx, y + 1.9, cz); plan.add(name);
    });
    plan.add(people); scene.add(plan, new THREE.AmbientLight(0xffffff, 1.6), new THREE.DirectionalLight(0xffffff, 1));
    const draw = () => renderer.render(scene, camera);
    let last = null;
    el.onpointerdown = (e) => { last = e.clientX; el.setPointerCapture(e.pointerId); };
    el.onpointerup = () => { last = null; };
    el.onpointermove = (e) => { if (last === null) return; plan.rotation.y += (e.clientX - last) / 150; last = e.clientX; draw(); };
    el.onwheel = (e) => { e.preventDefault(); dist = Math.min(90, Math.max(12, dist * (e.deltaY > 0 ? 1.1 : 0.9))); place(); draw(); };
    world.current = { people, draw, levelX };
    return () => { renderer.dispose(); el.replaceChildren(); el.onwheel = null; };
  }, [economy, floor, height]);
  useEffect(() => {
    const { people, draw, levelX } = world.current; people.clear();
    rows.filter((r) => floor === null || (r.floor ?? 0) === floor).forEach((r) => {
      const color = r.confidence < 60 ? 0xf79009 : r.mine ? 0xd92d20 : r.role === 'prof' ? 0x12b76a : 0x3445c9, ox = levelX(r.floor ?? 0);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(r.mine ? 0.55 : 0.45), new THREE.MeshLambertMaterial({ color }));
      dot.position.set(ox + r.x - MX, 0.6, r.y - MZ);
      const name = label(r.student, floor === null ? 3 : 2.4, 40); name.position.set(ox + r.x - MX, 1.6, r.y - MZ);
      people.add(dot, name);
    });
    draw();
  }, [rows, economy, floor, height]);
  return <div ref={host} className="scene3d" style={{ touchAction: 'pan-y', cursor: 'grab', height }} role="img" aria-label={`Plan 3D de l'établissement${floor !== null ? ', ' + (FLOOR_NAMES[floor] || '') : ''}. Glissez pour tourner, molette pour zoomer.`} />;
}

// Lecture d'un scénario Excel (feuille Positions : temps, etudiant, etage, x, y, confiance)
export default function ExcelPlayer({ manager }) {
  const [data, setData] = useState([]), [i, setI] = useState(0), [error, setError] = useState(''), [selected, setSelected] = useState('');
  const load = async (file) => {
    try { setData(parseRows(await readXlsxFile(file))); setI(0); setError(''); }
    catch (e) { setError('Fichier illisible. ' + e.message); }
  };
  useEffect(() => { fetch('/positions.xlsx').then((r) => r.blob()).then(load).catch(() => {}); }, []);
  const times = [...new Set(data.map((d) => d.time))], students = [...new Set(data.map((d) => d.student))];
  const rows = data.filter((d) => d.time === times[i] && d.room).map((r) => ({ ...r, mine: r.student === selected }));
  const me = data.find((d) => d.time === times[i] && d.student === selected);
  useEffect(() => { if (selected && manager) manager.set('room', me?.room ?? null, { source: 'excel', confidence: me?.confidence ?? 0 }); }, [manager, selected, i, data]);
  return (
    <div className="stack">
      <label className="field"><span>Importer un fichier Excel (.xlsx)</span><input type="file" accept=".xlsx" onChange={(e) => e.target.files[0] && load(e.target.files[0])} /></label>
      {error && <p className="inline-error" role="alert">{error}</p>}
      <label className="field"><span>Temps : {times[i]}</span><input type="range" min="0" max={Math.max(0, times.length - 1)} value={i} onChange={(e) => setI(+e.target.value)} /></label>
      <label className="field"><span>Étudiant suivi</span><select value={selected} onChange={(e) => setSelected(e.target.value)}><option value="">Aucun</option>{students.map((s) => <option key={s}>{s}</option>)}</select></label>
      <Scene rows={rows} />
      <ul className="plain">{data.filter((d) => d.time === times[i]).map((r) => <li key={r.student}>{r.student} : {r.room ? `${r.room} (confiance ${r.confidence} %)` : 'position inconnue ou hors plan'}</li>)}</ul>
    </div>
  );
}
