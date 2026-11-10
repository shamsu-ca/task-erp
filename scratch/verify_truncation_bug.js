import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseKey;
env.split('\n').forEach(line => {
  const trimmed = line.trim();
  if (trimmed.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = trimmed.split('=')[1].trim();
  if (trimmed.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseKey = trimmed.split('=')[1].trim();
});

const supabaseAdmin = createClient(supabaseUrl, supabaseKey);

async function testTruncation() {
  console.log("=== TESTING POSTGREST 1000-ROW LIMIT TRUNCATION ===");

  // 1. Unordered fetch (what SupabaseDataContext.jsx currently does):
  const { data: unordered, count: totalCount } = await supabaseAdmin
    .from('work_items')
    .select('*', { count: 'exact' });

  console.log(`Total rows in work_items table: ${totalCount}`);
  console.log(`Unordered .select('*') returned: ${unordered.length} rows.`);
  const todayInUnordered = unordered.filter(w => w.expected_date === '2026-07-29');
  console.log(`Today's tasks in unordered fetch: ${todayInUnordered.length}`);

  // 2. Ordered fetch by created_at DESC or expected_date DESC (or fetching all rows):
  const { data: ordered } = await supabaseAdmin
    .from('work_items')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(2000);

  console.log(`\nOrdered .order('created_at', { ascending: false }).limit(2000) returned: ${ordered.length} rows.`);
  const todayInOrdered = ordered.filter(w => w.expected_date === '2026-07-29');
  console.log(`Today's tasks in ordered fetch: ${todayInOrdered.length}`);

  console.log("\nSample today tasks found in ordered fetch:");
  todayInOrdered.slice(0, 5).forEach(t => {
    console.log(`- "${t.title}" | expected_date: ${t.expected_date} | created_at: ${t.created_at} | assignee: ${t.assignee_id}`);
  });
}

testTruncation().catch(console.error);
