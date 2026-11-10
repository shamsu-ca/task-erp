-- migration_archive_system_v3.sql
-- Run this script in the Supabase SQL Editor to support the enhanced Archive & Reset system.

-- 1. Add first-class date and status columns to public.archives
ALTER TABLE public.archives 
ADD COLUMN IF NOT EXISTS report_from DATE,
ADD COLUMN IF NOT EXISTS report_to DATE,
ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Completed',
ADD COLUMN IF NOT EXISTS storage_path TEXT,
ADD COLUMN IF NOT EXISTS deleted_counts JSONB;

-- 2. Ensure RLS is disabled on archives table
ALTER TABLE public.archives DISABLE ROW LEVEL SECURITY;

-- 3. Ensure work_items has previously_overdue column
ALTER TABLE public.work_items ADD COLUMN IF NOT EXISTS previously_overdue BOOLEAN DEFAULT false;

-- 4. Ensure containers has status column
ALTER TABLE public.containers ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Active';
