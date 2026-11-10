import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseKey, supabaseAnonKey;
env.split('\n').forEach(line => {
  const trimmed = line.trim();
  if (trimmed.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = trimmed.split('=')[1].trim();
  if (trimmed.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseKey = trimmed.split('=')[1].trim();
  if (trimmed.startsWith('VITE_SUPABASE_ANON_KEY=')) supabaseAnonKey = trimmed.split('=')[1].trim();
});

const supabaseAdmin = createClient(supabaseUrl, supabaseKey);
const supabaseAnon = createClient(supabaseUrl, supabaseAnonKey);

async function checkAnonRPC() {
  console.log("=== TESTING ANON CALL TO spawn_recurring_tasks_ist ===");
  const { data, error } = await supabaseAnon.rpc('spawn_recurring_tasks_ist');
  console.log("Anon RPC Result:", { data, error });
}

checkAnonRPC().catch(console.error);
