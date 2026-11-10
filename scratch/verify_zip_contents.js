import JSZip from 'jszip';
import fs from 'fs';

async function verifyZipContents(zipPath) {
  console.log(`\nVerifying contents of ${zipPath}...`);
  const buf = fs.readFileSync(zipPath);
  const zip = await JSZip.loadAsync(buf);
  const files = Object.keys(zip.files);
  console.log(`Found ${files.length} files inside:`);
  for (const filename of files) {
    const f = zip.files[filename];
    if (!f.dir) {
      const data = await f.async('uint8array');
      console.log(`  - ${filename} (${data.length} bytes)`);
    }
  }

  // Print manifest if present
  if (zip.files['Logs/archive_manifest.txt']) {
    const manifestTxt = await zip.files['Logs/archive_manifest.txt'].async('text');
    console.log('\n--- ARCHIVE MANIFEST PREVIEW ---');
    console.log(manifestTxt);
  }
}

async function run() {
  await verifyZipContents('scratch/Archive_1_2026-06-01_2026-06-05.zip');
  await verifyZipContents('scratch/Archive_2_2026-06-06_2026-06-12.zip');
}

run().catch(console.error);
