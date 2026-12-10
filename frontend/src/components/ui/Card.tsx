import type { ReactNode } from 'react';
import styles from './Card.module.css';

interface CardProps { title?: ReactNode; subtitle?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }

export function Card({ title, subtitle, action, children, className }: CardProps) {
  return (
    <section className={[styles.card, className].filter(Boolean).join(' ')}>
      {(title || action) && (
        <header className={styles.header}>
          <div>
            {title && <h2 className={styles.title}>{title}</h2>}
            {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}
