SELECT 
  expected_date, 
  COUNT(*) as task_count, 
  MIN(created_at AT TIME ZONE 'Asia/Kolkata') as first_created_ist, 
  MAX(created_at AT TIME ZONE 'Asia/Kolkata') as last_created_ist
FROM work_items
WHERE source_template_item_id IS NOT NULL
GROUP BY expected_date
ORDER BY expected_date DESC;
