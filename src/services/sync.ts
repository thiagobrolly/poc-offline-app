import { Q } from '@nozbe/watermelondb';
import { database } from '../database';
import Post from '../database/models/Post';
import SyncQueue from '../database/models/SyncQueue';
import { postsApi as apiService } from './api';

interface SyncResult {
  success: boolean;
  synced: number;
  failed: number;
  errors: Array<{ action: string; error: string }>;
}

type ProgressCallback = (message: string) => void;

class SyncService {
  private isSyncing = false;
  private progressCallback: ProgressCallback | null = null;

  setProgressCallback(callback: ProgressCallback | null) {
    this.progressCallback = callback;
  }

  private notifyProgress(message: string) {
    if (this.progressCallback) {
      this.progressCallback(message);
    }
  }

  /**
   * Sincroniza todos os posts da API para o banco local
   */
  async syncFromServer(): Promise<void> {
    try {
      console.log('📥 Iniciando sincronização do servidor...');
      this.notifyProgress('Baixando posts do servidor...');
      const serverPosts = await apiService.getAll();
      
      this.notifyProgress(`Atualizando ${serverPosts.length} posts localmente...`);
      
      await database.write(async () => {
        const postsCollection = database.get<Post>('posts');
        
        for (const serverPost of serverPosts) {
          try {
            // Busca post existente pelo server_id
            const existingPosts = await postsCollection
              .query(Q.where('server_id', serverPost.id))
              .fetch();
            
            if (existingPosts.length > 0) {
              // Atualiza post existente
              const localPost = existingPosts[0];
              await localPost.update((post: any) => {
                post._setRaw('description', serverPost.description);
                post._setRaw('photo', serverPost.photo);
                post._setRaw('likes', serverPost.likes);
                post._setRaw('user_id', serverPost.userId);
                post._setRaw('user_name', serverPost.user?.name || 'Usuário');
                post._setRaw('synced', true);
              });
            } else {
              // Cria novo post local
              await postsCollection.create((post: any) => {
                post._setRaw('server_id', serverPost.id);
                post._setRaw('description', serverPost.description);
                post._setRaw('photo', serverPost.photo);
                post._setRaw('likes', serverPost.likes);
                post._setRaw('user_id', serverPost.userId);
                post._setRaw('user_name', serverPost.user?.name || 'Usuário');
                post._setRaw('synced', true);
              });
            }
          } catch (error) {
            console.error('❌ Erro ao sincronizar post:', error);
          }
        }
      });
      
      console.log('✅ Sincronização do servidor concluída');
    } catch (error) {
      console.error('❌ Erro ao sincronizar do servidor:', error);
      throw error;
    }
  }

  /**
   * Sincroniza ações pendentes da fila para o servidor
   */
  async syncToServer(): Promise<SyncResult> {
    if (this.isSyncing) {
      console.log('⏳ Sincronização já em andamento...');
      return { success: false, synced: 0, failed: 0, errors: [] };
    }

    this.isSyncing = true;
    const result: SyncResult = {
      success: true,
      synced: 0,
      failed: 0,
      errors: [],
    };

    try {
      console.log('📤 Iniciando sincronização para o servidor...');
      this.notifyProgress('Verificando alterações pendentes...');
      const syncQueueCollection = database.get<SyncQueue>('sync_queue');
      const pendingActions = await syncQueueCollection.query().fetch();

      console.log(`📋 ${pendingActions.length} ações pendentes na fila`);
      
      // Log detalhado de cada item na fila
      if (pendingActions.length > 0) {
        console.log('📝 Detalhes dos itens na fila:');
        pendingActions.forEach((item, index) => {
          console.log(`  ${index + 1}. Ação: ${item.action}, Entity: ${item.entity}, ID: ${item.entityId}`);
          try {
            const data = JSON.parse(item.data as string);
            console.log(`     Dados:`, JSON.stringify(data).substring(0, 100));
          } catch (e) {
            console.log(`     Erro ao parsear dados:`, e);
          }
        });
      }
      
      if (pendingActions.length === 0) {
        this.notifyProgress('Nenhuma alteração pendente');
      } else {
        this.notifyProgress(`Sincronizando ${pendingActions.length} alterações...`);
      }

      for (let i = 0; i < pendingActions.length; i++) {
        const queueItem = pendingActions[i];
        try {
          this.notifyProgress(`Sincronizando ${i + 1}/${pendingActions.length}...`);
          const data = JSON.parse(queueItem.data as string);
          
          switch (queueItem.action) {
            case 'create':
              await this.syncCreatePost(queueItem, data);
              break;
            case 'like':
              await this.syncLikePost(queueItem, data);
              break;
            case 'delete':
              await this.syncDeletePost(queueItem, data);
              break;
          }

          // Remove da fila após sucesso
          await database.write(async () => {
            await queueItem.destroyPermanently();
          });

          result.synced++;
          console.log(`✅ Ação ${queueItem.action} sincronizada com sucesso`);
        } catch (error: any) {
          result.failed++;
          const errorMessage = error.message || error.toString() || 'Erro desconhecido';
          result.errors.push({
            action: queueItem.action as string,
            error: errorMessage,
          });

          console.error(`❌ Erro ao sincronizar ação ${queueItem.action}:`, error);
          console.error(`❌ Detalhes do erro:`, errorMessage);

          // Incrementa contador de tentativas
          try {
            await database.write(async () => {
              await queueItem.update((item) => {
                // @ts-ignore
                item.retries = (item.retries || 0) + 1;
              });
            });
          } catch (updateError) {
            console.error('❌ Erro ao atualizar contador de tentativas:', updateError);
          }
        }
      }

      console.log(`✅ Sincronização concluída: ${result.synced} sucesso, ${result.failed} falhas`);
      
      // Considera sucesso se conseguiu processar todos os itens (mesmo com falhas)
      result.success = true;
    } catch (error) {
      console.error('❌ Erro geral na sincronização:', error);
      result.success = false;
    } finally {
      this.isSyncing = false;
    }

    return result;
  }

  private async syncCreatePost(queueItem: SyncQueue, data: any): Promise<void> {
    console.log('🔵 syncCreatePost: Iniciando...');
    console.log('📦 Dados recebidos:', data);
    
    // Valida se os dados necessários estão presentes
    if (!data.description) {
      throw new Error('Descrição não encontrada nos dados do post');
    }
    
    if (!data.photo) {
      throw new Error('Foto não encontrada nos dados do post');
    }
    
    // Recria o FormData com os dados armazenados
    const formData = new FormData();
    formData.append('description', data.description);
    
    // Adiciona a foto ao FormData
    console.log('📷 Adicionando foto ao FormData:', data.photo);
    const uriParts = data.photo.split('.');
    const fileType = uriParts[uriParts.length - 1];
    
    formData.append('photo', {
      uri: data.photo,
      name: `photo.${fileType}`,
      type: `image/${fileType}`,
    } as any);
    
    console.log('📤 Enviando para API...');
    try {
      const createdPost = await apiService.create(formData);
      console.log('✅ Post criado na API:', createdPost.id);
      
      // Atualiza o post local com o ID do servidor
      console.log('💾 Atualizando post local com server_id...');
      await database.write(async () => {
        const postsCollection = database.get<Post>('posts');
        const localPost = await postsCollection.find(queueItem.entityId as string);
        
        await localPost.update((post: any) => {
          post._setRaw('server_id', createdPost.id);
          post._setRaw('synced', true);
        });
      });
      console.log('✅ Post local atualizado com sucesso');
    } catch (apiError: any) {
      console.error('❌ Erro ao chamar API:', apiError);
      throw new Error(`Falha ao criar post na API: ${apiError.message || apiError.toString()}`);
    }
  }

  private async syncLikePost(queueItem: SyncQueue, data: any): Promise<void> {
    await apiService.like(data.serverId);
    
    // Marca o post como sincronizado
    await database.write(async () => {
      const postsCollection = database.get<Post>('posts');
      const localPost = await postsCollection.find(queueItem.entityId as string);
      
      await localPost.update((post: any) => {
        post._setRaw('synced', true);
      });
    });
  }

  private async syncDeletePost(queueItem: SyncQueue, data: any): Promise<void> {
    if (data.serverId) {
      await apiService.delete(data.serverId);
    }
    
    // Remove permanentemente do banco local
    await database.write(async () => {
      const postsCollection = database.get<Post>('posts');
      const localPost = await postsCollection.find(queueItem.entityId as string);
      await localPost.destroyPermanently();
    });
  }

  /**
   * Executa sincronização completa: do servidor e para o servidor
   */
  async fullSync(): Promise<SyncResult> {
    try {
      this.notifyProgress('Iniciando sincronização...');
      
      // Primeiro sincroniza ações pendentes para o servidor
      this.notifyProgress('Enviando alterações locais...');
      const result = await this.syncToServer();
      
      // Depois busca atualizações do servidor
      this.notifyProgress('Baixando atualizações...');
      await this.syncFromServer();
      
      if (result.synced > 0) {
        this.notifyProgress(`✅ ${result.synced} ${result.synced === 1 ? 'item sincronizado' : 'itens sincronizados'}!`);
      } else {
        this.notifyProgress('Sincronização concluída!');
      }
      
      return result;
    } catch (error) {
      console.error('❌ Erro na sincronização completa:', error);
      this.notifyProgress('❌ Erro na sincronização');
      return { success: false, synced: 0, failed: 0, errors: [] };
    }
  }

  /**
   * Adiciona uma ação à fila de sincronização
   */
  async addToQueue(
    action: 'create' | 'update' | 'delete' | 'like',
    entity: string,
    entityId: string,
    data: any
  ): Promise<void> {
    await database.write(async () => {
      const syncQueueCollection = database.get<SyncQueue>('sync_queue');
      await syncQueueCollection.create((item: any) => {
        item._setRaw('action', action);
        item._setRaw('entity', entity);
        item._setRaw('entity_id', entityId);
        item._setRaw('data', JSON.stringify(data));
        item._setRaw('retries', 0);
      });
    });
    
    console.log(`📝 Ação ${action} adicionada à fila de sincronização`);
  }

  /**
   * Retorna o número de ações pendentes na fila
   */
  async getPendingCount(): Promise<number> {
    const syncQueueCollection = database.get<SyncQueue>('sync_queue');
    const pending = await syncQueueCollection.query().fetchCount();
    return pending;
  }
}

export const syncService = new SyncService();
