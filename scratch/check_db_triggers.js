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

async function checkTriggers() {
  console.log("=== CHECKING TRIGGERS ON saved_tasks ===");
  // Test creating a temporary saved task to see if trigger fires and spawns a task!
  const testTaskTitle = `__TEST_TRIGGER_TASK_${Date.now()}`;
  
  // Get an active user id
  const { data: users } = await supabaseAdmin.from('users').select('id').eq('is_active', true).limit(1);
  const userId = users[0]?.id;

  console.log(`Creating test saved_task with title: "${testTaskTitle}"...`);
  const { data: newSt, error: errSt } = await supabaseAdmin.from('saved_tasks').insert({
    title: testTaskTitle,
    description: "Trigger test",
    type: "Task",
    is_recurring: true,
    is_active: true,
    assignee_id: userId,
    recurrence_rule: { type: "daily", recurrence_mode: "strict" },
    priority: 2
  }).select().single();

  if (errSt) {
    console.error("Error creating test saved_task:", errSt);
    return;
  }

  console.log("Saved task created successfully. ID:", newSt.id);
  console.log("last_generated_at on created saved_task:", newSt.last_generated_at);

  // Check if work_item was created by trigger
  const todayIST = "2026-07-28";
  const { data: spawnedItem, error: errWi } = await supabaseAdmin
    .from('work_items')
    .select('*')
    .eq('source_template_item_id', newSt.id)
    .single();

  if (errWi || !spawnedItem) {
    console.error("TRIGGER FAILED OR DID NOT FIRE! No work_item spawned for test saved_task. Error:", errWi);
  } else {
    console.log("TRIGGER SUCCESS! Spawned work_item ID:", spawnedItem.id, "expected_date:", spawnedItem.expected_date);
  }

  // Cleanup test saved_task and spawned work_item
  if (spawnedItem) {
    await supabaseAdmin.from('work_items').delete().eq('id', spawnedItem.id);
  }
  await supabaseAdmin.from('saved_tasks').delete().eq('id', newSt.id);
  console.log("Cleaned up test task.");
}

checkTriggers().catch(console.error);
