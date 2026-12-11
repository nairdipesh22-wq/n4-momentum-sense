import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api, demoMode, type LiveScan } from '../services/nxt24';
import type { AsyncState } from './useAsync';

const freshnessMs = 10 * 60 * 1000;
let scanning: Promise<LiveScan> | undefined;

function isFresh(scan: LiveScan) {
  const age = Date.now() - Date.parse(scan.captured_at);
  return age >= -60_000 && age < freshnessMs;
}

function hasSuccessfulSource(scan: LiveScan) {
  return scan.sources.some(source => source.status === 'ok');
}

async function loadScan(force: boolean) {
  if (!force) {
    try {
      const saved = await api<LiveScan>('/api/live-watch/latest');
      if (isFresh(saved) && hasSuccessfulSource(saved)) return saved;
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) throw error;
    }
  }
  if (!scanning) {
    scanning = api<LiveScan>('/api/live-watch', undefined, 'POST', AbortSignal.timeout(15000)).then(scan => {
      if (!isFresh(scan) || !hasSuccessfulSource(scan)) {
        throw new Error('No public sources could be verified as freshly scanned. Try again.');
      }
      return scan;
    }).finally(() => {scanning = undefined;});
  }
  return scanning;
}

export function liveScanTime(value: string) {
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
  }).format(new Date(value)) + ' IST';
}

export function useLiveScan() {
  const [state, setState] = useState<AsyncState<LiveScan | null>>(
    demoMode ? {status: 'ready', data: null} : {status: 'loading'},
  );
  const latest = useRef<LiveScan | null>(null);
  const pending = useRef<Promise<LiveScan> | undefined>(undefined);
  const refresh = useCallback((force = true) => {
    if (pending.current) return pending.current;
    if (force || !latest.current || !isFresh(latest.current)) setState({status: 'loading'});
    const result = loadScan(force).then(scan => {
      latest.current = scan;
      setState({status: 'ready', data: scan});
      return scan;
    }).catch(error => {
      latest.current = null;
      setState({status: 'error', error: error instanceof Error ? error : new Error(String(error))});
      throw error;
    }).finally(() => {pending.current = undefined;});
    pending.current = result;
    return result;
  }, []);

  useEffect(() => {
    if (demoMode) return;
    const check = () => {
      if (document.visibilityState === 'visible' && (!latest.current || !isFresh(latest.current))) {
        void refresh(false).catch(() => {});
      }
    };
    check();
    const interval = window.setInterval(check, 30_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', check);
    };
  }, [refresh]);

  /** Reads the saved scan without starting a new one, so counts follow the latest scan. */
  const refreshSaved = useCallback(async () => {
    if (pending.current) return;
    try {
      const saved = await api<LiveScan>('/api/live-watch/latest');
      latest.current = saved;
      setState({status: 'ready', data: saved});
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) return;
    }
  }, []);
  return {state, refresh, refreshSaved};
}
