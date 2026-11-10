import pg from 'pg';
import fs from 'fs';

const projectRef = 'jmkgkokkncwnnykqpoih';
const regions = ['ap-south-1', 'ap-southeast-1', 'eu-central-1', 'us-east-1', 'us-west-1'];

async function testAll() {
  const sql = fs.readFileSync('supabase/migration_recurring_spawner.sql', 'utf8');

  for (const reg of regions) {
    for (const port of [5432, 6543]) {
      for (const u of [`postgres.${projectRef}`, 'postgres']) {
        console.log(`Trying region=${reg} port=${port} user=${u}...`);
        const client = new pg.Client({
          host: `aws-0-${reg}.pooler.supabase.com`,
          port: port,
          database: 'postgres',
          user: u,
          password: 'Shamsu@12345',
          ssl: {
            servername: `db.${projectRef}.supabase.co`,
            rejectUnauthorized: false
          },
          connectionTimeoutMillis: 3000
        });

        try {
          await client.connect();
          console.log(`SUCCESS! Connected cleanly on region=${reg} port=${port} user=${u}`);
          await client.query(sql);
          console.log("MIGRATION EXECUTED SUCCESSFULLY!");
          await client.end();
          return;
        } catch (err) {
          console.log(`  Failed: ${err.message}`);
          try { await client.end(); } catch(_) {}
        }
      }
    }
  }
}

testAll();
