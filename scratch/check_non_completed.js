import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseKey = line.split('=')[1].trim();
});

const supabaseAdmin = createClient(supabaseUrl, supabaseKey);

async function check() {
  const { data: users } = await supabaseAdmin.from('users').select('*');
  const userMap = new Map();
  users.forEach(u => userMap.set(u.id, u.name));

  const { data: workItems } = await supabaseAdmin.from('work_items').select('*');

  console.log("Checking all work_items by status:");
  const statusCounts = {};
  workItems.forEach(i => {
    statusCounts[i.status] = (statusCounts[i.status] || 0) + 1;
  });
  console.log("Status distribution:", statusCounts);

  const nonCompleted = workItems.filter(i => i.status !== 'Completed' && !['project', 'event', 'phase'].includes(i.type?.toLowerCase()) && !i.is_recurring);

  console.log(`Non-completed actionable items remaining: ${nonCompleted.length}`);
  nonCompleted.forEach(i => {
    console.log(`- Staff: ${userMap.get(i.assignee_id) || 'Unassigned'} | Title: "${i.title}" | Due: ${i.expected_date || 'No Date'} | Status: ${i.status}`);
  });
}

check();
