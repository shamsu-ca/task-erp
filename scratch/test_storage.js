import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseServiceKey, supabaseAnonKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseServiceKey = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_ANON_KEY=')) supabaseAnonKey = line.split('=')[1].trim();
});

const admin = createClient(supabaseUrl, supabaseServiceKey);
const anon = createClient(supabaseUrl, supabaseAnonKey);

async function testStorage() {
  console.log('Testing bucket creation with service role...');
  const { data: bData, error: bErr } = await admin.storage.createBucket('archives', {
    public: true, // or false depending on whether public download is desired
    fileSizeLimit: 104857600, // 100MB
  });
  console.log('Create bucket result:', bData, 'Error:', bErr);

  const { data: buckets } = await admin.storage.listBuckets();
  console.log('Current buckets:', buckets);

  // Test uploading a small dummy test file
  const testBuf = Buffer.from('Archive test preservation content');
  const { data: upData, error: upErr } = await admin.storage.from('archives').upload('test.txt', testBuf, { upsert: true });
  console.log('Upload test result:', upData, 'Error:', upErr);

  // Test downloading or getting public url
  const { data: urlData } = admin.storage.from('archives').getPublicUrl('test.txt');
  console.log('Public URL:', urlData?.publicUrl);

  // Test anon upload or anon read
  const { data: anonDownload, error: anonDownErr } = await anon.storage.from('archives').download('test.txt');
  console.log('Anon download result size:', anonDownload ? (await anonDownload.text()).length : 0, 'Error:', anonDownErr);
}

testStorage().catch(console.error);
