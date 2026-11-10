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
  const tables = ['work_items', 'saved_tasks', 'containers', 'saved_containers', 'users', 'leave_requests', 'absences', 'notifications', 'announcements', 'archives'];

  for (const table of tables) {
    const { data, error } = await supabaseAdmin.from(table).select('*');
    if (error) {
      console.log(`Table '${table}': ERROR ${error.message}`);
    } else {
      console.log(`Table '${table}': ${data.length} rows`);
      if (table === 'saved_tasks') {
        const uncompleted = data.filter(i => i.status !== 'Completed');
        console.log(`  saved_tasks uncompleted: ${uncompleted.length}`);
      }
    }
  }
}

run();
