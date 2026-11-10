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

async function fetchAllWorkItems(supabase) {
  let allData = [];
  let from = 0;
  const step = 1000;
  let keepFetching = true;

  while (keepFetching) {
    const { data, error } = await supabase
      .from('work_items')
      .select('*')
      .order('created_at', { ascending: false })
      .range(from, from + step - 1);

    if (error || !data || data.length === 0) {
      keepFetching = false;
    } else {
      allData = allData.concat(data);
      if (data.length < step) {
        keepFetching = false;
      } else {
        from += step;
      }
    }
  }
  return allData;
}

async function runTest() {
  console.log("=== TESTING fetchAllWorkItems HELPER ===");
  const items = await fetchAllWorkItems(supabaseAdmin);
  console.log(`Total work_items loaded: ${items.length}`);
  
  const todayIST = "2026-07-29";
  const todayItems = items.filter(w => w.expected_date === todayIST);
  console.log(`Today's tasks count: ${todayItems.length}`);
  console.log("\nSample today tasks:");
  todayItems.slice(0, 5).forEach(t => {
    console.log(`- "${t.title}" | expected_date: ${t.expected_date} | assignee: ${t.assignee_id}`);
  });
}

runTest().catch(console.error);
