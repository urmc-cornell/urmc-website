import { useEffect, useRef, useState } from 'react';
import Field from './ProfileField.js';
import AlumniProfileOverview from './AlumniProfileOverview.js';
import { SignInStatus } from './SignInStatus.js';
import { getAlumniPhoto, loadAlumniProfile, saveMyAlumniProfile } from '../lib/alumniProfile.js';
import { validateHeadshot } from '../lib/profile.js';

const historySections = {
  education: { title: 'Education', fields: [['school', 'School'], ['degree', 'Degree']] },
  experience: { title: 'Experience', fields: [['organization', 'Organization'], ['role', 'Role']] },
};

function formValues(record) {
  const { profile, location } = record;
  return {
    first_name: profile.first_name ?? '',
    last_name: profile.last_name ?? '',
    contact_email: profile.contact_email ?? '',
    graduation_year: profile.graduation_year ?? '',
    city: location?.city ?? '',
    region: location?.region ?? '',
    country_code: location?.country_code ?? '',
    past_eboard_positions: profile.past_eboard_positions.join('\n'),
    linkedin_url: profile.linkedin_url ?? '',
    github_url: profile.github_url ?? '',
    website_url: profile.website_url ?? '',
  };
}

function HistoryFields({ kind, entries, onChange }) {
  const { title, fields } = historySections[kind];

  function edit(key, field, value) {
    onChange(entries.map(entry => entry.key === key ? { ...entry, [field]: value } : entry));
  }

  return (
    <section className="profile-section">
      <h2 className="profile-section-title">{title}</h2>
      {entries.map((entry, index) => (
        <fieldset className="alumni-history" key={entry.key}>
          <legend>{title} entry {index + 1}</legend>
          <div className="profile-grid">
            {fields.map(([field, label]) => (
              <Field key={field} label={label} required>
                <input required maxLength={200} value={entry[field] ?? ''}
                  onChange={event => edit(entry.key, field, event.target.value)} />
              </Field>
            ))}
            <Field label="Start month">
              <input type="month" value={entry.start_month ?? ''}
                onChange={event => edit(entry.key, 'start_month', event.target.value)} />
            </Field>
            <Field label="End month" hint="Leave blank if current.">
              <input type="month" value={entry.end_month ?? ''}
                min={entry.start_month || undefined} onChange={event => edit(entry.key, 'end_month', event.target.value)} />
            </Field>
          </div>
          <button className="profile-back-link" type="button" aria-label={`Remove ${kind} entry ${index + 1}`}
            onClick={() => onChange(entries.filter(item => item.key !== entry.key))}>Remove</button>
        </fieldset>
      ))}
      <button className="profile-photo-btn" type="button" disabled={entries.length >= 30}
        onClick={() => onChange([...entries, { key: crypto.randomUUID() }])}>Add {kind}</button>
    </section>
  );
}

function historyValues(entries) {
  return entries.map(({ key, start_month, end_month, ...entry }) => ({
    ...entry,
    start_month: start_month ? `${start_month}-01` : null,
    end_month: end_month ? `${end_month}-01` : null,
  }));
}

function historyForm(entries) {
  return entries.map(entry => ({
    ...entry, key: entry.id,
    start_month: entry.start_month?.slice(0, 7) ?? '',
    end_month: entry.end_month?.slice(0, 7) ?? '',
  }));
}

function AlumniForm({ initial, onSaved, onCancel, onPreview }) {
  const [form, setForm] = useState(() => formValues(initial));
  const [education, setEducation] = useState(() => historyForm(initial.education));
  const [experience, setExperience] = useState(() => historyForm(initial.experience));
  const [photo, setPhoto] = useState(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);
  const path = initial.profile.headshot_path;
  const heading = useRef(null);
  const fileInput = useRef(null);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    onPreview(url);
    return () => {
      URL.revokeObjectURL(url);
      onPreview(null);
    };
  }, [photo, onPreview]);

  function changePhoto(event) {
    const nextPhoto = event.target.files[0];
    if (!nextPhoto) return;
    const error = validateHeadshot(nextPhoto);
    if (error) {
      event.target.value = '';
      setStatus({ error });
      return;
    }
    setStatus(null);
    setPhoto(nextPhoto);
  }

  function input(field, props = {}) {
    return <input {...props} value={form[field]}
      onChange={event => setForm(current => ({ ...current, [field]: event.target.value }))} />;
  }

  async function save(event) {
    event.preventDefault();
    if (saving) return;
    if (!path && !photo) { setStatus({ error: 'Add a profile photo before saving.' }); return; }

    setSaving(true);
    setStatus(null);
    const { city, region, country_code, past_eboard_positions, ...fields } = form;
    try {
      const saved = await saveMyAlumniProfile(initial.profile, {
        profile: { ...fields, graduation_year: Number(fields.graduation_year), past_eboard_positions: past_eboard_positions.split('\n').map(line => line.trim()).filter(Boolean) },
        location: { city, region, country_code },
        education: historyValues(education),
        experience: historyValues(experience),
      }, photo);
      onSaved(saved);
    } catch (error) {
      setStatus({ error: error.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="profile-form alumni-profile-form" onSubmit={save}>
      <button type="button" className="profile-back-link" disabled={saving} onClick={onCancel}>← Back to profile</button>
      <h2 className="profile-page-card-title" ref={heading} tabIndex={-1}>{initial.profile.is_draft ? 'Set up your alumni profile' : 'Edit Profile'}</h2>
      <fieldset className="alumni-editor-fields" disabled={saving}>
        <section className="profile-section">
          <h2 className="profile-section-title">General</h2>
          <div className="profile-field">
            <span className="profile-field-label">Profile photo</span>
            <span className="profile-field-hint">JPEG, PNG, or WebP up to 5 MB. Saved with your profile.</span>
            <input ref={fileInput} type="file" name="headshot" aria-label="Profile photo" hidden
              accept="image/jpeg,image/png,image/webp" onChange={changePhoto} />
            <button type="button" className="profile-photo-btn" onClick={() => fileInput.current?.click()}>
              {path || photo ? 'Change photo' : 'Add photo'}
            </button>
          </div>
          <div className="profile-grid">
            <Field label="First name" required>{input('first_name', { required: true, maxLength: 100, autoComplete: 'given-name' })}</Field>
            <Field label="Last name" required>{input('last_name', { required: true, maxLength: 100, autoComplete: 'family-name' })}</Field>
            <Field label="Contact email" required>{input('contact_email', { required: true, type: 'email', maxLength: 254, autoComplete: 'email' })}</Field>
            <Field label="Graduation year" required>{input('graduation_year', { required: true, type: 'number', min: 1900, max: new Date().getFullYear() + 15 })}</Field>
            <Field label="City" required>{input('city', { required: true, maxLength: 100 })}</Field>
            <Field label="State or region" hint="Include it if applicable.">{input('region', { maxLength: 100 })}</Field>
            <Field label="Country code" hint="Two letters, such as US or CA." required>{input('country_code', { required: true, pattern: '[A-Za-z]{2}', maxLength: 2 })}</Field>
          </div>
          <Field label="Past e-board positions" hint="One position per line. Leave blank if none.">
            <textarea rows="3" maxLength={2019} value={form.past_eboard_positions}
              onChange={event => setForm(current => ({ ...current, past_eboard_positions: event.target.value }))} />
          </Field>
        </section>
        <HistoryFields kind="education" entries={education} onChange={setEducation} />
        <HistoryFields kind="experience" entries={experience} onChange={setExperience} />
        <section className="profile-section">
          <h2 className="profile-section-title">Profile links</h2>
          <div className="profile-grid">
            <Field label="LinkedIn">{input('linkedin_url', { type: 'url', maxLength: 2048 })}</Field>
            <Field label="GitHub">{input('github_url', { type: 'url', maxLength: 2048 })}</Field>
            <Field label="Personal website">{input('website_url', { type: 'url', maxLength: 2048 })}</Field>
          </div>
        </section>
      </fieldset>
      {status?.error && <p className="profile-form-error" role="alert">{status.error}</p>}
      <div className="alumni-editor-actions">
        <button type="submit" className="redesign-button redesign-button--gold" disabled={saving}>
          {saving ? 'Saving…' : 'Save profile'}
        </button>
      </div>
    </form>
  );
}

function AlumniProfileContent({ initial }) {
  const [record, setRecord] = useState(initial);
  const [editing, setEditing] = useState(initial.profile.is_draft);
  const [preview, setPreview] = useState(null);
  const [message, setMessage] = useState(null);
  const [storedPhotoUrl, setStoredPhotoUrl] = useState(null);
  const path = record.profile.headshot_path;

  useEffect(() => {
    if (!path) return;
    let active = true;
    getAlumniPhoto(path)
      .then(url => { if (active) setStoredPhotoUrl({ path, url }); })
      .catch(() => {});
    return () => { active = false; };
  }, [path]);

  function handleSave(saved) {
    setRecord(saved);
    setEditing(false);
    setMessage('Profile saved.');
  }

  const photoUrl = preview || (storedPhotoUrl?.path === path ? storedPhotoUrl?.url : null);
  return (
    <AlumniProfileOverview record={record} photoUrl={photoUrl} editing={editing}
      onEdit={() => { setMessage(null); setEditing(true); }} message={message}>
      <div className="profile-page-card profile-page-edit-card">
        <AlumniForm initial={record} onPreview={setPreview} onSaved={handleSave} onCancel={() => setEditing(false)} />
      </div>
    </AlumniProfileOverview>
  );
}

export default function AlumniProfileEditor() {
  const [result, setResult] = useState(null);

  useEffect(() => {
    let active = true;
    loadAlumniProfile()
      .then(record => { if (active) setResult({ record }); })
      .catch(error => { if (active) setResult({ error: error.message }); });
    return () => { active = false; };
  }, []);

  if (!result) {
    return <SignInStatus title="Alumni Portal"><p role="status">Loading your profile…</p></SignInStatus>;
  }
  if (result.error) {
    return (
      <SignInStatus title="Couldn’t load your alumni profile">
        <p role="alert">{result.error}</p>
        <a href="/portal">Back to Member Portal</a>
      </SignInStatus>
    );
  }
  return <AlumniProfileContent initial={result.record} />;
}
