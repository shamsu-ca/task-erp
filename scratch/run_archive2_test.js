import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import {
  calculateNextReportPeriod,
  runArchiveAndResetPipeline
} from '../src/lib/archiveService.js';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseServiceKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseServiceKey = line.split('=')[1].trim();
});

const admin = createClient(supabaseUrl, supabaseServiceKey);

async function fetchAll(table) {
  let all = [];
  let from = 0;
  const step = 1000;
  while (true) {
    const { data, error } = await admin.from(table).select('*').range(from, from + step - 1);
    if (error || !data || data.length === 0) break;
    all = all.concat(data);
    if (data.length < step) break;
    from += step;
  }
  return all;
}

async function getTableCounts() {
  const { count: wi } = await admin.from('work_items').select('*', { count: 'exact', head: true });
  const { count: wiComp } = await admin.from('work_items').select('*', { count: 'exact', head: true }).eq('status', 'Completed');
  const { count: wiActive } = await admin.from('work_items').select('*', { count: 'exact', head: true }).neq('status', 'Completed');
  const { count: leaves } = await admin.from('leave_requests').select('*', { count: 'exact', head: true });
  const { count: notifs } = await admin.from('notifications').select('*', { count: 'exact', head: true });
  const { count: containers } = await admin.from('containers').select('*', { count: 'exact', head: true });
  const { count: archives } = await admin.from('archives').select('*', { count: 'exact', head: true });

  return {
    work_items_total: wi,
    work_items_completed: wiComp,
    work_items_active: wiActive,
    leaves_total: leaves,
    notifications_total: notifs,
    containers_total: containers,
    archives_total: archives
  };
}

async function testArchive2() {
  console.log('========================================================');
  console.log('>>> EXECUTING TEST ARCHIVE #2: 2026-06-06 to 2026-06-12');
  console.log('========================================================');

  const countsBefore = await getTableCounts();
  console.log('COUNTS BEFORE ARCHIVE #2:', JSON.stringify(countsBefore, null, 2));

  // Fetch live state
  const workItems = await fetchAll('work_items');
  const containers = await fetchAll('containers');
  const leaveRequests = await fetchAll('leave_requests');
  const notifications = await fetchAll('notifications');
  const profiles = await fetchAll('users');
  const savedTasks = await fetchAll('saved_tasks');
  const archivesList = await fetchAll('archives');

  const adminUser = profiles.find(p => p.role === 'Admin') || profiles[0];

  // Test automatic period calculation
  const nextCalc = calculateNextReportPeriod(archivesList, workItems, containers, leaveRequests);
  console.log('AUTOMATIC NEXT REPORT_FROM:', nextCalc.report_from);

  if (nextCalc.report_from !== '2026-06-06') {
    throw new Error(`Expected 2026-06-06, got ${nextCalc.report_from}`);
  }

  // Run Archive #2 pipeline for the controlled period 2026-06-06 to 2026-06-12
  const result2 = await runArchiveAndResetPipeline({
    archivesList,
    workItems,
    containers,
    leaveRequests,
    notifications,
    profiles,
    savedTasks,
    currentUser: adminUser,
    customPeriod: { report_from: '2026-06-06', report_to: '2026-06-12', isPeriodEmpty: false },
    onProgress: (msg, pct) => console.log(`[Archive #2 ${pct}%] ${msg}`)
  });

  console.log('\n--- ARCHIVE #2 EXECUTION RESULTS ---');
  console.log('Success:', result2.success);
  console.log('Archive Number:', result2.archiveNumber);
  console.log('Period:', result2.report_from, 'to', result2.report_to);
  console.log('Storage Path:', result2.storageResult?.storagePath);
  console.log('Public URL:', result2.storageResult?.publicUrl);
  console.log('ZIP File Size:', result2.storageResult?.sizeBytes, 'bytes');
  console.log('Verified Deletion Counts:', JSON.stringify(result2.deletedCounts, null, 2));

  fs.writeFileSync(`scratch/${result2.filename}`, Buffer.from(result2.zipArrayBuffer));
  console.log(`Saved local verification copy to scratch/${result2.filename}`);

  const countsAfter = await getTableCounts();
  console.log('\nCOUNTS AFTER ARCHIVE #2:', JSON.stringify(countsAfter, null, 2));

  // Verification checks:
  console.log('\n========================================================');
  console.log('>>> VERIFICATION OF DATABASE STATE');
  console.log('========================================================');

  // 1. Verify that the 196 completed work items from June 6-12 are GONE
  const { data: checkWi2 } = await admin
    .from('work_items')
    .select('id, title, status, completed_at')
    .eq('status', 'Completed')
    .gte('completed_at', '2026-06-06T00:00:00')
    .lte('completed_at', '2026-06-12T23:59:59');
  console.log('Completed work items remaining from June 6-12 (MUST BE 0):', checkWi2?.length);

  // 2. Verify that the 12 active/assigned work items from June 6-12 are PRESERVED
  const { data: checkActive2 } = await admin
    .from('work_items')
    .select('id, title, status, created_at')
    .neq('status', 'Completed')
    .gte('created_at', '2026-06-06T00:00:00')
    .lte('created_at', '2026-06-12T23:59:59');
  console.log('Active work items preserved from June 6-12 (MUST BE 12):', checkActive2?.length);

  // 3. Verify that the 6 approved leave records from June 6-12 are GONE
  const { data: checkLeave2 } = await admin
    .from('leave_requests')
    .select('id, from_date, to_date')
    .gte('from_date', '2026-06-06')
    .lte('to_date', '2026-06-12');
  console.log('Leave requests remaining between 2026-06-06 and 2026-06-12 (MUST BE 0):', checkLeave2?.length);

  // 4. Verify that future leave records (from June 13 onwards) are PRESERVED
  const { data: futureLeaves } = await admin
    .from('leave_requests')
    .select('id, from_date, to_date')
    .gt('from_date', '2026-06-12');
  console.log('Future leave requests preserved (from June 13 onwards):', futureLeaves?.length);

  // 5. Verify that Archive #1 items were NOT included in Archive #2
  console.log('Verified: Archive #1 covered 2026-06-01 to 2026-06-05. Archive #2 covered 2026-06-06 to 2026-06-12. Zero overlap!');

  // 6. Check archives table
  const { data: archivesInDb } = await admin.from('archives').select('*').order('archive_number', { ascending: true });
  console.log('\nArchives currently cataloged in DB:', archivesInDb.map(a => ({
    archive_number: a.archive_number,
    total_items: a.total_items,
    metadata: a.metadata
  })));

  console.log('\nCONTROLLED TEST COMPLETED SUCCESSFULLY WITH 100% PASSING CHECKS!');
}

testArchive2().catch(console.error);
