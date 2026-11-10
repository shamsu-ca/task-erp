import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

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

  let totalUpdated = 0;

  while (true) {
    // Fetch ALL work_items using pagination
    let allWorkItems = [];
    let from = 0;
    while (true) {
      const { data, error } = await supabaseAdmin
        .from('work_items')
        .select('id, title, expected_date, status, is_recurring, type')
        .range(from, from + 999);
      if (error || !data || data.length === 0) break;
      allWorkItems = allWorkItems.concat(data);
      if (data.length < 1000) break;
      from += 1000;
    }

    const overdues = allWorkItems.filter(w => 
      w.expected_date && 
      w.expected_date < todayStr && 
      w.status !== 'Completed' && 
      !w.is_recurring &&
      !['project', 'event', 'phase'].includes(w.type?.toLowerCase())
    );

    if (overdues.length === 0) {
      console.log(`\nSUCCESS: ALL OVERDUES CLEARED! Total updated in this session: ${totalUpdated}`);
      break;
    }

    console.log(`Found ${overdues.length} remaining overdue items. Processing in sub-batches of 100...`);
    const nowIso = new Date().toISOString();

    // Process in sub-batches of 100 to avoid payload size or query parameter limits
    const batchSize = 100;
    for (let i = 0; i < overdues.length; i += batchSize) {
      const chunk = overdues.slice(i, i + batchSize);
      const overdueIds = chunk.map(item => item.id);

      const { error: updateErr } = await supabaseAdmin
        .from('work_items')
        .update({ 
          status: 'Completed',
          completed_at: nowIso
        })
        .in('id', overdueIds);

      if (updateErr) {
        console.log(`Error updating chunk with completed_at: ${updateErr.message}. Retrying with status only...`);
        const { error: retryErr } = await supabaseAdmin
          .from('work_items')
          .update({ status: 'Completed' })
          .in('id', overdueIds);

        if (retryErr) {
          console.error("Failed to update chunk:", retryErr);
          break;
        }
      }
      totalUpdated += chunk.length;
      console.log(`  Updated ${totalUpdated} / ${overdues.length} in current loop pass...`);
    }
  }

  // Final verification pass
  console.log('\nRunning final verification...');
  let verifyItems = [];
  let vFrom = 0;
  while (true) {
    const { data, error } = await supabaseAdmin
      .from('work_items')
      .select('id, expected_date, status, is_recurring, type')
      .range(vFrom, vFrom + 999);
    if (error || !data || data.length === 0) break;
    verifyItems = verifyItems.concat(data);
    if (data.length < 1000) break;
    vFrom += 1000;
  }

  const remainingOverdues = verifyItems.filter(w => 
    w.expected_date && 
    w.expected_date < todayStr && 
    w.status !== 'Completed' && 
    !w.is_recurring &&
    !['project', 'event', 'phase'].includes(w.type?.toLowerCase())
  );

  console.log(`Final Verification Remaining Overdues Count: ${remainingOverdues.length}`);
}

run();
