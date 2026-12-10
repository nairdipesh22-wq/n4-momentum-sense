import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { JourneyBar } from '../../features/demo/JourneyBar';
import { TopBar } from './TopBar';
import { demoMode } from '../../services/nxt24';
import styles from './AppShell.module.css';

export function AppShell() {
  return (
    <div className={styles.shell}>
      <Sidebar />
      <div className={styles.column}>
        <TopBar />
        {demoMode && <JourneyBar />}
        <main className={styles.main}>
          <div className={styles.content}><Outlet /></div>
        </main>
      </div>
    </div>
  );
}
