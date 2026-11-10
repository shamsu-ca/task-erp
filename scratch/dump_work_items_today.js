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

async function dumpWorkItemsToday() {
  const { data: items } = await supabaseAdmin
    .from('work_items')
    .select('*')
    .eq('expected_date', '2026-07-27');

  console.log("=== DUMPING ALL COLUMNS OF TODAY'S WORK ITEMS ===");
  if (items && items.length > 0) {
    console.log("Sample spawned item #1:", JSON.stringify(items[0], null, 2));
    console.log("\nSample spawned item #2:", JSON.stringify(items[1], null, 2));
  } else {
    console.log("No items found for today!");
  }
}

dumpWorkItemsToday();
