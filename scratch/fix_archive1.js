import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseServiceKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseServiceKey = line.split('=')[1].trim();
});

const admin = createClient(supabaseUrl, supabaseServiceKey);

async function fixArchive1() {
  const { data: rows } = await admin.from('archives').select('*');
  console.log('Archives rows:', rows);

  if (rows && rows.length > 0) {
    const a1 = rows[0];
    const { data: upd, error } = await admin
      .from('archives')
      .update({
        total_items: 66,
        metadata: {
          status: 'Completed',
          report_from: '2026-06-01',
          report_to: '2026-06-05',
          storage_path: 'Archive_1_2026-06-01_2026-06-05.zip',
          deleted_counts: {
            tasks: 65,
            milestones: 0,
            checklists: 0,
            containers: 0,
            leave_requests: 1,
            notifications: 0,
            total_deleted: 66
          },
          verified_deleted: 66
        }
      })
      .eq('id', a1.id)
      .select();

    console.log('Updated Archive 1:', upd, 'Error:', error);
  }
}

fixArchive1().catch(console.error);
