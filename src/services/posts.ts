import { Q } from '@nozbe/watermelondb';
import NetInfo from '@react-native-community/netinfo';
import { database } from '../database';
import Post from '../database/models/Post';
import { syncService } from './sync';

interface PostData {
  description: string;
  photo: string;
}

class PostsService {
  /**
   * Verifica se está online
   */
  private async isOnline(): Promise<boolean> {
    const state = await NetInfo.fetch();
    return (state.isConnected && state.isInternetReachable !== false) ?? false;
  }

  /**
   * Obtém todos os posts (do cache local sempre)
   */
  async getAll(): Promise<any[]> {
    try {
      const postsCollection = database.get<Post>('posts');
      const localPosts = await postsCollection
        .query(Q.where('deleted_at', null))
        .fetch();

      // Tenta sincronizar do servidor se estiver online
      const online = await this.isOnline();
      if (online) {
        try {
          await syncService.syncFromServer();
          // Recarrega posts após sincronização
          const updatedPosts = await postsCollection
            .query(Q.where('deleted_at', null))
            .fetch();
          return this.mapPostsToApi(updatedPosts);
        } catch (error) {
          console.log('⚠️ Erro ao sincronizar, usando cache local:', error);
        }
      }

      return this.mapPostsToApi(localPosts);
    } catch (error) {
      console.error('❌ Erro ao buscar posts:', error);
      throw error;
    }
  }

  /**
   * Cria um novo post
   */
  async create(formData: FormData): Promise<any> {
    try {
      console.log('🔵 Iniciando criação de post...');
      const online = await this.isOnline();
      console.log(`🌐 Status da conexão: ${online ? 'Online' : 'Offline'}`);
      
      const description = formData.get('description') as string;
      const photoData = formData.get('photo') as any;
      
      // Extrai a URI da foto (pode ser um objeto ou string)
      const photo = typeof photoData === 'string' ? photoData : photoData?.uri || '';
      console.log('📷 URI da foto:', photo);

      // Se estiver ONLINE, cria direto na API
      if (online) {
        try {
          console.log('🌐 Online: Criando post diretamente na API...');
          const { postsApi } = await import('./api');
          const createdPost = await postsApi.create(formData);
          console.log('✅ Post criado na API:', createdPost.id);

          // Salva no banco local com o server_id já sincronizado
          await database.write(async () => {
            const postsCollection = database.get<Post>('posts');
            await postsCollection.create((post: any) => {
              post._setRaw('server_id', createdPost.id);
              post._setRaw('description', createdPost.description);
              post._setRaw('photo', createdPost.photo);
              post._setRaw('likes', createdPost.likes);
              post._setRaw('user_id', createdPost.userId);
              post._setRaw('user_name', createdPost.user?.name || 'Você');
              post._setRaw('synced', true); // Já está sincronizado
            });
          });
          console.log('✅ Post salvo localmente e sincronizado');

          return { success: true, id: createdPost.id };
        } catch (error) {
          console.error('❌ Erro ao criar na API, salvando localmente:', error);
          // Se falhar ao criar na API, continua com o fluxo offline
        }
      }

      // Se estiver OFFLINE ou falhou ao criar online, salva localmente
      let newPostId: string = '';

      console.log('💾 Salvando post no banco local (offline)...');
      await database.write(async () => {
        const postsCollection = database.get<Post>('posts');
        const newPost = await postsCollection.create((post: any) => {
          post._setRaw('description', description);
          post._setRaw('photo', photo);
          post._setRaw('likes', 0);
          post._setRaw('user_id', 'current-user');
          post._setRaw('user_name', 'Você');
          post._setRaw('synced', false);
        });

        newPostId = newPost.id;
        console.log(`✅ Post criado localmente com ID: ${newPostId}`);

        // Adiciona à fila de sincronização na mesma transação
        const syncQueueCollection = database.get('sync_queue');
        await syncQueueCollection.create((item: any) => {
          item._setRaw('action', 'create');
          item._setRaw('entity', 'post');
          item._setRaw('entity_id', newPost.id);
          item._setRaw('data', JSON.stringify({ description, photo }));
          item._setRaw('retries', 0);
        });
        console.log('✅ Adicionado à fila de sincronização');
      });

      console.log('✅ Transação de banco concluída');
      console.log('✅ Criação de post finalizada com sucesso (aguardando sincronização)');
      return { success: true, id: newPostId };
    } catch (error) {
      console.error('❌ Erro ao criar post:', error);
      throw error;
    }
  }

  /**
   * Deleta um post
   */
  async delete(postId: string): Promise<void> {
    try {
      console.log('🗑️ Iniciando deleção do post:', postId);
      const online = await this.isOnline();
      console.log(`🌐 Status da conexão: ${online ? 'Online' : 'Offline'}`);
      
      // Busca o post para obter informações
      const postsCollection = database.get<Post>('posts');
      let post: Post | undefined;
      
      // Primeiro tenta buscar pelo server_id
      const postsByServerId = await postsCollection
        .query(Q.where('server_id', postId))
        .fetch();
      
      if (postsByServerId.length > 0) {
        post = postsByServerId[0];
        console.log('✅ Post encontrado por server_id');
      } else {
        // Se não encontrar, tenta pelo id local
        try {
          post = await postsCollection.find(postId);
          console.log('✅ Post encontrado por id local');
        } catch (error) {
          console.error('❌ Post não encontrado:', postId);
          throw new Error('Post não encontrado');
        }
      }

      // Se estiver ONLINE e o post tiver server_id, deleta direto na API
      if (online && post.serverId) {
        try {
          console.log('🌐 Online: Deletando post diretamente na API...');
          const { postsApi } = await import('./api');
          await postsApi.delete(String(post.serverId));
          console.log('✅ Post deletado na API');

          // Remove permanentemente do banco local
          await database.write(async () => {
            await post.destroyPermanently();
          });
          console.log('✅ Post removido localmente');
          return;
        } catch (error) {
          console.error('❌ Erro ao deletar na API, salvando na fila:', error);
          // Se falhar ao deletar na API, continua com o fluxo offline
        }
      }

      // Se estiver OFFLINE ou falhou ao deletar online, marca como deletado e adiciona à fila
      await database.write(async () => {
        // Marca como deletado
        await post.update((p: any) => {
          p._setRaw('deleted_at', Date.now());
        });
        console.log('✅ Post marcado como deletado');

        // Adiciona à fila de sincronização na mesma transação
        const syncQueueCollection = database.get('sync_queue');
        await syncQueueCollection.create((item: any) => {
          item._setRaw('action', 'delete');
          item._setRaw('entity', 'post');
          item._setRaw('entity_id', post.id);
          item._setRaw('data', JSON.stringify({ serverId: post.serverId }));
          item._setRaw('retries', 0);
        });
        console.log('✅ Deleção adicionada à fila de sincronização');
      });

      console.log('✅ Transação de deleção concluída (aguardando sincronização)');
    } catch (error) {
      console.error('❌ Erro ao deletar post:', error);
      throw error;
    }
  }

  /**
   * Dá like em um post
   */
  async like(postId: string): Promise<any> {
    try {
      console.log('❤️ Iniciando like no post:', postId);
      const online = await this.isOnline();
      console.log(`🌐 Status da conexão: ${online ? 'Online' : 'Offline'}`);
      
      // Busca o post
      const postsCollection = database.get<Post>('posts');
      let post: Post | undefined;
      
      // Primeiro tenta buscar pelo server_id
      const postsByServerId = await postsCollection
        .query(Q.where('server_id', postId))
        .fetch();
      
      if (postsByServerId.length > 0) {
        post = postsByServerId[0];
        console.log('✅ Post encontrado por server_id');
      } else {
        // Se não encontrar, tenta pelo id local
        try {
          post = await postsCollection.find(postId);
          console.log('✅ Post encontrado por id local');
        } catch (error) {
          console.error('❌ Post não encontrado:', postId);
          throw new Error('Post não encontrado');
        }
      }

      // Se estiver ONLINE e o post tiver server_id, dá like direto na API
      if (online && post.serverId) {
        try {
          console.log('🌐 Online: Dando like diretamente na API...');
          
          // Verifica se há curtidas pendentes na fila para este post
          const syncQueueCollection = database.get('sync_queue');
          const pendingLikes = await syncQueueCollection
            .query(
              Q.where('action', 'like'),
              Q.where('entity_id', post.id)
            )
            .fetch();
          
          if (pendingLikes.length > 0) {
            console.log(`⚠️ Há ${pendingLikes.length} curtidas pendentes na fila para este post`);
            console.log('💾 Adicionando curtida à fila em vez de enviar diretamente');
            
            // Em vez de enviar direto, adiciona à fila para ser sincronizado junto com as outras
            await database.write(async () => {
              // Incrementa likes localmente
              await post.update((p: any) => {
                p._setRaw('likes', p.likes + 1);
                p._setRaw('synced', false);
              });
              console.log('✅ Like incrementado localmente');

              // Adiciona à fila de sincronização
              await syncQueueCollection.create((item: any) => {
                item._setRaw('action', 'like');
                item._setRaw('entity', 'post');
                item._setRaw('entity_id', post.id);
                item._setRaw('data', JSON.stringify({ serverId: post.serverId }));
                item._setRaw('retries', 0);
              });
              console.log('✅ Like adicionado à fila de sincronização');
            });
            
            console.log('💡 Dica: Execute sincronização para enviar todas as curtidas pendentes');
            return this.mapPostToApi(post);
          }
          
          // Se não há curtidas pendentes, envia direto para API
          const { postsApi } = await import('./api');
          const updatedPostFromApi = await postsApi.like(String(post.serverId));
          console.log('✅ Like registrado na API');

          // Atualiza no banco local com os dados da API
          await database.write(async () => {
            await post.update((p: any) => {
              p._setRaw('likes', updatedPostFromApi.likes);
              p._setRaw('synced', true);
            });
          });
          console.log('✅ Like atualizado localmente');
          return this.mapPostToApi(post);
        } catch (error) {
          console.error('❌ Erro ao dar like na API, salvando na fila:', error);
          // Se falhar ao dar like na API, continua com o fluxo offline
        }
      }

      // Se estiver OFFLINE ou falhou ao dar like online, incrementa localmente e adiciona à fila
      let updatedPost: any;

      await database.write(async () => {
        // Incrementa likes localmente
        await post.update((p: any) => {
          p._setRaw('likes', p.likes + 1);
          p._setRaw('synced', false);
        });
        console.log('✅ Like incrementado localmente');

        // Adiciona à fila de sincronização na mesma transação
        const syncQueueCollection = database.get('sync_queue');
        await syncQueueCollection.create((item: any) => {
          item._setRaw('action', 'like');
          item._setRaw('entity', 'post');
          item._setRaw('entity_id', post.id);
          item._setRaw('data', JSON.stringify({ serverId: post.serverId }));
          item._setRaw('retries', 0);
        });
        console.log('✅ Like adicionado à fila de sincronização');

        updatedPost = this.mapPostToApi(post);
      });

      console.log('✅ Transação de like concluída (aguardando sincronização)');
      return updatedPost;
    } catch (error) {
      console.error('❌ Erro ao dar like:', error);
      throw error;
    }
  }

  /**
   * Observa mudanças nos posts (para uso com hooks)
   */
  observePosts() {
    const postsCollection = database.get<Post>('posts');
    return postsCollection.query(Q.where('deleted_at', null)).observe();
  }

  /**
   * Mapeia posts do WatermelonDB para o formato da API
   */
  private mapPostsToApi(posts: Post[]): any[] {
    return posts.map((post) => this.mapPostToApi(post));
  }

  private mapPostToApi(post: Post): any {
    const mapped = {
      id: post.serverId || post.id,
      description: post.description,
      photo: post.photo,
      likes: post.likes,
      userId: post.userId,
      user: {
        name: post.userName,
      },
      synced: post.synced,
      createdAt: new Date(post.createdAt as number).toISOString(),
      updatedAt: new Date(post.updatedAt as number).toISOString(),
    };
    console.log(`📋 Post mapeado - ID: ${mapped.id}, synced: ${mapped.synced} (tipo: ${typeof mapped.synced})`);
    return mapped;
  }
}

export const postsService = new PostsService();
