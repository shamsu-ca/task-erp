import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.local', 'utf-8');
let supabaseUrl, supabaseKey;
env.split('\n').forEach(line => {
  const trimmed = line.trim();
  if (trimmed.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = trimmed.split('=')[1].trim();
  if (trimmed.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseKey = trimmed.split('=')[1].trim();
});

const supabaseAdmin = createClient(supabaseUrl, supabaseKey);

async function verifyAll() {
  console.log("=== COMPREHENSIVE RECURRING TASK VERIFICATION ===");
  
  // Test current DB date and DOW
  const { data: dbDateRes } = await supabaseAdmin.rpc('is_scheduled_day', {
    check_date: "2026-07-29",
    rule: { type: "weekly", weekly_days: [3] },
    last_generated: null,
    created_at: new Date().toISOString()
  });

  console.log(`DB test for Wednesday July 29 (DOW 3): ${dbDateRes}`);

  // Get active user
  const { data: users } = await supabaseAdmin.from('users').select('id, name').eq('is_active', true).limit(1);
  const userId = users[0]?.id;

  // Test 1: Create an "every_3_days" task today
  console.log("\n1. Testing 'every_x_days' rule evaluation on creation date...");
  const title1 = `__TEST_EVERY_3_DAYS_${Date.now()}`;
  const { data: t1, error: err1 } = await supabaseAdmin.from('saved_tasks').insert({
    title: title1,
    description: "Every 3 days test",
    type: "Task",
    is_recurring: true,
    is_active: true,
    assignee_id: userId,
    recurrence_rule: { type: "every_x_days", interval: 3 },
    priority: 2
  }).select().single();

  if (err1) {
    console.error("  Error inserting test template 1:", err1);
  } else {
    const { data: wi1 } = await supabaseAdmin.from('work_items').select('*').eq('source_template_item_id', t1.id).single();
    if (wi1) {
      console.log(`  [PASS] Work item spawned instantly on creation day (expected_date: ${wi1.expected_date})`);
    } else {
      console.error("  [FAIL] Work item was not spawned for every_x_days template on creation day.");
    }
  }

  // Test 2: Create a weekly task matching today (Wednesday = DOW 3)
  console.log("\n2. Testing 'weekly' rule matching today's IST DOW (Wednesday)...");
  const title2 = `__TEST_WEEKLY_WED_${Date.now()}`;
  const { data: t2, error: err2 } = await supabaseAdmin.from('saved_tasks').insert({
    title: title2,
    description: "Weekly Wednesday test",
    type: "Task",
    is_recurring: true,
    is_active: true,
    assignee_id: userId,
    recurrence_rule: { type: "weekly", weekly_days: [3] },
    priority: 2
  }).select().single();

  if (err2) {
    console.error("  Error inserting test template 2:", err2);
  } else {
    const { data: wi2 } = await supabaseAdmin.from('work_items').select('*').eq('source_template_item_id', t2.id).single();
    if (wi2) {
      console.log(`  [PASS] Work item spawned instantly for matching day (expected_date: ${wi2.expected_date})`);
    } else {
      console.error("  [FAIL] Work item was not spawned for weekly template.");
    }
  }

  // Test 3: Run RPC spawn_recurring_tasks_ist() manually
  console.log("\n3. Testing spawn_recurring_tasks_ist() RPC execution...");
  const { data: rpcRes, error: errRpc } = await supabaseAdmin.rpc('spawn_recurring_tasks_ist');
  if (errRpc) {
    console.error("  RPC error:", errRpc);
  } else {
    console.log("  [PASS] RPC executed cleanly with zero errors!");
  }

  // Cleanup test templates and spawned work items
  console.log("\n4. Cleaning up test templates...");
  if (t1) {
    await supabaseAdmin.from('work_items').delete().eq('source_template_item_id', t1.id);
    await supabaseAdmin.from('saved_tasks').delete().eq('id', t1.id);
  }
  if (t2) {
    await supabaseAdmin.from('work_items').delete().eq('source_template_item_id', t2.id);
    await supabaseAdmin.from('saved_tasks').delete().eq('id', t2.id);
  }
  console.log("  Cleanup finished.");
  console.log("\nALL VERIFICATION TESTS COMPLETED!");
}

verifyAll().catch(console.error);
