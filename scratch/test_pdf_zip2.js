import JSZip from 'jszip';
import { jsPDF } from 'jspdf';

async function testPdfZip() {
  const zip = new JSZip();
  zip.file('test.txt', 'Hello archive');

  const doc = new jsPDF();
  doc.text('Test PDF', 10, 10);
  const pdfAb = doc.output('arraybuffer');
  zip.file('test.pdf', pdfAb);

  const zipAb = await zip.generateAsync({ type: 'arraybuffer' });
  console.log('Zip generated, byte length:', zipAb.byteLength);
}

testPdfZip().catch(console.error);
