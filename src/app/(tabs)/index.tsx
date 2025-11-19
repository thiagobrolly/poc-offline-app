import { Text, View } from '@/components/Themed';
import { API_CONFIG } from '@/config/api.config';
import { useAuth } from '@/context/AuthContext';
import { Post, postsApi } from '@/services/api';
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
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      loadPosts();
    }, [])
  );

  async function loadPosts() {
    try {
      const data = await postsApi.getAll();
      console.log('📸 Posts carregados:', data.length);
      if (data.length > 0) {
        console.log('📸 Primeiro post photo:', data[0].photo);
        console.log('📸 URL construída:', getImageUrl(data[0].photo));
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
    setRefreshing(false);
  }, []);

  async function handleLike(postId: string) {
    try {
      const updatedPost = await postsApi.like(postId);
      setPosts(posts.map(post => 
        post.id === postId ? updatedPost : post
      ));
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
              await postsApi.delete(postId);
              setPosts(posts.filter(post => post.id !== postId));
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
    const isOwner = user?.id === item.userId;
    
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
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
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
  },
});
