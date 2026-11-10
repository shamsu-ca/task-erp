import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseServiceKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseServiceKey = line.split('=')[1].trim();
});

const admin = createClient(supabaseUrl, supabaseServiceKey);

async function preAudit() {
  console.log('==============================================');
  console.log('         PRE-TEST DATABASE AUDIT               ');
  console.log('==============================================');

  const { count: wiCount } = await admin.from('work_items').select('*', { count: 'exact', head: true });
  const { count: wiCompleted } = await admin.from('work_items').select('*', { count: 'exact', head: true }).eq('status', 'Completed');
  const { count: wiAssigned } = await admin.from('work_items').select('*', { count: 'exact', head: true }).eq('status', 'Assigned');
  const { count: wiOngoing } = await admin.from('work_items').select('*', { count: 'exact', head: true }).eq('status', 'Ongoing');

  const { count: leaveCount } = await admin.from('leave_requests').select('*', { count: 'exact', head: true });
  const { count: leaveApproved } = await admin.from('leave_requests').select('*', { count: 'exact', head: true }).eq('status', 'Approved');
  const { count: leaveRejected } = await admin.from('leave_requests').select('*', { count: 'exact', head: true }).eq('status', 'Rejected');
  const { count: leavePending } = await admin.from('leave_requests').select('*', { count: 'exact', head: true }).eq('status', 'Pending');

  const { count: notifCount } = await admin.from('notifications').select('*', { count: 'exact', head: true });
  const { count: notifRead } = await admin.from('notifications').select('*', { count: 'exact', head: true }).eq('is_read', true);
  const { count: notifUnread } = await admin.from('notifications').select('*', { count: 'exact', head: true }).eq('is_read', false);

  const { count: contCount } = await admin.from('containers').select('*', { count: 'exact', head: true });
  const { count: archCount } = await admin.from('archives').select('*', { count: 'exact', head: true });

  console.log(`WORK_ITEMS: Total=${wiCount}, Completed=${wiCompleted}, Assigned=${wiAssigned}, Ongoing=${wiOngoing}`);
  console.log(`LEAVE_REQUESTS: Total=${leaveCount}, Approved=${leaveApproved}, Rejected=${leaveRejected}, Pending=${leavePending}`);
  console.log(`NOTIFICATIONS: Total=${notifCount}, Read=${notifRead}, Unread=${notifUnread}`);
  console.log(`CONTAINERS: Total=${contCount}`);
  console.log(`ARCHIVES: Total=${archCount}`);

  // Specifically check June 1 - June 5
  console.log('\n--- TARGET PERIOD 1: 2026-06-01 to 2026-06-05 ---');
  let allWi = [];
  let from = 0;
  while (true) {
    const { data } = await admin.from('work_items').select('id, title, status, completed_at, created_at, expected_date').range(from, from + 999);
    if (!data || data.length === 0) break;
    allWi = allWi.concat(data);
    if (data.length < 1000) break;
    from += 1000;
  }
  const wiP1 = allWi.filter(w => {
    const d = (w.completed_at || w.created_at || '').substring(0, 10);
    return d >= '2026-06-01' && d <= '2026-06-05';
  });
  const wiP1Completed = wiP1.filter(w => w.status === 'Completed');
  const wiP1Active = wiP1.filter(w => w.status !== 'Completed');
  console.log(`Period 1 Work Items: Total=${wiP1.length}, Completed=${wiP1Completed.length}, Active=${wiP1Active.length}`);

  const { data: leaves } = await admin.from('leave_requests').select('*');
  const leaveP1 = leaves.filter(l => l.from_date >= '2026-06-01' && l.to_date <= '2026-06-05');
  console.log(`Period 1 Leaves: Total=${leaveP1.length}, Statuses=`, leaveP1.map(l => ({ id: l.id, status: l.status, from: l.from_date, to: l.to_date })));

  // Specifically check June 6 - June 12
  console.log('\n--- TARGET PERIOD 2: 2026-06-06 to 2026-06-12 ---');
  const wiP2 = allWi.filter(w => {
    const d = (w.completed_at || w.created_at || '').substring(0, 10);
    return d >= '2026-06-06' && d <= '2026-06-12';
  });
  const wiP2Completed = wiP2.filter(w => w.status === 'Completed');
  const wiP2Active = wiP2.filter(w => w.status !== 'Completed');
  console.log(`Period 2 Work Items: Total=${wiP2.length}, Completed=${wiP2Completed.length}, Active=${wiP2Active.length}`);

  const leaveP2 = leaves.filter(l => l.from_date >= '2026-06-06' && l.to_date <= '2026-06-12');
  console.log(`Period 2 Leaves: Total=${leaveP2.length}, Statuses=`, leaveP2.map(l => ({ id: l.id, status: l.status, from: l.from_date, to: l.to_date })));

  // Write snapshot to scratch/pre_test_counts.json
  const snapshot = {
    timestamp: new Date().toISOString(),
    counts: {
      work_items: { total: wiCount, completed: wiCompleted, assigned: wiAssigned, ongoing: wiOngoing },
      leave_requests: { total: leaveCount, approved: leaveApproved, rejected: leaveRejected, pending: leavePending },
      notifications: { total: notifCount, read: notifRead, unread: notifUnread },
      containers: { total: contCount },
      archives: { total: archCount }
    },
    period1: {
      work_items_completed: wiP1Completed.length,
      work_items_active: wiP1Active.length,
      leaves: leaveP1.length
    },
    period2: {
      work_items_completed: wiP2Completed.length,
      work_items_active: wiP2Active.length,
      leaves: leaveP2.length
    }
  };
  fs.writeFileSync('scratch/pre_test_counts.json', JSON.stringify(snapshot, null, 2));
  console.log('\nSaved pre-test audit snapshot to scratch/pre_test_counts.json');
}

preAudit().catch(console.error);
