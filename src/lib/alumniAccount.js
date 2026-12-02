import { supabase } from './supabaseClient.js';

async function accountRpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}

export function loadMyAlumniProfile() {
  return accountRpc('get_my_alumni_account');
}

export function startMyAlumniProfile() {
  return accountRpc('start_my_alumni_profile');
}

export async function requestCornellClaim(email) {
  const { error } = await supabase.functions.invoke('alumni-cornell-claim', { body: { email } });
  if (error) throw new Error('Couldn’t request a claim link. Please try again.');
}

export function confirmCornellClaim(token) {
  return accountRpc('confirm_alumni_cornell_claim', { p_token: token });
}
