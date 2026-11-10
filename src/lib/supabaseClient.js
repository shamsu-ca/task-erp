import { createClient } from '@supabase/supabase-js';

let supabaseUrl = '';
let supabaseAnonKey = '';
let supabaseServiceKey = '';

try {
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
    supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
    supabaseServiceKey = (import.meta.env.VITE_SUPABASE_SERVICE_ROLE_KEY || '').trim();
  }
} catch (_) {}

// Fallback for Node.js scripts if import.meta.env is empty
if (!supabaseUrl && typeof process !== 'undefined') {
  try {
    const fs = await import('fs');
    if (fs.existsSync('.env.local')) {
      const content = fs.readFileSync('.env.local', 'utf-8');
      content.split('\n').forEach(line => {
        if (line.startsWith('VITE_SUPABASE_URL=')) supabaseUrl = line.split('=')[1].trim();
        if (line.startsWith('VITE_SUPABASE_ANON_KEY=')) supabaseAnonKey = line.split('=')[1].trim();
        if (line.startsWith('VITE_SUPABASE_SERVICE_ROLE_KEY=')) supabaseServiceKey = line.split('=')[1].trim();
      });
    }
  } catch (_) {}
}

export const supabase = createClient(supabaseUrl || 'https://placeholder.supabase.co', supabaseAnonKey || 'placeholder');
export const supabaseAdmin = supabaseServiceKey ? createClient(supabaseUrl, supabaseServiceKey) : supabase;

