import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseServiceKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseServiceKey = line.split('=')[1].trim();
});

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function inspectSchema() {
  console.log('=== COUNT ALL ROWS IN WORK_ITEMS ===');
  // Fetch count by status
  const { count: totalWi } = await supabase.from('work_items').select('*', { count: 'exact', head: true });
  console.log('Total work_items:', totalWi);

  const { count: completedWi } = await supabase.from('work_items').select('*', { count: 'exact', head: true }).eq('status', 'Completed');
  console.log('Completed work_items:', completedWi);

  const { count: assignedWi } = await supabase.from('work_items').select('*', { count: 'exact', head: true }).eq('status', 'Assigned');
  console.log('Assigned work_items:', assignedWi);

  const { count: ongoingWi } = await supabase.from('work_items').select('*', { count: 'exact', head: true }).eq('status', 'Ongoing');
  console.log('Ongoing work_items:', ongoingWi);

  console.log('\n=== CHECK FOREIGN KEYS ON WORK_ITEMS ===');
  // Let's query information_schema if possible or test constraints
  // In Supabase, we can check pg_catalog or information_schema via a postgres function, or let's test if we can run an RPC or query
  // Let's see if we have any existing rpc or if we can inspect constraints:
  // Let's check schema.sql or migration files in the repo
  console.log('Checking notifications foreign key...');
  const { count: totalNotifs } = await supabase.from('notifications').select('*', { count: 'exact', head: true });
  console.log('Total notifications:', totalNotifs);

  const { count: notifsWithWi } = await supabase.from('notifications').select('*', { count: 'exact', head: true }).not('work_item_id', 'is', null);
  console.log('Notifications with work_item_id:', notifsWithWi);

  console.log('\n=== CHECK LEAVE REQUESTS ===');
  const { count: totalLeaves } = await supabase.from('leave_requests').select('*', { count: 'exact', head: true });
  console.log('Total leave_requests:', totalLeaves);

  const { count: approvedLeaves } = await supabase.from('leave_requests').select('*', { count: 'exact', head: true }).eq('status', 'Approved');
  console.log('Approved leave_requests:', approvedLeaves);

  console.log('\n=== CHECK ARCHIVES TABLE SCHEMA ===');
  const { data: archCols, error: colErr } = await supabase.from('archives').select('*').limit(1);
  console.log('Archives columns:', archCols ? Object.keys(archCols[0] || {}) : colErr);
}

inspectSchema().catch(console.error);
