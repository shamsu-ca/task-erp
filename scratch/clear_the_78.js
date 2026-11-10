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
      const { data, error } = await supabaseAdmin.from('work_items').select('*').order('created_at', { ascending: false }).range(from, from + 999);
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
      console.log(`\nALL OVERDUES CLEARED! Total updated in this session: ${totalUpdated}`);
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
      console.log("Error updating with completed_at, retrying with status only...", updateErr.message);
      const { error: retryErr } = await supabaseAdmin
        .from('work_items')
        .update({ status: 'Completed' })
        .in('id', overdueIds);

      if (retryErr) {
        console.error("Failed to update batch:", retryErr);
        break;
      }
    }

    totalUpdated += overdues.length;
  }
}

run();
