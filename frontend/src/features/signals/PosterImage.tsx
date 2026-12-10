import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import type { Poster } from '../../types';
import { posterUrl } from '../../utils';
import { backendUrl, demoMode } from '../../services/nxt24';
import styles from './PosterImage.module.css';

/** Lazy poster image with a text fallback if the file cannot load. */
export function PosterImage({ poster, className }: { poster: Poster; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <div className={`${styles.fallback} ${className ?? ''}`} role="img" aria-label={poster.altText}><ImageOff size={18} /><span>{poster.id}</span></div>;
  return <img className={`${styles.img} ${className ?? ''}`} src={demoMode ? posterUrl(poster.fileName) : backendUrl('/api/posters/' + encodeURIComponent(poster.id))} alt={poster.altText} loading="lazy" decoding="async" width={poster.widthPx} height={poster.heightPx} onError={() => setFailed(true)} />;
}
