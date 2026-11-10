import pg from 'pg';
import fs from 'fs';

const projectRef = 'jmkgkokkncwnnykqpoih';
const password = encodeURIComponent('Shamsu@12345');
const regions = ['ap-south-1', 'ap-southeast-1', 'eu-central-1', 'us-east-1', 'us-west-1'];

async function testSupavisor() {
  const sql = fs.readFileSync('supabase/migration_recurring_spawner.sql', 'utf8');

  for (const reg of regions) {
    for (const port of [6543, 5432]) {
      const connectionString = `postgres://postgres.${projectRef}:${password}@aws-0-${reg}.pooler.supabase.com:${port}/postgres?options=project%3D${projectRef}`;
      console.log(`Connecting to region=${reg} port=${port}...`);
      
      const client = new pg.Client({
        connectionString,
        ssl: { rejectUnauthorized: false },
        connectionTimeoutMillis: 5000
      });

      try {
        await client.connect();
        console.log(`CONNECTED SUCCESSFULLY to ${reg}:${port}!`);
        console.log("Executing migration_recurring_spawner.sql...");
        await client.query(sql);
        console.log("SUCCESS! Migration executed on Supabase Postgres database!");
        await client.end();
        return;
      } catch (err) {
        console.log(`  Failed: ${err.message}`);
        try { await client.end(); } catch(_) {}
      }
    }
  }
}

testSupavisor();
