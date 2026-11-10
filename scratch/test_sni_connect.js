import pg from 'pg';
import fs from 'fs';

const projectRef = 'jmkgkokkncwnnykqpoih';

async function testSni() {
  const sql = fs.readFileSync('supabase/migration_recurring_spawner.sql', 'utf8');

  console.log("Connecting with SNI servername...");
  const client = new pg.Client({
    host: 'aws-0-ap-south-1.pooler.supabase.com',
    port: 6543,
    database: 'postgres',
    user: `postgres.${projectRef}`,
    password: 'Shamsu@12345',
    ssl: {
      servername: `db.${projectRef}.supabase.co`,
      rejectUnauthorized: false
    },
    connectionTimeoutMillis: 5000
  });

  try {
    await client.connect();
    console.log("SUCCESS! Connected to Supabase via SNI pooler!");
    console.log("Executing migration_recurring_spawner.sql...");
    await client.query(sql);
    console.log("MIGRATION EXECUTED SUCCESSFULLY ON SUPABASE DATABASE!");
    await client.end();
  } catch (err) {
    console.error("SNI Connection error:", err.message);
    try { await client.end(); } catch(_) {}
  }
}

testSni();
