import pg from 'pg';
import fs from 'fs';

async function testIpv6() {
  const sql = fs.readFileSync('supabase/migration_recurring_spawner.sql', 'utf8');

  const hosts = ['db.jmkgkokkncwnnykqpoih.supabase.co', '[2406:da1a:6b0:f61c:5c2c:b8:3034:42c9]'];
  for (const h of hosts) {
    console.log(`Connecting to ${h}:5432...`);
    const client = new pg.Client({
      host: h,
      port: 5432,
      database: 'postgres',
      user: 'postgres',
      password: 'Shamsu@12345',
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 5000
    });

    try {
      await client.connect();
      console.log(`CONNECTED SUCCESSFULLY TO ${h}!`);
      console.log("Executing migration_recurring_spawner.sql...");
      await client.query(sql);
      console.log("SUCCESS! Migration executed cleanly on Supabase database!");
      await client.end();
      return;
    } catch (err) {
      console.log(`Failed connecting to ${h}:`, err.message);
      try { await client.end(); } catch(_) {}
    }
  }
}

testIpv6();
