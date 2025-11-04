// Supabase client configuration (module)
// Replace placeholders with your actual Supabase project URL and anon public key.

// IMPORTANT: Keep the anon key public; do NOT expose service role keys in the client.

const SUPABASE_URL = 'https://vnhmppdcezbobggcvaab.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZuaG1wcGRjZXpib2JnZ2N2YWFiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjE4NDEwODEsImV4cCI6MjA3NzQxNzA4MX0.5HCKqBmEVZX4aHuL3JnDFZK_8A1jbGid5gdDwuwF4nE';

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Make available globally for non-module scripts like auth.js
window.supabaseClient = supabaseClient;