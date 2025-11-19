import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { syncService } from '../services/sync';

/**
 * Componente de debug para visualizar estatísticas da fila de sincronização
 * Útil durante o desenvolvimento para monitorar o estado da sincronização
 */
export function SyncQueueDebug() {
  const [stats, setStats] = useState<{
    total: number;
    byAction: Record<string, number>;
    withRetries: number;
    avgRetries: number;
  } | null>(null);

  const loadStats = async () => {
    try {
      const queueStats = await syncService.getQueueStats();
      setStats(queueStats);
    } catch (error) {
      console.error('Erro ao carregar estatísticas:', error);
    }
  };

  useEffect(() => {
    loadStats();
    const interval = setInterval(loadStats, 3000); // Atualiza a cada 3 segundos
    return () => clearInterval(interval);
  }, []);

  const handleClearFailed = async () => {
    Alert.alert(
      'Limpar itens com falha',
      'Deseja remover todos os itens que excederam o número máximo de tentativas?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Limpar',
          style: 'destructive',
          onPress: async () => {
            try {
              const cleared = await syncService.clearFailedItems();
              Alert.alert(
                'Concluído',
                `${cleared} ${cleared === 1 ? 'item removido' : 'itens removidos'}`
              );
              loadStats();
            } catch (error) {
              Alert.alert('Erro', 'Falha ao limpar itens');
            }
          },
        },
      ]
    );
  };

  if (!stats) {
    return null;
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>🔍 Fila de Sincronização</Text>
      
      <View style={styles.statsRow}>
        <Text style={styles.label}>Total de itens:</Text>
        <Text style={styles.value}>{stats.total}</Text>
      </View>

      {stats.total > 0 && (
        <>
          <View style={styles.statsRow}>
            <Text style={styles.label}>Com tentativas:</Text>
            <Text style={styles.value}>{stats.withRetries}</Text>
          </View>

          <View style={styles.statsRow}>
            <Text style={styles.label}>Média de tentativas:</Text>
            <Text style={styles.value}>{stats.avgRetries.toFixed(2)}</Text>
          </View>

          <View style={styles.section}>
            <Text style={styles.subtitle}>Por tipo de ação:</Text>
            {Object.entries(stats.byAction).map(([action, count]) => (
              <View key={action} style={styles.actionRow}>
                <Text style={styles.actionLabel}>{action}:</Text>
                <Text style={styles.actionValue}>{count}</Text>
              </View>
            ))}
          </View>

          {stats.withRetries > 0 && (
            <TouchableOpacity 
              style={styles.clearButton} 
              onPress={handleClearFailed}
            >
              <Text style={styles.clearButtonText}>
                🗑️ Limpar itens com falha
              </Text>
            </TouchableOpacity>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#f5f5f5',
    padding: 12,
    margin: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#ddd',
  },
  title: {
    fontSize: 14,
    fontWeight: 'bold',
    marginBottom: 8,
    color: '#333',
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  label: {
    fontSize: 12,
    color: '#666',
  },
  value: {
    fontSize: 12,
    fontWeight: '600',
    color: '#333',
  },
  section: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#ddd',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
    color: '#333',
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginLeft: 8,
    marginBottom: 2,
  },
  actionLabel: {
    fontSize: 11,
    color: '#666',
  },
  actionValue: {
    fontSize: 11,
    fontWeight: '600',
    color: '#007AFF',
  },
  clearButton: {
    marginTop: 12,
    backgroundColor: '#FF3B30',
    padding: 8,
    borderRadius: 6,
    alignItems: 'center',
  },
  clearButtonText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
});
