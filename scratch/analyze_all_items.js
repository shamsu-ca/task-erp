import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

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

async function analyzeAll() {
  const items = await fetchAll('work_items');
  console.log(`Fetched total ${items.length} work items.`);

  const statusCount = {};
  const typeCount = {};
  let standaloneCompleted = 0;
  let containerCompleted = 0;
  let standaloneNotCompleted = 0;
  let containerNotCompleted = 0;

  items.forEach(w => {
    statusCount[w.status] = (statusCount[w.status] || 0) + 1;
    typeCount[w.type] = (typeCount[w.type] || 0) + 1;

    if (w.status === 'Completed') {
      if (!w.container_id) standaloneCompleted++;
      else containerCompleted++;
    } else {
      if (!w.container_id) standaloneNotCompleted++;
      else containerNotCompleted++;
    }
  });

  console.log('Status breakdown:', statusCount);
  console.log('Type breakdown:', typeCount);
  console.log('Completed Standalone:', standaloneCompleted);
  console.log('Completed In Container:', containerCompleted);
  console.log('Not Completed Standalone:', standaloneNotCompleted);
  console.log('Not Completed In Container:', containerNotCompleted);

  // Group completed items by completed_at month
  const byMonth = {};
  items.filter(w => w.status === 'Completed').forEach(w => {
    const d = (w.completed_at || w.created_at || '').substring(0, 7);
    byMonth[d] = (byMonth[d] || 0) + 1;
  });
  console.log('Completed items by month (YYYY-MM):', byMonth);

  // Check how many completed items have completed_at <= 2026-08-02 (Period of Archive #1!)
  const inArch1 = items.filter(w => w.status === 'Completed' && (w.completed_at || '').substring(0, 10) <= '2026-08-02');
  console.log('Completed items completed on or before 2026-08-02 (Archive #1 period):', inArch1.length);

  // Check how many completed items have completed_at between 2026-08-03 and 2026-09-07 (Archive #3 period):
  const inArch3 = items.filter(w => w.status === 'Completed' && (w.completed_at || '').substring(0, 10) >= '2026-08-03' && (w.completed_at || '').substring(0, 10) <= '2026-09-07');
  console.log('Completed items completed between 2026-08-03 and 2026-09-07 (Archive #3 period):', inArch3.length);

  // Check how many completed items have completed_at > 2026-09-07:
  const afterArch3 = items.filter(w => w.status === 'Completed' && (w.completed_at || '').substring(0, 10) > '2026-09-07');
  console.log('Completed items completed after 2026-09-07:', afterArch3.length);
}

analyzeAll().catch(console.error);
