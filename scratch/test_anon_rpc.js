import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, anonKey;
env.split('\n').forEach(line => {
  const trimmed = line.trim();
  if (trimmed.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = trimmed.split('=')[1].trim();
  if (trimmed.startsWith('VITE_SUPABASE_ANON_KEY=')) anonKey = trimmed.split('=')[1].trim();
});

const supabaseAnon = createClient(supabaseUrl, anonKey);

async function testAnonRpc() {
  console.log("=== TESTING ANON RPC CALL spawn_recurring_tasks_ist ===");
  const { data, error } = await supabaseAnon.rpc('spawn_recurring_tasks_ist');
  if (error) {
    console.error("ANON RPC ERROR:", error);
  } else {
    console.log("ANON RPC SUCCESS! Data:", data);
  }
}

testAnonRpc();
