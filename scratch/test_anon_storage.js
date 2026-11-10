import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseAnonKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_ANON_KEY=')) supabaseAnonKey = line.split('=')[1].trim();
});

const anon = createClient(supabaseUrl, supabaseAnonKey);

async function testAnonStorage() {
  console.log('Testing upload with anon client...');
  const testBuf = Buffer.from('Anon upload test');
  const { data: up, error: upErr } = await anon.storage.from('archives').upload('anon_test.txt', testBuf, { upsert: true });
  console.log('Anon upload:', up, 'Error:', upErr);

  const { data: down, error: downErr } = await anon.storage.from('archives').download('test.txt');
  console.log('Anon download:', down ? 'Success' : 'Failed', 'Error:', downErr);

  const { data: pubUrl } = anon.storage.from('archives').getPublicUrl('test.txt');
  console.log('Public URL:', pubUrl?.publicUrl);
}

testAnonStorage().catch(console.error);
