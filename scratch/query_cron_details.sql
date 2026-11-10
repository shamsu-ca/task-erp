-- Query pg_cron job and execution history
SELECT 
  j.jobid,
  j.jobname,
  j.schedule,
  j.command,
  j.active,
  (SELECT COUNT(*) FROM cron.job_run_details d WHERE d.jobid = j.jobid) as total_runs,
  (SELECT d.status FROM cron.job_run_details d WHERE d.jobid = j.jobid ORDER BY d.start_time DESC LIMIT 1) as last_status,
  (SELECT d.return_message FROM cron.job_run_details d WHERE d.jobid = j.jobid ORDER BY d.start_time DESC LIMIT 1) as last_message,
  (SELECT d.start_time AT TIME ZONE 'Asia/Kolkata' FROM cron.job_run_details d WHERE d.jobid = j.jobid ORDER BY d.start_time DESC LIMIT 1) as last_start_ist,
  (SELECT d.end_time AT TIME ZONE 'Asia/Kolkata' FROM cron.job_run_details d WHERE d.jobid = j.jobid ORDER BY d.start_time DESC LIMIT 1) as last_end_ist
FROM cron.job j
WHERE j.jobname = 'spawn-recurring-tasks-job';

SELECT 
  d.jobid,
  d.runid,
  d.job_pid,
  d.database,
  d.username,
  d.command,
  d.status,
  d.return_message,
  d.start_time AT TIME ZONE 'Asia/Kolkata' AS start_time_ist,
  d.end_time AT TIME ZONE 'Asia/Kolkata' AS end_time_ist
FROM cron.job_run_details d
ORDER BY d.start_time DESC
LIMIT 10;
