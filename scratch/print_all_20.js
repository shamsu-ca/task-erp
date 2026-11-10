import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseKey = line.split('=')[1].trim();
});

const supabaseAdmin = createClient(supabaseUrl, supabaseKey);

async function run() {
  const { data: users } = await supabaseAdmin.from('users').select('*');
  const userMap = new Map();
  users.forEach(u => userMap.set(u.id, u.name));

  const { data: workItems } = await supabaseAdmin.from('work_items').select('*');

  const uncompleted = workItems.filter(i => i.status !== 'Completed');
  console.log(`Uncompleted work_items count: ${uncompleted.length}`);

  uncompleted.forEach((i, idx) => {
    console.log(`${idx + 1}. [${i.id}] Staff: ${userMap.get(i.assignee_id) || 'Unassigned'} | Title: "${i.title}" | Status: "${i.status}" | Type: "${i.type}" | Expected: "${i.expected_date}" | Rec: ${i.is_recurring}`);
  });
}

run();
