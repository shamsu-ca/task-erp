import pg from 'pg';
import fs from 'fs';

const regions = [
  'ap-south-1', 'ap-southeast-1', 'ap-southeast-2', 'ap-northeast-1', 'ap-northeast-2',
  'eu-central-1', 'eu-west-1', 'eu-west-2', 'eu-west-3',
  'us-east-1', 'us-east-2', 'us-west-1', 'us-west-2',
  'sa-east-1', 'ca-central-1'
];

async function findPooler() {
  const sql = fs.readFileSync('supabase/migration_recurring_spawner.sql', 'utf8');
  const projectRef = 'jmkgkokkncwnnykqpoih';

  for (const reg of regions) {
    const host = `aws-0-${reg}.pooler.supabase.com`;
    const client = new pg.Client({
      host: host,
      port: 6543,
      database: 'postgres',
      user: `postgres.${projectRef}`,
      password: 'Shamsu@12345',
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 3000
    });

    try {
      await client.connect();
      console.log(`CONNECTED SUCCESSFULLY to region ${reg} (${host})!`);
      console.log("Applying migration_recurring_spawner.sql...");
      await client.query(sql);
      console.log("SUCCESS! Migration executed cleanly on Supabase database!");
      await client.end();
      return;
    } catch (err) {
      if (err.message.includes('tenant/user') || err.message.includes('ENOTFOUND')) {
        // wrong region
      } else {
        console.log(`Region ${reg} returned error:`, err.message);
      }
      try { await client.end(); } catch (_) {}
    }
  }
  console.log("Finished searching regions.");
}

findPooler();
