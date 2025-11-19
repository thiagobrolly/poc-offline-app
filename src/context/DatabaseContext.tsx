import { Database } from '@nozbe/watermelondb';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { database } from '../database';

interface DatabaseContextType {
  database: Database;
  isReady: boolean;
}

const DatabaseContext = createContext<DatabaseContextType | undefined>(undefined);

export function DatabaseProvider({ children }: { children: React.ReactNode }) {
  const [isReady, setIsReady] = useState(true); // Começa como true já que o banco é síncrono

  useEffect(() => {
    // Inicializa o banco de dados
    const initDatabase = async () => {
      try {
        console.log('🗄️ Banco de dados inicializado');
      } catch (error) {
        console.error('❌ Erro ao inicializar banco:', error);
        setIsReady(false);
      }
    };

    initDatabase();
  }, []);

  return (
    <DatabaseContext.Provider value={{ database, isReady }}>
      {children}
    </DatabaseContext.Provider>
  );
}

export function useDatabase() {
  const context = useContext(DatabaseContext);
  if (!context) {
    throw new Error('useDatabase must be used within DatabaseProvider');
  }
  return context;
}
