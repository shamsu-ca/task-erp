import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseKey = line.split('=')[1].trim();
});

const supabaseAdmin = createClient(supabaseUrl, supabaseKey);

function getISTDateString(d = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const parts = formatter.formatToParts(d);
  const year = parts.find(p => p.type === 'year').value;
  const month = parts.find(p => p.type === 'month').value;
  const day = parts.find(p => p.type === 'day').value;
  return `${year}-${month}-${day}`;
}

async function run() {
  const todayStr = getISTDateString();
  console.log(`Current IST Date: ${todayStr}`);

  // Call spawn_recurring_tasks_ist RPC
  console.log("Calling spawn_recurring_tasks_ist RPC...");
  const { data: rpcRes, error: rpcErr } = await supabaseAdmin.rpc('spawn_recurring_tasks_ist');
  console.log("RPC result:", rpcRes, "RPC error:", rpcErr);

  const { data: users } = await supabaseAdmin.from('users').select('*');
  const userMap = new Map();
  users.forEach(u => userMap.set(u.id, u.name));

  const { data: workItems } = await supabaseAdmin.from('work_items').select('*');
  
  const overdues = workItems.filter(w => 
    w.expected_date && 
    w.expected_date < todayStr && 
    w.status !== 'Completed' && 
    !w.is_recurring &&
    !['project', 'event', 'phase'].includes(w.type?.toLowerCase())
  );

  console.log(`\nOverdue items after RPC execution: ${overdues.length}`);
  
  const byStaff = {};
  overdues.forEach(o => {
    const name = userMap.get(o.assignee_id) || 'Unassigned';
    byStaff[name] = (byStaff[name] || 0) + 1;
  });
  console.log("Breakdown by staff:", byStaff);

  if (overdues.length > 0) {
    console.log("\nSample overdue items:");
    overdues.slice(0, 10).forEach(o => {
      console.log(`- [${o.id}] Staff: ${userMap.get(o.assignee_id) || 'Unassigned'} | Title: "${o.title}" | Due: ${o.expected_date} | Status: ${o.status}`);
    });
  }
}

run();
