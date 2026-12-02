import pinIcon from '../images/pin.svg';

export default function ProfileHeader({ name, title, description }) {
  return (
    <div className="profile-page-header">
      <p className="profile-page-hello">Hello!</p>
      <h1 className="profile-page-name">{name}</h1>
      <div className="profile-page-welcome-banner">
        <img className="profile-page-pin" src={pinIcon} alt="" aria-hidden="true" />
        <div>
          <p className="profile-page-welcome-title">{title}</p>
          <p className="profile-page-welcome-text">{description}</p>
        </div>
      </div>
    </div>
  );
}
