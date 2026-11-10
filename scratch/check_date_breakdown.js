import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseServiceKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseServiceKey = line.split('=')[1].trim();
});

const admin = createClient(supabaseUrl, supabaseServiceKey);

async function checkDateBreakdown() {
  console.log('Fetching all work items...');
  let items = [];
  let from = 0;
  while (true) {
    const { data } = await admin.from('work_items').select('*').range(from, from + 999);
    if (!data || data.length === 0) break;
    items = items.concat(data);
    if (data.length < 1000) break;
    from += 1000;
  }

  console.log('Total items in DB:', items.length);

  // June 1 to June 5
  const p1 = items.filter(w => {
    const d = (w.completed_at || w.created_at || '').substring(0, 10);
    return d >= '2026-06-01' && d <= '2026-06-05';
  });
  console.log('Work items in 2026-06-01 to 2026-06-05:', p1.length, 'Completed:', p1.filter(w => w.status === 'Completed').length, 'Active/Assigned:', p1.filter(w => w.status !== 'Completed').length);

  // June 6 to June 12
  const p2 = items.filter(w => {
    const d = (w.completed_at || w.created_at || '').substring(0, 10);
    return d >= '2026-06-06' && d <= '2026-06-12';
  });
  console.log('Work items in 2026-06-06 to 2026-06-12:', p2.length, 'Completed:', p2.filter(w => w.status === 'Completed').length, 'Active/Assigned:', p2.filter(w => w.status !== 'Completed').length);

  // Check leave requests in June
  const { data: leaves } = await admin.from('leave_requests').select('*');
  const leavesP1 = leaves.filter(l => l.from_date >= '2026-06-01' && l.to_date <= '2026-06-05');
  console.log('Leave requests in June 1-5:', leavesP1.length, leavesP1.map(l => ({ id: l.id, status: l.status, from: l.from_date, to: l.to_date })));

  const leavesP2 = leaves.filter(l => l.from_date >= '2026-06-06' && l.to_date <= '2026-06-12');
  console.log('Leave requests in June 6-12:', leavesP2.length, leavesP2.map(l => ({ id: l.id, status: l.status, from: l.from_date, to: l.to_date })));
}

checkDateBreakdown().catch(console.error);
