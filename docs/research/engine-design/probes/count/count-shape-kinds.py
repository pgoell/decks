"""Counts per pptx, no text, no names: who saved it, shape kinds, duplicate ids, timing."""
import sys, zipfile, re, collections, hashlib
import xml.etree.ElementTree as E
A='{http://schemas.openxmlformats.org/drawingml/2006/main}';P='{http://schemas.openxmlformats.org/presentationml/2006/main}'
tot=collections.Counter(); seen=set()
for i,f in enumerate(sys.argv[1:]):
    try: z=zipfile.ZipFile(f)
    except Exception: continue
    n=z.namelist()
    app=z.read('docProps/app.xml').decode('utf8','ignore') if 'docProps/app.xml' in n else ''
    m=re.search('<Application>(.*?)<',app); app=m.group(1) if m else '?'
    c=collections.Counter(); c['slides']=0
    for s in n:
        if not re.fullmatch(r'ppt/slides/slide\d+\.xml',s): continue
        raw=z.read(s); r=E.fromstring(raw); c['slides']+=1
        ids=[e.get('id') for e in r.iter(P+'cNvPr')]
        c['dup_id_slides']+= len(ids)!=len(set(ids))
        c['timing_slides']+= r.find(P+'timing') is not None
        c['creationId_slides']+= b'creationId' in raw
        for e in r.iter():
            t=e.tag.split('}')[-1]
            if e.tag==P+'sp':
                g=e.find(P+'spPr/'+A+'custGeom'); c['custom geometry' if g is not None else 'text/shape']+=1
                c['placeholder']+= e.find('.//'+P+'ph') is not None
            elif e.tag==P+'pic': c['media' if e.find('.//'+A+'videoFile') is not None else 'picture']+=1
            elif e.tag==P+'cxnSp': c['connector']+=1
            elif e.tag==P+'grpSp': c['group']+=1
            elif e.tag==P+'graphicFrame':
                u=e.find('.//'+A+'graphicData').get('uri').rsplit('/',1)[-1]; c['frame:'+u]+=1
    key=app+hashlib.sha256(b''.join(z.read(s) for s in sorted(n) if re.fullmatch(r'ppt/slides/slide\d+\.xml',s))).hexdigest()
    if key in seen: continue
    seen.add(key)
    print(i,app,dict(c)); 
    if 'Microsoft' in app and 'python' not in app:
        tot.update(c); tot['files']+=1
print('TOTAL Microsoft-saved',dict(tot))
