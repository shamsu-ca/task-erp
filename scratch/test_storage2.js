import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseServiceKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseServiceKey = line.split('=')[1].trim();
});

const admin = createClient(supabaseUrl, supabaseServiceKey);

async function testStorage() {
  console.log('Testing createBucket without fileSizeLimit...');
  const { data: bData, error: bErr } = await admin.storage.createBucket('archives', {
    public: true
  });
  console.log('Create bucket result:', bData, 'Error:', bErr);

  const { data: buckets, error: listErr } = await admin.storage.listBuckets();
  console.log('Current buckets:', buckets, 'Error:', listErr);

  if (buckets && buckets.some(b => b.name === 'archives')) {
    const testBuf = Buffer.from('Archive test preservation content');
    const { data: upData, error: upErr } = await admin.storage.from('archives').upload('test.txt', testBuf, { upsert: true });
    console.log('Upload test result:', upData, 'Error:', upErr);

    const { data: downData, error: downErr } = await admin.storage.from('archives').download('test.txt');
    console.log('Download test result size:', downData ? (await downData.text()).length : 0, 'Error:', downErr);
  }
}

testStorage().catch(console.error);
