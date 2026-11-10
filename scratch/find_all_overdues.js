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
  console.log('Today IST:', todayStr);

  let allWorkItems = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabaseAdmin.from('work_items').select('*').range(from, from + 999);
    if (error || !data || data.length === 0) break;
    allWorkItems = allWorkItems.concat(data);
    if (data.length < 1000) break;
    from += 1000;
  }
  console.log('Total work_items in DB:', allWorkItems.length);

  const { data: users } = await supabaseAdmin.from('users').select('*');
  const userMap = new Map();
  (users || []).forEach(u => userMap.set(u.id, u.name));

  const byType = {};
  const staffOverdueCounts = {};

  allWorkItems.forEach(item => {
    const t = item.type || 'none';
    if (!byType[t]) byType[t] = { total: 0, nonCompleted: 0, overdue: 0, overdueRecurring: 0, overdueNonRecurring: 0 };
    byType[t].total++;
    
    if (item.status !== 'Completed') {
      byType[t].nonCompleted++;
      if (item.expected_date && item.expected_date < todayStr) {
        byType[t].overdue++;
        if (item.is_recurring) {
          byType[t].overdueRecurring++;
        } else {
          byType[t].overdueNonRecurring++;
        }

        const userName = userMap.get(item.assignee_id) || 'Unassigned (' + item.assignee_id + ')';
        staffOverdueCounts[userName] = (staffOverdueCounts[userName] || 0) + 1;
      }
    }
  });

  console.log('Breakdown by type:', JSON.stringify(byType, null, 2));
  console.log('\nStaff Overdue Counts (ALL items where expected_date < today and status != Completed):');
  console.log(JSON.stringify(staffOverdueCounts, null, 2));
}

run();
