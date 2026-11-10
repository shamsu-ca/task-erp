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

async function inspectRules() {
  const { data: savedTasks } = await supabaseAdmin.from('saved_tasks').select('*');
  console.log(`TOTAL TEMPLATES: ${savedTasks.length}`);
  savedTasks.forEach((t, i) => {
    console.log(`${i+1}. [${t.is_recurring ? 'RECURRING' : 'SINGLE'}] [${t.is_active ? 'ACTIVE' : 'INACTIVE'}] [${t.type}] "${t.title}"`);
    console.log(`   Rule: ${JSON.stringify(t.recurrence_rule)}`);
    console.log(`   Assignee: ${t.assignee_id} | last_generated_at: ${t.last_generated_at} | created_at: ${t.created_at}`);
  });
}

inspectRules();
