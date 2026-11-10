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

  // Trigger spawn_recurring_tasks_ist RPC first, just like the app does!
  try {
    const { error: rpcErr } = await supabaseAdmin.rpc('spawn_recurring_tasks_ist');
    console.log("Executed spawn_recurring_tasks_ist RPC. Error:", rpcErr || "None");
  } catch (err) {
    console.log("RPC execution failed/not found:", err.message);
  }

  const { data: users } = await supabaseAdmin.from('users').select('*');
  const userMap = new Map();
  users.forEach(u => userMap.set(u.id, u.name));

  const { data: workItems, error } = await supabaseAdmin.from('work_items').select('*');
  if (error) {
    console.error(error);
    return;
  }

  console.log(`Total work items in DB: ${workItems.length}`);

  const overdues = [];
  const dueToday = [];
  const nonCompletedNotOverdue = [];

  workItems.forEach(i => {
    if (['project', 'event', 'phase'].includes(i.type?.toLowerCase())) return;
    if (i.is_recurring) return;
    if (i.status === 'Completed') return;

    const assigneeName = userMap.get(i.assignee_id) || 'Unassigned';
    const itemInfo = { ...i, assigneeName };

    if (i.expected_date) {
      if (i.expected_date < todayStr) {
        overdues.push(itemInfo);
      } else if (i.expected_date === todayStr) {
        dueToday.push(itemInfo);
      } else {
        nonCompletedNotOverdue.push(itemInfo);
      }
    } else {
      nonCompletedNotOverdue.push(itemInfo);
    }
  });

  console.log(`\nOVERDUE ITEMS COUNT (expected_date < ${todayStr}): ${overdues.length}`);
  console.log(`DUE TODAY COUNT (expected_date === ${todayStr}): ${dueToday.length}`);
  console.log(`FUTURE/NO DATE UNCOMPLETED: ${nonCompletedNotOverdue.length}`);

  console.log("\n--- OVERDUE BREAKDOWN BY STAFF ---");
  const overdueByStaff = {};
  overdues.forEach(o => {
    overdueByStaff[o.assigneeName] = (overdueByStaff[o.assigneeName] || 0) + 1;
  });
  console.log(overdueByStaff);

  console.log("\n--- OVERDUE ITEMS LIST ---");
  overdues.forEach(o => {
    console.log(`[${o.id}] Staff: ${o.assigneeName} | Title: "${o.title}" | Due: ${o.expected_date} | Status: ${o.status}`);
  });

  console.log("\n--- DUE TODAY BREAKDOWN BY STAFF ---");
  const dueTodayByStaff = {};
  dueToday.forEach(d => {
    dueTodayByStaff[d.assigneeName] = (dueTodayByStaff[d.assigneeName] || 0) + 1;
  });
  console.log(dueTodayByStaff);
}

run();
