import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseServiceKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseServiceKey = line.split('=')[1].trim();
});

const admin = createClient(supabaseUrl, supabaseServiceKey);

async function checkRelationships() {
  console.log('Checking foreign keys via sample deletions on dummy records...');
  // Create dummy container, dummy task, dummy child task, dummy notification
  const { data: c } = await admin.from('containers').insert([{ title: 'FK_TEST_CONTAINER', type: 'Project', status: 'Closed' }]).select();
  const cId = c[0].id;

  const { data: parentW } = await admin.from('work_items').insert([{ title: 'FK_PARENT', container_id: cId, status: 'Completed' }]).select();
  const parentId = parentW[0].id;

  const { data: childW } = await admin.from('work_items').insert([{ title: 'FK_CHILD', parent_id: parentId, status: 'Completed' }]).select();
  const childId = childW[0].id;

  const { data: followW } = await admin.from('work_items').insert([{ title: 'FK_FOLLOWUP', linked_to: parentId, status: 'Completed' }]).select();
  const followId = followW[0].id;

  const { data: notif } = await admin.from('notifications').insert([{ title: 'FK_NOTIF', work_item_id: parentId, is_read: true }]).select();
  const notifId = notif[0].id;

  console.log('Testing deletion of parent task directly:');
  const { error: delParentErr } = await admin.from('work_items').delete().eq('id', parentId);
  console.log('Delete parent error:', delParentErr);

  // Check child
  const { data: checkChild } = await admin.from('work_items').select('id, parent_id').eq('id', childId);
  console.log('Child exists after parent deleted?:', checkChild?.length); // if CASCADE, it was deleted!

  // Check follow up
  const { data: checkFollow } = await admin.from('work_items').select('id, linked_to').eq('id', followId);
  console.log('Followup exists, linked_to value:', checkFollow?.[0]?.linked_to); // if SET NULL, linked_to is null

  // Check notification
  const { data: checkNotif } = await admin.from('notifications').select('id, work_item_id').eq('id', notifId);
  console.log('Notification exists, work_item_id value:', checkNotif?.[0]?.work_item_id); // if SET NULL, work_item_id is null

  // Clean up test records
  await admin.from('work_items').delete().in('id', [childId, followId].filter(Boolean));
  await admin.from('notifications').delete().eq('id', notifId);
  await admin.from('containers').delete().eq('id', cId);
  console.log('Test cleanup complete.');
}

checkRelationships().catch(console.error);
