import * as THREE from 'three';

const TAU=Math.PI*2;
const wrap=a=>((a%TAU)+TAU)%TAU;
const EPS=1e-8;

/**
 * Build the rendered perimeter of the union of the real ring segments. The
 * physics boxes remain unchanged; this removes overlapping coplanar top faces
 * (and their competing UVs) without replacing the collision shape.
 */
export function ringBoundary(ring) {
  const {radius,width,segments}=ring;
  const offset=ring.angleOffset??0, halfW=width/2;
  const halfL=TAU*radius/segments*1.06/2;
  const centers=Array.from({length:segments},(_,i)=>offset+i/segments*TAU);
  const corners=centers.map(a=>{
    const c=Math.cos(a),s=Math.sin(a);
    return [[-halfW,-halfL],[halfW,-halfL],[halfW,halfL],[-halfW,halfL]].map(([x,z])=>
      [(radius+x)*c-z*s,(radius+x)*s+z*c]);
  });
  const angles=[];
  // Include all actual corner rays and every crossing of adjacent box edges.
  // Between these breakpoints each silhouette is a straight, original face.
  for(const quad of corners)for(const p of quad)angles.push(wrap(Math.atan2(p[1],p[0])));
  const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
  const subtract=(a,b)=>[a[0]-b[0],a[1]-b[1]];
  for(let i=0;i<segments;i++){
    const a=corners[i],b=corners[(i+1)%segments];
    for(let j=0;j<4;j++)for(let k=0;k<4;k++){
      const p=a[j],q=b[k],r=subtract(a[(j+1)%4],p),s=subtract(b[(k+1)%4],q);
      const den=cross(r,s);if(Math.abs(den)<EPS)continue;
      const t=cross(subtract(q,p),s)/den,u=cross(subtract(q,p),r)/den;
      if(t>=-EPS&&t<=1+EPS&&u>=-EPS&&u<=1+EPS){
        const x=p[0]+t*r[0],z=p[1]+t*r[1];angles.push(wrap(Math.atan2(z,x)));
      }
    }
  }
  // Also sample radial directions between corners for robust floating point
  // boundaries and bounded silhouette fidelity ([~8, ~14] points/segment).
  for(let i=0;i<segments*8;i++)angles.push(wrap(offset+i/(segments*8)*TAU));
  angles.sort((a,b)=>a-b);
  const unique=angles.filter((a,i)=>i===0||a-angles[i-1]>EPS);
  return unique.map(angle=>{
    let inner=Infinity,outer=-Infinity;
    for(const center of centers){
      const delta=angle-center,c=Math.cos(delta),s=Math.abs(Math.sin(delta));
      if(c<=0)continue;
      const a=(radius-halfW)/c;
      const b=Math.min((radius+halfW)/c,s>EPS?halfL/s:Infinity);
      if(b+EPS<a)continue;
      inner=Math.min(inner,a);outer=Math.max(outer,b);
    }
    // Segment boxes deliberately overlap; every polar direction has both
    // endpoints. Fail fast rather than render an unrelated fallback shape.
    if(!Number.isFinite(inner)||!Number.isFinite(outer)||outer+EPS<inner)throw new Error('Invalid ring outline');
    return {angle,inner,outer};
  });
}

export function makeRingArt(ring,material){
  const outline=ringBoundary(ring),top=ring.top,bottom=ring.top-.9;
  const positions=[],uvs=[],indices=[];
  const point=(sample,boundary,y)=>[Math.cos(sample.angle)*sample[boundary],y,Math.sin(sample.angle)*sample[boundary]];
  // Shared world-plane UVs prevent stretched, rotating tread tiles. A texture
  // repeat of 3 produces a full 128px atlas every 8 metres in world space.
  const quad=(points,textureCoords)=>{
    const start=positions.length/3;
    for(const p of points)positions.push(...p);
    for(const uv of textureCoords)uvs.push(...uv);
    indices.push(start,start+1,start+2,start,start+2,start+3);
  };
  const planarUV=points=>points.map(([x,,z])=>[x/24,z/24]);
  let outerU=0,innerU=0;
  for(let i=0;i<outline.length;i++){
    const a=outline[i],b=outline[(i+1)%outline.length];
    const ai=point(a,'inner',top),ao=point(a,'outer',top);
    const bi=point(b,'inner',top),bo=point(b,'outer',top);
    const aib=point(a,'inner',bottom),aob=point(a,'outer',bottom);
    const bib=point(b,'inner',bottom),bob=point(b,'outer',bottom);
    const topQuad=[ai,bi,bo,ao],bottomQuad=[aib,aob,bob,bib];
    quad(topQuad,planarUV(topQuad));quad(bottomQuad,planarUV(bottomQuad));
    const nextOuter=outerU+Math.hypot(bo[0]-ao[0],bo[2]-ao[2])/24;
    const nextInner=innerU+Math.hypot(bi[0]-ai[0],bi[2]-ai[2])/24;
    quad([ao,bo,bob,aob],[[outerU,.3],[nextOuter,.3],[nextOuter,0],[outerU,0]]);
    quad([ai,aib,bib,bi],[[innerU,.3],[innerU,0],[nextInner,0],[nextInner,.3]]);
    outerU=nextOuter;innerU=nextInner;
  }
  const geometry=new THREE.BufferGeometry();
  geometry.name='RING_VISUAL_UNION';
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere();geometry.computeBoundingBox();
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='RING_SURFACE';mesh.castShadow=true;mesh.receiveShadow=true;
  mesh.userData.visualOnly=true;mesh.raycast=()=>{};
  return mesh;
}
