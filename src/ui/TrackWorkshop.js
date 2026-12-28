// Independent abstract traversal workshop. No combat or progression is modified.
export const WIDTH=12,HEIGHT=8,START=0,FINISH=WIDTH*HEIGHT-1;
export const blankTrack=()=>Array(WIDTH*HEIGHT).fill(0);
export function encodeTrack(cells) {
 if(!Array.isArray(cells)||cells.length!==WIDTH*HEIGHT||cells.some(n=>![0,1,2].includes(n))||cells[START]||cells[FINISH]||cells.filter(n=>n===2).length>12)throw Error('Недопустимая трасса');
 return 'VECTOR-TRACK/1:'+cells.join('');
}
export function decodeTrack(code) {
 if(typeof code!=='string'||!/^VECTOR-TRACK\/1:[012]{96}$/.test(code))throw Error('Неверный код трассы');
 const cells=[...code.slice(15)].map(Number);encodeTrack(cells);return cells;
}
export function stepCell(index,dir) {
 const x=index%WIDTH,y=Math.floor(index/WIDTH),d={up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]}[dir];
 if(!d)return index;
 const a=x+d[0],b=y+d[1];
 return a>=0&&a<WIDTH&&b>=0&&b<HEIGHT?b*WIDTH+a:index;
}
export function reachableTrack(cells) {
 encodeTrack(cells);
 const reached=new Set([START]),queue=[START];
 for(let i=0;i<queue.length;i++)for(const d of ['up','down','left','right']){
  const n=stepCell(queue[i],d);if(cells[n]!==1&&!reached.has(n)){reached.add(n);queue.push(n);}
 }
 const checkpoints=cells.flatMap((v,i)=>v===2?[i]:[]);
 return {ok:reached.has(FINISH)&&checkpoints.every(i=>reached.has(i)),checkpoints:checkpoints.length,reached:reached.size};
}
export function startTrack(cells) {
 if(!reachableTrack(cells).ok)throw Error('Финиш и все контрольные точки должны быть доступны');
 return {position:START,marked:[],steps:0,done:false};
}
export function walkTrack(cells,state,dir) {
 if(!state||state.done)return state;
 const n=stepCell(state.position,dir);if(n===state.position||cells[n]===1)return state;
 const marked=cells[n]===2?[...new Set([...state.marked,n])]:state.marked;
 return {position:n,marked,steps:state.steps+1,done:n===FINISH&&marked.length===cells.filter(v=>v===2).length};
}
export function sampleTrack() {
 const cells=blankTrack();
 for(let y=0;y<HEIGHT-1;y++)if(y!==3)cells[y*WIDTH+4]=1;
 for(let y=1;y<HEIGHT;y++)if(y!==5)cells[y*WIDTH+8]=1;
 for(const i of [25,53,82])cells[i]=2;
 return cells;
}
