import * as THREE from 'three';

const TILE=80,COLS=5,ROWS=8,W=TILE*COLS,H=TILE*ROWS;
const T={metal:0,lamp:1,signal:2,slats:3,planter:4,green:5,kiosk:6,terminal:7,cabinet:8,vent:9,antenna:10,manhole:11,tactile:12,arrow:13,drain:14,poster:15,rug:16,desk:17,vending:18,arcade:19,shuttle:20,glass:21,pod:22,shelter:23,transit:24,bark:25,foliage:26,stall:27,freight:28,wayfinder:29,facade:30,roof:31,marquee:32,screen:33,column:34,paving:35,parking:36,industrial:37,lab:38,dock:39};
const FONT={
  A:['01110','10001','10001','11111','10001','10001','10001'],C:['01111','10000','10000','10000','10000','10000','01111'],D:['11110','10001','10001','10001','10001','10001','11110'],
  E:['11111','10000','10000','11110','10000','10000','11111'],F:['11111','10000','10000','11110','10000','10000','10000'],G:['01111','10000','10000','10011','10001','10001','01111'],
  H:['10001','10001','10001','11111','10001','10001','10001'],I:['11111','00100','00100','00100','00100','00100','11111'],K:['10001','10010','10100','11000','10100','10010','10001'],
  L:['10000','10000','10000','10000','10000','10000','11111'],M:['10001','11011','10101','10101','10001','10001','10001'],N:['10001','11001','11001','10101','10011','10011','10001'],
  O:['01110','10001','10001','10001','10001','10001','01110'],P:['11110','10001','10001','11110','10000','10000','10000'],R:['11110','10001','10001','11110','10100','10010','10001'],
  S:['01111','10000','10000','01110','00001','00001','11110'],T:['11111','00100','00100','00100','00100','00100','00100'],U:['10001','10001','10001','10001','10001','10001','01110'],
  V:['10001','10001','10001','10001','10001','01010','00100'],Y:['10001','10001','01010','00100','00100','00100','00100'],X:['10001','10001','01010','00100','01010','10001','10001'],
  B:['11110','10001','10001','11110','10001','10001','11110'],J:['00111','00010','00010','00010','10010','10010','01100'],Q:['01110','10001','10001','10001','10101','10010','01101'],Z:['11111','00001','00010','00100','01000','10000','11111'],
  '0':['01110','10001','10011','10101','11001','10001','01110'],'7':['11111','00001','00010','00100','01000','01000','01000'],
  ' ':['00000','00000','00000','00000','00000','00000','00000'],
};
const clamp=n=>Math.max(0,Math.min(255,Math.round(n)));
function random(n){n=Math.imul(n^(n>>>16),0x45d9f3b);n=Math.imul(n^(n>>>16),0x45d9f3b);return ((n^(n>>>16))>>>0)/4294967295;}
const C={metal:[50,66,79],dark:[25,37,48],edge:[110,135,150],silver:[151,171,180],green:[56,132,99],mint:[98,233,200],amber:[255,190,103],purple:[158,109,245],blue:[73,177,244],cream:[218,210,177],wood:[130,92,69]};

function buildAtlas(){
  const color=new Uint8Array(W*H*4),glow=new Uint8Array(W*H*4);
  function put(tile,x,y,c,e=[0,0,0],a=255){
    if(x<0||y<0||x>=TILE||y>=TILE)return;
    const px=tile%COLS*TILE+x,py=Math.floor(tile/COLS)*TILE+y,i=(py*W+px)*4;
    for(let k=0;k<3;k++){color[i+k]=clamp(c[k]);glow[i+k]=clamp(e[k]);}
    color[i+3]=glow[i+3]=a;
  }
  const text=(tile,label,y,c,e=c)=>{
    const scale=1,xx=Math.round((TILE-label.length*6)/2);
    for(let i=0;i<label.length;i++){
      const g=FONT[label[i]]??FONT[' '];
      for(let j=0;j<7;j++)for(let k=0;k<5;k++)if(g[j][k]==='1')put(tile,xx+i*6+k*scale,y+6-j,c,e);
    }
  };
  for(let tile=0;tile<COLS*ROWS;tile++)for(let y=0;y<TILE;y++)for(let x=0;x<TILE;x++){
    const u=x/TILE,v=y/TILE,n=(random(x+y*TILE+tile*9317)-.5)*9;
    let c=C.metal,e=[0,0,0],a=255;
    const border=x<3||x>76||y<3||y>76;
    switch(tile){
      case T.metal:
        c=border?C.dark:(x%16===0||y%24===0?C.edge:C.metal);break;
      case T.lamp:
        c=border?C.metal:y%12<1?[151,205,202]:[190,236,227];e=border?[0,0,0]:[146,245,219];break;
      case T.signal:{
        c=border?C.edge:C.dark;
        const colors=[[233,100,81],[247,175,65],[79,220,146]];
        for(let i=0;i<3;i++){const r=Math.hypot(x-40,y-(18+i*22));if(r<8){c=colors[i];e=colors[i].map(v=>v*.72);}else if(r<10)c=[15,23,29];}
        break;}
      case T.slats:
        c=border?C.metal:y%12<2?C.dark:C.wood.map((v,k)=>v+(y%12)*1.3+(k===0?12:0));break;
      case T.planter:
        c=y>64?C.edge:y<8?C.dark:x%20<2?[104,118,123]:[123,139,145];break;
      case T.green:{
        const grass=random(x*199+y*31+733);c=grass>.91?[160,183,96]:grass>.53?[57,104,75]:[39,82,57];
        if(border)c=[112,132,137];break;}
      case T.kiosk:
        c=border?C.edge:C.dark;
        if(y>63&&x>5&&x<75){c=C.mint;e=C.mint.map(v=>v*.52);}
        if(y>26&&y<57&&x>8&&x<60){c=[41,89,109];e=[8,38,43];if(x%13<3||y%10<2)c=C.blue;}
        if(x>64&&y>16&&y<57){c=y%8<3?C.amber:C.metal;e=y%8<3?C.amber.map(v=>v*.6):[0,0,0];}
        if(y<18&&x>10&&x<70)c=C.edge;break;
      case T.terminal:
        c=border?C.edge:C.dark;
        if(x>7&&x<65&&y>24&&y<68){c=[30,71,82];e=[9,45,46];if((y%9<2&&x>14&&x<50)||(x>52&&y%7<2)){c=C.mint;e=C.mint.map(v=>v*.7);}}
        if(y>7&&y<20&&x>9&&x<72){c=(x%8<5&&y%6<4)?C.edge:C.metal;}
        if(x>67&&y>30&&y<66){c=C.amber;e=C.amber.map(v=>v*.35);}break;
      case T.cabinet:
        c=border?C.edge:y%22<3?C.dark:[83,103,116];
        if(x>30&&x<52&&y%22>14&&y%22<18)c=C.silver;break;
      case T.vent:
        c=border?C.edge:(y%8<2?C.dark:y%8<4?C.silver:C.metal);
        if(x===7||x===72)c=C.edge;break;
      case T.antenna:
        c=border?C.dark:x%20<3?C.edge:C.metal;
        if(y>61&&x>20&&x<60){c=C.amber;e=C.amber.map(v=>v*.45);}break;
      case T.manhole:{
        const r=Math.hypot(x-40,y-40);a=r<36?255:0;
        c=r>31?C.dark:r>27?C.edge:((x%10<2||y%10<2)?C.dark:[87,106,115]);
        if(r<19&&r>15)c=C.edge;break;}
      case T.tactile:
        c=[144,132,101];
        if(Math.hypot(x%13-6.5,y%13-6.5)<3.1)c=[181,171,135];break;
      case T.arrow:{
        const shaft=Math.abs(x-40)<5&&y>8&&y<49,head=y>=34&&y<68&&Math.abs(x-40)<(68-y)*.54;
        c=C.cream;a=(shaft||head)?255:0;break;}
      case T.drain:
        c=x<5||x>74||y<5||y>74?C.edge:y%12<5?C.dark:[80,100,109];break;
      case T.poster:
        c=border?C.edge:C.dark;
        if(y>54&&y<74){c=C.blue;e=C.blue.map(v=>v*.3);}
        if(y>16&&y<49&&x>12&&x<68){c=(x%14<3||y%11<2)?C.edge:[45,85,102];e=[5,24,31];}
        if(y<12)c=C.mint;break;
      case T.rug:
        c=border?C.edge:((x%20===0||y%20===0)?[63,86,98]:[39,57,70]);break;
      case T.desk:
        c=border?C.edge:[79,99,113];
        if(x>4&&x<76&&y>9&&y<23)c=y%6===0?C.dark:C.silver;
        if(x>20&&x<60&&y>33&&y<65){c=[33,75,91];if(y%8<2){c=C.mint;e=C.mint.map(v=>v*.38);}}
        break;
      case T.vending:
        c=border?C.edge:C.dark;
        if(y>58&&y<74&&x>7&&x<73){c=[63,155,168];e=[46,190,201];}
        if(x>9&&x<58&&y>20&&y<57){const row=Math.floor(y/9),col=Math.floor(x/10),u=x%10,v=y%9;
          c=u>2&&u<8&&v>1&&v<8?[C.amber,C.mint,C.blue,C.purple][(row+col)%4]:[24,47,63];}
        if(x>62&&y>24&&y<44){c=C.mint;e=[45,120,105];}
        if(y>8&&y<17&&x>8&&x<68)c=C.edge;break;
      case T.shuttle:
        c=border?[27,49,61]:[106,143,153];
        if(y<16)c=[38,54,67];
        if(y>54&&y<63){c=[49,225,209];e=[19,98,90];}
        if(x>13&&x<66&&y>20&&y<46){c=[81,114,124];if(y<24||y>42)c=[141,180,185];}
        if(x%23<2&&y>4&&y<53)c=[57,83,94];
        if(x>4&&x<12&&y>31&&y<42){c=C.amber;e=[145,68,22];}
        break;
      case T.glass:
        c=border?[29,49,61]:(y<8?[64,103,116]:[18,52,81]);
        if(x%26<3||y<6||y>72)c=[79,115,133];
        if(Math.abs(x+y-94)<4||Math.abs(x+y-106)<1)c=[86,154,181];
        if(y>65&&x>4&&x<74){c=[100,231,237];e=[22,90,104];}
        break;
      case T.pod:
        c=border?C.metal:y%12<3?[31,55,66]:[57,83,94];
        if(y>28&&y<45&&x>6&&x<73){c=[76,230,212];e=[31,122,107];}
        break;
      case T.shelter:
        c=border?[48,81,91]:[68,118,132];
        if(y<15||x%19<2)c=[47,79,91];
        if(y>50&&y<62){c=[138,243,235];e=[37,118,102];}
        break;
      case T.transit:
        c=border?C.edge:[17,48,68];
        if(y>60&&y<72){c=[56,187,190];e=[19,71,81];}
        if(y>13&&y<49&&x>8&&x<72){c=y%9<2?C.mint:[36,82,94];e=[7,26,34];}
        if(y<9)c=C.amber;
        break;
      case T.bark:
        c=border?[44,46,41]:[91+(x%13)*1.3,70+(x%13),49+(x%13)*.5];
        if(x%9<2)c=[67,51,39];
        break;
      case T.foliage:{
        const n=random(x*781+y*331+99);
        c=n>.92?[126,176,77]:n>.71?[83,145,67]:n>.39?[48,105,66]:[25,69,55];
        if((x+y)%17<2)c=[71,125,66];
        break;}
      case T.stall:
        c=border?C.dark:[93,119,118];
        if(y>50)c=x%20<10?[220,166,88]:[53,134,143];
        if(y>22&&y<47&&x>9&&x<72){c=(x%15<3||y%12<3)?C.dark:[88,155,155];e=[4,17,17];}
        if(y<12)c=C.wood;
        break;
      case T.freight:
        c=border?[35,48,58]:[124,98,65];
        if(x%13<3||y%26<3)c=[88,71,52];
        if(y>49&&y<55)c=(x+y)%18<8?[239,182,89]:[28,43,47];
        if(y>12&&y<29&&x>12&&x<65)c=[162,155,119];
        break;
      case T.wayfinder:
        c=border?C.edge:[22,47,63];
        if(y>60&&y<74)c=C.mint;
        if(y>20&&y<48&&((x+y)%15<3||x>60))c=[90,176,186];
        if(y<10)c=C.amber;
        e=y>60&&y<74?[15,65,58]:[0,0,0];
        break;
      case T.facade:{
        // Four window bays and two floors within one facade panel.
        const h=y%35,k=x%19,frame=k<3||h<5||y<5||y>75;
        c=border?[83,118,133]:frame?[52,78,94]:[24,56,81];
        if(!frame&&((Math.floor(x/19)+Math.floor(y/35))%3!==1)){c=[105,158,173];e=[26,64,76];}
        if(y>70)c=[58,115,137];
        break;}
      case T.roof:
        c=border?[39,65,75]:(x%16<2||y%20<2?[62,84,94]:[87,111,118]);
        if(y>68&&y<73){c=[111,205,202];e=[32,96,98];}break;
      case T.marquee:
        c=border?[68,98,112]:[19,45,65];
        if(y<12||y>66){c=C.mint;e=[37,116,102];}
        if(y>17&&y<45&&x>7&&x<73){c=(x%13<3||y%8<2)?[92,157,167]:[30,65,88];e=[9,35,46];}break;
      case T.screen:
        c=border?[56,82,99]:[17,35,61];
        if(y>55&&x>5&&x<75){c=[76,203,219];e=[33,112,137];}
        if(y>14&&y<48&&x>8&&x<72){c=(x%19<4||y%12<2)?[92,151,183]:[38,69,106];e=[9,34,60];}
        if(y<9){c=C.amber;e=[76,41,12];}break;
      case T.column:
        c=border?[39,58,66]:[110,134,141];
        if(x>23&&x<56)c=[76,99,113];
        if(x>34&&x<45&&y>9&&y<70){c=[101,226,217];e=[31,91,85];}
        if(y<8||y>72)c=[58,80,91];
        break;
      case T.paving:{
        const row=Math.floor(y/20),xx=(x+(row%2)*10)%20;
        c=xx<2||y%20<2?[53,72,78]:[111+row*2,130+row*2,136+row*2];
        if(x<3||x>76||y<3||y>76)c=[89,115,126];break;}
      case T.parking:
        c=[59,78,89];
        if(x<3||x>76||y<3||y>76)c=[179,193,179];
        if((y<13||y>67)&&((x+y)%18<8))c=[198,162,94];
        if(x>37&&x<43)c=[126,154,157];break;
      case T.industrial:
        c=border?[55,59,63]:[94,100,103];
        if(x%15<3||y%25<3)c=[45,58,65];
        if(y>40&&y<54)c=(x+y)%18<9?[220,140,63]:[40,50,53];
        if(y>8&&y<27&&x>8&&x<72)c=y%6<2?[43,54,60]:[137,148,151];
        break;
      case T.lab:
        c=border?[58,93,110]:[145,179,187];
        if(x%26<3||y%25<3)c=[65,101,120];
        if(y>47&&y<65&&x>8&&x<72){c=[39,104,144];e=[14,44,70];}
        if(y>16&&y<25)c=[97,213,218];break;
      case T.dock:
        c=border?[44,53,79]:[97,101,127];
        if(x%16<2||y%22<3)c=[54,58,86];
        if(y>55&&y<71){c=[177,134,224];e=[48,33,90];}
        if(y>11&&y<23)c=[52,70,102];
        break;
      case T.arcade:
        c=border?C.edge:C.dark;
        if(y>60&&x>6&&x<74){c=C.purple;e=C.purple.map(v=>v*.6);}
        if(x>10&&x<70&&y>29&&y<59){c=[49,58,98];if((x%18<5||y%14<4)&&y<49){c=C.mint;e=C.mint.map(v=>v*.6);}}
        if(y>12&&y<22){c=x>45&&x<55?C.amber:x>25&&x<34?C.blue:C.metal;}break;
    }
    put(tile,x,y,c.map(k=>k+n),e,a);
  }
  text(T.kiosk,'METRO',66,C.dark,[0,0,0]);text(T.terminal,'INFO',59,C.mint,C.mint.map(v=>v*.4));
  text(T.poster,'CITY 07',59,C.dark,[0,0,0]);text(T.vending,'SERVICE',64,C.dark,[0,0,0]);
  text(T.arcade,'ARCADE',65,C.cream,C.purple.map(v=>v*.3));
  text(T.transit,'TRANSIT',62,C.dark,[0,0,0]);text(T.stall,'MARKET',65,C.dark,[0,0,0]);text(T.wayfinder,'DISTRICT',64,C.dark,[0,0,0]);text(T.freight,'CARGO 07',18,C.dark,[0,0,0]);
  text(T.marquee,'SERVICE',64,C.dark,[0,0,0]);text(T.screen,'SECTOR 07',60,C.dark,[0,0,0]);
  const map=(data,name)=>{
    const t=new THREE.DataTexture(data,W,H);t.name=name;t.colorSpace=THREE.SRGBColorSpace;
    t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.anisotropy=4;t.needsUpdate=true;return t;
  };
  return {map:map(color,'CITY_DETAIL_SURFACES'),emissiveMap:map(glow,'CITY_DETAIL_EMISSIVE')};
}
class Batch {
  constructor(){this.positions=[];this.uv=[];this.indices=[];}
  quad(points,tile){
    const start=this.positions.length/3,ox=tile%COLS*TILE,oy=Math.floor(tile/COLS)*TILE,g=1.5;
    this.positions.push(...points.flat());this.uv.push((ox+g)/W,(oy+g)/H,(ox+TILE-g)/W,(oy+g)/H,(ox+TILE-g)/W,(oy+TILE-g)/H,(ox+g)/W,(oy+TILE-g)/H);
    this.indices.push(start,start+1,start+2,start,start+2,start+3);
  }
  floor(x,y,z,w,d,tile,angle=0,down=false){
    const c=Math.cos(angle),s=Math.sin(angle);
    const corners=[[-w/2,-d/2],[-w/2,d/2],[w/2,d/2],[w/2,-d/2]].map(([a,b])=>[x+a*c+b*s,y,z-a*s+b*c]);
    if(down)corners.reverse();this.quad(corners,tile);
  }
  wall(position,yaw,w,h,depth,tile,offsetY=0){
    const [x,y,z]=position,c=Math.cos(yaw),s=Math.sin(yaw);
    this.quad([[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]].map(([a,b])=>[x+c*a+s*depth,y+b+offsetY,z-s*a+c*depth]),tile);
  }
  mesh(material){
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(this.positions,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));g.setIndex(this.indices);g.computeVertexNormals();g.computeBoundingSphere();
    const m=new THREE.Mesh(g,material);m.name='CITY_URBAN_DETAIL';m.userData.visualOnly=true;m.raycast=()=>{};m.castShadow=false;m.receiveShadow=true;return m;
  }
}
function frontYaw(prop,config){
  const [x,,z]=prop.position;
  const b=config.city?.buildings?.find(b=>Math.abs(x-b.position[0])<b.size[0]/2&&Math.abs(z-b.position[2])<b.size[2]/2);
  const target=b?.position??[0,0,z];
  const dx=target[0]-x,dz=target[2]-z;
  return Math.abs(dx)>=Math.abs(dz)?(dx>=0?Math.PI/2:-Math.PI/2):(dz>=0?0:Math.PI);
}
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
function sideTile(prop,isFront){
  const {kind,part}=prop;
  if(kind==='streetlight')return part==='head'?T.lamp:T.metal;
  if(kind==='traffic')return part==='head'&&isFront?T.signal:T.metal;
  if(kind==='bench')return part==='back'?T.slats:T.planter;
  if(kind==='planter')return part==='hedge'?T.green:T.planter;
  if(kind==='kiosk')return isFront?T.kiosk:T.cabinet;
  if(kind==='terminal')return isFront?T.terminal:T.metal;
  if(kind==='vending')return isFront?T.vending:T.cabinet;
  if(kind==='arcade')return isFront?T.arcade:T.cabinet;
  if(kind==='vent')return T.vent;
  if(kind==='antenna')return T.antenna;
  if(kind==='desk')return isFront?T.desk:T.cabinet;
  if(kind==='stock'||kind==='cabinet')return T.cabinet;
  if(kind==='shuttle')return part==='cabin'?T.glass:part.startsWith('pod')?T.pod:T.shuttle;
  if(kind==='shelter')return part==='sign'?T.transit:part==='seat'||part==='back'?T.slats:T.shelter;
  if(kind==='tree')return part.startsWith('foliage')?T.foliage:part==='trunk'?T.bark:T.planter;
  if(kind==='stall')return part.includes('post')?T.metal:part==='sign'?T.stall:T.stall;
  if(kind==='freight')return T.freight;
  if(kind==='wayfinder')return part==='sign'?T.wayfinder:T.metal;
  if(kind==='monument')return part==='light'?T.lamp:T.planter;
  if(kind==='pavilion'||kind==='canopy')return part==='directory'?T.marquee:part.includes('post')||part.includes('column')?T.column:part.includes('bench')?T.slats:T.roof;
  if(kind==='servicehall')return part==='glazed_body'?T.facade:part==='mark'?T.marquee:part.includes('column')?T.column:part.includes('machine')||part.includes('vent')?T.vent:T.roof;
  if(kind==='freightcourt'||kind==='cargo')return part.includes('rack')||part.includes('stack')?T.freight:part.includes('label')?T.marquee:T.industrial;
  if(kind==='garden')return part.includes('crown')?T.foliage:part.includes('tree')?T.bark:part.includes('seat')?T.slats:T.planter;
  if(kind==='billboard'||kind==='screen')return part==='screen'?T.screen:part.includes('mast')?T.column:T.roof;
  if(kind==='gantry')return part==='sign'?T.marquee:part.includes('column')?T.column:T.industrial;
  if(kind==='machinery'||kind==='tower')return part==='control'||part==='signal'?T.terminal:part.includes('tower')||part==='vent'?T.vent:T.industrial;
  return T.metal;
}
function topTile(prop){
  if(prop.kind==='bench')return T.slats;
  if(prop.kind==='planter')return T.green;
  if(prop.kind==='vent')return T.vent;
  if(prop.kind==='desk'||prop.kind==='terminal')return T.desk;
  if(prop.kind==='tree')return prop.part.startsWith('foliage')?T.foliage:prop.part==='trunk'?T.bark:T.green;
  if(prop.kind==='shuttle')return T.shuttle;
  if(prop.kind==='shelter'||prop.kind==='stall')return prop.part==='seat'?T.slats:prop.kind==='stall'?T.stall:T.shelter;
  if(prop.kind==='freight')return T.freight;
  if(prop.kind==='garden')return prop.part.includes('crown')?T.foliage:prop.part.includes('tree')?T.bark:prop.part.includes('seat')?T.slats:T.green;
  if(['pavilion','servicehall','canopy','billboard','screen','gantry'].includes(prop.kind))return T.roof;
  if(['freightcourt','cargo','machinery','tower'].includes(prop.kind))return T.industrial;
  return T.metal;
}
function paintProp(batch,prop,config){
  const [x,y,z]=prop.position,[w,h,d]=prop.size,front=frontYaw(prop,config),eps=.012;
  for(const [yaw,width,depth] of [[0,w,d],[Math.PI,w,d],[Math.PI/2,d,w],[-Math.PI/2,d,w]]){
    let tile=sideTile(prop,Math.abs(wrap(yaw-front))<.01);
    if(config.id==='frost-station'&&tile===T.industrial)tile=T.lab;
    if(config.id==='orbital-rift'&&tile===T.industrial)tile=T.dock;
    batch.wall(prop.position,yaw,width-.013,h-.013,depth/2+eps,tile);
  }
  batch.floor(x,y+h/2+eps,z,w-.014,d-.014,topTile(prop));
  // Real luminous underside on the head of the actual street-lamp collider.
  if(prop.kind==='streetlight'&&prop.part==='head'||prop.kind==='shelter'&&prop.part==='canopy'||prop.kind==='stall'&&prop.part==='awning'||prop.kind==='pavilion'&&prop.part==='canopy'||prop.kind==='canopy'&&prop.part==='roof'||prop.kind==='gantry'&&prop.part==='beam')batch.floor(x,y-h/2-eps,z,w-.02,d-.02,T.lamp,0,true);
}
function surfaceSafe(config,x,z,r=.9){
  const p=[x,0,z];
  const points=[...config.central.objectives.map(o=>o.position),...config.traversal.launchPads.map(o=>o.position),...config.traversal.speedBoosters.map(o=>o.position),
    ...config.hazards.zones.map(o=>o.position),...config.explosives.map(o=>o.position),...config.spawns.player,...(config.rift.platforms??[]).map(o=>o.position),
    ...config.shifts.cover.entries.flatMap(o=>[o.position,o.alternate]),...config.shifts.doors.entries.map(o=>o.position),...config.shifts.bridges.entries.map(o=>o.position),
    ...config.raid.caches.map(o=>o.position),...config.raid.artifacts.map(o=>o.position),...config.raid.exits.map(o=>o.position)];
  return !points.some(q=>q&&q[1]<2.7&&Math.hypot(q[0]-p[0],q[2]-p[2])<r+2.7)&&
    !config.city.props.some(q=>q.position[1]-q.size[1]/2<.1&&Math.abs(q.position[0]-x)<q.size[0]/2+r&&Math.abs(q.position[2]-z)<q.size[2]/2+r);
}

/** One draw call for every custom detail. All non-planar pieces are attached
 * to real authored geometry, while all decorative decals are flush and flat. */
export function createCityDetail(scenery){
  const config=scenery.config,batch=new Batch(),props=[...(config.city.props??[])];
  for(const b of config.geometryBoxes??[])if(/_DESK$|_COUNTER$/.test(b.name))props.push({...b,kind:'desk',part:'counter'});
  for(const prop of props)paintProp(batch,prop,config);
  const y=config.foundation.y+config.foundation.depth/2+.039;
  // Road hatches and curb drains: visually richer but visibly flush. Leave
  // active prompts, collision props, lift landings and phase markers clear.
  for(const side of [-1,1])for(const z of [-78,-63,-49,-39,-18,-8,8,18,39,49,63,78]){
    const x=side*24.4;
    if(surfaceSafe(config,x,z,1.2))batch.floor(x,y,z,1.0,1.55,T.drain);
    if(surfaceSafe(config,side*17,z+3,1.5))batch.floor(side*17,y,z+3,1.55,1.55,T.manhole);
  }
  // Wayfinding arrows are standard road paint, not active traversal boosts.
  for(const z of [-66,-40,-16,16,40,66])for(const side of [-1,1]){
    const x=side*10;
    if(surfaceSafe(config,x,z,2))batch.floor(x,y,z,1.15,3.8,T.arrow,side===1?Math.PI:0);
  }
  // Plaza edge inlays: a mosaic of short stone bands, not an endlessly
  // stretched road plane. All remain clearly painted flush with the ground.
  for(const side of [-1,1])for(const z of [-13.7,13.7])for(let x=3;x<17;x+=2.5){
    if(surfaceSafe(config,side*x,z,1.1))batch.floor(side*x,y,z,1.8,.48,T.tactile);
  }
  for(const side of [-1,1])for(let z=-68;z<=68;z+=6.5){
    if(surfaceSafe(config,side*21.6,z,1.2))batch.floor(side*21.6,y,z,1.3,.24,T.tactile);
  }
  // Architectural zones receive continuous sidewalk tiles and marked parking
  // bays. Large areas now read as intentional plazas instead of plain asphalt.
  for(const side of [-1,1])for(let z=-81;z<=81;z+=6){
    for(const x of [side*6.8,side*27.3]){
      if(surfaceSafe(config,x,z,2.2))batch.floor(x,y+.008,z,3.8,5.9,T.paving);
    }
    if(surfaceSafe(config,side*19,z,2.5))batch.floor(side*19,y+.007,z,4.4,5.4,T.parking);
  }
  for(const side of [-1,1])for(const sz of [-1,1])for(let x=39;x<=100;x+=7)for(const z of [sz*18,sz*75,sz*87]){
    if(surfaceSafe(config,side*x,z,2.8))batch.floor(side*x,y+.008,z,5.8,5.6,T.paving);
  }
  const baseCount=batch.indices.length;
  // Higher quality gets tactile curb edges, vestibule mats and equipment
  // grilles on actual walls/ceilings. No extra draw calls at any preset.
  for(const side of [-1,1])for(const z of [-30,-18,18,30]){
    if(surfaceSafe(config,side*28.5,z,1.5))batch.floor(side*28.5,y,z,1.1,3.0,T.tactile);
  }
  for(const b of config.city.buildings){
    const [x,,z]=b.position,[w,h,d]=b.size;
    for(const sy of b.floors.filter(v=>v<h-.01)){
      for(const sign of [-1,1]){
        const zz=z+sign*(d/2-1.6);
        if(sy>0||surfaceSafe(config,x,zz,1.5))batch.floor(x,sy+.032,zz,3.5,1.25,T.rug);
      }
    }
    const matching=config.geometryBoxes.filter(box=>box.name.startsWith(b.id+'_')&&box.wall&&box.role!=='city-prop'&&!box.surface);
    for(const box of matching){
      const [wx,wy,wz]=box.size;
      if(wy<2.8)continue;
      // Wall-mounted directory boards fit entirely within a genuine wall.
      if(wx<1.2&&wz>7){
        const normal=b.position[0]>box.position[0]?Math.PI/2:-Math.PI/2;
        batch.wall(box.position,normal,1.1,1.45,wx/2+.048,T.poster,.15);
      }
    }
    for(const deck of config.geometryBoxes.filter(box=>box.name.startsWith(b.id+'_')&&box.surface&&!box.rotation&&box.size[1]<1)){
      if(deck.size[0]<10||deck.size[2]<10)continue;
      const [dx,dy,dz]=deck.position,[dw,dh,dd]=deck.size;
      for(const side of [-1,1])batch.floor(dx+side*dw*.32,dy-dh/2-.032,dz+dd*.28,2.1,1.25,T.vent,0,true);
    }
  }
  const maps=buildAtlas(),material=new THREE.MeshStandardMaterial({map:maps.map,emissiveMap:maps.emissiveMap,emissive:0xffffff,
    emissiveIntensity:.68,roughness:.72,metalness:.1,alphaTest:.48,side:THREE.FrontSide});
  const mesh=batch.mesh(material);scenery.layers.base.add(mesh);
  const totalCount=mesh.geometry.index.count;
  return {mesh,maps,props,baseCount,totalCount,
    update:(quality,daylight=0)=>{
      mesh.geometry.setDrawRange(0,quality==='low'?baseCount:totalCount);
      material.emissiveIntensity=(quality==='low'?.4:.9)*(1-daylight*.66);
    },
    dispose:()=>{mesh.geometry.dispose();material.dispose();maps.map.dispose();maps.emissiveMap.dispose();}};
}

export function createArchitectureDetail(scenery){
  const config=scenery.config,props=(config.worldProps??[]).filter(p=>p.district);
  if(!props.length)return null;
  const batch=new Batch();
  for(const p of props)paintProp(batch,p,config);
  const maps=buildAtlas(),material=new THREE.MeshStandardMaterial({map:maps.map,emissiveMap:maps.emissiveMap,emissive:0xffffff,
    emissiveIntensity:.70,roughness:.72,metalness:.1,alphaTest:.48,side:THREE.FrontSide});
  const mesh=batch.mesh(material);mesh.name='DISTRICT_ARCHITECTURE_DETAIL';scenery.layers.base.add(mesh);
  return {mesh,maps,props,dispose:()=>{mesh.geometry.dispose();material.dispose();maps.map.dispose();maps.emissiveMap.dispose();}};
}
