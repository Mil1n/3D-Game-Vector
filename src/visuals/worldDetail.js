// The playable space is not enlarged or littered with invisible blockers.
// These are surface graphics: broad routes, painted utility pads and
// equipment details on the existing collision surfaces. They reuse the
// existing scenery plane batches and low/medium/high quality tiers.
const TAU=Math.PI*2;
const palette={
  'null-grid':{pattern:'circuit',lane:4.7},
  'sky-foundry':{pattern:'duct',lane:6},
  'sunken-relay':{pattern:'cargo',lane:7},
  'night-district':{pattern:'street',lane:7.8},
  'iron-foundry':{pattern:'duct',lane:8},
  'frost-station':{pattern:'lab',lane:6.4},
  'orbital-rift':{pattern:'dock',lane:7.2},
};

export function buildWorldDetail(scenery) {
  const {config}=scenery,theme=palette[config.id];
  if(!theme)return;
  const {foundation}=config;
  // Limit *total* scene instances, including original architecture and
  // skyline. All added work stays in pre-existing plane batches.
  const baseline=[...scenery.batches.values()].reduce((n,b)=>n+b.items.length,0);
  let budget=Math.max(0,Math.min(560,2970-baseline));
  const stats={pattern:theme.pattern,added:0,floor:0,facade:0,cover:0,base:0,detail:0};
  const top=foundation.y+foundation.depth/2;
  const floorY=top+.036;
  const hazards=(config.hazards?.zones??[]).map(z=>({p:z.position,r:z.radius+1.25}));
  for(const pad of config.traversal?.launchPads??[])hazards.push({p:pad.position,r:pad.radius+1.25});
  for(const pad of config.traversal?.speedBoosters??[])hazards.push({p:pad.position,r:Math.hypot(...pad.size)/2+1});
  const piece=(kind,tier,material,p,size,r=[0,0,0],face=null)=>{
    if(!budget||(config.id==='night-district'&&kind==='floor'&&budget<84)||(config.id==='night-district'&&kind==='cover'&&budget<60))return;
    budget--;stats.added++;stats[kind]++;stats[tier]++;
    scenery._piece(tier,material,p,size,r,'box',face);
  };
  // World footprint and live trigger exclusions. This keeps painted paths
  // away from gameplay markers and avoids any confusion with charge zones.
  const validFloor=(x,z,w,d,a)=>{
    const c=Math.cos(a),s=Math.sin(a);
    for(const dx of [-w/2,w/2])for(const dz of [-d/2,d/2]){
      const px=x+c*dx+s*dz,pz=z-s*dx+c*dz;
      if(foundation.shape==='disc'){
        if(Math.hypot(px,pz)>=foundation.radius-4)return false;
      }else if(Math.abs(px)>=foundation.size[0]/2-2||Math.abs(pz)>=foundation.size[2]/2-2)return false;
    }
    for(const {p,r} of hazards){
      if(Math.abs(p[1]-top)>1.2)continue;
      const dx=p[0]-x,dz=p[2]-z,localX=c*dx-s*dz,localZ=s*dx+c*dz;
      if(Math.hypot(Math.max(0,Math.abs(localX)-w/2),Math.max(0,Math.abs(localZ)-d/2))<r)return false;
    }
    return true;
  };
  const paint=(tier,material,x,z,w,d,a=0,lift=0)=>{
    if(validFloor(x,z,w,d,a))piece('floor',tier,material,[x,floorY+lift,z],[w,.008,d],[0,a,0]);
  };
  const lane=(x,z,length,angle,width=theme.lane)=>{
    const c=Math.cos(angle),s=Math.sin(angle),stride=10;
    // Large, visibly distinct inlaid walking/street surfaces instead of a
    // featureless expanse. No raised edges, road barriers or extra geometry.
    const count=Math.ceil(length/stride),span=length/count;
    for(let i=0;i<count;i++){
      const dz=(i+.5-count/2)*span,px=x+s*dz,pz=z+c*dz;
      if(!validFloor(px,pz,width,span-.04,angle))continue;
      paint('base','dark',px,pz,width,span-.04,angle,0);
      for(const sign of [-1,1]){
        const side=sign*(width/2-.28);
        paint('base','stripe',px+c*side,pz-s*side,.10,span-.32,angle,.007);
      }
      if(theme.pattern==='street'||theme.pattern==='cargo'){
        paint('detail','light',px,pz,.085,span*.42,angle,.009);
      }else if(theme.pattern==='duct'){
        for(const sign of [-1,1])paint('detail','stripe',px+c*sign*.78,pz-s*sign*.78,.15,span-.24,angle,.009);
      }else if(theme.pattern==='lab'){
        paint('detail','stripe',px,pz,width*.47,.11,angle,.009);
      }else{
        paint('detail','trim',px,pz,.055,span*.50,angle,.009);
      }
    }
  };
  // Rectangular inlaid maintenance/loading pads. Border, corners, center
  // grate and a few graphic dividers read from player height and overhead.
  const pad=(x,z,w,d,angle=0)=>{
    if(!validFloor(x,z,w,d,angle))return;
    const c=Math.cos(angle),s=Math.sin(angle),at=(tier,material,dx,dz,sx,sz,lift=.016)=>
      paint(tier,material,x+c*dx+s*dz,z-s*dx+c*dz,sx,sz,angle,lift);
    at('base','stripe',0,0,w,d,.003);
    at('base','dark',0,0,w-.42,d-.42,.008);
    for(const side of [-1,1]){
      at('base','light',side*(w/2-.28),0,.085,d*.82);
      at('detail','trim',0,side*(d/2-.28),w*.58,.07);
    }
    if(theme.pattern==='cargo'||theme.pattern==='duct'){
      for(let j=0;j<4;j++)at('detail','stripe',0,(j-1.5)*d*.18,w*.62,.10);
    }else if(theme.pattern==='dock'){
      for(const side of [-1,1])at('detail','light',side*w*.22,0,.11,d*.62);
      at('detail','trim',0,0,w*.5,.08);
    }else if(theme.pattern==='lab'){
      for(let j=0;j<3;j++)at('detail','light',(j-1)*w*.22,0,.08,d*.60);
    }else{
      at('detail','stripe',0,0,w*.55,d*.36);
      at('detail','trim',0,0,w*.21,.055,.022);
    }
  };

  if(foundation.shape==='disc'){
    // Spokes and utility reservations are painted on the actual low deck
    // between ring platforms, not on their upper collision surfaces.
    const r=foundation.radius;
    const count=config.sectors.count;
    for(let i=0;i<count;i++){
      const heading=(i+.38)/count*TAU,angle=Math.PI/2-heading;
      lane(Math.cos(heading)*r*.54,Math.sin(heading)*r*.54,r*.63,angle);
      const a=(i+.74)/count*TAU;
      pad(Math.cos(a)*r*.83,Math.sin(a)*r*.83,6.6,4.2,Math.PI/2-a);
      pad(Math.cos(a)*r*.34,Math.sin(a)*r*.34,5.4,4.4,Math.PI/2-a);
    }
  }else{
    const w=foundation.size[0],d=foundation.size[2],rift=config.rift;
    // Cross routes authored in relation to each footprint; wide, muted
    // street strips and loading decks connect the real blocks and corridors.
    if(theme.pattern==='cargo'){
      lane(-w*.39,0,d*.74,0,6.8);lane(w*.39,0,d*.74,0,6.8);
      lane(0,0,w*.72,Math.PI/2,7);
      lane(0,-d*.39,w*.72,Math.PI/2,5.5);lane(0,d*.39,w*.72,Math.PI/2,5.5);
      for(const x of [-w*.25,w*.25])for(const z of [-d*.18,d*.18])pad(x,z,9,6.8);
    }else if(theme.pattern==='street'){
      // Neon's recognizable road network; split north/south around spire.
      for(const x of [-w*.16,w*.16])for(const z of [-d*.20,d*.31])pad(x,z,11,7.5);
      lane(0,-d*.26,d*.34,0,9);lane(0,d*.26,d*.34,0,9);
      lane(-w*.25,d*.17,w*.36,Math.PI/2,8.5);lane(w*.25,d*.17,w*.36,Math.PI/2,8.5);
      lane(-w*.25,-d*.31,w*.36,Math.PI/2,7.8);lane(w*.25,-d*.31,w*.36,Math.PI/2,7.8);
      for(const x of [-w*.31,w*.31])for(const z of [-d*.04,d*.34])pad(x,z,7,5.5);
    }else{
      lane(0,-d*.26,d*.36,0);lane(0,d*.26,d*.36,0);
      lane(-w*.29,d*.16,w*.32,Math.PI/2,theme.lane);lane(w*.29,d*.16,w*.32,Math.PI/2,theme.lane);
      lane(-w*.39,0,d*.61,0,theme.lane*.72);lane(w*.39,0,d*.61,0,theme.lane*.72);
      for(const x of [-w*.30,w*.30])for(const z of [-d*.31,d*.36])pad(x,z,theme.pattern==='dock'?10:8,5.8);
      if(rift)for(const x of [-w*.13,w*.13])pad(x,d*.32,6.8,5.2);
    }
  }

  // Existing real cover volumes gain top-face vent plates and braces.
  // Never paint a roof ramp, boundary or imaginary block: choose authored
  // cover/structure boxes and use the exact top plane of each.
  const cover=(p,size,angle)=>{
    const [w,h,d]=size;
    if(Math.min(w,d)<1||h<1)return;
    const y=p[1]+h/2+.033,c=Math.cos(angle),s=Math.sin(angle);
    const add=(tier,mat,dx,dz,sx,sz,lift=.0)=>piece('cover',tier,mat,[p[0]+c*dx+s*dz,y+lift,p[2]-s*dx+c*dz],[sx,.008,sz],[0,angle,0]);
    add('base','stripe',0,0,w*.82,d*.82);
    add('detail','dark',0,0,w*.63,d*.58,.006);
    for(const side of [-1,1])add('detail','light',side*w*.29,0,.075,d*.55,.011);
    if(w>3&&d>2){
      for(let j=0;j<3;j++)add('detail','stripe',0,(j-1)*d*.15,w*.42,.09,.012);
    }
  };
  if(config.sectors.coverBands.length){
    for(let sector=0;sector<config.sectors.count;sector++){
      const center=sector/config.sectors.count*TAU;
      for(const band of config.sectors.coverBands){
        const a=center+(band.angleOffset??0);
        cover([Math.cos(a)*band.radius,band.y,Math.sin(a)*band.radius],band.size,-a-Math.PI/2);
      }
    }
  }
  for(const box of config.geometryBoxes.filter(b=>b.role==='cover'&&!b.rotation&&!b.rotationY).slice(0,10))cover(box.position,box.size,0);

  // The larger architecture gets recognizable, theme-specific machinery
  // painted onto its existing faces. Use opposing major faces and keep
  // panels within each physical box's dimensions.
  const landmarks=config.geometryBoxes
    .filter(b=>b.wall&&b.role!=='boundary'&&!b.rotation&&!b.rotationY&&b.size[1]>=2.4&&Math.max(b.size[0],b.size[2])>=5)
    .sort((a,b)=>Math.max(b.size[0],b.size[2])*b.size[1]-Math.max(a.size[0],a.size[2])*a.size[1]).slice(0,5);
  for(const box of landmarks){
    const [w,h,d]=box.size,p=box.position;
    for(const side of [-1,1]){
      const xFace=d>w, span=xFace?d:w,depth=xFace?w:d;
      const a=xFace?side*Math.PI/2:side===1?0:Math.PI;
      const c=Math.cos(a),s=Math.sin(a),z=depth/2+.062;
      const add=(tier,mat,x,y,sx,sy,lift=0)=>piece('facade',tier,mat,[p[0]+c*x+s*(z+lift),p[1]+y,p[2]-s*x+c*(z+lift)],[sx,sy,.009],[0,a,0],[0,0,1]);
      const pw=Math.min(span*.76,9),ph=Math.min(h*.60,4.3);
      add('base','stripe',0,0,pw,ph);
      add('base','dark',0,0,pw-.22,ph-.22,.007);
      if(theme.pattern==='street'){
        // Four lit architectural window bays, with individual glass strips.
        for(let i=0;i<4;i++){const x=(i-1.5)*pw*.22;add('detail','stripe',x,0,pw*.17,ph*.72,.013);add('detail','light',x,ph*.22,pw*.12,.07,.017);}
      }else if(theme.pattern==='duct'){
        // Inset collector manifold: thick horizontal duct bands and elbows.
        for(let i=0;i<3;i++){const y=(i-1)*ph*.24;add('base','light',0,y,pw*.74,.16,.012);add('detail','stripe',0,y-.12,pw*.73,.065,.016);}
        for(const sign of [-1,1])add('detail','trim',sign*pw*.38,0,.10,ph*.66,.019);
      }else if(theme.pattern==='lab'){
        for(let i=0;i<3;i++){const x=(i-1)*pw*.255;add('detail','light',x,0,pw*.20,ph*.44,.012);add('detail','stripe',x,-ph*.31,pw*.17,.08,.019);}
        add('base','trim',0,ph*.34,pw*.72,.075,.016);
      }else if(theme.pattern==='dock'){
        for(let i=0;i<4;i++)add('detail','stripe',(i-1.5)*pw*.21,0,pw*.16,ph*.68,.014);
        for(const sign of [-1,1])add('detail','light',0,sign*ph*.28,pw*.76,.075,.018);
      }else{
        // Cargo / classical equipment labels and louvered vents.
        for(let i=0;i<4;i++)add('detail','stripe',0,(i-1.5)*ph*.16,pw*.67,.095,.012);
        for(const sign of [-1,1])add('detail','trim',sign*pw*.37,0,.075,ph*.60,.018);
      }
      add('base','light',0,-ph*.42,pw*.85,.065,.014);
    }
  }
  scenery.worldDetailStats=Object.freeze(stats);
}

// Real cover and phase doors previously showed only small tiled texture
// seams on their broad surfaces. Paint each collider's existing six faces
// as one complete manufactured unit. No new mesh or material draw call.
export function makeWorldDetailFinish(THREE,config,materials){
  const theme=palette[config.id];if(!theme)return null;
  const N=128,bindings=[];
  function texture(kind){
    const rgba=new Uint8Array(N*N*4),pattern=theme.pattern;
    for(let y=0;y<N;y++)for(let x=0;x<N;x++){
      const n=(x*13+y*7+(x^y)*3+config.id.length)%13,edge=Math.min(x,y,N-1-x,N-1-y);
      let value=185+n;
      // Machine housing outer frame and bolted corners.
      if(edge<3)value=85;
      else if(edge<6)value=246;
      else if(edge<9)value=117;
      const bx=Math.min(Math.abs(x-12),Math.abs(x-115)),by=Math.min(Math.abs(y-12),Math.abs(y-115));
      if(bx*bx+by*by<16)value=66;
      if(bx*bx+by*by<5)value=238;
      if(kind==='door'){
        if(x>15&&x<112&&y>16&&y<111)value=157+n;
        if(Math.abs(x-64)<2)value=78;
        if(Math.abs(x-64)===3)value=244;
        if((x>=20&&x<=24)||(x>=104&&x<=108))value=y>22&&y<105?239:108;
        if(y>54&&y<73&&Math.abs(x-64)>15&&Math.abs(x-64)<28)value=96;
        if(y>59&&y<66&&Math.abs(x-64)>17&&Math.abs(x-64)<26)value=246;
      }else if(pattern==='duct'||pattern==='cargo'){
        // Broad corrugation, vent bank and locking bands.
        if(x>18&&x<110&&y>20&&y<108)value=(Math.floor(x/9)%2?158:193)+n;
        if(y>39&&y<88&&x>27&&x<100)value=y%9<3?74:y%9===3?230:152;
        if(y>17&&y<23||y>104&&y<110)value=228;
      }else if(pattern==='lab'||pattern==='dock'){
        // Precision service-panel recesses and narrow status cells.
        if(x>20&&x<108&&y>24&&y<103)value=138+n;
        if((x>22&&x<61||x>66&&x<106)&&y>29&&y<96)value=191+n;
        if(Math.abs(x-63)<2||y===62)value=77;
        if(y>73&&y<82&&x>26&&x<59)value=x%9<5?240:103;
        if(y>40&&y<45&&x>72&&x<99)value=235;
      }else{
        // Recessed street/electronic cover with a segmented inset screen.
        if(x>16&&x<112&&y>19&&y<109)value=112+n;
        if(x>22&&x<105&&y>25&&y<103)value=157+n;
        if((x%21)<2&&x>22&&x<105&&y>25&&y<103)value=78;
        if(y>81&&y<86&&x>29&&x<99)value=242;
        if(y>36&&y<40&&x>29&&x<52)value=228;
      }
      const i=(y*N+x)*4;rgba[i]=rgba[i+1]=rgba[i+2]=value;rgba[i+3]=255;
    }
    const tex=new THREE.DataTexture(rgba,N,N,THREE.RGBAFormat);
    tex.name='WORLD_DETAIL_'+kind.toUpperCase()+'_'+pattern.toUpperCase()+'_'+config.id.toUpperCase();
    tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
    tex.generateMipmaps=true;tex.minFilter=THREE.LinearMipmapLinearFilter;tex.magFilter=THREE.LinearFilter;
    tex.needsUpdate=true;return tex;
  }
  for(const key of ['cover','door']){
    const material=materials[key];if(!material?.isMeshStandardMaterial)continue;
    const previous=material.map,finish=texture(key);
    material.map=finish;material.needsUpdate=true;bindings.push({material,previous,finish});
  }
  return {bindings,dispose(){
    for(const {material,previous,finish} of bindings){if(material.map===finish){material.map=previous;material.needsUpdate=true;}finish.dispose();}
  }};
}
