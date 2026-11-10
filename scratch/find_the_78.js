import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseKey, supabaseAnonKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_ANON_KEY=')) supabaseAnonKey = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseKey = line.split('=')[1].trim();
});

const supabaseAdmin = createClient(supabaseUrl, supabaseKey);
const supabaseAnon = createClient(supabaseUrl, supabaseAnonKey);

async function run() {
  console.log("=== SEARCHING FOR THE 78 OVERDUE ITEMS ===");

  const { data: users } = await supabaseAdmin.from('users').select('*');
  const userMap = new Map();
  users.forEach(u => userMap.set(u.id, u.name));

  // 1. Fetch ALL work_items using pagination (Admin)
  let allWorkItems = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabaseAdmin.from('work_items').select('*').order('created_at', { ascending: false }).range(from, from + 999);
    if (error || !data || data.length === 0) break;
    allWorkItems = allWorkItems.concat(data);
    if (data.length < 1000) break;
    from += 1000;
  }

  console.log(`Total work_items in DB (Admin): ${allWorkItems.length}`);

  // Check how many work_items have status != 'Completed'
  const uncompleted = allWorkItems.filter(w => w.status !== 'Completed');
  console.log(`Uncompleted work_items (Admin): ${uncompleted.length}`);

  // 2. Fetch ALL work_items using Anon client (as frontend does)
  let anonWorkItems = [];
  from = 0;
  while (true) {
    const { data, error } = await supabaseAnon.from('work_items').select('*').order('created_at', { ascending: false }).range(from, from + 999);
    if (error || !data || data.length === 0) break;
    anonWorkItems = anonWorkItems.concat(data);
    if (data.length < 1000) break;
    from += 1000;
  }
  console.log(`Total work_items in DB (Anon): ${anonWorkItems.length}`);

  // 3. Check created_at date or expected_date or status values
  const statuses = {};
  allWorkItems.forEach(w => {
    statuses[w.status] = (statuses[w.status] || 0) + 1;
  });
  console.log("Status counts in work_items:", statuses);

  // Check if any work_items have expected_date < today ('2026-08-03')
  const overdueWithAnyStatus = allWorkItems.filter(w => w.expected_date && w.expected_date < '2026-08-03');
  console.log(`work_items with expected_date < 2026-08-03 (regardless of status): ${overdueWithAnyStatus.length}`);

  const overdueByStatus = {};
  overdueWithAnyStatus.forEach(w => {
    overdueByStatus[w.status] = (overdueByStatus[w.status] || 0) + 1;
  });
  console.log("Overdue items breakdown by status:", overdueByStatus);

  // Check which staff members own the non-completed items in overdueWithAnyStatus
  const overdueNotCompleted = overdueWithAnyStatus.filter(w => w.status !== 'Completed');
  console.log(`Overdue & NOT Completed count: ${overdueNotCompleted.length}`);

  const staffCounts = {};
  overdueNotCompleted.forEach(w => {
    const name = userMap.get(w.assignee_id) || 'Unassigned';
    staffCounts[name] = (staffCounts[name] || 0) + 1;
  });
  console.log("Overdue & NOT Completed breakdown by staff:", staffCounts);
}

run();
