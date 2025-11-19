import { useSync } from '@/context/SyncContext';
import React from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, View } from 'react-native';

export function SyncLoadingOverlay() {
  const { isSyncing, syncProgress } = useSync();

  if (!isSyncing) {
    return null;
  }

  return (
    <Modal
      transparent
      animationType="fade"
      visible={isSyncing}
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        <View style={styles.container}>
          <ActivityIndicator size="large" color="#007AFF" />
          <Text style={styles.title}>Sincronizando dados</Text>
          {syncProgress && (
            <Text style={styles.progress}>{syncProgress}</Text>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  container: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 24,
    minWidth: 200,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    marginTop: 12,
    color: '#333',
  },
  progress: {
    fontSize: 14,
    marginTop: 8,
    color: '#666',
    textAlign: 'center',
  },
});
