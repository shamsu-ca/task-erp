import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

// Read .env.local
const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseKey = line.split('=')[1].trim();
});

const supabaseAdmin = createClient(supabaseUrl, supabaseKey);

function getISTDateString(d = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const parts = formatter.formatToParts(d);
  const year = parts.find(p => p.type === 'year').value;
  const month = parts.find(p => p.type === 'month').value;
  const day = parts.find(p => p.type === 'day').value;
  return `${year}-${month}-${day}`;
}

async function run() {
  const todayStr = getISTDateString();
  console.log(`Current IST Date: ${todayStr}`);

  // Fetch users (staff profiles)
  const { data: profiles, error: pError } = await supabaseAdmin.from('users').select('*');
  if (pError) {
    console.error("Error fetching profiles:", pError);
    return;
  }

  // Fetch work items
  const { data: workItems, error: wError } = await supabaseAdmin.from('work_items').select('*');
  if (wError) {
    console.error("Error fetching work_items:", wError);
    return;
  }

  const profileMap = new Map();
  profiles.forEach(p => profileMap.set(p.id, p));

  const staffDuesMap = {};

  profiles.forEach(p => {
    staffDuesMap[p.id] = {
      profile: p,
      overdueItems: [],
      dueTodayItems: [],
      upcomingItems: [],
      totalPending: 0
    };
  });

  // Also include unassigned
  staffDuesMap['unassigned'] = {
    profile: { name: 'Unassigned / Planning Pool', department: 'N/A', role: 'N/A' },
    overdueItems: [],
    dueTodayItems: [],
    upcomingItems: [],
    totalPending: 0
  };

  const overdueListToUpdate = [];

  workItems.forEach(item => {
    // Skip containers and recurring templates
    if (['project', 'event', 'phase'].includes(item.type?.toLowerCase())) return;
    if (item.is_recurring) return; // template row

    if (item.status === 'Completed') return;

    const assigneeId = item.assignee_id || 'unassigned';
    if (!staffDuesMap[assigneeId]) {
      staffDuesMap[assigneeId] = {
        profile: { name: 'Unknown (' + assigneeId + ')', department: 'N/A', role: 'N/A' },
        overdueItems: [],
        dueTodayItems: [],
        upcomingItems: [],
        totalPending: 0
      };
    }

    const staffRecord = staffDuesMap[assigneeId];
    staffRecord.totalPending++;

    if (item.expected_date) {
      if (item.expected_date < todayStr) {
        staffRecord.overdueItems.push(item);
        overdueListToUpdate.push(item);
      } else if (item.expected_date === todayStr) {
        staffRecord.dueTodayItems.push(item);
      } else {
        staffRecord.upcomingItems.push(item);
      }
    } else {
      staffRecord.upcomingItems.push(item);
    }
  });

  console.log("\n=======================================================");
  console.log("             STAFF-BASE DUES SUMMARY                   ");
  console.log("=======================================================\n");

  let grandTotalOverdue = 0;
  let grandTotalDueToday = 0;
  let grandTotalPending = 0;

  Object.values(staffDuesMap).forEach(group => {
    if (group.totalPending === 0) return;

    const name = group.profile.name;
    const dept = group.profile.department ? ` (${group.profile.department})` : '';
    console.log(`👤 Staff: ${name}${dept}`);
    console.log(`   - Overdue Items (${group.overdueItems.length}):`);
    if (group.overdueItems.length === 0) {
      console.log(`     (None)`);
    } else {
      group.overdueItems.forEach(i => {
        console.log(`     • [${i.type}] ${i.title} (Due: ${i.expected_date}, Status: ${i.status})`);
      });
    }

    console.log(`   - Due Today (${group.dueTodayItems.length}):`);
    if (group.dueTodayItems.length === 0) {
      console.log(`     (None)`);
    } else {
      group.dueTodayItems.forEach(i => {
        console.log(`     • [${i.type}] ${i.title} (Status: ${i.status})`);
      });
    }

    if (group.upcomingItems.length > 0) {
      console.log(`   - Future/No Date Items: ${group.upcomingItems.length}`);
    }

    console.log(`-------------------------------------------------------`);

    grandTotalOverdue += group.overdueItems.length;
    grandTotalDueToday += group.dueTodayItems.length;
    grandTotalPending += group.totalPending;
  });

  console.log(`\nGRAND TOTALS:`);
  console.log(`  Overdue Items  : ${grandTotalOverdue}`);
  console.log(`  Due Today      : ${grandTotalDueToday}`);
  console.log(`  Total Pending  : ${grandTotalPending}`);
  console.log("=======================================================\n");

  const shouldUpdate = process.argv.includes('--update');

  if (shouldUpdate) {
    let updateCount = 0;
    while (true) {
      const { data: currentItems, error: fetchErr } = await supabaseAdmin.from('work_items').select('*');
      if (fetchErr) break;

      const overdues = currentItems.filter(i => 
        !['project', 'event', 'phase'].includes(i.type?.toLowerCase()) &&
        !i.is_recurring &&
        i.status !== 'Completed' &&
        i.expected_date &&
        i.expected_date < todayStr
      );

      if (overdues.length === 0) {
        console.log(`\nALL OVERDUES CLEARED! Updated a total of ${updateCount} overdue items to 'Completed'.`);
        break;
      }

      console.log(`Updating batch of ${overdues.length} overdue items to status 'Completed'...`);
      const overdueIds = overdues.map(i => i.id);
      const nowIso = new Date().toISOString();

      const { error: updateErr } = await supabaseAdmin
        .from('work_items')
        .update({ 
          status: 'Completed',
          completed_at: nowIso
        })
        .in('id', overdueIds);

      if (updateErr) {
        const { error: retryErr } = await supabaseAdmin
          .from('work_items')
          .update({ status: 'Completed' })
          .in('id', overdueIds);

        if (retryErr) {
          console.error("Failed to update batch:", retryErr);
          break;
        }
      }

      updateCount += overdues.length;
    }
  } else {
    console.log("Run dry-run complete. Pass --update to execute status changes.");
  }
}

run();
