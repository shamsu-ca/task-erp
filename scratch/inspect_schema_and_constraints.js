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

async function inspectSchema() {
  console.log("=== INSPECTING WORK_ITEMS SCHEMA & RECENT INSERTIONS ===");

  // Fetch sample work_item
  const { data: wiSample, error: errWi } = await supabaseAdmin.from('work_items').select('*').limit(1);
  if (wiSample && wiSample[0]) {
    console.log("work_items Columns:", Object.keys(wiSample[0]));
  }

  // Fetch sample saved_task
  const { data: stSample, error: errSt } = await supabaseAdmin.from('saved_tasks').select('*').limit(1);
  if (stSample && stSample[0]) {
    console.log("saved_tasks Columns:", Object.keys(stSample[0]));
  }
}

inspectSchema().catch(console.error);
