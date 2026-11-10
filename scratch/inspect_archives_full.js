import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseServiceKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseServiceKey = line.split('=')[1].trim();
});

const admin = createClient(supabaseUrl, supabaseServiceKey);

async function inspectArchives() {
  const { data: rows, error } = await admin.from('archives').select('*').order('archive_number', { ascending: true });
  console.log('Error:', error);
  console.log(JSON.stringify(rows, null, 2));
}

inspectArchives().catch(console.error);
