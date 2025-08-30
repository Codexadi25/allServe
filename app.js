const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const { PDFDocument } = require('pdf-lib');
const libre = require('libreoffice-convert');
const JSZip = require('jszip');
const pdf2pic = require('pdf2pic');

const app = express();
const upload = multer({ dest: 'uploads/' });

app.use(express.json());
app.use(express.static('public'));

// Clean up files
function cleanup(files){ files.forEach(f=>fs.existsSync(f)&&fs.unlinkSync(f)); }

// PDF → Word
app.post('/convert/pdf-to-word', upload.single('file'), (req,res)=>{
  const file = req.file;
  const inputPath = path.join(__dirname,file.path);
  const outputPath = inputPath+'.docx';
  const fileBuf = fs.readFileSync(inputPath);
  libre.convert(fileBuf,'.docx',undefined,(err,result)=>{
    if(err) return res.status(500).send('Conversion failed');
    fs.writeFileSync(outputPath,result);
    res.download(outputPath,'converted.docx',()=>cleanup([inputPath,outputPath]));
  });
});

// Word → PDF
app.post('/convert/word-to-pdf', upload.single('file'), (req,res)=>{
  const file = req.file;
  const inputPath = path.join(__dirname,file.path);
  const outputPath = inputPath+'.pdf';
  const fileBuf = fs.readFileSync(inputPath);
  libre.convert(fileBuf,'.pdf',undefined,(err,result)=>{
    if(err) return res.status(500).send('Conversion failed');
    fs.writeFileSync(outputPath,result);
    res.download(outputPath,'converted.pdf',()=>cleanup([inputPath,outputPath]));
  });
});

// PDF → JPG
app.post('/convert/pdf-to-jpg', upload.single('file'), async (req,res)=>{
  const file = req.file;
  const inputPath = path.join(__dirname,file.path);
  const zip = new JSZip();
  const options = {density:100,saveFilename:"page",format:"png",width:800,height:1000};
  const store = pdf2pic.fromPath(inputPath,options);
  const pdfDoc = await PDFDocument.load(fs.readFileSync(inputPath));
  for(let i=0;i<pdfDoc.getPageCount();i++){
    const pageNum = i+1;
    const output = await store(pageNum);
    zip.file(`page_${pageNum}.png`, fs.readFileSync(output.path));
    fs.unlinkSync(output.path);
  }
  const content = await zip.generateAsync({type:"nodebuffer"});
  res.setHeader('Content-Disposition','attachment; filename="converted.zip"');
  res.send(content);
  fs.unlinkSync(inputPath);
});

// Merge PDFs
app.post('/convert/merge-pdf', upload.array('file'), async (req,res)=>{
  const merged = await PDFDocument.create();
  for(const f of req.files){
    const bytes = fs.readFileSync(f.path);
    const pdf = await PDFDocument.load(bytes);
    const pages = await merged.copyPages(pdf,pdf.getPageIndices());
    pages.forEach(p=>merged.addPage(p));
  }
  const mergedBytes = await merged.save();
  res.setHeader('Content-Disposition','attachment; filename="merged.pdf"');
  res.send(Buffer.from(mergedBytes));
  cleanup(req.files.map(f=>f.path));
});

// Split PDF
app.post('/convert/split-pdf', upload.single('file'), async (req,res)=>{
  const pdfBytes = fs.readFileSync(req.file.path);
  const pdfDoc = await PDFDocument.load(pdfBytes);
  const zip = new JSZip();
  for(let i=0;i<pdfDoc.getPageCount();i++){
    const newPdf = await PDFDocument.create();
    const [copied] = await newPdf.copyPages(pdfDoc,[i]);
    newPdf.addPage(copied);
    zip.file(`page_${i+1}.pdf`, await newPdf.save());
  }
  const content = await zip.generateAsync({type:"nodebuffer"});
  res.setHeader('Content-Disposition','attachment; filename="split.zip"');
  res.send(content);
  fs.unlinkSync(req.file.path);
});

app.listen(3000,()=>console.log('Backend running on port 3000'));