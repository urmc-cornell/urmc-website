export default function ProfileActionItems({ items }) {
  const doneCount = items.filter(item => item.done).length;

  return (
    <section className="profile-page-card">
      <div className="profile-page-card-row">
        <h2 className="profile-page-card-title">Action Items</h2>
        <span className="profile-page-muted-small">{doneCount}/{items.length} done</span>
      </div>
      <div className="profile-page-checklist">
        {items.map(item => (
          <div className="profile-page-check-item" key={item.id}>
            <span className={`profile-page-checkbox${item.done ? ' profile-page-checkbox-done' : ''}`}
              aria-hidden="true">
              {item.done ? '✓' : ''}
            </span>
            <div>
              <p className="profile-page-check-label">
                {item.label}
                {!item.done && <span className="profile-page-flag-dot" aria-hidden="true" />}
              </p>
              <p className="profile-page-check-description">{item.note}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
