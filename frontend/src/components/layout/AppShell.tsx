import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { JourneyBar } from '../../features/demo/JourneyBar';
import { TopBar } from './TopBar';
import { demoMode } from '../../services/nxt24';
import styles from './AppShell.module.css';

export function AppShell() {
  const {pathname} = useLocation();
  const tab = pathname.split('/')[1];
  return (
    <div className={styles.shell}>
      <Sidebar />
      <div className={styles.column}>
        <TopBar />
        {demoMode && <JourneyBar />}
        <main className={styles.main}>
          <Suspense fallback={<div className={styles.content} role="status">Loading…</div>}>
            <div className={styles.content}>
              <div key={tab} className={styles.tabTransition}><Outlet /></div>
            </div>
          </Suspense>
        </main>
      </div>
    </div>
  );
}
