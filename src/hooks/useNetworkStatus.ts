import { syncService } from '@/services/sync';
import NetInfo from '@react-native-community/netinfo';
import { useEffect, useState } from 'react';

interface UseNetworkStatusProps {
  onSyncStart?: () => void;
  onSyncFinish?: (result?: { synced: number; failed: number }) => void;
  onSyncProgress?: (message: string) => void;
  onSyncComplete?: () => void;
}

export function useNetworkStatus(callbacks?: UseNetworkStatusProps) {
  const [isOnline, setIsOnline] = useState(true);
  const [isConnected, setIsConnected] = useState(true);

  useEffect(() => {
    // Configura callbacks de sincronização
    if (callbacks?.onSyncProgress) {
      syncService.setProgressCallback(callbacks.onSyncProgress);
    }

    // Variável para rastrear o estado anterior dentro do listener
    let previousOnlineState = true;

    // Verifica status inicial
    NetInfo.fetch().then((state) => {
      const online = state.isConnected && state.isInternetReachable !== false;
      previousOnlineState = online ?? false;
      setIsOnline(online ?? false);
      setIsConnected(state.isConnected ?? true);
      
      console.log('🌐 Status de rede inicial:', {
        isConnected: state.isConnected,
        isInternetReachable: state.isInternetReachable,
        online,
      });
    });

    // Monitora mudanças no status de rede
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = state.isConnected && state.isInternetReachable !== false;
      const connected = state.isConnected ?? true;
      
      console.log('🌐 Status de rede mudou:', {
        isConnected: state.isConnected,
        isInternetReachable: state.isInternetReachable,
        online,
        previousState: previousOnlineState,
      });

      const wasOffline = !previousOnlineState;
      
      // Atualiza o estado anterior antes de mudar o estado do React
      previousOnlineState = online ?? false;
      
      setIsOnline(online ?? false);
      setIsConnected(connected);

      // Se ficou online agora, sincroniza automaticamente
      if (online && wasOffline) {
        console.log('✨ Voltou a ficar online! Iniciando sincronização...');
        console.log('🔍 Debug - Estado anterior:', wasOffline, 'Estado atual:', online);
        
        // Verifica se há itens pendentes antes de iniciar a sincronização
        syncService.getPendingCount().then((count) => {
          console.log(`📊 Verificação de itens pendentes: ${count} itens`);
          
          if (count === 0) {
            console.log('ℹ️ Nenhum item pendente para sincronizar');
            return;
          }
          
          console.log(`📋 ${count} itens pendentes para sincronizar`);
          console.log('🚀 Iniciando fullSync...');
          
          if (callbacks?.onSyncStart) {
            console.log('📞 Chamando callback onSyncStart');
            callbacks.onSyncStart();
          }
          
          syncService.fullSync().then((result) => {
            console.log('✅ Sincronização automática concluída:', result);
            console.log(`   - Sincronizados: ${result.synced}`);
            console.log(`   - Falhas: ${result.failed}`);
            console.log(`   - Erros:`, result.errors);
            
            if (callbacks?.onSyncFinish) {
              console.log('📞 Chamando callback onSyncFinish');
              callbacks.onSyncFinish(result);
            }
            
            if (callbacks?.onSyncComplete) {
              console.log('📞 Chamando callback onSyncComplete para recarregar dados');
              callbacks.onSyncComplete();
            }
          }).catch((error) => {
            console.error('❌ Erro na sincronização automática:', error);
            console.error('❌ Stack trace:', error.stack);
            
            if (callbacks?.onSyncFinish) {
              callbacks.onSyncFinish();
            }
            
            if (callbacks?.onSyncComplete) {
              console.log('📞 Chamando callback onSyncComplete para recarregar dados (mesmo com erro)');
              callbacks.onSyncComplete();
            }
          });
        }).catch((error) => {
          console.error('❌ Erro ao verificar itens pendentes:', error);
        });
      } else if (online && !wasOffline) {
        console.log('ℹ️ Continua online (sem mudança)');
      } else if (!online && wasOffline) {
        console.log('ℹ️ Continua offline (sem mudança)');
      } else if (!online && !wasOffline) {
        console.log('📵 Ficou offline agora');
      }
    });

    return () => {
      unsubscribe();
      syncService.setProgressCallback(null);
    };
  }, []); // Removida dependência de isOnline

  return {
    isOnline,
    isConnected,
  };
}
