// probe: pptx -> typed records (known / opaque) -> two edits -> patch the origin
import {readFileSync,writeFileSync} from 'node:fs'; import {createHash} from 'node:crypto';
import {unzipSync,zipSync,strFromU8,strToU8} from 'fflate'; import {DOMParser,XMLSerializer} from '@xmldom/xmldom';
const A='http://schemas.openxmlformats.org/drawingml/2006/main',P='http://schemas.openxmlformats.org/presentationml/2006/main';
const raw=readFileSync('in.pptx'), z=unzipSync(raw), part='ppt/slides/slide1.xml', src=strFromU8(z[part]);
const parse=s=>new DOMParser().parseFromString(s,'application/xml'), ser=d=>new XMLSerializer().serializeToString(d);
const els=(n,ns,t)=>[...n.getElementsByTagNameNS(ns,t)];
function project(doc){const out={};const tree=els(doc,P,'spTree')[0];
 for(const n of [...tree.childNodes]){if(!['sp','pic','graphicFrame','grpSp','cxnSp'].includes(n.localName))continue;
  const c=els(n,P,'cNvPr')[0],off=els(n,A,'off')[0],ext=els(n,A,'ext').find(e=>e.hasAttribute('cx')),ph=els(n,P,'ph')[0],gd=els(n,A,'graphicData')[0];
  const uri=gd?.getAttribute('uri')??'';
  const type=n.localName==='sp'?'text':n.localName==='pic'?'image':uri.endsWith('/table')?'table':uri.endsWith('/chart')?'chart':'opaque';
  out['e'+c.getAttribute('id')]={type,slot:ph&&{type:ph.getAttribute('type')||'body',idx:+(ph.getAttribute('idx')||0)},
   box:off?[off.getAttribute('x'),off.getAttribute('y'),ext.getAttribute('cx'),ext.getAttribute('cy')].map(v=>v/6350):null,
   text:type==='text'?els(n,A,'p').map(p=>els(p,A,'r').map(r=>({t:els(r,A,'t')[0].textContent,b:els(r,A,'rPr')[0]?.getAttribute('b')==='1'}))):undefined,
   origin:{part,id:c.getAttribute('id')}}}
 return out}
const doc=parse(src); const base=project(doc), now=structuredClone(base); console.log(JSON.stringify(now,null,0).slice(0,1500));
const tb=Object.keys(now).find(k=>now[k].type==='text'&&!now[k].slot), op=Object.keys(now).find(k=>now[k].type==='opaque');
now[tb].text[0][1].t='BOLDER'; now[op].box[0]=96;   // one text edit, one move of something we do not understand
for(const k in now){const a=base[k],b=now[k]; const n=els(doc,P,'cNvPr').find(c=>c.getAttribute('id')===b.origin.id).parentNode.parentNode;
 if(JSON.stringify(a.box)!==JSON.stringify(b.box)){const o=els(n,A,'off')[0];o.setAttribute('x',Math.round(b.box[0]*6350));o.setAttribute('y',Math.round(b.box[1]*6350))}
 b.text?.forEach((p,i)=>p.forEach((r,j)=>{if(r.t!==a.text[i][j].t)els(els(els(n,A,'p')[i],A,'r')[j],A,'t')[0].textContent=r.t}))}
const out={...z,[part]:strToU8(ser(doc))}; writeFileSync('out.pptx',zipSync(out));
const h=b=>createHash('sha1').update(b).digest('hex'); const back=unzipSync(readFileSync('out.pptx'));
console.log('parts',Object.keys(z).length,'changed',Object.keys(z).filter(n=>h(z[n])!==h(back[n])));
const same=ser(parse(src)); console.log('no-op reserialise identical:',same===src,'len',src.length,same.length);
let i=0;while(same[i]===src[i]&&i<src.length)i++; console.log('first diff @',i,JSON.stringify(src.slice(i-20,i+30)),'|',JSON.stringify(same.slice(i-20,i+30)));
writeFileSync('a.xml',src.replace(/></g,'>\n<'));writeFileSync('b.xml',strFromU8(back[part]).replace(/></g,'>\n<'));
// every part of the file: does a parse+serialise change bytes?
const xs=Object.keys(z).filter(n=>n.endsWith('.xml')||n.endsWith('.rels'));console.log('xml parts',xs.length,'noop-identical',xs.filter(n=>ser(parse(strFromU8(z[n])))===strFromU8(z[n])).length);
