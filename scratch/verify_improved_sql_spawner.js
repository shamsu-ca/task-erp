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

async function runChecklistReport() {
  console.log("=================================================");
  console.log("      WORKPULSE RECURRING TASK DIAGNOSTIC REPORT ");
  console.log("=================================================\n");

  const todayIST = "2026-07-28";
  console.log(`Current Evaluation Date (IST): ${todayIST}`);

  // Fetch all saved tasks
  const { data: savedTasks, error: errSt } = await supabaseAdmin.from('saved_tasks').select('*');
  if (errSt) {
    console.error("Error fetching saved_tasks:", errSt);
    return;
  }

  // Fetch all users
  const { data: users } = await supabaseAdmin.from('users').select('*');
  const userMap = new Map((users || []).map(u => [u.id, u]));

  // Fetch leave requests
  const { data: leaves } = await supabaseAdmin.from('leave_requests').select('*');

  // Fetch work items for today
  const { data: workItemsToday } = await supabaseAdmin
    .from('work_items')
    .select('*')
    .eq('expected_date', todayIST);
  const spawnedTemplateIds = new Set((workItemsToday || []).map(w => w.source_template_item_id));

  const totalTemplates = savedTasks.length;
  const recurringTemplates = savedTasks.filter(t => t.is_recurring === true);
  const activeRecurringTemplates = savedTasks.filter(t => 
    t.is_recurring === true && 
    t.is_active === true && 
    t.type !== 'Group'
  );

  console.log(`1. Total Templates in saved_tasks: ${totalTemplates}`);
  console.log(`2. Saved Tasks with is_recurring = true: ${recurringTemplates.length}`);
  console.log(`3. Active Recurring Templates (qualifying for cron scan): ${activeRecurringTemplates.length}\n`);

  console.log("==========================================================================================");
  console.log("TEMPLATE DIAGNOSTIC TABLE");
  console.log("==========================================================================================");

  let generateCount = 0;
  let alreadyGeneratedCount = 0;
  let skippedCount = 0;

  for (let i = 0; i < savedTasks.length; i++) {
    const t = savedTasks[i];
    const assignee = t.assignee_id ? userMap.get(t.assignee_id) : null;
    const assigneeValid = !t.assignee_id || (assignee && assignee.is_active !== false);

    // Leave check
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

    // Call RPC is_scheduled_day
    let isScheduled = false;
    try {
      const { data: res } = await supabaseAdmin.rpc('is_scheduled_day', {
        check_date: todayIST,
        rule: t.recurrence_rule,
        last_generated: t.last_generated_at,
        created_at: t.created_at
      });
      isScheduled = !!res;
    } catch (e) {}

    const wasGeneratedToday = spawnedTemplateIds.has(t.id);

    let shouldGenerate = true;
    let reasons = [];

    if (!t.is_recurring) { shouldGenerate = false; reasons.push("Not a recurring template (is_recurring=false)"); }
    else if (!t.is_active) { shouldGenerate = false; reasons.push("Template inactive (is_active=false)"); }
    else if (t.type === 'Group') { shouldGenerate = false; reasons.push("Type is Group"); }
    else if (!t.recurrence_rule) { shouldGenerate = false; reasons.push("No recurrence_rule defined"); }
    else if (t.assignee_id && !assigneeValid) { shouldGenerate = false; reasons.push("Assignee ID invalid or user inactive"); }
    else if (hasLeave && leaveType === 'Full Day') { shouldGenerate = false; reasons.push("Skipped due to Full-Day Leave"); }
    else if (!isScheduled) { shouldGenerate = false; reasons.push("Recurrence rule does not match today (" + todayIST + ")"); }
    else if (t.last_generated_at && t.last_generated_at >= todayIST) { 
      shouldGenerate = false; 
      reasons.push("Already generated today (last_generated_at = " + t.last_generated_at + ")"); 
    }

    if (wasGeneratedToday) alreadyGeneratedCount++;
    else if (shouldGenerate) generateCount++;
    else skippedCount++;

    const freqStr = t.recurrence_rule?.type || 'N/A';

    console.log(`[#${i+1}] ${t.title}`);
    console.log(`    Frequency: ${freqStr} | Active: ${t.is_active ? 'Yes' : 'No'} | Assignee: ${assignee ? assignee.name : (t.assignee_id ? 'INVALID' : 'Unassigned')}`);
    console.log(`    Created At: ${t.created_at} | Last Generated At: ${t.last_generated_at || 'Never'}`);
    console.log(`    Recurrence Rule: ${JSON.stringify(t.recurrence_rule)}`);
    console.log(`    Should Generate Today: ${shouldGenerate ? 'YES' : 'NO'}`);
    console.log(`    Generated Today: ${wasGeneratedToday ? 'YES' : 'NO'}`);
    if (reasons.length > 0) {
      console.log(`    Reason: ${reasons.join(' | ')}`);
    }
    console.log("------------------------------------------------------------------------------------------");
  }

  console.log(`\nSUMMARY FOR ${todayIST}:`);
  console.log(`- Already Generated Today: ${alreadyGeneratedCount}`);
  console.log(`- Pending Generation Today: ${generateCount}`);
  console.log(`- Skipped (Inactive/Rule Mismatch/Leave/Not Recurring): ${skippedCount}`);
}

runChecklistReport().catch(console.error);
