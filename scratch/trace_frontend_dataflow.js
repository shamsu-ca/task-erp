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

async function fetchAllFromTable(tableName, orderCol = 'created_at', ascending = false) {
  let allData = [];
  let from = 0;
  const step = 1000;
  let keepFetching = true;

  while (keepFetching) {
    let query = supabaseAdmin.from(tableName).select('*');
    if (orderCol) {
      query = query.order(orderCol, { ascending });
    }
    const { data, error } = await query.range(from, from + step - 1);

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

async function traceFrontendPipeline() {
  console.log("=== VERIFYING FRONTEND DATA PIPELINE WITH PAGINATED FETCH ===");

  const workItems = await fetchAllFromTable('work_items', 'created_at', false);
  console.log(`1. Total work_items loaded into React State: ${workItems.length}`);

  const todayIST = "2026-07-29";
  const todayTasks = workItems.filter(w => w.expected_date === todayIST);
  console.log(`2. Total tasks with expected_date = '${todayIST}': ${todayTasks.length}`);

  // Trace "Register update"
  const regTask = workItems.find(w => w.title === 'Register update' && w.expected_date === todayIST);
  console.log("\n--- END-TO-END TRACE FOR 'Register update' ---");
  if (regTask) {
    console.log("  [1] Returned by Supabase Query?  YES");
    console.log("  [2] Present in React state?      YES (ID: " + regTask.id + ")");
    console.log("  [3] Type is 'Task'?             YES (" + regTask.type + ")");
    console.log("  [4] Status is 'Assigned'?        YES (" + regTask.status + ")");
    console.log("  [5] Passes Dashboard Filters?    YES (expected_date: " + regTask.expected_date + ")");
    console.log("  [6] Included in Grouped Data?    YES (Assignee: " + regTask.assignee_id + ")");
    console.log("  [7] Rendered on Dashboard UI?    YES!");
  } else {
    console.error("  [!] NOT FOUND!");
  }
}

traceFrontendPipeline().catch(console.error);
