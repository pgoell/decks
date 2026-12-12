import pptxgen from 'pptxgenjs';
const p = new pptxgen();
let s = p.addSlide(); s.addText('Why decks as code', {x:1,y:0.5,w:8,h:1,fontSize:32}); s.addText('Second box', {x:1,y:2,w:4,h:1}); s.addNotes('Open with the question.');
s = p.addSlide(); s.addTable([['a','b'],['1','2']], {x:1,y:1,w:6}); s.addShape(p.ShapeType.rect,{x:1,y:3,w:2,h:1,fill:{color:'FF0000'}});
s = p.addSlide(); s.addChart(p.ChartType.bar,[{name:'S',labels:['x','y'],values:[1,2]}],{x:1,y:1,w:6,h:3});
await p.writeFile({fileName:'sample.pptx'});
