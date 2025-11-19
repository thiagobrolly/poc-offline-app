import { Text, View } from '@/components/Themed';
import { API_CONFIG } from '@/config/api.config';
import { useAuth } from '@/context/AuthContext';
import { useSync } from '@/context/SyncContext';
import { clearDatabase } from '@/database';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { Post } from '@/services/api';
import { postsService } from '@/services/posts';
import { syncService } from '@/services/sync';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  RefreshControl,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';

export default function PostsScreen() {
  const { user } = useAuth();
  const { startSync, finishSync, updateProgress } = useSync();
  const { isOnline } = useNetworkStatus({
    onSyncStart: startSync,
    onSyncFinish: finishSync,
    onSyncProgress: updateProgress,
    onSyncComplete: async () => {
      console.log('🔄 Recarregando posts após sincronização...');
      await loadPosts();
      await loadPendingCount();
    },
  });
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);

  useFocusEffect(
    useCallback(() => {
      loadPosts();
      loadPendingCount();
    }, [])
  );

  async function loadPendingCount() {
    try {
      const count = await syncService.getPendingCount();
      setPendingCount(count);
      console.log('📊 Itens pendentes na fila:', count);
    } catch (error) {
      console.error('Error loading pending count:', error);
    }
  }

  async function handleClearDatabase() {
    Alert.alert(
      'Limpar Banco de Dados',
      'Isso irá remover TODOS os posts e itens pendentes do banco local. Esta ação não pode ser desfeita. Deseja continuar?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Limpar',
          style: 'destructive',
          onPress: async () => {
            try {
              setLoading(true);
              await clearDatabase();
              await loadPosts();
              await loadPendingCount();
              Alert.alert('Sucesso', 'Banco de dados limpo com sucesso!');
            } catch (error) {
              console.error('❌ Erro ao limpar banco:', error);
              Alert.alert('Erro', 'Falha ao limpar o banco de dados.');
            } finally {
              setLoading(false);
            }
          },
        },
      ]
    );
  }

  async function loadPosts() {
    try {
      const data = await postsService.getAll();
      console.log('📸 Posts carregados:', data.length);
      if (data.length > 0) {
        console.log('📸 Primeiro post photo:', data[0].photo);
        console.log('📸 URL construída:', getImageUrl(data[0].photo));
        console.log('📸 Status synced do primeiro post:', data[0].synced);
        console.log('📸 Todos os posts com status synced:', data.map(p => ({ id: p.id, synced: p.synced })));
      }
      setPosts(data);
    } catch (error: any) {
      Alert.alert('Erro', 'Não foi possível carregar os posts');
      console.error('Load posts error:', error);
    } finally {
      setLoading(false);
    }
  }

  const getImageUrl = (photoPath: string) => {
    if (!photoPath) {
      console.warn('⚠️ photoPath está vazio ou undefined');
      return '';
    }
    
    // Se for uma URI local (file://, content://, ph://), retorna como está
    if (photoPath.startsWith('file://') || 
        photoPath.startsWith('content://') || 
        photoPath.startsWith('ph://') ||
        photoPath.startsWith('assets-library://')) {
      console.log('📱 URI local detectada:', photoPath);
      return photoPath;
    }
    
    // Se já for uma URL completa, retorna como está
    if (photoPath.startsWith('http://') || photoPath.startsWith('https://')) {
      console.log('✅ URL completa detectada:', photoPath);
      return photoPath;
    }
    
    // Remove /uploads/ se já estiver no caminho
    const cleanPath = photoPath.startsWith('/uploads/') 
      ? photoPath.replace('/uploads/', '') 
      : photoPath.startsWith('uploads/') 
      ? photoPath.replace('uploads/', '')
      : photoPath;
    
    // Caso contrário, constrói a URL completa
    const baseUrl = API_CONFIG.BASE_URL?.replace('/api', '') || 'http://localhost:3000';
    const fullUrl = `${baseUrl}/uploads/${cleanPath}`;
    console.log('🔨 URL construída:', fullUrl);
    return fullUrl;
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadPosts();
    await loadPendingCount();
    setRefreshing(false);
  }, []);

  async function handleLike(postId: string) {
    try {
      await postsService.like(postId);
      // Recarrega os posts do banco para garantir que o estado synced seja atualizado
      await loadPosts();
      await loadPendingCount();
    } catch (error) {
      Alert.alert('Erro', 'Não foi possível dar like no post');
      console.error('Like error:', error);
    }
  }

  async function handleDelete(postId: string) {
    Alert.alert(
      'Confirmar exclusão',
      'Tem certeza que deseja remover este post?',
      [
        {
          text: 'Cancelar',
          style: 'cancel',
        },
        {
          text: 'Remover',
          style: 'destructive',
          onPress: async () => {
            try {
              await postsService.delete(postId);
              setPosts(posts.filter(post => post.id !== postId));
              await loadPendingCount();
              Alert.alert('Sucesso', 'Post removido com sucesso');
            } catch (error) {
              Alert.alert('Erro', 'Não foi possível remover o post');
              console.error('Delete error:', error);
            }
          },
        },
      ]
    );
  }

  const renderPost = ({ item }: { item: Post }) => {
    const imageUrl = getImageUrl(item.photo);
    // Considera como dono se: user.id === item.userId OU se o userId é 'current-user' (post offline) OU se o autor é "Você"
    const isOwner = user?.id === item.userId || item.userId === 'current-user' || item.user?.name === 'Você';
    const isOffline = item.synced === false;
    
    console.log(`🔍 Post ${item.id}: synced=${item.synced}, isOffline=${isOffline}`);
    
    return (
      <View style={styles.postContainer}>
        <View style={styles.imageContainer}>
          <Image
            source={{ uri: imageUrl }}
            style={styles.postImage}
            resizeMode="cover"
            onLoadStart={() => console.log('🔄 Iniciando carregamento:', imageUrl)}
            onLoad={() => console.log('✅ Imagem carregada com sucesso:', imageUrl)}
            onError={(error) => {
              console.error('❌ Erro ao carregar imagem:', imageUrl);
              console.error('❌ Detalhes do erro:', error.nativeEvent.error);
            }}
          />
          {!imageUrl && (
            <View style={styles.imagePlaceholder}>
              <Text style={styles.placeholderText}>📷 Sem imagem</Text>
            </View>
          )}
          {isOffline && (
            <View style={styles.offlineBadge}>
              <MaterialCommunityIcons name="cloud-off-outline" size={16} color="#fff" />
              <Text style={styles.offlineBadgeText}>Offline</Text>
            </View>
          )}
        </View>
        <View style={styles.postContent}>
          <Text style={styles.postDescription}>{item.description}</Text>
          <View style={styles.postFooter}>
            <TouchableOpacity
              style={styles.likeButton}
              onPress={() => handleLike(item.id)}
            >
              <Text style={styles.likeText}>❤️ {item.likes}</Text>
            </TouchableOpacity>
            <View style={styles.postActions}>
              {item.user && (
                <Text style={styles.authorText}>Por: {item.user.name}</Text>
              )}
              {isOwner && (
                <TouchableOpacity
                  style={styles.deleteButton}
                  onPress={() => handleDelete(item.id)}
                >
                  <Text style={styles.deleteText}>
                    <MaterialCommunityIcons name="trash-can" size={20} color="#ff4444" />
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#007AFF" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {!isOnline && (
        <View style={styles.offlineBanner}>
          <Text style={styles.offlineText}>
            📵 Modo Offline - As alterações serão sincronizadas quando você voltar a ficar online
          </Text>
          {pendingCount > 0 && (
            <Text style={styles.pendingText}>
              📋 {pendingCount} {pendingCount === 1 ? 'item pendente' : 'itens pendentes'}
            </Text>
          )}
        </View>
      )}
      <FlatList
        data={posts}
        renderItem={renderPost}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>Nenhum post encontrado</Text>
            {/* <TouchableOpacity 
              style={styles.clearDbButton}
              onPress={handleClearDatabase}
            >
              <MaterialCommunityIcons name="database-remove" size={20} color="#fff" />
              <Text style={styles.clearDbButtonText}>Limpar Banco de Dados</Text>
            </TouchableOpacity> */}
          </View>
        }
        // ListFooterComponent={
        //   posts.length > 0 ? (
        //     <View style={styles.footerContainer}>
        //       <TouchableOpacity 
        //         style={styles.clearDbButton}
        //         onPress={handleClearDatabase}
        //       >
        //         <MaterialCommunityIcons name="database-remove" size={20} color="#fff" />
        //         <Text style={styles.clearDbButtonText}>Limpar Banco de Dados</Text>
        //       </TouchableOpacity>
        //     </View>
        //   ) : null
        // }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  offlineBanner: {
    backgroundColor: '#FFA500',
    padding: 10,
    alignItems: 'center',
  },
  offlineText: {
    color: '#fff',
    fontSize: 12,
    textAlign: 'center',
  },
  pendingText: {
    color: '#fff',
    fontSize: 11,
    textAlign: 'center',
    marginTop: 4,
    fontWeight: '600',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContent: {
    padding: 10,
  },
  postContainer: {
    marginBottom: 20,
    borderRadius: 10,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  imageContainer: {
    width: '100%',
    height: 300,
    backgroundColor: '#f0f0f0',
  },
  postImage: {
    width: '100%',
    height: 300,
  },
  imagePlaceholder: {
    width: '100%',
    height: 300,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#e0e0e0',
  },
  placeholderText: {
    fontSize: 18,
    opacity: 0.5,
  },
  postContent: {
    padding: 15,
  },
  postDescription: {
    fontSize: 16,
    marginBottom: 10,
  },
  postFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  likeButton: {
    padding: 5,
  },
  likeText: {
    fontSize: 16,
  },
  postActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  authorText: {
    fontSize: 12,
    opacity: 0.7,
  },
  deleteButton: {
    padding: 5,
    borderRadius: 5,
  },
  deleteText: {
    fontSize: 12,
    color: '#fff',
  },
  emptyContainer: {
    padding: 40,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 16,
    opacity: 0.5,
    marginBottom: 20,
  },
  footerContainer: {
    padding: 20,
    alignItems: 'center',
  },
  clearDbButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ff4444',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
    gap: 8,
    marginTop: 10,
  },
  clearDbButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  offlineBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: 'rgba(255, 152, 0, 0.9)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 15,
    gap: 5,
  },
  offlineBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
});
