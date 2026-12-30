import { readFileSync } from 'node:fs';
import * as THREE from 'three';
const R=process.cwd();
const { fingers, thumb, B } = await import(R+'/src/player/arms/hand.ts');
const buf=readFileSync(R+'/public/baked/arms.bin'); const ab=buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.length) as ArrayBuffer;
const dv=new DataView(ab), hl=dv.getUint32(4,true), H=JSON.parse(new TextDecoder().decode(new Uint8Array(ab,8,hl))); let o=8+hl; const take=(b:number)=>{const s=o;o+=Math.ceil(b/4)*4;return s;};
for(let side=0;side<2;side++){const h=H[side],n=h.verts,P=new Int16Array(ab,take(n*8),n*4);take(n*8);const J=new Uint8Array(ab,take(n*4),n*4),W=new Uint8Array(ab,take(n*4),n*4);take(n*4);take(n*4);const I=new Uint16Array(ab,take(h.index*2),h.index);
 // open hand: every finger unrolled by its own flex except 15 degrees
 const M:THREE.Matrix4[]=Array.from({length:21},()=>new THREE.Matrix4());
 fingers.forEach((f:any,i:number)=>{let par=new THREE.Matrix4();for(let k=0;k<3;k++){const c=new THREE.Vector3(...f.j[k]),m=new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(...f.axis),-(f.flex[k]-0.15));const t=new THREE.Matrix4().makeTranslation(c.x,c.y,c.z).multiply(m).multiply(new THREE.Matrix4().makeTranslation(-c.x,-c.y,-c.z));par=par.clone().multiply(t);M[B.finger+i*3+k]=par;}});
 const q=new Float32Array(n*3),v=new THREE.Vector3(),s=new THREE.Vector3();for(let i=0;i<n;i++){s.set(0,0,0);let ws=0;for(let k=0;k<4;k++){const w=W[i*4+k]!;if(!w)continue;v.set(P[i*4]!/100,P[i*4+1]!/100,P[i*4+2]!/100).applyMatrix4(M[J[i*4+k]!]!);s.addScaledVector(v,w);ws+=w;}s.divideScalar(ws);q.set([s.x,s.y,s.z],i*3);}
 let bad=0;const pairs:Record<string,number>={};const dom=(i:number)=>J[i*4]!;
 for(let t=0;t<I.length;t+=3){let m=0,mb=0,a=0,b=0;for(let k=0;k<3;k++){const x=I[t+k]!,y=I[t+(k+1)%3]!,d=Math.hypot(q[x*3]!-q[y*3]!,q[x*3+1]!-q[y*3+1]!,q[x*3+2]!-q[y*3+2]!),d0=Math.hypot(P[x*4]!-P[y*4]!,P[x*4+1]!-P[y*4+1]!,P[x*4+2]!-P[y*4+2]!)/100;if(d-d0>m){m=d-d0;mb=d0;a=dom(x);b=dom(y);}}if(m>8){bad++;const key=[a,b].sort((x,y)=>x-y).join('-');pairs[key]=(pairs[key]||0)+1;}}
 console.log('side',side,'tris',I.length/3,'stretched',bad,JSON.stringify(pairs));}
