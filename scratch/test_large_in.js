import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseAnonKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_ANON_KEY=')) supabaseAnonKey = line.split('=')[1].trim();
});

const supabaseAnon = createClient(supabaseUrl, supabaseAnonKey);

async function testLargeIn() {
  const { data: completed } = await supabaseAnon
    .from('work_items')
    .select('id')
    .eq('status', 'Completed')
    .is('container_id', null);

  console.log("Total completed items found:", completed?.length);
  const ids = completed.map(c => c.id);

  // Try delete with .in() on all 1000 items at once (like ReportsPage does)
  const { data, error } = await supabaseAnon
    .from('work_items')
    .delete()
    .in('id', ids)
    .select();

  console.log("Delete error with 1000 IDs at once:", error);
  console.log("Deleted count:", data?.length);
}

testLargeIn().catch(console.error);
