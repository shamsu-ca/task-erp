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

async function checkJuly27() {
  const todayIST = "2026-07-27";
  console.log(`=== CHECKING RECURRING TASKS FOR TODAY (${todayIST}) ===\n`);

  // 1. Fetch work_items with expected_date = 2026-07-27
  const { data: workItems, error: errWi } = await supabaseAdmin
    .from('work_items')
    .select('*')
    .eq('expected_date', todayIST);

  console.log(`Total work_items with expected_date = ${todayIST}: ${(workItems || []).length}`);

  // 2. Fetch saved_tasks
  const { data: savedTasks, error: errSt } = await supabaseAdmin
    .from('saved_tasks')
    .select('*')
    .eq('is_recurring', true);

  console.log(`Total saved_tasks (is_recurring=true): ${(savedTasks || []).length}\n`);

  const lastGenCounts = {};
  (savedTasks || []).forEach(st => {
    const d = st.last_generated_at || 'Never';
    lastGenCounts[d] = (lastGenCounts[d] || 0) + 1;
  });
  console.log("saved_tasks.last_generated_at distribution:", lastGenCounts);

  // 3. Test running spawn_recurring_tasks_ist() RPC right now!
  console.log("\nTriggering spawn_recurring_tasks_ist() RPC...");
  const { data: rpcRes, error: errRpc } = await supabaseAdmin.rpc('spawn_recurring_tasks_ist');
  if (errRpc) {
    console.error("RPC Error:", errRpc);
  } else {
    console.log("RPC executed successfully!");
  }

  // 4. Re-fetch work_items for 2026-07-27
  const { data: freshWi } = await supabaseAdmin
    .from('work_items')
    .select('*')
    .eq('expected_date', todayIST);

  console.log(`\nAfter RPC call: Total work_items for ${todayIST}: ${(freshWi || []).length}`);
  (freshWi || []).forEach((w, i) => {
    console.log(`  ${i+1}. [${w.status}] "${w.title}" | Assignee: ${w.assignee_id} | CreatedAt: ${w.created_at}`);
  });
}

checkJuly27();
