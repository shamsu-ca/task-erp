import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseAnonKey, supabaseServiceKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_ANON_KEY=')) supabaseAnonKey = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseServiceKey = line.split('=')[1].trim();
});

const anon = createClient(supabaseUrl, supabaseAnonKey);
const admin = createClient(supabaseUrl, supabaseServiceKey);

async function testBatch() {
  console.log('Inserting 3 dummy tasks...');
  const { data: inserted, error: inErr } = await admin.from('work_items').insert([
    { title: 'DUMMY_TEST_ARCHIVE_1', type: 'Task', status: 'Completed' },
    { title: 'DUMMY_TEST_ARCHIVE_2', type: 'Task', status: 'Completed' },
    { title: 'DUMMY_TEST_ARCHIVE_3', type: 'Task', status: 'Completed' }
  ]).select();

  console.log('Inserted:', inserted?.map(x => ({ id: x.id, title: x.title })), 'Error:', inErr);
  if (!inserted || inserted.length === 0) return;

  const dummyIds = inserted.map(x => x.id);

  console.log('\nTesting delete with anon client using .in() with 3 IDs...');
  const { data: delData, error: delErr } = await anon
    .from('work_items')
    .delete()
    .in('id', dummyIds)
    .select();

  console.log('Anon delete result count:', delData?.length, 'Error:', delErr);

  // Verify they are actually gone
  const { data: verify, error: vErr } = await admin.from('work_items').select('id').in('id', dummyIds);
  console.log('Remaining in DB (should be 0):', verify?.length);
}

testBatch().catch(console.error);
