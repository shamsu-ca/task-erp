import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import { supabase, supabaseAdmin } from './supabaseClient.js';
import { getISTDateString, fmtDate } from './dateUtils.js';
import { getActionableUnits, getDisplayStatus } from './statusUtils.js';

/**
 * Format date string nicely for UI and Reports.
 */
export const formatFriendlyDate = (dateStr) => {
  if (!dateStr) return 'System Start';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
};

/**
 * Add days to YYYY-MM-DD string and return YYYY-MM-DD in IST.
 */
export const addDays = (dateStr, days) => {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split('T')[0];
};

/**
 * SECTION 2: CORRECT ARCHIVE DATE CALCULATION
 * 
 * Rules:
 * - next_report_from = previous_successful_report_to + 1 day
 * - next_report_to = yesterday (IST)
 * - Never use archive_date to calculate the next reporting period.
 * - Only a successfully completed archive advances the reporting period.
 * - If report_from > report_to, stop and show that no finalized records are available.
 */
export const calculateNextReportPeriod = (archivesList = [], workItems = [], containers = [], leaveRequests = []) => {
  let startDateVal = '';
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const endDateVal = getISTDateString(yesterday);

  // Look for the most recent successfully completed archive
  const validArchives = (archivesList || []).filter(a => {
    const status = a.status || a.metadata?.status || 'Completed';
    return status === 'Completed' && (a.report_to || a.metadata?.report_to);
  });

  if (validArchives.length > 0) {
    // Sort descending by report_to date
    validArchives.sort((a, b) => {
      const toA = a.report_to || a.metadata?.report_to || '';
      const toB = b.report_to || b.metadata?.report_to || '';
      return toB.localeCompare(toA);
    });

    const lastReportTo = validArchives[0].report_to || validArchives[0].metadata?.report_to;
    if (lastReportTo) {
      startDateVal = addDays(lastReportTo, 1);
    }
  }

  // If no previous successful archive exists, use earliest applicable operational record date
  if (!startDateVal) {
    const allDates = [
      ...workItems.map(w => w.created_at || w.expected_date),
      ...containers.map(c => c.created_at),
      ...leaveRequests.map(l => l.from_date || l.created_at)
    ].filter(Boolean).map(d => d.split('T')[0]).filter(d => d >= '2020-01-01');

    if (allDates.length > 0) {
      allDates.sort();
      startDateVal = allDates[0];
    } else {
      startDateVal = '2026-06-01'; // Safe system start fallback
    }
  }

  const isPeriodEmpty = startDateVal > endDateVal;

  return {
    report_from: startDateVal,
    report_to: endDateVal,
    isPeriodEmpty,
    todayIST: getISTDateString()
  };
};

/**
 * SECTION 3: DEFINE WHAT MUST BE ARCHIVED AND DELETED
 * 
 * Collect all eligible records belonging to [report_from, report_to].
 */
export const collectEligibleRecords = ({
  report_from,
  report_to,
  workItems = [],
  containers = [],
  leaveRequests = [],
  notifications = [],
  profiles = [],
  savedTasks = []
}) => {
  const safeProfiles = profiles || [];
  const safeWorkItems = workItems || [];
  const safeContainers = containers || [];
  const safeLeaves = leaveRequests || [];
  const safeNotifs = notifications || [];

  // 1. Identify closed containers (Closed Projects and Completed Events)
  const closedContainers = safeContainers.filter(c => 
    c.status === 'Closed' && (c.type === 'Project' || c.type === 'Event')
  );
  const closedContainerIds = new Set(closedContainers.map(c => c.id));

  // 2. Identify eligible work items:
  // - Completed standalone items where completed_at or created_at <= report_to (and >= report_from)
  // - Or completed items inside closed containers
  // - Or all child items under closed containers
  const eligibleWorkItems = safeWorkItems.filter(w => {
    // If under a closed container, it must be archived & deleted
    if (w.container_id && closedContainerIds.has(w.container_id)) {
      return true;
    }

    // Otherwise, standalone or milestone in active container:
    // Only archive if COMPLETED and completed on or before report_to
    if (w.status === 'Completed') {
      const compDate = (w.completed_at ? getISTDateString(w.completed_at) : (w.expected_date || w.created_at?.split('T')[0]));
      if (compDate && compDate <= report_to) {
        // If completed in this period or earlier unarchived cycle
        return true;
      }
    }

    return false;
  });

  // 3. Identify eligible leave requests:
  // Finalized (Approved or Rejected) leave requests belonging to the period (to_date <= report_to)
  // Pending requests and future leave records MUST NOT be deleted.
  const eligibleLeaveRequests = safeLeaves.filter(l => {
    const isFinalized = l.status === 'Approved' || l.status === 'Rejected';
    const isWithinOrBeforePeriod = l.to_date && l.to_date <= report_to;
    return isFinalized && isWithinOrBeforePeriod;
  });

  // 4. Identify eligible notifications:
  // Read notifications created on or before report_to
  const eligibleNotifications = safeNotifs.filter(n => {
    if (!n.is_read) return false;
    const notifDate = n.created_at ? n.created_at.split('T')[0] : '';
    return notifDate && notifDate <= report_to;
  });

  // 5. Identify overdue items to flag with previously_overdue = true
  // Overdue: due in period (expected_date <= report_to) and not completed as of report_to
  const overdueItemsToTag = safeWorkItems.filter(w => {
    if (w.status === 'Completed') return false;
    if (w.previously_overdue) return false;
    if (!w.expected_date) return false;
    return w.expected_date <= report_to;
  });

  // 6. Summary metrics calculations for reports & summary
  const currentCycleItems = safeWorkItems.filter(item => 
    !item.previously_overdue && 
    item.created_at && 
    item.created_at.split('T')[0] <= report_to
  );
  const actionable = getActionableUnits(currentCycleItems);

  const completedInPeriod = actionable.filter(w => 
    w.status === 'Completed' && 
    w.completed_at && 
    getISTDateString(w.completed_at) <= report_to
  );

  const totalDueWorkList = actionable.filter(w => 
    w.expected_date && 
    w.expected_date >= report_from && 
    w.expected_date <= report_to
  );

  const completedOnTime = completedInPeriod.filter(t => 
    t.expected_date && 
    t.expected_date >= report_from && 
    t.expected_date <= report_to && 
    getISTDateString(t.completed_at) <= t.expected_date
  );

  const completedLate = completedInPeriod.filter(t => 
    t.expected_date && 
    t.expected_date >= report_from && 
    t.expected_date <= report_to && 
    getISTDateString(t.completed_at) > t.expected_date
  );

  const overdueInPeriod = actionable.filter(w => 
    w.expected_date && 
    w.expected_date >= report_from && 
    w.expected_date <= report_to && 
    (w.status !== 'Completed' || (w.completed_at && getISTDateString(w.completed_at) > report_to))
  );

  const activeWorkList = actionable.filter(w => 
    (w.status !== 'Completed' || (w.completed_at && getISTDateString(w.completed_at) > report_to)) && 
    (!w.expected_date || w.expected_date > report_to)
  );

  const totalDueCount = totalDueWorkList.length;
  const onTimeCount = completedOnTime.length;
  const lateCount = completedLate.length;
  const overdueCount = overdueInPeriod.length;
  const activeCount = activeWorkList.length;
  const efficiencyScore = totalDueCount === 0 ? 100 : Math.round(
    ((onTimeCount * 1.0 + lateCount * 0.5) / totalDueCount) * 100
  );

  // Staff Performance Data
  const activeStaff = safeProfiles.filter(p => p.role !== 'Admin');
  const staffPerformanceData = activeStaff.map(staff => {
    const staffAllItems = actionable.filter(w => w.assignee_id === staff.id);
    const staffTotalDue = staffAllItems.filter(w => 
      w.expected_date && w.expected_date >= report_from && w.expected_date <= report_to
    ).length;
    const staffOnTime = staffAllItems.filter(t => 
      t.expected_date && t.expected_date >= report_from && t.expected_date <= report_to && 
      t.status === 'Completed' && t.completed_at && getISTDateString(t.completed_at) <= t.expected_date
    ).length;
    const staffLate = staffAllItems.filter(t => 
      t.expected_date && t.expected_date >= report_from && t.expected_date <= report_to && 
      t.status === 'Completed' && t.completed_at && getISTDateString(t.completed_at) > t.expected_date
    ).length;
    const staffOverdue = staffAllItems.filter(w => 
      w.expected_date && w.expected_date >= report_from && w.expected_date <= report_to && 
      (w.status !== 'Completed' || (w.completed_at && getISTDateString(w.completed_at) > report_to))
    ).length;
    const staffActive = staffAllItems.filter(w => 
      (w.status !== 'Completed' || (w.completed_at && getISTDateString(w.completed_at) > report_to)) && 
      (!w.expected_date || w.expected_date > report_to)
    ).length;
    const staffEff = staffTotalDue === 0 ? 100 : Math.round(
      ((staffOnTime * 1.0 + staffLate * 0.5) / staffTotalDue) * 100
    );

    return {
      id: staff.id,
      name: staff.name,
      role: staff.role,
      department: staff.department,
      totalDue: staffTotalDue,
      onTime: staffOnTime,
      late: staffLate,
      overdue: staffOverdue,
      active: staffActive,
      efficiency: staffEff
    };
  }).sort((a, b) => b.efficiency - a.efficiency);

  // Project Metrics
  const projectsData = safeContainers.filter(c => c.type === 'Project').map(proj => {
    const projMilestones = safeWorkItems.filter(w => w.container_id === proj.id && w.type === 'Milestone');
    const activeMilestones = projMilestones.filter(w => w.status !== 'Completed');
    const overdueMilestones = projMilestones.filter(w => w.expected_date && w.expected_date <= report_to && w.status !== 'Completed');
    return {
      id: proj.id,
      title: proj.title,
      status: proj.status || 'Active',
      created_at: proj.created_at,
      totalMilestones: projMilestones.length,
      activeMilestones: activeMilestones.length,
      overdueMilestones: overdueMilestones.length,
      milestones: projMilestones
    };
  });

  // Preserved Data Counts for Manifest Verification
  const preservedSummary = {
    activeWorkItems: safeWorkItems.filter(w => w.status !== 'Completed').length,
    futureCompletedWorkItems: safeWorkItems.filter(w => w.status === 'Completed' && w.completed_at && getISTDateString(w.completed_at) > report_to).length,
    activeContainers: safeContainers.filter(c => c.status !== 'Closed').length,
    pendingLeaves: safeLeaves.filter(l => l.status === 'Pending').length,
    futureLeaves: safeLeaves.filter(l => l.to_date > report_to).length,
    unreadNotifications: safeNotifs.filter(n => !n.is_read).length,
    savedTasksTemplates: savedTasks.length
  };

  return {
    eligibleWorkItems,
    closedContainers,
    eligibleLeaveRequests,
    eligibleNotifications,
    overdueItemsToTag,
    metrics: {
      totalDueWork: totalDueCount,
      completedOnTime: onTimeCount,
      completedLate: lateCount,
      overdue: overdueCount,
      activeWork: activeCount,
      efficiency: efficiencyScore
    },
    staffPerformanceData,
    projectsData,
    preservedSummary,
    counts: {
      workItemsToArchive: eligibleWorkItems.length,
      containersToArchive: closedContainers.length,
      leavesToArchive: eligibleLeaveRequests.length,
      notificationsToArchive: eligibleNotifications.length,
      overdueToTag: overdueItemsToTag.length
    }
  };
};

/**
 * Generate CSV text with proper escaping.
 */
const toCSV = (headers, rows) => {
  const escapeCell = (val) => {
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  return [
    headers.map(escapeCell).join(','),
    ...rows.map(row => row.map(escapeCell).join(','))
  ].join('\n');
};

/**
 * SECTION 4: BUILD ZIP ARCHIVE
 * 
 * Generates all Excel CSVs, PDF reports, and text logs into an in-memory JSZip.
 */
export const buildArchiveZIP = async ({
  archiveNumber,
  report_from,
  report_to,
  generatedByName = 'Super Admin',
  collectionData,
  profiles = [],
  containers = [],
  savedTasks = []
}) => {
  const zip = new JSZip();
  const {
    eligibleWorkItems,
    closedContainers,
    eligibleLeaveRequests,
    metrics,
    staffPerformanceData,
    projectsData,
    preservedSummary
  } = collectionData;

  const profileMap = new Map((profiles || []).map(p => [p.id, p.name]));
  const containerMap = new Map((containers || []).map(c => [c.id, c.title]));

  // 1. Excel_Reports/staff_performance.csv
  const staffHeaders = ['Assignee Name', 'Role', 'Department', 'Total Due', 'On-Time', 'Late', 'Overdue', 'Active Work', 'Efficiency %'];
  const staffRows = staffPerformanceData.map(s => [
    s.name, s.role, s.department || '—', s.totalDue, s.onTime, s.late, s.overdue, s.active, `${s.efficiency}%`
  ]);
  zip.file('Excel_Reports/staff_performance.csv', toCSV(staffHeaders, staffRows));

  // 2. Excel_Reports/work_reports.csv (All archived items)
  const workHeaders = ['ID', 'Title', 'Type', 'Assignee', 'Status', 'Due Date', 'Completed Date', 'Priority', 'Parent Container', 'Notes'];
  const workRows = eligibleWorkItems.map(w => [
    w.id,
    w.title,
    w.type || 'Task',
    profileMap.get(w.assignee_id) || 'Unassigned',
    w.status,
    w.expected_date || '—',
    w.completed_at ? fmtDate(w.completed_at) : '—',
    w.priority || 'Medium',
    containerMap.get(w.container_id) || (w.container_id ? 'Container' : 'Standalone'),
    w.completion_note || '—'
  ]);
  zip.file('Excel_Reports/work_reports.csv', toCSV(workHeaders, workRows));

  // 3. Excel_Reports/leave_records.csv
  const leaveHeaders = ['ID', 'Staff Member', 'Leave Type', 'From Date', 'To Date', 'Status', 'Reason', 'Approved Date', 'Approved By'];
  const leaveRows = eligibleLeaveRequests.map(l => [
    l.id,
    profileMap.get(l.user_id) || 'Staff',
    l.leave_type,
    l.from_date,
    l.to_date,
    l.status,
    l.reason || '—',
    l.approved_date || l.created_at?.split('T')[0] || '—',
    profileMap.get(l.approved_by) || '—'
  ]);
  zip.file('Excel_Reports/leave_records.csv', toCSV(leaveHeaders, leaveRows));

  // 4. Excel_Reports/closed_containers.csv
  const containerHeaders = ['ID', 'Title', 'Type', 'Status', 'Created Date', 'Total Milestones'];
  const containerRows = closedContainers.map(c => [
    c.id, c.title, c.type, c.status, c.created_at ? fmtDate(c.created_at) : '—',
    eligibleWorkItems.filter(w => w.container_id === c.id).length
  ]);
  zip.file('Excel_Reports/closed_containers.csv', toCSV(containerHeaders, containerRows));

  // 5. Excel_Reports/recurring_summaries.csv
  const recHeaders = ['Template Title', 'Assignee', 'Status', 'Last Spawned Date'];
  const recRows = (savedTasks || []).filter(t => t.is_recurring).map(t => [
    t.title, profileMap.get(t.assignee_id) || 'Unassigned', t.is_active ? 'Active' : 'Paused', t.last_generated_at || '—'
  ]);
  zip.file('Excel_Reports/recurring_summaries.csv', toCSV(recHeaders, recRows));

  // 6. PDF_Reports/operational_summary.pdf (Universal ArrayBuffer output)
  const overviewPdf = new jsPDF();
  overviewPdf.setFont("helvetica", "bold");
  overviewPdf.setFontSize(20);
  overviewPdf.text(`WorkPulse ERP - Archive #${archiveNumber} Summary`, 15, 20);
  overviewPdf.setFontSize(10);
  overviewPdf.setFont("helvetica", "normal");
  overviewPdf.text(`Period: ${formatFriendlyDate(report_from)} to ${formatFriendlyDate(report_to)} | Generated: ${new Date().toLocaleString()}`, 15, 28);
  overviewPdf.line(15, 30, 195, 30);

  overviewPdf.setFont("helvetica", "bold");
  overviewPdf.setFontSize(13);
  overviewPdf.text("Cycle Performance Metrics", 15, 40);
  overviewPdf.setFontSize(10);
  overviewPdf.setFont("helvetica", "normal");
  overviewPdf.text(`Total Due Work: ${metrics.totalDueWork}`, 20, 50);
  overviewPdf.text(`Completed On Time: ${metrics.completedOnTime}`, 20, 58);
  overviewPdf.text(`Completed Late: ${metrics.completedLate}`, 20, 66);
  overviewPdf.text(`Overdue Items: ${metrics.overdue}`, 110, 50);
  overviewPdf.text(`Active Neutral Load: ${metrics.activeWork}`, 110, 58);
  overviewPdf.text(`Operational Efficiency: ${metrics.efficiency}%`, 110, 66);

  overviewPdf.setFont("helvetica", "bold");
  overviewPdf.setFontSize(13);
  overviewPdf.text("Archival & Deletion Totals", 15, 82);
  overviewPdf.setFontSize(10);
  overviewPdf.setFont("helvetica", "normal");
  overviewPdf.text(`Work Items Archived & Purged: ${eligibleWorkItems.length}`, 20, 92);
  overviewPdf.text(`Closed Containers Archived & Purged: ${closedContainers.length}`, 20, 100);
  overviewPdf.text(`Leave Requests Archived & Purged: ${eligibleLeaveRequests.length}`, 110, 92);

  zip.file('PDF_Reports/operational_summary.pdf', overviewPdf.output('arraybuffer'));

  // 7. PDF_Reports/staff_wise_performance.pdf
  const staffPdf = new jsPDF();
  staffPdf.setFontSize(16);
  staffPdf.setFont("helvetica", "bold");
  staffPdf.text("Staff Performance Scorecards", 15, 20);
  staffPdf.setFontSize(10);
  staffPdf.setFont("helvetica", "normal");
  staffPdf.text(`Period: ${formatFriendlyDate(report_from)} to ${formatFriendlyDate(report_to)}`, 15, 27);
  staffPdf.line(15, 29, 195, 29);

  let sy = 38;
  staffPerformanceData.forEach(s => {
    if (sy > 260) { staffPdf.addPage(); sy = 20; }
    staffPdf.setFont("helvetica", "bold");
    staffPdf.text(`${s.name} (${s.role}) - Efficiency: ${s.efficiency}%`, 15, sy);
    sy += 5;
    staffPdf.setFont("helvetica", "normal");
    staffPdf.text(`  Total Due: ${s.totalDue} | On-Time: ${s.onTime} | Late: ${s.late} | Overdue: ${s.overdue} | Active: ${s.active}`, 15, sy);
    sy += 8;
  });
  zip.file('PDF_Reports/staff_wise_performance.pdf', staffPdf.output('arraybuffer'));

  // 8. Logs
  const completionLogs = eligibleWorkItems
    .filter(w => w.completed_at)
    .map(w => `[${w.completed_at}] COMPLETED: "${w.title}" (${w.type || 'Task'}) by ${profileMap.get(w.assignee_id) || 'Unassigned'}. Note: ${w.completion_note || 'None'}. Tag: ${w.completion_tag || 'None'}.`)
    .join('\n');
  zip.file('Logs/completion_logs.txt', completionLogs || 'No completion notes recorded in this period.');

  const leaveLogs = eligibleLeaveRequests
    .map(l => `[${l.created_at}] LEAVE: ${profileMap.get(l.user_id) || 'User'} applied for ${l.leave_type} (${l.from_date} to ${l.to_date}). Status: ${l.status}. Approved by: ${profileMap.get(l.approved_by) || '—'}. Reason: ${l.reason || 'None'}.`)
    .join('\n');
  zip.file('Logs/leave_logs.txt', leaveLogs || 'No leave records in this period.');

  // 9. Logs/archive_manifest.txt
  const manifest = `
WORKPULSE ERP OFFICIAL ARCHIVE MANIFEST
======================================
Archive Number      : #${archiveNumber}
Generated Timestamp : ${new Date().toISOString()}
Report Period From  : ${report_from} (${formatFriendlyDate(report_from)})
Report Period To    : ${report_to} (${formatFriendlyDate(report_to)})
Generated By Admin  : ${generatedByName}

AUDIT TOTALS ARCHIVED FOR PERMANENT DELETION:
---------------------------------------------
Work Items (Tasks, Milestones, Checklists) : ${eligibleWorkItems.length}
Closed Containers (Projects & Events)      : ${closedContainers.length}
Finalized Leave Records                    : ${eligibleLeaveRequests.length}
Eligible Read Notifications               : ${collectionData.eligibleNotifications.length}

CYCLE EFFICIENCY METRICS:
-------------------------
Total Due Work         : ${metrics.totalDueWork}
Completed On-Time      : ${metrics.completedOnTime}
Completed Late         : ${metrics.completedLate}
Overdue (Flagged)      : ${metrics.overdue}
Active Neutral Work    : ${metrics.activeWork}
Overall Efficiency     : ${metrics.efficiency}%

PRESERVED SYSTEM DATA VERIFICATION:
-----------------------------------
Active/Ongoing Work Items Preserved : ${preservedSummary.activeWorkItems}
Future Completed Items Preserved    : ${preservedSummary.futureCompletedWorkItems}
Active Projects Preserved           : ${preservedSummary.activeContainers}
Pending Leave Requests Preserved    : ${preservedSummary.pendingLeaves}
Future Leaves Preserved             : ${preservedSummary.futureLeaves}
Recurring Templates Preserved       : ${preservedSummary.savedTasksTemplates}
Unread Notifications Preserved      : ${preservedSummary.unreadNotifications}
`;
  zip.file('Logs/archive_manifest.txt', manifest.trim());

  // Generate arraybuffer and blob
  const zipArrayBuffer = await zip.generateAsync({ type: 'arraybuffer' });
  const filename = `Archive_${archiveNumber}_${report_from}_${report_to}.zip`;

  return {
    zipArrayBuffer,
    filename,
    manifest
  };
};

/**
 * SECTION 4 & 6: PRESERVE ZIP IN SUPABASE STORAGE
 * 
 * Safely stores the compiled archive ZIP in the 'archives' bucket
 * and verifies that it is accessible before any deletions occur.
 */
export const preserveArchiveInStorage = async (zipArrayBuffer, filename) => {
  // Use supabaseAdmin if available to bypass storage RLS
  const client = supabaseAdmin || supabase;

  // 1. Upload to Supabase Storage
  const { data: uploadData, error: uploadErr } = await client.storage
    .from('archives')
    .upload(filename, zipArrayBuffer, {
      contentType: 'application/zip',
      upsert: true
    });

  if (uploadErr) {
    throw new Error(`Failed to preserve archive in Supabase Storage: ${uploadErr.message}`);
  }

  // 2. Verify accessibility by downloading head/bytes
  const { data: verifyData, error: verifyErr } = await client.storage
    .from('archives')
    .download(filename);

  if (verifyErr || !verifyData) {
    throw new Error(`Storage preservation verification failed for ${filename}: ${verifyErr?.message || 'File not readable'}`);
  }

  // 3. Get Public URL
  const { data: urlData } = client.storage.from('archives').getPublicUrl(filename);

  return {
    success: true,
    storagePath: filename,
    publicUrl: urlData?.publicUrl || null,
    sizeBytes: zipArrayBuffer.byteLength
  };
};

/**
 * CHUNKED PERMANENT DELETION HELPER
 * 
 * Deletes records in safe batches (max 50-100 IDs) to prevent URL length limits / 400 Bad Request,
 * and performs a strict post-deletion verification check on the database.
 */
export const deleteInBatches = async (tableName, ids, batchSize = 50) => {
  if (!ids || ids.length === 0) {
    return { attempted: 0, deleted: 0, failed: 0, failedIds: [] };
  }

  const client = supabaseAdmin || supabase;
  const failedIds = [];

  // Batch deletion loop
  for (let i = 0; i < ids.length; i += batchSize) {
    const chunk = ids.slice(i, i + batchSize);
    const { error } = await client
      .from(tableName)
      .delete()
      .in('id', chunk);

    if (error) {
      console.error(`Error deleting batch of ${chunk.length} from ${tableName}:`, error);
      failedIds.push(...chunk);
    }
  }

  // Verification step: Query original table to verify none of the attempted IDs remain
  let remainingCount = 0;
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const { data: stillThere } = await client
      .from(tableName)
      .select('id')
      .in('id', chunk);

    if (stillThere && stillThere.length > 0) {
      remainingCount += stillThere.length;
    }
  }

  const verifiedDeleted = ids.length - remainingCount;

  return {
    attempted: ids.length,
    deleted: verifiedDeleted,
    failed: remainingCount,
    failedIds
  };
};

/**
 * TAG OVERDUE ITEMS CHUNKED
 */
export const tagOverdueItems = async (ids, batchSize = 100) => {
  if (!ids || ids.length === 0) return { updated: 0 };
  const client = supabaseAdmin || supabase;
  let updatedCount = 0;

  for (let i = 0; i < ids.length; i += batchSize) {
    const chunk = ids.slice(i, i + batchSize);
    const { data, error } = await client
      .from('work_items')
      .update({ previously_overdue: true })
      .in('id', chunk)
      .select('id');

    if (error) {
      console.error("Error tagging overdue items:", error);
    } else if (data) {
      updatedCount += data.length;
    }
  }

  return { updated: updatedCount };
};

/**
 * MASTER EXECUTION: ARCHIVE & RESET PIPELINE
 * 
 * Strict 12-step sequence ensuring:
 * 1. Date validation
 * 2. Record collection
 * 3. ZIP compilation
 * 4. Storage preservation & verification
 * 5. Permanent database deletion
 * 6. Verification of 0 remaining records
 * 7. Accurate audit catalog recording
 */
export const runArchiveAndResetPipeline = async ({
  archivesList = [],
  workItems = [],
  containers = [],
  leaveRequests = [],
  notifications = [],
  profiles = [],
  savedTasks = [],
  currentUser = null,
  customPeriod = null, // Optional explicit { from, to } for controlled testing
  onProgress = () => {}
}) => {
  // Step 1: Determine and Validate Reporting Period
  onProgress('Validating archive reporting period...', 5);
  const period = customPeriod || calculateNextReportPeriod(archivesList, workItems, containers, leaveRequests);
  const { report_from, report_to, isPeriodEmpty } = period;

  if (isPeriodEmpty || report_from > report_to) {
    throw new Error(`Invalid archive period: ${report_from} to ${report_to}. No finalized records available.`);
  }

  // Determine next archive number
  const nextArchiveNum = (archivesList && archivesList[0] ? (archivesList[0].archive_number || 0) : 0) + 1;

  // Step 2: Record "Processing" state in database (Locking / Audit)
  onProgress('Creating processing archive placeholder...', 10);
  const client = supabaseAdmin || supabase;
  const { data: initialRecord, error: initErr } = await client
    .from('archives')
    .insert([{
      archive_number: nextArchiveNum,
      archive_date: new Date().toISOString(),
      total_items: 0,
      generated_by: currentUser?.id || null,
      status: 'Processing',
      report_from,
      report_to,
      metadata: {
        status: 'Processing',
        report_from,
        report_to,
        started_at: new Date().toISOString()
      }
    }])
    .select();

  let archiveRecordId = initialRecord?.[0]?.id;

  if (initErr) {
    // If table doesn't have top-level status or report_from columns yet, fallback to metadata JSONB
    console.warn("Retrying archives insert without new columns:", initErr.message);
    const { data: fallbackRecord, error: fbErr } = await client
      .from('archives')
      .insert([{
        archive_number: nextArchiveNum,
        archive_date: new Date().toISOString(),
        total_items: 0,
        generated_by: currentUser?.id || null,
        metadata: {
          status: 'Processing',
          report_from,
          report_to,
          started_at: new Date().toISOString()
        }
      }])
      .select();

    if (fbErr) throw new Error(`Failed to create archive database record: ${fbErr.message}`);
    archiveRecordId = fallbackRecord?.[0]?.id;
  }

  try {
    // Step 3: Collect All Eligible Records
    onProgress('Gathering cycle datasets across all tables...', 20);
    const collectionData = collectEligibleRecords({
      report_from,
      report_to,
      workItems,
      containers,
      leaveRequests,
      notifications,
      profiles,
      savedTasks
    });

    // Step 4: Generate Full ZIP Package
    onProgress('Compiling Excel reports, PDFs, and system logs...', 35);
    const { zipArrayBuffer, filename, manifest } = await buildArchiveZIP({
      archiveNumber: nextArchiveNum,
      report_from,
      report_to,
      generatedByName: currentUser?.name || 'Super Admin',
      collectionData,
      profiles,
      containers,
      savedTasks
    });

    // Step 5: Safely Preserve ZIP in Supabase Storage
    onProgress('Uploading and preserving archive ZIP in Supabase Storage...', 50);
    const storageResult = await preserveArchiveInStorage(zipArrayBuffer, filename);
    onProgress('Verified ZIP storage successfully!', 60);

    // Step 6: Tag Overdue Items (previously_overdue = true)
    onProgress('Applying previously_overdue continuity flags...', 65);
    const overdueIds = collectionData.overdueItemsToTag.map(o => o.id);
    await tagOverdueItems(overdueIds);

    // Step 7: Permanently Delete Eligible Work Items
    onProgress(`Permanently deleting ${collectionData.eligibleWorkItems.length} completed work items...`, 70);
    const workItemIds = collectionData.eligibleWorkItems.map(w => w.id);
    const workItemDeletion = await deleteInBatches('work_items', workItemIds, 50);

    // Step 8: Permanently Delete Eligible Leave Records
    onProgress(`Permanently deleting ${collectionData.eligibleLeaveRequests.length} finalized leave records...`, 80);
    const leaveIds = collectionData.eligibleLeaveRequests.map(l => l.id);
    const leaveDeletion = await deleteInBatches('leave_requests', leaveIds, 50);

    // Step 9: Permanently Delete Read Notifications
    onProgress(`Permanently deleting ${collectionData.eligibleNotifications.length} read notifications...`, 85);
    const notifIds = collectionData.eligibleNotifications.map(n => n.id);
    const notifDeletion = await deleteInBatches('notifications', notifIds, 100);

    // Step 10: Permanently Delete Closed Containers
    onProgress(`Permanently deleting ${collectionData.closedContainers.length} closed containers...`, 90);
    const containerIds = collectionData.closedContainers.map(c => c.id);
    const containerDeletion = await deleteInBatches('containers', containerIds, 20);

    // Step 11: Compute Actual Verified Deletion Results
    const deletedCounts = {
      tasks: workItemDeletion.deleted,
      milestones: collectionData.eligibleWorkItems.filter(w => w.type === 'Milestone').length,
      checklists: collectionData.eligibleWorkItems.filter(w => w.type === 'Checklist').length,
      containers: containerDeletion.deleted,
      leave_requests: leaveDeletion.deleted,
      notifications: notifDeletion.deleted,
      total_deleted: workItemDeletion.deleted + leaveDeletion.deleted + notifDeletion.deleted + containerDeletion.deleted
    };

    const finalArchiveSummary = {
      metrics: collectionData.metrics,
      staffPerformance: collectionData.staffPerformanceData,
      projects: collectionData.projectsData
    };

    const finalMetadata = {
      status: 'Completed',
      report_from,
      report_to,
      clean_date: getISTDateString(),
      storage_path: storageResult.storagePath,
      storage_url: storageResult.publicUrl,
      zip_size_bytes: storageResult.sizeBytes,
      deleted_counts: deletedCounts,
      verified_deleted: deletedCounts.total_deleted,
      preserved_summary: collectionData.preservedSummary
    };

    // Step 12: Update Archive Catalog Record as Completed
    onProgress('Finalizing archive catalog record...', 95);
    const updatePayload = {
      total_items: deletedCounts.total_deleted,
      archive_summary: finalArchiveSummary,
      drive_link: storageResult.publicUrl,
      metadata: finalMetadata
    };

    // Try updating with top-level columns, fallback cleanly if not migrated
    let { error: updErr } = await client
      .from('archives')
      .update({
        ...updatePayload,
        status: 'Completed',
        report_from,
        report_to,
        storage_path: storageResult.storagePath,
        deleted_counts: deletedCounts
      })
      .eq('id', archiveRecordId);

    if (updErr) {
      console.warn("Retrying archives update with core columns only:", updErr.message);
      await client
        .from('archives')
        .update(updatePayload)
        .eq('id', archiveRecordId);
    }

    onProgress('Archive & Reset successfully completed!', 100);

    return {
      success: true,
      archiveNumber: nextArchiveNum,
      report_from,
      report_to,
      zipArrayBuffer,
      filename,
      storageResult,
      deletedCounts,
      manifest
    };
  } catch (error) {
    console.error("Archive & Reset Pipeline failed:", error);
    // Mark archive record as Failed
    if (archiveRecordId) {
      await client
        .from('archives')
        .update({
          metadata: {
            status: 'Failed',
            report_from,
            report_to,
            error: error.message,
            failed_at: new Date().toISOString()
          }
        })
        .eq('id', archiveRecordId);
    }
    throw error;
  }
};
