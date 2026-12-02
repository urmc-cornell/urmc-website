import { useEffect, useRef } from 'react';
import ProfileActionItems from './ProfileActionItems.js';
import ProfileHeader from './ProfileHeader.js';

const countries = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
const months = new Intl.DateTimeFormat('en', { month: 'short', year: 'numeric', timeZone: 'UTC' });

function formatMonth(value) {
  return months.format(new Date(`${value}T00:00:00Z`));
}

function HistoryCard({ title, entries, primary, secondary }) {
  if (!entries.length) return null;

  return (
    <section className="profile-page-card">
      <h2 className="profile-page-card-title">{title}</h2>
      <ul className="alumni-overview-list">
        {entries.map(entry => (
          <li key={entry.id}>
            <p className="profile-page-value">{entry[primary]}</p>
            <p className="profile-page-bio">{entry[secondary]}</p>
            {(entry.start_month || entry.end_month) && (
              <p className="profile-page-label">
                {entry.start_month
                  ? `${formatMonth(entry.start_month)} to ${entry.end_month ? formatMonth(entry.end_month) : 'present'}`
                  : `Through ${formatMonth(entry.end_month)}`}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function AlumniProfileOverview({ record, photoUrl, editing, onEdit, message, children }) {
  const savedMessage = useRef(null);
  useEffect(() => {
    if (message) savedMessage.current?.focus();
  }, [message]);

  const { profile, location, education, experience } = record;
  const name = [profile.first_name, profile.last_name].filter(Boolean).join(' ') || 'Alumni Portal';
  const countryCode = location?.country_code ?? '';
  const country = /^[A-Z]{2}$/i.test(countryCode) ? countries.of(countryCode) || countryCode : countryCode;
  const completionTask = {
    id: 'profile',
    label: 'Complete your alumni profile',
    done: !profile.is_draft,
    note: profile.is_draft ? 'Click Edit Profile and fill in the required fields.' : 'Your required profile details are complete.',
  };
  const locationLabel = [location?.city, location?.region, country].filter(Boolean).join(', ');
  const links = [
    ['LinkedIn', profile.linkedin_url],
    ['GitHub', profile.github_url],
    ['Personal website', profile.website_url],
  ].filter(([, url]) => /^https?:\/\//i.test(url ?? ''));

  return (
    <div className="profile-page redesign-page alumni-overview">
      <ProfileHeader name={name} title="Welcome to the Alumni Portal!"
        description="Keep your profile up to date so the URMC community can stay in touch." />
      <div className="profile-page-body">
        <div className="profile-page-col">
          <section className="profile-page-card">
            <h2 className="profile-page-card-title">My Profile</h2>
            {photoUrl ? (
              <img className="profile-page-photo" src={photoUrl} alt={name} />
            ) : (
              <div className="profile-page-photo" aria-hidden="true">{profile.first_name?.[0]}</div>
            )}
            <div className="profile-page-info-grid">
              <div>
                <p className="profile-page-label">Graduation Year</p>
                <p className="profile-page-value">{profile.graduation_year ?? 'Not set'}</p>
              </div>
              <div>
                <p className="profile-page-label">Location</p>
                <p className="profile-page-value">{locationLabel || 'Not set'}</p>
              </div>
              <div>
                <p className="profile-page-label">Contact Email</p>
                {profile.contact_email ? (
                  <a className="profile-page-value" href={`mailto:${profile.contact_email}`}>{profile.contact_email}</a>
                ) : (
                  <p className="profile-page-value">Not set</p>
                )}
              </div>
            </div>
            {profile.past_eboard_positions.length > 0 && (
              <>
                <p className="profile-page-label">Past E-board Positions</p>
                <div className="profile-page-tags">
                  {profile.past_eboard_positions.map((position, index) => (
                    <span key={`${position}-${index}`} className="profile-page-tag">{position}</span>
                  ))}
                </div>
              </>
            )}
            {!editing && (
              <button type="button" className="redesign-button profile-page-outline-btn" onClick={onEdit}>Edit Profile</button>
            )}
            {message && <p className="alumni-overview-message" role="status" tabIndex={-1} ref={savedMessage}>{message}</p>}
          </section>
        </div>
        <div className="profile-page-col">
          {editing ? children : (
            <>
              <ProfileActionItems items={[completionTask]} />
              <HistoryCard title="Education" entries={education} primary="school" secondary="degree" />
              <HistoryCard title="Experience" entries={experience} primary="organization" secondary="role" />
              {links.length > 0 && (
                <section className="profile-page-card">
                  <h2 className="profile-page-card-title">Profile Links</h2>
                  <ul className="alumni-overview-list">
                    {links.map(([label, url]) => <li key={label}><a href={url}>{label}</a></li>)}
                  </ul>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
