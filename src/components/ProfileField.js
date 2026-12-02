export default function Field({ label, hint, required, children }) {
  return (
    <label className="profile-field">
      <span className="profile-field-label">
        {label}
        {required && <span className="profile-field-required">*</span>}
      </span>
      {hint && <span className="profile-field-hint">{hint}</span>}
      {children}
    </label>
  );
}
