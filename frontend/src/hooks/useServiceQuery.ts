import { useDataService } from '../services';
import type { DataService } from '../services';
import { useAsync, type AsyncState } from './useAsync';

/** useServiceQuery(s => s.getOffers()) -> async state. The selector must be stable per call site. */
export function useServiceQuery<T>(select: (service: DataService) => Promise<T>): AsyncState<T> {
  const service = useDataService();
  return useAsync(() => select(service), [service]);
}
