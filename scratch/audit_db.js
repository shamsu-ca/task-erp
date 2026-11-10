import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseKey = line.split('=')[1].trim();
});

const supabase = createClient(supabaseUrl, supabaseKey);

async function runAudit() {
  console.log('=== 1. ARCHIVES TABLE ===');
  const { data: archives, error: archErr } = await supabase.from('archives').select('*').order('archive_number', { ascending: true });
  console.log('Archives error:', archErr);
  console.log('Archives count:', archives?.length);
  if (archives) {
    archives.forEach(a => {
      console.log(`Archive #${a.archive_number}: id=${a.id}, date=${a.archive_date}, total_items=${a.total_items}, metadata=`, JSON.stringify(a.metadata));
      if (a.archive_summary) {
        console.log(`  Summary metrics:`, JSON.stringify(a.archive_summary.metrics));
      }
    });
  }

  console.log('\n=== 2. STORAGE BUCKETS ===');
  const { data: buckets, error: bErr } = await supabase.storage.listBuckets();
  console.log('Buckets:', buckets, 'Error:', bErr);

  console.log('\n=== 3. TABLE COUNTS ===');
  const tables = ['archives', 'work_items', 'containers', 'leave_requests', 'notifications', 'announcements', 'absences', 'users', 'saved_tasks', 'saved_containers'];
  for (const t of tables) {
    const { count, error } = await supabase.from(t).select('*', { count: 'exact', head: true });
    console.log(`Table ${t}: count = ${count}, error = ${error?.message || 'none'}`);
  }

  console.log('\n=== 4. WORK_ITEMS BREAKDOWN ===');
  const { data: items, error: wiErr } = await supabase.from('work_items').select('id, type, status, container_id, expected_date, completed_at, created_at, previously_overdue, is_archived');
  if (items) {
    console.log(`Total work_items: ${items.length}`);
    const byType = {};
    const byStatus = {};
    let completedStandalone = 0;
    let completedWithContainer = 0;
    let overdueCount = 0;
    let prevOverdueCount = 0;
    const today = new Date().toISOString().split('T')[0];

    items.forEach(w => {
      byType[w.type] = (byType[w.type] || 0) + 1;
      byStatus[w.status] = (byStatus[w.status] || 0) + 1;
      if (w.status === 'Completed' && !w.container_id && (w.type === 'Task' || w.type === 'Checklist')) {
        completedStandalone++;
      }
      if (w.status === 'Completed' && w.container_id) {
        completedWithContainer++;
      }
      if (w.status !== 'Completed' && w.expected_date && w.expected_date < today) {
        overdueCount++;
      }
      if (w.previously_overdue) {
        prevOverdueCount++;
      }
    });

    console.log('By Type:', byType);
    console.log('By Status:', byStatus);
    console.log('Completed Standalone Tasks/Checklists (no container):', completedStandalone);
    console.log('Completed With Container:', completedWithContainer);
    console.log('Overdue (expected_date < today):', overdueCount);
    console.log('Previously Overdue flag count:', prevOverdueCount);

    // Min and max dates
    const createdDates = items.map(w => w.created_at).filter(Boolean).sort();
    console.log(`Created date range: ${createdDates[0]} to ${createdDates[createdDates.length - 1]}`);
    const completedDates = items.map(w => w.completed_at).filter(Boolean).sort();
    console.log(`Completed date range: ${completedDates[0]} to ${completedDates[completedDates.length - 1]}`);
  }

  console.log('\n=== 5. CONTAINERS BREAKDOWN ===');
  const { data: containers } = await supabase.from('containers').select('*');
  if (containers) {
    console.log(`Total containers: ${containers.length}`);
    const byStatus = {};
    const byType = {};
    containers.forEach(c => {
      byStatus[c.status || 'null'] = (byStatus[c.status || 'null'] || 0) + 1;
      byType[c.type || 'null'] = (byType[c.type || 'null'] || 0) + 1;
    });
    console.log('Containers by Status:', byStatus);
    console.log('Containers by Type:', byType);
    const closed = containers.filter(c => c.status === 'Closed');
    console.log('Closed containers:', closed.map(c => ({ id: c.id, title: c.title, type: c.type, status: c.status })));
  }

  console.log('\n=== 6. LEAVE REQUESTS BREAKDOWN ===');
  const { data: leaves } = await supabase.from('leave_requests').select('*');
  if (leaves) {
    console.log(`Total leave requests: ${leaves.length}`);
    const byStatus = {};
    leaves.forEach(l => {
      byStatus[l.status || 'null'] = (byStatus[l.status || 'null'] || 0) + 1;
    });
    console.log('Leave by Status:', byStatus);
    const leaveDates = leaves.map(l => l.from_date).filter(Boolean).sort();
    console.log(`Leave from_date range: ${leaveDates[0]} to ${leaveDates[leaveDates.length - 1]}`);
  }

  console.log('\n=== 7. NOTIFICATIONS BREAKDOWN ===');
  const { data: notifs } = await supabase.from('notifications').select('*');
  if (notifs) {
    console.log(`Total notifications: ${notifs.length}`);
    const read = notifs.filter(n => n.is_read).length;
    const unread = notifs.filter(n => !n.is_read).length;
    console.log(`Read: ${read}, Unread: ${unread}`);
  }
}

runAudit().catch(console.error);
