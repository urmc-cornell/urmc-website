import { supabase } from './supabaseClient.js';
import { HEADSHOT_TYPES, validateHeadshot } from './profile.js';

const bucket = () => supabase.storage.from('alumni-headshots');

export async function loadAlumniProfile() {
  const { data, error } = await supabase.rpc('get_my_alumni_profile');
  if (error) throw error;
  if (!data) throw new Error('We couldn’t find an alumni profile for this account.');
  return data;
}

export async function getAlumniPhoto(path) {
  const { data, error } = await bucket().createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}

export async function saveMyAlumniProfile(initial, changes, photo) {
  const previousPath = initial.headshot_path;
  let path = previousPath;
  if (photo) {
    const invalid = validateHeadshot(photo);
    if (invalid) throw new Error(invalid);
    path = `${initial.id}/${crypto.randomUUID()}.${HEADSHOT_TYPES[photo.type]}`;
    const { error } = await bucket().upload(path, photo, { contentType: photo.type, upsert: false });
    if (error) throw error;
  }

  let saved;
  try {
    const { data, error } = await supabase.rpc('save_my_alumni_profile', {
      p_data: { ...changes, profile: { ...changes.profile, headshot_path: path } },
      p_expected_updated_at: initial.updated_at,
    });
    if (error) throw error;
    saved = data;
  } catch (error) {
    // A database error rolls back the save. On transport failure the outcome
    // is unknown, so keep the upload in case the profile now references it.
    if (photo && /^[0-9A-Z]{5}$/.test(error.code ?? '')) {
      await bucket().remove([path]).catch(() => {});
    }
    throw error;
  }

  if (photo && previousPath?.startsWith(`${initial.id}/`)) {
    await bucket().remove([previousPath]).catch(() => {});
  }
  return saved;
}
