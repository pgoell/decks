// probe: property-level writes, server order, stale agent refusal, undo, file edit -> ops
const key=o=>o.id+'|'+o.prop;
class Deck{constructor(r){this.r=structuredClone(r);this.v=0;this.log=[]}
 commit({actor,kind,base,ops,unlock=[]}){
  for(const o of ops){const rec=this.r[o.id];
   if(kind==='agent'&&rec?.locked&&!unlock.includes(o.id))return{refused:'locked',id:o.id};
   if(!rec&&o.prop!=='*')return{refused:'gone',id:o.id};
   if(kind==='agent'){const c=this.log.slice(base).find(t=>t.actor!==actor&&t.ops.some(p=>p.id===o.id&&(p.prop===o.prop||p.prop==='*'||o.prop==='*')));if(c)return{refused:'stale',id:o.id,prop:o.prop,by:c.actor}}}
  const inv=ops.map(o=>({id:o.id,prop:o.prop,value:structuredClone(o.prop==='*'?this.r[o.id]??null:this.r[o.id][o.prop]??null)})).reverse();
  for(const o of ops){if(o.prop==='*'){if(o.value===null)delete this.r[o.id];else this.r[o.id]=structuredClone(o.value)}else this.r[o.id][o.prop]=structuredClone(o.value)}
  this.log.push({actor,ops,inv});return{v:++this.v}}
 undo(v,actor){const t=this.log[v-1];const after=this.log.slice(v).flatMap(x=>x.ops);const later=new Set(after.map(key));const touched=new Set(after.map(o=>o.id));const gone=new Set(this.log.slice(v).flatMap(x=>x.ops.filter(o=>o.prop==='*').map(o=>o.id)));
  const ops=t.inv.filter(o=>!(o.prop==='*'?touched.has(o.id):later.has(key(o)))&&!gone.has(o.id)&&(this.r[o.id]||o.prop==='*'));return{...this.commit({actor,kind:'person',ops}),skipped:t.inv.length-ops.length}}}
const diff=(a,b)=>{const ops=[];for(const id of new Set([...Object.keys(a),...Object.keys(b)])){if(!a[id]||!b[id]){ops.push({id,prop:'*',value:b[id]??null});continue}
 for(const p of new Set([...Object.keys(a[id]),...Object.keys(b[id])]))if(JSON.stringify(a[id][p])!==JSON.stringify(b[id][p]))ops.push({id,prop:p,value:b[id][p]??null})}return ops};
const d=new Deck({a:{box:[0,0,10,10],text:'x'},b:{box:[5,5,5,5],locked:true},c:{text:'c'}});
const snap=structuredClone(d.r);                         // agent opens deck.json
d.commit({actor:'p',kind:'person',ops:[{id:'a',prop:'box',value:[9,9,10,10]}]}); // person drags a
const file=structuredClone(snap);file.a.text='agent words';                     // agent edits the old file text
const ops=diff(snap,file);console.log('file edit became',JSON.stringify(ops));
console.log('agent text on moved box:',d.commit({actor:'ag',kind:'agent',base:0,ops}),JSON.stringify(d.r.a));
console.log('agent moves same box, stale:',d.commit({actor:'ag',kind:'agent',base:0,ops:[{id:'a',prop:'box',value:[1,1,1,1]}]}));
console.log('agent on locked:',d.commit({actor:'ag',kind:'agent',base:2,ops:[{id:'b',prop:'box',value:[0,0,0,0]}]}));
console.log('person undoes own drag, agent text stays:',d.undo(1,'p'),JSON.stringify(d.r.a));
const u=new Deck({});u.commit({actor:'p',kind:'person',ops:[{id:'n',prop:'*',value:{text:'new'}}]});
u.commit({actor:'ag',kind:'agent',base:1,ops:[{id:'n',prop:'text',value:'later words'}]});
console.log('undoing a creation keeps a later edit:',u.undo(1,'p'),JSON.stringify(u.r));
// random: two replicas that apply the same ordered log agree; a full file write equals its ops
let bad=0;for(let i=0;i<2000;i++){const a=new Deck(snap),R=n=>Math.floor(Math.random()*n);for(let k=0;k<20;k++){const id='abc'[R(3)],x=R(10);
 a.commit({actor:'p'+R(2),kind:R(2)?'person':'agent',base:Math.max(0,a.v-R(3)),ops:[x==0?{id,prop:'*',value:a.r[id]?null:{text:'n'}}:{id,prop:['box','text'][R(2)],value:x}]})}
 if(a.v&&R(2))a.undo(1+R(a.v),'p0');
 const b=new Deck(snap);for(const t of a.log)b.commit({actor:t.actor,kind:'person',ops:t.ops});const c=new Deck(snap);c.commit({actor:'f',kind:'person',ops:diff(snap,a.r)});
 const n=o=>JSON.stringify(Object.keys(o).sort().map(k=>[k,Object.entries(o[k]).filter(e=>e[1]!=null).sort()]));if(n(a.r)!==n(b.r)||n(a.r)!==n(c.r))bad++}
console.log('random runs 2000, disagreements',bad);
