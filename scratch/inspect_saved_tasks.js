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

  const { data: savedTasks } = await supabaseAdmin.from('saved_tasks').select('*');
  console.log(`saved_tasks count: ${savedTasks.length}`);
  savedTasks.forEach((st, idx) => {
    console.log(`${idx + 1}. [${st.id}] Title: "${st.title}" | Staff: ${userMap.get(st.assignee_id) || 'Unassigned'} | Recurring: ${st.is_recurring} | LastGen: ${st.last_generated_at || 'None'} | RecRule:`, JSON.stringify(st.recurrence_rule));
  });
}

run();
