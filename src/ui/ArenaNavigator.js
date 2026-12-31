import { resolveMapConfig } from '../configs/mapConfigs.js';

const finite = value => Number.isFinite(value);
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const coords = p => Array.isArray(p) ? { x: p[0], y: p[1], z: p[2] } : p;
const valid = p => p && finite(p.x) && finite(p.z);

// A schematic, not a pathfinder. Vertical levels and shifting geometry are
// intentionally omitted; distance is straight-line, never a traversable route.
export function projectArenaPoint(map, point, size = 160) {
  const pos = coords(point);
  if (!valid(pos)) return null;
  const radius = Math.max(1, Number(map?.bounds?.radius) || 60, Number(map?.foundation?.size?.[0])/2 || 0, Number(map?.foundation?.size?.[2])/2 || 0);
  const half = size / 2;
  const scale = (half - 9) / radius;
  return { x: clamp(half + pos.x * scale, 4, size - 4), y: clamp(half + pos.z * scale, 4, size - 4), scale };
}

export function objectiveReadout(position, target, yaw = 0) {
  const p = coords(position), t = coords(target);
  if (!valid(p) || !valid(t)) return null;
  const dx = t.x - p.x, dz = t.z - p.z;
  const distance = Math.round(Math.hypot(dx, dz));
  const vertical = finite(p.y) && finite(t.y) ? t.y - p.y : 0;
  let bearing = Math.atan2(-dx, -dz) - (finite(yaw) ? yaw : 0);
  bearing = Math.atan2(Math.sin(bearing), Math.cos(bearing));
  return { distance, bearing, elevation: Math.abs(vertical) >= 2.5 ? (vertical > 0 ? 'выше' : 'ниже') : 'тот же уровень' };
}

export class ArenaNavigator {
  constructor(root) {
    this.root = root;
    if (!root?.ownerDocument) return;
    const node = root.ownerDocument.createElement('aside');
    node.className = 'arena-navigator';
    node.setAttribute('aria-label', 'Схема арены');
    node.innerHTML = '<header><span>Схема арены</span><small>N ↑</small></header><canvas width="160" height="160" aria-hidden="true"></canvas><div class="navigator-readout"><b>Нет активной точки</b><small>Положение игрока · схематично</small></div>';
    this.panel = node;
    this.canvas = node.querySelector('canvas');
    this.label = node.querySelector('.navigator-readout b');
    this.detail = node.querySelector('.navigator-readout small');
    this.ctx = this.canvas?.getContext('2d');
    root.append(node);
  }

  update({ mapId, position, yaw = 0, target = null, alternatives = [], raidMarkers=[] } = {}) {
    if (!this.ctx || !valid(coords(position))) return;
    const map = resolveMapConfig(mapId);
    const ctx = this.ctx, size = this.canvas.width, center = size / 2;
    const player = projectArenaPoint(map, position, size);
    const mark = projectArenaPoint(map, target, size);
    if (!player) return;
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.fillStyle = '#08131b'; ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#233b49'; ctx.lineWidth = 1;
    for (let n = 20; n < size; n += 20) {
      ctx.beginPath(); ctx.moveTo(n, 0); ctx.lineTo(n, size); ctx.moveTo(0, n); ctx.lineTo(size, n); ctx.stroke();
    }
    const scale = player.scale;
    ctx.strokeStyle = '#668b9f';
    ctx.fillStyle = '#304958';
    if (map.foundation?.shape === 'box') {
      const [w,,d] = map.foundation.size;
      ctx.strokeRect(center - w*scale/2, center - d*scale/2, w*scale, d*scale);
    } else {
      ctx.beginPath(); ctx.arc(center, center, (map.bounds.radius || 60) * scale, 0, Math.PI*2); ctx.stroke();
    }
    for (const ring of map.rings ?? []) {
      ctx.beginPath(); ctx.arc(center, center, ring.radius * scale, 0, Math.PI*2);
      ctx.strokeStyle = ring.top > 1 ? '#4c687b' : '#354e5b';
      ctx.lineWidth = Math.max(1, ring.width*scale); ctx.stroke();
    }
    ctx.lineWidth = 1;
    for (const box of map.geometryBoxes ?? []) {
      if (!box.position || !box.size) continue;
      const p = projectArenaPoint(map, box.position, size);
      if (!p) continue;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(-(box.rotation?.[1] ?? box.rotationY ?? 0));
      ctx.fillStyle = box.role === 'boundary' ? '#3d5260' : box.role === 'surface' || box.surface ? '#40586a' : '#617685';
      ctx.fillRect(-box.size[0]*scale/2, -box.size[2]*scale/2, box.size[0]*scale, box.size[2]*scale);
      ctx.restore();
    }
    if (map.rift) {
      // Navigation is schematic: only known public layout objects appear. Hidden
      // optional routes and undiscovered secrets are intentionally not exposed.
      ctx.strokeStyle='#75c9d1';
      for(const pad of [...(map.traversal?.launchPads??[]),...(map.traversal?.speedBoosters??[])]){
        const p=projectArenaPoint(map,pad.position,size);if(!p)continue;
        ctx.strokeRect(p.x-2,p.y-2,4,4);
      }
    }
    const branches=Array.isArray(alternatives)?alternatives.filter(a=>['archive','resonance'].includes(a?.id)&&valid(coords(a.position))).slice(0,2):[];
    for (const branch of branches) {
      const p=projectArenaPoint(map,branch.position,size);if(!p)continue;
      ctx.fillStyle=branch.id==='archive'?'#67f5ff':'#d66cff';ctx.strokeStyle='#08131b';ctx.lineWidth=2;
      ctx.beginPath();ctx.rect(p.x-5,p.y-5,10,10);ctx.fill();ctx.stroke();
      ctx.font='bold 8px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#08131b';ctx.fillText(branch.id==='archive'?'A':'R',p.x,p.y+.5);
    }
    const markers=(Array.isArray(raidMarkers)?raidMarkers:[]).filter(m=>m.visible&&m.active&&['cache','artifact','exit'].includes(m.type)&&valid(coords(m.position))).slice(0,20);
    for(const entry of markers){
      const p=projectArenaPoint(map,entry.position,size);if(!p)continue;
      ctx.fillStyle=entry.type==='cache'?'#61ffc5':entry.type==='artifact'?'#c0adff':'#ff963f';ctx.strokeStyle='#07131b';ctx.lineWidth=1.5;
      ctx.beginPath();if(entry.type==='exit')ctx.rect(p.x-4,p.y-4,8,8);else ctx.arc(p.x,p.y,entry.type==='artifact'?4:3.5,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
    if (mark && !branches.length&&!markers.length) {
      ctx.strokeStyle = '#ffcb77'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(mark.x, mark.y, 6, 0, 2*Math.PI); ctx.stroke();
      ctx.fillStyle = '#ffcb77'; ctx.beginPath(); ctx.arc(mark.x, mark.y, 2, 0, 2*Math.PI); ctx.fill();
    }
    ctx.save(); ctx.translate(player.x, player.y); ctx.rotate(-(finite(yaw) ? yaw : 0));
    ctx.beginPath(); ctx.moveTo(0,-6); ctx.lineTo(4,5); ctx.lineTo(0,3); ctx.lineTo(-4,5); ctx.closePath();
    ctx.fillStyle = '#a4f5ea'; ctx.strokeStyle = '#10242d'; ctx.fill(); ctx.stroke(); ctx.restore();
    ctx.restore();
    const readout = objectiveReadout(position, target, yaw);
    this.label.textContent = markers.length ? 'Рейд · активные точки' : branches.length ? 'Выбор маршрута · A / R' : readout ? `Цель · ${readout.distance} м` : 'Нет активной точки';
    this.detail.textContent = markers.length ? 'Зелёный: тайник · фиолетовый: запись · янтарный: выход' : branches.length ? branches.map(b=>`${b.id==='archive'?'Архив':'Резонанс'}: ${objectiveReadout(position,b.position,yaw)?.distance??0} м`).join(' · ') : readout ? `По прямой · ${readout.elevation}` : 'Положение игрока · схематично';
  }

  dispose() {
    this.panel?.remove();
    this.ctx = null;
  }
}
