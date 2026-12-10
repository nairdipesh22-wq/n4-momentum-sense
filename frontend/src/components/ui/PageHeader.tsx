import type { ReactNode } from 'react';
import styles from './PageHeader.module.css';

interface PageHeaderProps { stage?: string; title: string; description?: string; actions?: ReactNode }

export function PageHeader({ stage, title, description, actions }: PageHeaderProps) {
  return (
    <header className={styles.header}>
      <div>
        {stage && <div className={styles.stage}>{stage}</div>}
        <h1 className={styles.title}>{title}</h1>
        {description && <p className={styles.description}>{description}</p>}
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  );
}
