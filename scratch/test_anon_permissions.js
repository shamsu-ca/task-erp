import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseAnonKey, supabaseServiceKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_ANON_KEY=')) supabaseAnonKey = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseServiceKey = line.split('=')[1].trim();
});

const anon = createClient(supabaseUrl, supabaseAnonKey);
const admin = createClient(supabaseUrl, supabaseServiceKey);

async function testPermissions() {
  console.log('Testing anon permissions on all target tables...');

  // 1. containers
  const { data: cData, error: cErr } = await admin.from('containers').insert([{ title: 'PERM_TEST_C', type: 'Project' }]).select();
  const cId = cData[0].id;
  const { data: cDel, error: cDelErr } = await anon.from('containers').delete().eq('id', cId).select();
  console.log('Containers anon delete:', cDel?.length, 'Error:', cDelErr);

  // 2. leave_requests
  const { data: u } = await admin.from('users').select('id').limit(1);
  const uId = u[0].id;
  const { data: lData, error: lErr } = await admin.from('leave_requests').insert([{
    user_id: uId, leave_type: 'Full Day', from_date: '2026-01-01', to_date: '2026-01-02', status: 'Approved'
  }]).select();
  const lId = lData[0].id;
  const { data: lDel, error: lDelErr } = await anon.from('leave_requests').delete().eq('id', lId).select();
  console.log('Leave_requests anon delete:', lDel?.length, 'Error:', lDelErr);

  // 3. notifications
  const { data: nData, error: nErr } = await admin.from('notifications').insert([{ title: 'PERM_TEST_N', is_read: true }]).select();
  const nId = nData[0].id;
  const { data: nDel, error: nDelErr } = await anon.from('notifications').delete().eq('id', nId).select();
  console.log('Notifications anon delete:', nDel?.length, 'Error:', nDelErr);

  // 4. archives
  const { data: aData, error: aErr } = await anon.from('archives').insert([{
    archive_number: 9999,
    archive_date: new Date().toISOString(),
    total_items: 0,
    metadata: { test: true }
  }]).select();
  console.log('Archives anon insert:', aData?.length, 'Error:', aErr);
  if (aData && aData.length > 0) {
    const aId = aData[0].id;
    const { data: aUp, error: aUpErr } = await anon.from('archives').update({ metadata: { test: false } }).eq('id', aId).select();
    console.log('Archives anon update:', aUp?.length, 'Error:', aUpErr);
    // clean up dummy archive
    await admin.from('archives').delete().eq('id', aId);
  }
}

testPermissions().catch(console.error);
