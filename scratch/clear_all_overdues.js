import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

// Read environment variables
const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseKey;
env.split('\n').forEach(line => {
  const trimmed = line.trim();
  if (trimmed.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = trimmed.split('=')[1].trim();
  if (trimmed.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseKey = trimmed.split('=')[1].trim();
  if (!supabaseKey && trimmed.startsWith('VITE_SUPABASE_ANON_KEY=')) supabaseKey = trimmed.split('=')[1].trim();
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

async function fetchAllWorkItems() {
  let allWorkItems = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabaseAdmin
      .from('work_items')
      .select('id, title, expected_date, status, is_recurring, type, assignee_id, container_id')
      .range(from, from + 999);
    if (error) {
      console.error('Error fetching work_items:', error);
      break;
    }
    if (!data || data.length === 0) break;
    allWorkItems = allWorkItems.concat(data);
    if (data.length < 1000) break;
    from += 1000;
  }
  return allWorkItems;
}

async function main() {
  const todayStr = getISTDateString();
  console.log(`[INFO] Current IST Date: ${todayStr}`);

  // Fetch users for readable logging
  const { data: users } = await supabaseAdmin.from('users').select('id, name, username');
  const userMap = {};
  (users || []).forEach(u => { userMap[u.id] = u.name || u.username; });

  const allItems = await fetchAllWorkItems();
  console.log(`[INFO] Total work_items in database: ${allItems.length}`);

  const overdues = allItems.filter(w =>
    w.expected_date &&
    w.expected_date < todayStr &&
    w.status !== 'Completed' &&
    !w.is_recurring &&
    !['project', 'event', 'phase'].includes(w.type?.toLowerCase())
  );

  console.log(`[INFO] Found ${overdues.length} overdue item(s) to clear.\n`);

  if (overdues.length === 0) {
    console.log('[SUCCESS] No overdue items found. All clear!');
    return;
  }

  // Group by assignee
  const byAssignee = {};
  overdues.forEach(item => {
    const assigneeName = userMap[item.assignee_id] || item.assignee_id || 'Unassigned';
    if (!byAssignee[assigneeName]) byAssignee[assigneeName] = [];
    byAssignee[assigneeName].push(item);
  });

  console.log('--- Overdue Items by Assignee ---');
  for (const [assignee, items] of Object.entries(byAssignee)) {
    console.log(`• ${assignee}: ${items.length} overdue task(s)`);
  }
  console.log('----------------------------------\n');

  const nowIso = new Date().toISOString();
  const batchSize = 100;
  let updatedCount = 0;

  for (let i = 0; i < overdues.length; i += batchSize) {
    const chunk = overdues.slice(i, i + batchSize);
    const ids = chunk.map(item => item.id);

    const { error: updateErr } = await supabaseAdmin
      .from('work_items')
      .update({
        status: 'Completed',
        completed_at: nowIso,
        updated_at: nowIso
      })
      .in('id', ids);

    if (updateErr) {
      console.warn(`[WARN] Update with completed_at failed: ${updateErr.message}. Retrying with status only...`);
      const { error: retryErr } = await supabaseAdmin
        .from('work_items')
        .update({ status: 'Completed' })
        .in('id', ids);

      if (retryErr) {
        console.error(`[ERROR] Failed to update batch of ${ids.length} items:`, retryErr);
        continue;
      }
    }

    updatedCount += chunk.length;
    console.log(`[PROGRESS] Cleared ${updatedCount} / ${overdues.length} overdue items...`);
  }

  // Verification step
  console.log('\n[INFO] Running verification...');
  const verifyItems = await fetchAllWorkItems();
  const remainingOverdues = verifyItems.filter(w =>
    w.expected_date &&
    w.expected_date < todayStr &&
    w.status !== 'Completed' &&
    !w.is_recurring &&
    !['project', 'event', 'phase'].includes(w.type?.toLowerCase())
  );

  console.log(`[RESULT] Overdue items remaining: ${remainingOverdues.length}`);
  if (remainingOverdues.length === 0) {
    console.log(`[SUCCESS] All ${updatedCount} overdue items have been marked as Completed successfully!`);
  } else {
    console.warn(`[WARN] There are still ${remainingOverdues.length} overdue items remaining.`);
  }
}

main().catch(err => {
  console.error('[FATAL]', err);
  process.exit(1);
});
