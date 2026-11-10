-- Diagnostic function to trace every IF condition for every template
CREATE OR REPLACE FUNCTION public.debug_spawn_recurring_tasks_ist(check_date DATE)
RETURNS TABLE (
  template_id UUID,
  template_title TEXT,
  rule_json JSONB,
  is_rec BOOLEAN,
  is_act BOOLEAN,
  assignee_user_id UUID,
  assignee_is_valid BOOLEAN,
  created_at_time TIMESTAMPTZ,
  last_gen_date DATE,
  should_gen BOOLEAN,
  gen_already BOOLEAN,
  exit_condition TEXT,
  exact_reason_msg TEXT
) 
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  today_ist DATE := COALESCE(check_date, (timezone('Asia/Kolkata', now()))::DATE);
  template RECORD;
  rule JSONB;
  is_full_day_leave BOOLEAN;
  valid_user BOOLEAN;
  has_work_item BOOLEAN;
  is_sched BOOLEAN;
BEGIN
  FOR template IN 
    SELECT st.*
    FROM public.saved_tasks st
    ORDER BY st.created_at ASC
  LOOP
    template_id := template.id;
    template_title := template.title;
    rule_json := template.recurrence_rule;
    is_rec := template.is_recurring;
    is_act := template.is_active;
    assignee_user_id := template.assignee_id;
    created_at_time := template.created_at;
    last_gen_date := template.last_generated_at;
    should_gen := FALSE;
    gen_already := FALSE;
    exit_condition := 'NONE';
    exact_reason_msg := 'OK';
    assignee_is_valid := TRUE;

    -- Check if work_item already exists in work_items for check_date
    SELECT EXISTS (
      SELECT 1 FROM public.work_items
      WHERE source_template_item_id = template.id
        AND expected_date = today_ist
    ) INTO has_work_item;
    gen_already := has_work_item;

    -- Step 1: Check is_recurring
    IF template.is_recurring IS NOT TRUE THEN
      exit_condition := 'IF st.is_recurring IS NOT TRUE';
      exact_reason_msg := 'Template is single-instance (is_recurring=false)';
      RETURN NEXT;
      CONTINUE;
    END IF;

    -- Step 2: Check is_active
    IF template.is_active IS NOT TRUE THEN
      exit_condition := 'IF st.is_active IS NOT TRUE';
      exact_reason_msg := 'Template is inactive (is_active=false)';
      RETURN NEXT;
      CONTINUE;
    END IF;

    -- Step 3: Check type != Group
    IF template.type = 'Group' THEN
      exit_condition := 'IF st.type = Group';
      exact_reason_msg := 'Template type is Group';
      RETURN NEXT;
      CONTINUE;
    END IF;

    -- Step 4: Check assignee validity
    IF template.assignee_id IS NOT NULL THEN
      SELECT EXISTS(SELECT 1 FROM public.users WHERE id = template.assignee_id AND is_active = TRUE) INTO valid_user;
      assignee_is_valid := valid_user;
      IF NOT valid_user THEN
        exit_condition := 'IF NOT valid_user (assignee deleted/inactive)';
        exact_reason_msg := 'Assignee user ID ' || template.assignee_id::text || ' does not exist or is_active=false';
        RETURN NEXT;
        CONTINUE;
      END IF;
    END IF;

    -- Step 5: Check recurrence_rule IS NULL
    rule := template.recurrence_rule;
    IF rule IS NULL THEN
      exit_condition := 'IF template.recurrence_rule IS NULL';
      exact_reason_msg := 'recurrence_rule column is NULL';
      RETURN NEXT;
      CONTINUE;
    END IF;

    -- Step 6: Check last_generated_at >= today_ist
    IF template.last_generated_at IS NOT NULL AND template.last_generated_at >= today_ist THEN
      exit_condition := 'IF template.last_generated_at >= today_ist';
      exact_reason_msg := 'Already processed/generated for ' || today_ist::text || ' (last_generated_at = ' || template.last_generated_at::text || ')';
      RETURN NEXT;
      CONTINUE;
    END IF;

    -- Step 7: Evaluate is_scheduled_day
    is_sched := public.is_scheduled_day(today_ist, rule, template.last_generated_at, template.created_at);
    IF NOT is_sched THEN
      exit_condition := 'IF NOT is_scheduled_day(...)';
      exact_reason_msg := 'Recurrence rule ' || rule::text || ' does not match check_date ' || today_ist::text;
      RETURN NEXT;
      CONTINUE;
    END IF;

    -- Step 8: Check Full-Day Leave
    is_full_day_leave := FALSE;
    IF template.assignee_id IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1 FROM public.leave_requests
        WHERE user_id = template.assignee_id
          AND status = 'Approved'
          AND leave_type = 'Full Day'
          AND today_ist >= from_date 
          AND today_ist <= to_date
      ) INTO is_full_day_leave;
    END IF;

    IF is_full_day_leave THEN
      exit_condition := 'IF is_full_day_leave';
      exact_reason_msg := 'Assignee is on approved Full-Day Leave today (' || today_ist::text || ')';
      RETURN NEXT;
      CONTINUE;
    END IF;

    -- If reached here, template SHOULD generate today!
    should_gen := TRUE;
    exit_condition := 'QUALIFIED (Should Generate Today)';
    exact_reason_msg := 'Template qualifies for generation today';
    RETURN NEXT;
  END LOOP;
END;
$$ LANGUAGE plpgsql;

-- Execute for TODAY (2026-07-29)
SELECT * FROM public.debug_spawn_recurring_tasks_ist('2026-07-29'::DATE);
