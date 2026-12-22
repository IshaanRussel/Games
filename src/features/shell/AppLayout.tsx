import { NavLink, Outlet } from 'react-router-dom';
import { Icon } from '../../ui/icons/Icon';
import { ThemeToggle } from './ThemeToggle';
import './AppLayout.css';

const NAV = [
  { to: '/', label: 'Play', icon: 'play', end: true },
  { to: '/friends', label: 'Friends', icon: 'friends', end: false },
  { to: '/me', label: 'You', icon: 'user', end: false },
] as const;

export function AppLayout() {
  return (
    <div className="shell">
      <nav className="rail" aria-label="Main">
        <span className="rail-mark" aria-hidden="true">
          Y/N
        </span>
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className={({ isActive }) => `rail-item${isActive ? ' on' : ''}`}
          >
            <Icon name={n.icon} />
            <span>{n.label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="shell-main">
        <header className="topbar">
          <a className="wordmark" href="#/">
            Y/N
          </a>
          <ThemeToggle />
        </header>
        <main className="content">
          <Outlet />
        </main>
        <nav className="bottomnav" aria-label="Main">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) => `bn-item${isActive ? ' on' : ''}`}
            >
              <Icon name={n.icon} size={22} />
              <span>{n.label}</span>
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}
