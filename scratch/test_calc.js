import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import { calculateNextReportPeriod } from '../src/lib/archiveService.js';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseServiceKey;
env.split('\n').forEach(line => {
  if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
  if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseServiceKey = line.split('=')[1].trim();
});

const admin = createClient(supabaseUrl, supabaseServiceKey);

async function testCalc() {
  const { data: archives } = await admin.from('archives').select('*');
  console.log('Fetched archives count:', archives?.length);
  console.log('Archive #1 metadata:', archives?.[0]?.metadata);

  const res = calculateNextReportPeriod(archives, [], [], []);
  console.log('CALCULATED NEXT PERIOD:', res);
}

testCalc().catch(console.error);
