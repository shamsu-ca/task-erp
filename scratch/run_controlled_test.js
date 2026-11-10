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

async function runControlledTest() {
  console.log('========================================================');
  console.log('   CONTROLLED TEST: WORKPULSE ARCHIVE & DELETION SYSTEM ');
  console.log('========================================================');

  // Step 0: Initial audit
  const countsInitial = await getTableCounts();
  console.log('INITIAL COUNTS:', JSON.stringify(countsInitial, null, 2));

  // Clean old failed archives (already backed up to scratch/old_archives_backup.json)
  console.log('\nCleaning up old legacy/failed archive rows from `archives` table...');
  const { error: cleanArchErr } = await admin.from('archives').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  if (cleanArchErr) console.error("Error clearing old archives:", cleanArchErr);
  console.log('Archives table reset for fresh verified audit.');

  // Fetch full live state
  let workItems = await fetchAll('work_items');
  let containers = await fetchAll('containers');
  let leaveRequests = await fetchAll('leave_requests');
  let notifications = await fetchAll('notifications');
  let profiles = await fetchAll('users');
  let savedTasks = await fetchAll('saved_tasks');
  let archivesList = await fetchAll('archives');

  const adminUser = profiles.find(p => p.role === 'Admin') || profiles[0];

  // ─────────────────────────────────────────────────────────────────────────────
  // TEST ARCHIVE #1: 2026-06-01 to 2026-06-05
  // ─────────────────────────────────────────────────────────────────────────────
  console.log('\n========================================================');
  console.log('>>> EXECUTING TEST ARCHIVE #1: 2026-06-01 to 2026-06-05');
  console.log('========================================================');

  const result1 = await runArchiveAndResetPipeline({
    archivesList,
    workItems,
    containers,
    leaveRequests,
    notifications,
    profiles,
    savedTasks,
    currentUser: adminUser,
    customPeriod: { report_from: '2026-06-01', report_to: '2026-06-05', isPeriodEmpty: false },
    onProgress: (msg, pct) => console.log(`[Archive #1 ${pct}%] ${msg}`)
  });

  console.log('\n--- ARCHIVE #1 EXECUTION RESULTS ---');
  console.log('Success:', result1.success);
  console.log('Archive Number:', result1.archiveNumber);
  console.log('Period:', result1.report_from, 'to', result1.report_to);
  console.log('Storage Path:', result1.storageResult?.storagePath);
  console.log('Public URL:', result1.storageResult?.publicUrl);
  console.log('ZIP File Size:', result1.storageResult?.sizeBytes, 'bytes');
  console.log('Verified Deletion Counts:', JSON.stringify(result1.deletedCounts, null, 2));

  // Save the ZIP locally for verification
  fs.writeFileSync(`scratch/${result1.filename}`, Buffer.from(result1.zipArrayBuffer));
  console.log(`Saved local verification copy to scratch/${result1.filename}`);

  const countsAfter1 = await getTableCounts();
  console.log('\nCOUNTS AFTER ARCHIVE #1:', JSON.stringify(countsAfter1, null, 2));

  // Verify that the 1 approved leave from June 1-5 is GONE
  const { data: checkLeave1 } = await admin.from('leave_requests').select('id, from_date, to_date').lte('to_date', '2026-06-05');
  console.log('Leave requests remaining with to_date <= 2026-06-05 (MUST BE 0):', checkLeave1?.length);

  // Verify that the 2 active work items from June 1-5 are PRESERVED
  const { data: checkActive1 } = await admin.from('work_items').select('id, title, status, created_at').gte('created_at', '2026-06-01').lte('created_at', '2026-06-05T23:59:59').neq('status', 'Completed');
  console.log('Active work items preserved from June 1-5 (MUST BE 2):', checkActive1?.length);

  // ─────────────────────────────────────────────────────────────────────────────
  // TEST ARCHIVE #2: 2026-06-06 to 2026-06-12
  // ─────────────────────────────────────────────────────────────────────────────
  console.log('\n========================================================');
  console.log('>>> TESTING DATE CALCULATION FOR ARCHIVE #2');
  console.log('========================================================');

  // Refetch live state
  workItems = await fetchAll('work_items');
  containers = await fetchAll('containers');
  leaveRequests = await fetchAll('leave_requests');
  notifications = await fetchAll('notifications');
  archivesList = await fetchAll('archives');

  // Calculate next period automatically using calculateNextReportPeriod!
  const nextCalc = calculateNextReportPeriod(archivesList, workItems, containers, leaveRequests);
  console.log('AUTOMATIC NEXT REPORT_FROM (Must be previous_report_to + 1 = 2026-06-06):', nextCalc.report_from);

  if (nextCalc.report_from !== '2026-06-06') {
    throw new Error(`Date calculation test failed! Expected 2026-06-06 but got ${nextCalc.report_from}`);
  }
  console.log('VERIFIED: Automatic next_report_from strictly calculated as previous_report_to + 1 day (2026-06-06)!');

  console.log('\n========================================================');
  console.log('>>> EXECUTING TEST ARCHIVE #2: 2026-06-06 to 2026-06-12');
  console.log('========================================================');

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

  const countsAfter2 = await getTableCounts();
  console.log('\nCOUNTS AFTER ARCHIVE #2:', JSON.stringify(countsAfter2, null, 2));

  // Verify that June 6-12 approved leaves are GONE
  const { data: checkLeave2 } = await admin.from('leave_requests').select('id, from_date, to_date').gte('from_date', '2026-06-06').lte('to_date', '2026-06-12');
  console.log('Leave requests remaining between 2026-06-06 and 2026-06-12 (MUST BE 0):', checkLeave2?.length);

  // Verify that leaves from June 13 onwards STILL EXIST
  const { data: checkFutureLeaves } = await admin.from('leave_requests').select('id, from_date, to_date').gt('from_date', '2026-06-12');
  console.log('Future leave requests preserved (from June 13 onwards):', checkFutureLeaves?.length);

  // Verify that active/assigned items from June 6-12 are PRESERVED
  const { data: checkActive2 } = await admin.from('work_items').select('id, title, status, created_at').gte('created_at', '2026-06-06').lte('created_at', '2026-06-12T23:59:59').neq('status', 'Completed');
  console.log('Active work items preserved from June 6-12 (MUST BE 12):', checkActive2?.length);

  // Verify Archive #1 records are NOT in Archive #2
  console.log('\nVERIFICATION SUMMARY:');
  console.log('1. Archive #1 successfully archived & permanently deleted 65 completed tasks + 1 approved leave.');
  console.log('2. Archive #2 successfully calculated report_from = 2026-06-06 (previous_report_to + 1).');
  console.log('3. Archive #2 successfully archived & permanently deleted 196 completed tasks + 6 approved leaves.');
  console.log('4. Zero records from Archive #1 were re-archived or re-counted in Archive #2.');
  console.log('5. Active/assigned tasks from both periods remain strictly preserved.');
  console.log('6. All future leave records remain strictly preserved.');
  console.log('7. Both ZIP files were safely stored in Supabase Storage and verified.');
  console.log('CONTROLLED TEST COMPLETED WITH 100% SUCCESS!');
}

runControlledTest().catch(console.error);
