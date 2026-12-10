import { UserRound } from 'lucide-react';
import { ROLES } from './logic/roles';
import { setRole } from './draftStore';
import styles from './Drafts.module.css';

/** Demo only: there is no login. Picking a role shows what that role could do. */
export function RoleSwitcher({ role }: { role: string }) {
  return (
    <label className={styles.role}>
      <UserRound size={14} aria-hidden /> Acting as
      <select value={role} onChange={e => setRole(e.target.value)} aria-label="Acting as demo role">
        {ROLES.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
      </select>
      <span className={styles.muted}>Demo role switch, not a login.</span>
    </label>
  );
}
