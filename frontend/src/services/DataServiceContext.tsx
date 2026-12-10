import { createContext, useContext, type ReactNode } from 'react';
import type { DataService } from './dataService';
import { mockDataService } from './mockDataService';
import { remoteDataService } from './remoteDataService';
import { demoMode } from './nxt24';

const DataServiceContext = createContext<DataService>(mockDataService);

export function DataServiceProvider({ service = demoMode ? mockDataService : remoteDataService, children }: { service?: DataService; children: ReactNode }) {
  return <DataServiceContext.Provider value={service}>{children}</DataServiceContext.Provider>;
}

export const useDataService = (): DataService => useContext(DataServiceContext);
