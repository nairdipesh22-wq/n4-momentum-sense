import { Coffee } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { NAV_ITEMS } from './navigation';
import { demoMode } from '../../services/nxt24';
import styles from './Sidebar.module.css';

export function Sidebar() {
  return (
    <aside className={styles.sidebar}>
      <Link to="/overview" className={styles.brand} aria-label="Momentum Sense home">
        <span className={styles.mark}><Coffee size={20} /></span>
        <div className={styles.brandText}>
          <span className={styles.appName}>Momentum Sense</span>
          <span className={styles.workspace}>Roast Republic</span>
        </div>
      </Link>
      <nav className={styles.nav} aria-label="Primary">
        {NAV_ITEMS.map(({ path, label, subtitle, icon: Icon }) => (
          <NavLink key={path} to={path} aria-label={label} className={({ isActive }) => `${styles.link} ${isActive ? styles.active : ''}`} title={label}>
            <Icon size={19} className={styles.icon} />
            <span className={styles.linkText}>
              <span className={styles.label}>{label}</span>
              {subtitle && <span className={styles.subtitle}>{subtitle}</span>}
            </span>
          </NavLink>
        ))}
      </nav>
      <div className={styles.footer}>{demoMode ? 'Synthetic demo dataset' : 'Workbook Replay · Live Watch'}</div>
    </aside>
  );
}
