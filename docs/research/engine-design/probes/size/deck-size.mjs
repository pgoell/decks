// deck JSON in the proposed shape; 22 blocks/slide is the dense end of the local decks (avg ~10)
import {gzipSync} from 'node:zlib'; import os from 'node:os';
const words='quarterly revenue grew because the pilot moved claims handling into one shared platform for every region'.split(' ');
const txt=n=>Array.from({length:n},(_,i)=>words[(i*7+n)%words.length]).join(' ');
const para=n=>({level:0,runs:[{text:txt(n),size:28,color:{scheme:'dk1'}},{text:txt(3),bold:true}]});
function deck(S,B,anim){const slides={};for(let s=0;s<S;s++){const blocks={},builds={};
 for(let b=0;b<B;b++){const id=`b_${s}_${b}`;blocks[id]={order:'a'+b.toString(36),box:{x:96+b,y:80+s%50,w:800,h:120,rot:0},locked:false,
  src:{part:`ppt/slides/slide${s}.xml`,creationId:'{0A1B2C3D-0000-4000-8000-'+String(s*100+b).padStart(12,'0')+'}',shape:b,nth:0,sha:'0123456789ab'},
  content:{type:'text',paras:[para(8),para(6)]}};
  if(anim)builds['e'+id]={order:'a'+b.toString(36),block:id,kind:'in',effect:'fade',start:'click',ms:400,delay:0,keyframes:[0,.5,1].map(t=>({t,x:t*100,y:0,opacity:t,ease:'out'}))}}
 slides['s_'+s]={order:'a'+s.toString(36),layout:'l1',notes:[para(40)],blocks,builds}}return{schema:1,version:1,slides}}
const med=f=>{for(let i=0;i<5;i++)f();const t=[];for(let i=0;i<21;i++){const a=performance.now();f();t.push(performance.now()-a)}t.sort((a,b)=>a-b);return t[10].toFixed(2)+' (max '+t[20].toFixed(1)+')'};
// immutable one-property set that copies only the path
const set=(d,s,b,box)=>({...d,version:d.version+1,slides:{...d.slides,[s]:{...d.slides[s],blocks:{...d.slides[s].blocks,[b]:{...d.slides[s].blocks[b],box}}}}});
console.log(os.cpus()[0].model,process.version);
for(const [S,B,a] of [[30,10,0],[100,10,0],[100,22,0],[100,22,1],[500,22,1],[2000,22,1]]){const d=deck(S,B,a),j=JSON.stringify(d),one=JSON.stringify(d.slides.s_1);
 const k=`b_1_1`;let r=set(d,'s_1',k,{x:1});if(r.slides.s_1.blocks[k].box.x!==1||d.slides.s_1.blocks[k].box.x===1)throw 1;
 console.log({slides:S,blocks:B,anim:!!a,MB:+(j.length/1e6).toFixed(2),gzKB:Math.round(gzipSync(j).length/1e3),parse_ms:med(()=>JSON.parse(j)),stringify_ms:med(()=>JSON.stringify(d)),one_edit_ms:med(()=>set(d,'s_1',k,{x:1})),slideKB:+(one.length/1e3).toFixed(1),approxTokensDeck:Math.round(j.length/3.5),approxTokensSlide:Math.round(one.length/3.5)})}
