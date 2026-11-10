import pg from 'pg';

const users = [
  'postgres.jmkgkokkncwnnykqpoih',
  'postgres',
  'jmkgkokkncwnnykqpoih',
];
const ports = [6543, 5432];
const host = 'aws-0-ap-south-1.pooler.supabase.com';

async function testConnect() {
  for (const u of users) {
    for (const p of ports) {
      console.log(`Testing host=${host} port=${p} user=${u}...`);
      const client = new pg.Client({
        host: host,
        port: p,
        database: 'postgres',
        user: u,
        password: 'Shamsu@12345',
        ssl: { rejectUnauthorized: false },
        connectionTimeoutMillis: 3000
      });
      try {
        await client.connect();
        console.log(`SUCCESS! Connected with user=${u} port=${p}`);
        await client.end();
        return { user: u, port: p };
      } catch (err) {
        console.log(`  Failed: ${err.message}`);
        try { await client.end(); } catch(_) {}
      }
    }
  }
}

testConnect();
