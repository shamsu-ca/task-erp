import JSZip from 'jszip';
import { jsPDF } from 'jspdf';

async function testPdfZip() {
  const zip = new JSZip();
  zip.file('test.txt', 'Hello archive');

  const doc = new jsPDF();
  doc.text('Test PDF', 10, 10);
  const pdfBlob = doc.output('blob');
  zip.file('test.pdf', pdfBlob);

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  console.log('Zip generated, size:', zipBlob.size);
}

testPdfZip().catch(console.error);
