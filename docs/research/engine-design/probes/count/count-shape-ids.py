import sys,zipfile,re,collections
P='{http://schemas.openxmlformats.org/presentationml/2006/main}'
import xml.etree.ElementTree as E
sh=cid=0; files=dup=0; within=0; h=set()
import hashlib
for f in sys.argv[1:]:
    try: z=zipfile.ZipFile(f)
    except Exception: continue
    sl=[s for s in z.namelist() if re.fullmatch(r'ppt/slides/slide\d+\.xml',s)]
    d=[z.read(s) for s in sl]
    if not any(b'creationId' in x for x in d): continue
    k=hashlib.sha256(b''.join(d)).hexdigest()
    if k in h: continue
    h.add(k); files+=1; fs=fc=0; allc=[]
    for x in d:
        ids=[]
        for e in E.fromstring(x).iter(P+'cNvPr'):
            if e.get('id')=='1' and not e.get('name'): continue
            fs+=1
            c=[q.get('id') for q in e.iter() if q.tag.endswith('}creationId')]
            fc+=bool(c); ids+=c
        within+=len(ids)-len(set(ids)); allc+=ids
    sh+=fs; cid+=fc
    print(files,len(sl),'slides',fs,'shapes',fc,'with creationId','repeats across slides',len(allc)-len(set(allc)))
print('total',files,sh,cid,'repeats within a slide',within)
