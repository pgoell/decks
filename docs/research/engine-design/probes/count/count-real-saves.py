import sys,zipfile,re,hashlib
h=set()
for f in sys.argv[1:]:
    try: z=zipfile.ZipFile(f)
    except Exception: continue
    n=z.namelist(); sl=sorted(s for s in n if re.fullmatch(r'ppt/slides/slide\d+\.xml',s))
    d=b''.join(z.read(s) for s in sl); k=hashlib.sha256(d).hexdigest()
    app=z.read('docProps/app.xml').decode('utf8','ignore') if 'docProps/app.xml' in n else ''
    if k in h or 'Microsoft' not in app or not sl: continue
    h.add(k); core=z.read('docProps/core.xml').decode('utf8','ignore') if 'docProps/core.xml' in n else ''
    v=re.search('<AppVersion>(.*?)<',app); sc=re.search('<Slides>(.*?)<',app); tm=re.search('<TotalTime>(.*?)<',app)
    print(len(sl),'appslides',sc and sc[1],'ver',v and v[1],'min',tm and tm[1],'pythonpptx','python-pptx' in core,'cid',d.count(b'creationId'),'revinfo',any('revisionInfo' in x for x in n),'layouts',sum('slideLayouts/slideLayout' in x for x in n), hashlib.sha256(b''.join(z.read(x) for x in sorted(n) if 'slideMasters/slideMaster' in x)).hexdigest()[:6])
