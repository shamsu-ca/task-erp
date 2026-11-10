import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseAnonKey, supabaseServiceKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_ANON_KEY=')) supabaseAnonKey = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseServiceKey = line.split('=')[1].trim();
});

const supabaseService = createClient(supabaseUrl, supabaseServiceKey);
const supabaseAnon = createClient(supabaseUrl, supabaseAnonKey);

async function testDelete() {
  const { data: completed, error: compErr } = await supabaseService
    .from('work_items')
    .select('id, title, created_by, assignee_id')
    .eq('status', 'Completed')
    .is('container_id', null);

  console.log('Completed standalone count (service role):', completed?.length);

  // Check how many items client-side supabase query gets
  const { data: anonCompleted, error: anonErr } = await supabaseAnon
    .from('work_items')
    .select('id, status, container_id')
    .eq('status', 'Completed')
    .is('container_id', null);

  console.log('Completed standalone count (anon client):', anonCompleted?.length, 'Error:', anonErr?.message);

  if (completed && completed.length > 0) {
    const testId = completed[0].id;
    console.log("Testing delete on ID:", testId);
    
    // Try delete with anon client (same as frontend without auth context or with custom auth)
    const { data: delAnon, error: delAnonErr } = await supabaseAnon
      .from('work_items')
      .delete()
      .eq('id', testId)
      .select();

    console.log("Anon delete error:", delAnonErr?.message);
    console.log("Anon delete affected rows:", delAnon?.length);
  }
}

testDelete().catch(console.error);
