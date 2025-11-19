import React, { createContext, useContext, useState } from 'react';
import { Alert } from 'react-native';

interface SyncContextData {
  isSyncing: boolean;
  syncProgress: string;
  startSync: () => void;
  finishSync: (result?: { synced: number; failed: number }) => void;
  updateProgress: (message: string) => void;
}

const SyncContext = createContext<SyncContextData>({} as SyncContextData);

export const SyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState('');

  function startSync() {
    setIsSyncing(true);
    setSyncProgress('Iniciando sincronização...');
  }

  function finishSync(result?: { synced: number; failed: number }) {
    setIsSyncing(false);
    setSyncProgress('');
    
    // Mostra notificação de sucesso
    if (result && result.synced > 0) {
      const message = result.failed > 0
        ? `✅ ${result.synced} itens sincronizados\n⚠️ ${result.failed} itens falharam`
        : `✅ ${result.synced} ${result.synced === 1 ? 'item sincronizado' : 'itens sincronizados'} com sucesso!`;
      
      Alert.alert('Sincronização concluída', message);
    }
  }

  function updateProgress(message: string) {
    setSyncProgress(message);
  }

  return (
    <SyncContext.Provider
      value={{
        isSyncing,
        syncProgress,
        startSync,
        finishSync,
        updateProgress,
      }}
    >
      {children}
    </SyncContext.Provider>
  );
};

export function useSync() {
  const context = useContext(SyncContext);
  
  if (!context) {
    throw new Error('useSync must be used within a SyncProvider');
  }
  
  return context;
}
