// which parts does a parser round trip change, and does splicing source text avoid it?
import {readFileSync} from 'node:fs';import {unzipSync,strFromU8} from 'fflate';import {DOMParser,XMLSerializer} from '@xmldom/xmldom';
const z=unzipSync(readFileSync('in.pptx'));
for(const n of Object.keys(z).filter(n=>/\.(xml|rels)$/.test(n))){const s=strFromU8(z[n]),t=new XMLSerializer().serializeToString(new DOMParser().parseFromString(s,'application/xml'));
 if(s!==t){let i=0;while(s[i]===t[i])i++;console.log(n,JSON.stringify(s.slice(Math.max(0,i-25),i+25)),'->',JSON.stringify(t.slice(Math.max(0,i-25),i+25)))}}
// splice by source offsets on the slide, after giving it CRLF + odd quoting as PowerPoint's header has
const s=strFromU8(z['ppt/slides/slide1.xml']).replace("?>\n","?>\r\n").replace('id="90"',"id='90'");
const at=s.indexOf("id='90'"),o=s.indexOf('x="100"',at);const out=s.slice(0,o)+'x="609600"'+s.slice(o+7);
console.log('splice: prefix same',out.slice(0,o)===s.slice(0,o),'suffix same',out.slice(o+10)===s.slice(o+7));
const t=new XMLSerializer().serializeToString(new DOMParser().parseFromString(s,'application/xml'));console.log('parser keeps that slide:',t===s);
