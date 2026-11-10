SELECT 
  w.id,
  w.title,
  w.expected_date,
  w.created_at AT TIME ZONE 'Asia/Kolkata' AS created_at_ist,
  w.source_template_item_id,
  w.status,
  w.assignee_id,
  u.name AS assignee_name
FROM work_items w
LEFT JOIN users u ON u.id = w.assignee_id
WHERE w.source_template_item_id IS NOT NULL
  AND w.expected_date >= '2026-07-27'
ORDER BY w.expected_date DESC, w.created_at DESC;
