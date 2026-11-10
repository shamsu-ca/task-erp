import pg from 'pg';
import fs from 'fs';

const hosts = [
  { host: 'db.jmkgkokkncwnnykqpoih.supabase.co', port: 5432, user: 'postgres' },
  { host: 'db.jmkgkokkncwnnykqpoih.supabase.co', port: 6543, user: 'postgres' },
  { host: 'aws-0-ap-south-1.pooler.supabase.com', port: 5432, user: 'postgres.jmkgkokkncwnnykqpoih' },
  { host: 'aws-0-ap-south-1.pooler.supabase.com', port: 6543, user: 'postgres.jmkgkokkncwnnykqpoih' },
  { host: 'aws-0-eu-central-1.pooler.supabase.com', port: 6543, user: 'postgres.jmkgkokkncwnnykqpoih' },
];

async function applyMigration() {
  const sql = fs.readFileSync('supabase/migration_recurring_spawner.sql', 'utf8');

  for (const item of hosts) {
    console.log(`Trying host ${item.host}:${item.port} as ${item.user}...`);
    const client = new pg.Client({
      host: item.host,
      port: item.port,
      database: 'postgres',
      user: item.user,
      password: 'Shamsu@12345',
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 5000
    });

    try {
      await client.connect();
      console.log(`Connected successfully to ${item.host}:${item.port}! Executing migration...`);
      await client.query(sql);
      console.log("SUCCESS! Migration executed successfully!");
      await client.end();
      return;
    } catch (err) {
      console.error(`Failed connecting to ${item.host}:${item.port}:`, err.message);
      try { await client.end(); } catch (_) {}
    }
  }
}

applyMigration();
