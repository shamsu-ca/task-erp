import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, anonKey, serviceKey;
env.split('\n').forEach(line => {
  const trimmed = line.trim();
  if (trimmed.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = trimmed.split('=')[1].trim();
  if (trimmed.startsWith('VITE_SUPABASE_ANON_KEY=')) anonKey = trimmed.split('=')[1].trim();
  if (trimmed.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) serviceKey = trimmed.split('=')[1].trim();
});

const supabaseAnon = createClient(supabaseUrl, anonKey);
const supabaseAdmin = createClient(supabaseUrl, serviceKey);

async function testRlsWorkItems() {
  console.log("=== TESTING RLS & READ PERMISSIONS ON WORK_ITEMS ===");

  // 1. Service role count
  const { data: adminWi, error: errAdmin } = await supabaseAdmin
    .from('work_items')
    .select('id, title, assignee_id, expected_date')
    .eq('expected_date', '2026-07-27');

  console.log(`Service Role (Admin) fetched ${adminWi?.length || 0} work_items for 2026-07-27.`);

  // 2. Anon client count
  const { data: anonWi, error: errAnon } = await supabaseAnon
    .from('work_items')
    .select('id, title, assignee_id, expected_date')
    .eq('expected_date', '2026-07-27');

  if (errAnon) {
    console.error("Anon query error:", errAnon.message);
  } else {
    console.log(`Anon client fetched ${anonWi?.length || 0} work_items for 2026-07-27.`);
  }

  // 3. Test with each user's authenticated session (or checking RLS policies)
  const { data: users } = await supabaseAdmin.from('users').select('id, name, role');
  console.log("\nTesting users list:");
  (users || []).forEach(u => console.log(`- ${u.name} (role: ${u.role}, id: ${u.id})`));
}

testRlsWorkItems();
