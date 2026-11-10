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

async function generateFullReport() {
  const todayIST = "2026-07-29";
  
  // Call debug RPC on database
  const { data: dbTrace, error: errTrace } = await supabaseAdmin.rpc('debug_spawn_recurring_tasks_ist', {
    check_date: todayIST
  });

  if (errTrace) {
    console.error("Error executing debug RPC:", errTrace);
    return;
  }

  // Query work_items created today (expected_date = 2026-07-29)
  const { data: todayWorkItems } = await supabaseAdmin
    .from('work_items')
    .select('id, title, source_template_item_id, expected_date, created_at')
    .eq('expected_date', todayIST);

  const generatedTemplateIds = new Set((todayWorkItems || []).map(w => w.source_template_item_id));

  console.log("==========================================================================================");
  console.log(`FULL DIAGNOSTIC REPORT FOR TODAY (${todayIST} IST)`);
  console.log(`Total Work Items in database with expected_date = '${todayIST}': ${todayWorkItems ? todayWorkItems.length : 0}`);
  console.log("==========================================================================================");

  console.log(JSON.stringify(dbTrace, null, 2));
}

generateFullReport().catch(console.error);
