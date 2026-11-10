import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseKey, supabaseAnonKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_ANON_KEY=')) supabaseAnonKey = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseKey = line.split('=')[1].trim();
});

const supabaseAdmin = createClient(supabaseUrl, supabaseKey);

async function run() {
  console.log("Checking profiles vs users in RLS policies...");
  
  // Find Shamsuddin Hudawi profile
  const { data: users, error: uErr } = await supabaseAdmin.from('users').select('*').ilike('name', '%shamsuddin%');
  console.log("Shamsuddin user profile:", users, uErr);

  if (users && users.length > 0) {
    const shams = users[0];
    console.log("Shamsuddin role:", shams.role, "ID:", shams.id);
  }
}

run();
