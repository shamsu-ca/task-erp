import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseAnonKey, supabaseServiceKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_ANON_KEY=')) supabaseAnonKey = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseServiceKey = line.split('=')[1].trim();
});

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);
const supabaseAnon = createClient(supabaseUrl, supabaseAnonKey);

async function investigate() {
  console.log('=== FOREIGN KEYS ON WORK_ITEMS ===');
  // Check foreign keys referencing work_items or from work_items
  // We can query pg_constraint via direct query or rpc or inspect schema
  
  // Let's test a simple select with anon client
  const { data: anonTest, error: anonErr } = await supabaseAnon.from('work_items').select('id').limit(1);
  console.log('Anon select test:', anonTest ? 'OK' : 'Error:', anonErr);

  // Let's check RLS on tables
  // Let's check permissions of anon role
  const { data: compTasks, error: ctErr } = await supabaseAdmin
    .from('work_items')
    .select('id, title, status, container_id, type, created_at, completed_at, previously_overdue')
    .eq('status', 'Completed')
    .is('container_id', null);

  console.log('Total completed standalone tasks in DB:', compTasks?.length);

  // Check how many of these completed standalone tasks have created_at <= 2026-08-02 (the first archive date!)
  const beforeAug2 = compTasks.filter(t => t.created_at <= '2026-08-03');
  console.log('Completed standalone tasks created on or before 2026-08-03:', beforeAug2.length);

  // Check if any completed tasks are linked to notifications
  if (compTasks.length > 0) {
    const sampleIds = compTasks.slice(0, 10).map(t => t.id);
    const { data: notifs } = await supabaseAdmin.from('notifications').select('id, work_item_id').in('work_item_id', sampleIds);
    console.log('Notifications referencing sample completed tasks:', notifs?.length);
  }

  // Check child work items (parent_id)
  const { data: childItems } = await supabaseAdmin.from('work_items').select('id, parent_id').not('parent_id', 'is', null);
  console.log('Work items with parent_id:', childItems?.length);

  // Check linked_to
  const { data: linkedItems } = await supabaseAdmin.from('work_items').select('id, linked_to').not('linked_to', 'is', null);
  console.log('Work items with linked_to:', linkedItems?.length);

  // Check what happens if anon tries to delete a non-existent dummy id (to test delete permission without deleting real data)
  const dummyId = '00000000-0000-0000-0000-000000000000';
  const { data: delTest, error: delErr } = await supabaseAnon.from('work_items').delete().eq('id', dummyId);
  console.log('Anon delete permission test error:', delErr);

  // Test URL length limit on anon delete with 1200 dummy UUIDs
  const dummyArray = Array.from({ length: 1200 }, (_, i) => `00000000-0000-0000-0000-${String(i).padStart(12, '0')}`);
  const { error: largeDelErr } = await supabaseAnon.from('work_items').delete().in('id', dummyArray);
  console.log('Anon delete with 1200 IDs in URL query error:', largeDelErr);

  // Test with admin client
  const { error: adminLargeDelErr } = await supabaseAdmin.from('work_items').delete().in('id', dummyArray);
  console.log('Admin delete with 1200 IDs in URL query error:', adminLargeDelErr);
}

investigate().catch(console.error);
