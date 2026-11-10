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

  const { data: users } = await supabaseAdmin.from('users').select('*');
  const userMap = new Map();
  users.forEach(u => userMap.set(u.id, u.name));

  const { data: workItems, error } = await supabaseAdmin.from('work_items').select('*');
  if (error) {
    console.error("Error fetching work_items:", error);
    return;
  }

  console.log(`Total rows in work_items: ${workItems.length}`);

  const uncompleted = workItems.filter(i => i.status !== 'Completed');
  console.log(`Total uncompleted rows in work_items: ${uncompleted.length}`);

  const staffOverdueCounts = {};
  const overdueList = [];

  uncompleted.forEach(item => {
    const assigneeName = userMap.get(item.assignee_id) || 'Unassigned';
    
    // Check overdue condition matching statusUtils.js:
    // isOverdue: item.expected_date && item.status !== 'Completed' && todayStr > item.expected_date
    const isOverdue = item.expected_date && todayStr > item.expected_date;

    if (isOverdue) {
      overdueList.push({ ...item, assigneeName });
      staffOverdueCounts[assigneeName] = (staffOverdueCounts[assigneeName] || 0) + 1;
    }
  });

  console.log(`\nOVERDUE ITEMS COUNT (matching statusUtils.js): ${overdueList.length}`);
  console.log("OVERDUE BREAKDOWN BY STAFF:", staffOverdueCounts);

  console.log("\nDETAILED OVERDUE ITEMS:");
  overdueList.forEach((o, index) => {
    console.log(`${index + 1}. [${o.id}] Staff: "${o.assigneeName}" | Title: "${o.title}" | Type: ${o.type} | Expected: ${o.expected_date} | Status: ${o.status} | Recurring: ${o.is_recurring}`);
  });
}

run();
