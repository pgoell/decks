import io,zipfile,re,struct,zlib
from pptx import Presentation
from pptx.util import Emu,Pt
from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE
p=Presentation(); s=p.slides.add_slide(p.slide_layouts[1])
s.shapes.title.text="Revenue grew 12%"; s.placeholders[1].text="First\nSecond"
t=s.shapes.add_textbox(Emu(914400),Emu(914400),Emu(3000000),Emu(500000)); r=t.text_frame.paragraphs[0].add_run(); r.text="Plain "; r2=t.text_frame.paragraphs[0].add_run(); r2.text="bold"; r2.font.bold=True
d=CategoryChartData(); d.categories=["a","b"]; d.add_series("s",(1,2))
s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED,0,0,Emu(2000000),Emu(2000000),d)
tb=s.shapes.add_table(2,2,0,0,Emu(2000000),Emu(800000)).table; tb.cell(0,0).text="h"
def png():
    c=lambda k,b: struct.pack(">I",len(b))+k+b+struct.pack(">I",zlib.crc32(k+b))
    return b"\x89PNG\r\n\x1a\n"+c(b"IHDR",struct.pack(">IIBBBBB",1,1,8,2,0,0,0))+c(b"IDAT",zlib.compress(b"\0\xff\0\0"))+c(b"IEND",b"")
s.shapes.add_picture(io.BytesIO(png()),0,0,Emu(500000),Emu(500000))
s.notes_slide.notes_text_frame.text="Say this"
s2=p.slides.add_slide(p.slide_layouts[5]); s2.shapes.title.text="Untouched"
b=io.BytesIO(); p.save(b)
zi=zipfile.ZipFile(b); zo=zipfile.ZipFile("in.pptx","w",zipfile.ZIP_DEFLATED)
for n in zi.namelist():
    x=zi.read(n)
    if n=="ppt/slides/slide1.xml":
        x=x.decode()
        # things the model will not understand: a SmartArt frame, a vendor extension, timing
        x=x.replace("</p:spTree>",'<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="90" name="Diagram 1"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="100" y="200"/><a:ext cx="300" cy="400"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/diagram"><dgm:relIds xmlns:dgm="http://schemas.openxmlformats.org/drawingml/2006/diagram" r:dm="rId99" r:lo="rId99" r:qs="rId99" r:cs="rId99"/></a:graphicData></a:graphic></p:graphicFrame></p:spTree>')
        x=x.replace("</p:sld>",'<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"/></p:par></p:tnLst></p:timing><p:extLst><p:ext uri="{VENDOR}"><v:keep xmlns:v="urn:vendor" a="1"/></p:ext></p:extLst></p:sld>')
        x=x.encode()
    if n=="ppt/slides/_rels/slide1.xml.rels": x=x.replace(b"</Relationships>",b'<Relationship Id="rId99" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/diagramData" Target="../diagrams/data1.xml"/></Relationships>')
    if n=="[Content_Types].xml": x=x.replace(b"</Types>",b'<Override PartName="/ppt/diagrams/data1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.diagramData+xml"/></Types>')
    zo.writestr(n,x)
zo.writestr("ppt/diagrams/data1.xml",'<dgm:dataModel xmlns:dgm="http://schemas.openxmlformats.org/drawingml/2006/diagram"/>')
zo.close()
