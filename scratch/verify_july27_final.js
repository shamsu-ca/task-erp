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

async function verifyJuly27Final() {
  const todayIST = "2026-07-27";
  console.log(`=======================================================`);
  console.log(`   FINAL VERIFICATION FOR TODAY (${todayIST})   `);
  console.log(`=======================================================\n`);

  const { data: workItems } = await supabaseAdmin
    .from('work_items')
    .select('*')
    .eq('expected_date', todayIST);

  const { data: users } = await supabaseAdmin.from('users').select('*');
  const userMap = new Map((users || []).map(u => [u.id, u]));

  console.log(`Total Work Items Due Today (${todayIST}): ${workItems.length}`);

  const grouped = {};
  workItems.forEach(w => {
    const uName = userMap.get(w.assignee_id)?.name || w.assignee_id || 'Unassigned';
    if (!grouped[uName]) grouped[uName] = [];
    grouped[uName].push(w.title);
  });

  console.log("\nToday's Focus Tasks Grouped By Assignee Name:");
  Object.entries(grouped).forEach(([name, titles]) => {
    console.log(`- ${name} (${titles.length} tasks):`);
    titles.forEach(t => console.log(`    • "${t}"`));
  });
}

verifyJuly27Final();
