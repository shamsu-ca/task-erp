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

async function runFullDiagnostic() {
  console.log("=== WORKPULSE RECURRING TASK DIAGNOSTIC ===");
  
  // 1. Fetch saved_tasks
  const { data: savedTasks, error: errSt } = await supabaseAdmin.from('saved_tasks').select('*');
  if (errSt) {
    console.error("Error fetching saved_tasks:", errSt);
    return;
  }

  // 2. Fetch users
  const { data: users, error: errU } = await supabaseAdmin.from('users').select('*');
  const userMap = new Map((users || []).map(u => [u.id, u]));

  // 3. Fetch leave_requests
  const { data: leaves, error: errL } = await supabaseAdmin.from('leave_requests').select('*');
  
  // 4. Fetch work_items generated today (2026-07-28)
  const todayIST = "2026-07-28";
  const { data: workItemsToday, error: errWi } = await supabaseAdmin
    .from('work_items')
    .select('*')
    .eq('expected_date', todayIST);

  const wiTemplateSet = new Set((workItemsToday || []).map(w => w.source_template_item_id));

  console.log(`Total saved_tasks in table: ${savedTasks.length}`);
  
  // Filtering qualifying saved_tasks according to spec (Item 2)
  const recurringTasks = savedTasks.filter(t => t.is_recurring === true);
  console.log(`Saved tasks with is_recurring = true: ${recurringTasks.length}`);

  const activeRecurringTasks = savedTasks.filter(t => 
    t.is_recurring === true && 
    t.is_active === true && 
    t.type !== 'Group'
  );
  console.log(`Active recurring task templates (is_recurring=true, is_active=true, type!='Group'): ${activeRecurringTasks.length}`);

  console.log("\n--- DETAILED PER-TEMPLATE DIAGNOSTIC ---");
  
  for (const t of savedTasks) {
    console.log(`\nTemplate ID: ${t.id}`);
    console.log(`  Title: "${t.title}"`);
    console.log(`  Type: ${t.type}`);
    console.log(`  is_recurring: ${t.is_recurring}`);
    console.log(`  is_active: ${t.is_active}`);
    console.log(`  assignee_id: ${t.assignee_id}`);
    
    const assignee = t.assignee_id ? userMap.get(t.assignee_id) : null;
    const assigneeValid = !t.assignee_id || (assignee && assignee.is_active !== false);
    console.log(`  Assignee Name: ${assignee ? assignee.name : (t.assignee_id ? 'INVALID/DELETED USER' : 'None')}`);
    console.log(`  Assignee Valid & Active: ${assigneeValid}`);

    console.log(`  recurrence_rule: ${JSON.stringify(t.recurrence_rule)}`);
    console.log(`  created_at: ${t.created_at}`);
    console.log(`  last_generated_at: ${t.last_generated_at}`);

    // Call RPC is_scheduled_day to test DB rule evaluation
    let isScheduledDB = null;
    let rpcError = null;
    try {
      const { data: res, error: errRpc } = await supabaseAdmin.rpc('is_scheduled_day', {
        check_date: todayIST,
        rule: t.recurrence_rule,
        last_generated: t.last_generated_at,
        created_at: t.created_at
      });
      if (errRpc) rpcError = errRpc.message;
      else isScheduledDB = res;
    } catch (e) {
      rpcError = e.message;
    }

    console.log(`  DB is_scheduled_day(today=${todayIST}): ${isScheduledDB} ${rpcError ? '(RPC Error: ' + rpcError + ')' : ''}`);

    // Check leave status today
    let hasLeave = false;
    let leaveType = null;
    if (t.assignee_id) {
      const uLeave = (leaves || []).find(l => 
        l.user_id === t.assignee_id && 
        l.status === 'Approved' && 
        todayIST >= l.from_date && 
        todayIST <= l.to_date
      );
      if (uLeave) {
        hasLeave = true;
        leaveType = uLeave.leave_type;
      }
    }
    console.log(`  Approved Leave Today: ${hasLeave ? leaveType : 'None'}`);

    // Check if work_item was generated today
    const generatedToday = wiTemplateSet.has(t.id);
    console.log(`  Generated Today in work_items: ${generatedToday}`);

    // Qualification check
    let qualify = true;
    let skipReason = [];

    if (!t.is_recurring) { qualify = false; skipReason.push("is_recurring is false"); }
    if (!t.is_active) { qualify = false; skipReason.push("is_active is false"); }
    if (t.type === 'Group') { qualify = false; skipReason.push("type is Group"); }
    if (!t.recurrence_rule) { qualify = false; skipReason.push("recurrence_rule is null"); }
    if (t.assignee_id && !assigneeValid) { qualify = false; skipReason.push("Assignee ID invalid or inactive user"); }
    if (t.last_generated_at && t.last_generated_at >= todayIST) { qualify = false; skipReason.push(`last_generated_at already ${t.last_generated_at}`); }
    if (!isScheduledDB) { qualify = false; skipReason.push("is_scheduled_day returned false for today"); }
    if (hasLeave && leaveType === 'Full Day') { qualify = false; skipReason.push("Skipped due to Full Day Leave"); }

    console.log(`  Should Generate Today: ${qualify ? 'YES' : 'NO'}`);
    if (!qualify) {
      console.log(`  Reason(s): ${skipReason.join('; ')}`);
    }
  }
}

runFullDiagnostic().catch(console.error);
