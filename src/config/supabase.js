const { createClient } = require('@supabase/supabase-js');
const env = require('./env');
const ApiError = require('../utils/ApiError');

let supabaseClient = null;

const isSupabaseConfigured = () => {
  return Boolean(env.supabase.url && env.supabase.serviceRoleKey);
};

const getSupabaseClient = () => {
  if (!isSupabaseConfigured()) {
    throw new ApiError(
      503,
      'Supabase Storage is not configured. Please add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your environment variables.'
    );
  }

  if (!supabaseClient) {
    supabaseClient = createClient(
      env.supabase.url,
      env.supabase.serviceRoleKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );
  }

  return supabaseClient;
};

module.exports = {
  isSupabaseConfigured,
  getSupabaseClient,
};
