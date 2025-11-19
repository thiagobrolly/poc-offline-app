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
  private syncPromise: Promise<SyncResult> | null = null;
  private progressCallback: ProgressCallback | null = null;
  private readonly MAX_RETRIES = 3;
  private readonly MAX_CONCURRENT_REQUESTS = 5;
  private readonly REQUEST_TIMEOUT = 30000; // 30 segundos
  private dbWriteQueue: Array<() => Promise<void>> = [];
  private isProcessingWrites = false;

  setProgressCallback(callback: ProgressCallback | null) {
    this.progressCallback = callback;
  }

  private notifyProgress(message: string) {
    if (this.progressCallback) {
      this.progressCallback(message);
    }
  }

  /**
   * Adiciona timeout a uma promise
   */
  private async withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    return Promise.race([
      promise,
      new Promise<T>((_, reject) =>
        setTimeout(() => reject(new Error('Timeout na requisição')), timeoutMs)
      ),
    ]);
  }

  /**
   * Aguarda com backoff exponencial antes de retry
   */
  private async waitWithBackoff(retryCount: number): Promise<void> {
    const baseDelay = 1000; // 1 segundo
    const delay = Math.min(baseDelay * Math.pow(2, retryCount), 10000); // Max 10 segundos
    console.log(`⏳ Aguardando ${delay}ms antes de retry...`);
    await new Promise(resolve => setTimeout(resolve, delay));
  }

  /**
   * Verifica se é um erro transitório que pode ser retentado
   */
  private isTransientError(error: any): boolean {
    const message = error.message || error.toString() || '';
    const code = error.code || '';
    const status = error.response?.status || 0;
    
    // Erros de rede
    if (
      message.includes('Network request failed') ||
      message.includes('Network Error') ||
      message.includes('timeout') ||
      code === 'ECONNABORTED' ||
      code === 'ECONNREFUSED' ||
      code === 'ETIMEDOUT' ||
      code === 'ENOTFOUND' ||
      code === 'ERR_NETWORK'
    ) {
      return true;
    }
    
    // Status HTTP que podem ser temporários
    if (status === 408 || status === 429 || status === 502 || status === 503 || status === 504) {
      return true;
    }
    
    // Se não há resposta do servidor, provavelmente é problema de rede
    if (error.request && !error.response) {
      return true;
    }
    
    return false;
  }

  /**
   * Enfileira escritas no banco para evitar conflitos de transação
   */
  private async queueDatabaseWrite<T>(writeOperation: () => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      this.dbWriteQueue.push(async () => {
        try {
          const result = await writeOperation();
          resolve(result);
        } catch (error) {
          reject(error);
        }
      });
      
      // Inicia o processamento se não estiver rodando
      if (!this.isProcessingWrites) {
        this.processDatabaseWriteQueue();
      }
    });
  }

  /**
   * Processa a fila de escritas no banco sequencialmente
   */
  private async processDatabaseWriteQueue(): Promise<void> {
    if (this.isProcessingWrites || this.dbWriteQueue.length === 0) {
      return;
    }

    this.isProcessingWrites = true;

    while (this.dbWriteQueue.length > 0) {
      const writeOperation = this.dbWriteQueue.shift();
      if (writeOperation) {
        try {
          await writeOperation();
        } catch (error) {
          console.error('❌ Erro ao processar escrita no banco:', error);
        }
      }
    }

    this.isProcessingWrites = false;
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
      
      // Cria um Set com os server_ids que existem no servidor
      const serverPostIds = new Set<string | number>(serverPosts.map(post => post.id));
      
      await database.write(async () => {
        const postsCollection = database.get<Post>('posts');
        const syncQueueCollection = database.get<SyncQueue>('sync_queue');
        
        // 1. Atualiza ou cria posts que existem no servidor
        for (const serverPost of serverPosts) {
          try {
            // Busca post existente pelo server_id
            const existingPosts = await postsCollection
              .query(Q.where('server_id', serverPost.id))
              .fetch();
            
            if (existingPosts.length > 0) {
              // Atualiza post existente
              const localPost = existingPosts[0];
              
              // Verifica se há curtidas pendentes na fila para este post
              const pendingLikes = await syncQueueCollection
                .query(
                  Q.where('action', 'like'),
                  Q.where('entity_id', localPost.id)
                )
                .fetch();
              
              await localPost.update((post: any) => {
                post._setRaw('description', serverPost.description);
                post._setRaw('photo', serverPost.photo);
                
                // Se há curtidas pendentes, mantém o contador local
                // Caso contrário, atualiza com o valor do servidor
                if (pendingLikes.length > 0) {
                  console.log(`⚠️ Post ${serverPost.id} tem ${pendingLikes.length} curtidas pendentes. Mantendo contador local.`);
                  // Não atualiza likes, mantém o valor local
                } else {
                  post._setRaw('likes', serverPost.likes);
                  post._setRaw('synced', true);
                }
                
                post._setRaw('user_id', serverPost.userId);
                post._setRaw('user_name', serverPost.user?.name || 'Usuário');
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
        
        // 2. Remove posts locais que não existem mais no servidor
        console.log('🧹 Limpando posts que não existem mais no servidor...');
        const allLocalPosts = await postsCollection.query().fetch();
        
        for (const localPost of allLocalPosts) {
          // Se o post tem server_id e não existe mais no servidor
          const serverId = localPost.serverId;
          if (serverId && typeof serverId !== 'boolean' && !serverPostIds.has(serverId)) {
            // Verifica se há ações pendentes para este post
            const pendingActions = await syncQueueCollection
              .query(Q.where('entity_id', localPost.id))
              .fetch();
            
            if (pendingActions.length > 0) {
              console.log(`⚠️ Post ${serverId} foi deletado no servidor mas tem ${pendingActions.length} ações pendentes. Mantendo temporariamente.`);
              // Não remove agora, deixa as ações pendentes serem processadas
            } else {
              console.log(`🗑️ Removendo post ${serverId} que não existe mais no servidor`);
              await localPost.destroyPermanently();
            }
          }
          // Posts sem server_id (criados offline) são mantidos até serem sincronizados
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
    // Se já existe uma sincronização em andamento, retorna a mesma Promise
    if (this.syncPromise) {
      console.log('⏳ Sincronização já em andamento, aguardando...');
      return this.syncPromise;
    }

    // Cria nova Promise de sincronização
    this.syncPromise = this.executeSyncToServer();
    
    try {
      const result = await this.syncPromise;
      return result;
    } finally {
      this.syncPromise = null;
    }
  }

  /**
   * Executa a sincronização para o servidor (método interno)
   */
  private async executeSyncToServer(): Promise<SyncResult> {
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

      // Separa e ordena ações: creates primeiro, depois likes, depois deletes
      const creates = pendingActions.filter(a => a.action === 'create');
      const likes = pendingActions.filter(a => a.action === 'like');
      const deletes = pendingActions.filter(a => a.action === 'delete');
      
      // IMPORTANTE: Processa creates PRIMEIRO e aguarda finalização
      // Isso garante que server_id seja atualizado antes de processar likes
      if (creates.length > 0) {
        console.log(`📦 Processando ${creates.length} creates primeiro...`);
        await this.processSyncQueue(creates, result);
        console.log(`✅ Todos os creates processados. Aguardando atualização de server_ids...`);
        
        // Pequeno delay para garantir que updateQueueItemsWithServerId finalizou
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      
      // Consolida múltiplos likes no mesmo post
      const consolidatedLikes = await this.consolidateLikes(likes);
      console.log(`📊 Likes consolidados: ${likes.length} → ${consolidatedLikes.length}`);
      
      // Processa likes e deletes
      if (consolidatedLikes.length > 0 || deletes.length > 0) {
        const remainingActions = [...consolidatedLikes, ...deletes];
        console.log(`📦 Processando ${remainingActions.length} ações restantes (likes e deletes)...`);
        await this.processSyncQueue(remainingActions, result);
      }

      console.log(`✅ Sincronização concluída: ${result.synced} sucesso, ${result.failed} falhas`);
      
      // Considera sucesso se conseguiu processar todos os itens (mesmo com falhas)
      result.success = true;
    } catch (error) {
      console.error('❌ Erro geral na sincronização:', error);
      result.success = false;
    }

    return result;
  }

  /**
   * Consolida múltiplos likes no mesmo post
   * Mantém apenas um like por post e remove os duplicados da fila
   */
  private async consolidateLikes(likes: SyncQueue[]): Promise<SyncQueue[]> {
    if (likes.length === 0) {
      return [];
    }

    // Agrupa likes por entity_id (id local do post)
    const likesByPost = new Map<string, SyncQueue[]>();
    
    for (const like of likes) {
      const entityId = like.entityId as string;
      if (!likesByPost.has(entityId)) {
        likesByPost.set(entityId, []);
      }
      likesByPost.get(entityId)!.push(like);
    }

    const consolidatedLikes: SyncQueue[] = [];
    const itemsToRemove: SyncQueue[] = [];

    // Para cada post, mantém apenas o último like e marca os outros para remoção
    for (const [entityId, postLikes] of likesByPost.entries()) {
      if (postLikes.length === 1) {
        // Apenas 1 like, mantém como está
        consolidatedLikes.push(postLikes[0]);
      } else {
        // Múltiplos likes no mesmo post
        console.log(`⚠️ Post ${entityId} tem ${postLikes.length} likes pendentes. Consolidando...`);
        
        // Calcula total de likes para este post
        const totalLikes = postLikes.length;
        
        // Ordena por created_at para pegar o mais recente
        const sortedLikes = postLikes.sort((a, b) => {
          const aTime = (a as any).createdAt || 0;
          const bTime = (b as any).createdAt || 0;
          return bTime - aTime; // Mais recente primeiro
        });
        
        // Mantém o mais recente e atualiza com o total de likes
        const mainLike = sortedLikes[0];
        const otherLikes = sortedLikes.slice(1);
        
        // Atualiza o like principal com informação de quantos likes consolidar
        try {
          const data = JSON.parse(mainLike.data as string);
          data.likesCount = totalLikes;
          
          await this.queueDatabaseWrite(async () => {
            await database.write(async () => {
              await mainLike.update((item: any) => {
                item._setRaw('data', JSON.stringify(data));
              });
            });
          });
          
          consolidatedLikes.push(mainLike);
          itemsToRemove.push(...otherLikes);
          
          console.log(`✅ Consolidado ${totalLikes} likes em 1 operação para post ${entityId}`);
        } catch (error) {
          console.error(`❌ Erro ao consolidar likes do post ${entityId}:`, error);
          // Em caso de erro, mantém todos separados
          consolidatedLikes.push(...postLikes);
        }
      }
    }

    // Remove os likes duplicados da fila
    if (itemsToRemove.length > 0) {
      console.log(`🗑️ Removendo ${itemsToRemove.length} likes duplicados da fila...`);
      
      await this.queueDatabaseWrite(async () => {
        await database.write(async () => {
          for (const item of itemsToRemove) {
            await item.destroyPermanently();
          }
        });
      });
    }

    return consolidatedLikes;
  }

  /**
   * Processa a fila de sincronização com controle de concorrência e retry
   */
  private async processSyncQueue(
    pendingActions: SyncQueue[],
    result: SyncResult
  ): Promise<void> {
    const totalItems = pendingActions.length;
    let processedItems = 0;
    
    console.log(`📊 Iniciando processamento de ${totalItems} itens...`);
    
    // Processa itens em paralelo com limite de concorrência
    for (let i = 0; i < pendingActions.length; i += this.MAX_CONCURRENT_REQUESTS) {
      const batch = pendingActions.slice(i, i + this.MAX_CONCURRENT_REQUESTS);
      
      console.log(`📦 Processando lote ${Math.floor(i / this.MAX_CONCURRENT_REQUESTS) + 1}: ${batch.length} itens`);
      
      const batchPromises = batch.map(async (queueItem) => {
        try {
          console.log(`🔵 Iniciando processamento: ${queueItem.action} (entity: ${queueItem.entityId})`);
          
          await this.processSyncItem(queueItem);
          
          // Remove da fila após sucesso
          await this.queueDatabaseWrite(async () => {
            await database.write(async () => {
              await queueItem.destroyPermanently();
            });
          });
          
          result.synced++;
          processedItems++;
          this.notifyProgress(`Sincronizado ${processedItems}/${totalItems}...`);
          console.log(`✅ [${processedItems}/${totalItems}] Ação ${queueItem.action} sincronizada`);
        } catch (error: any) {
          processedItems++;
          this.notifyProgress(`Processando ${processedItems}/${totalItems}...`);
          console.error(`❌ [${processedItems}/${totalItems}] Falha ao processar ${queueItem.action}:`, error?.message || error);
          await this.handleSyncItemError(queueItem, error, result);
        }
      });
      
      // Aguarda todos os itens do lote serem processados
      await Promise.all(batchPromises);
      
      console.log(`✅ Lote concluído. Total processado: ${processedItems}/${totalItems}`);
    }
    
    console.log(`🏁 Processamento finalizado: ${result.synced} sucesso, ${result.failed} falhas`);
  }

  /**
   * Processa um item individual da fila de sincronização com retry
   */
  private async processSyncItem(queueItem: SyncQueue): Promise<void> {
    const data = JSON.parse(queueItem.data as string);
    const currentRetries = (queueItem as any).retries || 0;
    
    // Se já excedeu o número máximo de tentativas, lança erro permanente
    if (currentRetries >= this.MAX_RETRIES) {
      throw new Error(`Máximo de tentativas (${this.MAX_RETRIES}) excedido`);
    }
    
    let lastError: Error | null = null;
    
    // Tenta executar com retry para erros transitórios
    for (let attempt = 0; attempt <= 1; attempt++) {
      try {
        if (attempt > 0) {
          await this.waitWithBackoff(currentRetries + attempt);
        }
        
        // Executa a ação com timeout
        await this.withTimeout(
          this.executeSyncAction(queueItem.action as string, queueItem, data),
          this.REQUEST_TIMEOUT
        );
        
        return; // Sucesso!
      } catch (error: any) {
        lastError = error;
        
        // Se não é erro transitório, não faz retry
        if (!this.isTransientError(error)) {
          throw error;
        }
        
        console.log(`⚠️ Erro transitório, tentando novamente... (tentativa ${attempt + 1})`);
      }
    }
    
    // Se chegou aqui, todas as tentativas falharam
    throw lastError || new Error('Falha ao sincronizar item');
  }

  /**
   * Executa a ação de sincronização apropriada
   */
  private async executeSyncAction(
    action: string,
    queueItem: SyncQueue,
    data: any
  ): Promise<void> {
    switch (action) {
      case 'create':
        await this.syncCreatePost(queueItem, data);
        break;
      case 'like':
        await this.syncLikePost(queueItem, data);
        break;
      case 'delete':
        await this.syncDeletePost(queueItem, data);
        break;
      default:
        throw new Error(`Ação desconhecida: ${action}`);
    }
  }

  /**
   * Trata erros ao processar um item da fila
   */
  private async handleSyncItemError(
    queueItem: SyncQueue,
    error: any,
    result: SyncResult
  ): Promise<void> {
    result.failed++;
    const errorMessage = error.message || error.toString() || 'Erro desconhecido';
    
    // Log detalhado do erro
    console.error(`❌ Erro ao sincronizar ação ${queueItem.action}:`, {
      action: queueItem.action,
      entityId: queueItem.entityId,
      error: errorMessage,
      errorCode: error.code,
      httpStatus: error.response?.status,
      isTransient: this.isTransientError(error),
      currentRetries: (queueItem as any).retries || 0,
    });
    
    result.errors.push({
      action: queueItem.action as string,
      error: errorMessage,
    });

    const currentRetries = (queueItem as any).retries || 0;
    
    // Se excedeu o máximo de tentativas, marca como erro permanente
    if (currentRetries >= this.MAX_RETRIES) {
      console.error(`❌ Item excedeu o máximo de tentativas. Removendo da fila.`);
      try {
        await this.queueDatabaseWrite(async () => {
          await database.write(async () => {
            await queueItem.destroyPermanently();
          });
        });
      } catch (removeError) {
        console.error('❌ Erro ao remover item com falha permanente:', removeError);
      }
      return;
    }

    // Incrementa contador de tentativas
    try {
      await this.queueDatabaseWrite(async () => {
        await database.write(async () => {
          await queueItem.update((item) => {
            // @ts-ignore
            item.retries = currentRetries + 1;
          });
        });
      });
    } catch (updateError) {
      console.error('❌ Erro ao atualizar contador de tentativas:', updateError);
    }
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
    
    // Valida a URI da foto
    if (!data.photo || typeof data.photo !== 'string' || data.photo.trim() === '') {
      throw new Error('URI da foto inválida ou vazia');
    }
    
    const uriParts = data.photo.split('.');
    const fileType = uriParts[uriParts.length - 1] || 'jpg';
    
    // Valida o tipo de arquivo
    const validTypes = ['jpg', 'jpeg', 'png', 'gif', 'webp'];
    if (!validTypes.includes(fileType.toLowerCase())) {
      console.warn(`⚠️ Tipo de arquivo desconhecido: ${fileType}, usando jpg como padrão`);
    }
    
    try {
      formData.append('photo', {
        uri: data.photo,
        name: `photo_${Date.now()}.${fileType}`,
        type: `image/${fileType}`,
      } as any);
    } catch (formError) {
      console.error('❌ Erro ao adicionar foto ao FormData:', formError);
      throw new Error(`Erro ao preparar foto para upload: ${formError}`);
    }
    
    console.log('📤 Enviando para API...');
    try {
      const createdPost = await apiService.create(formData);
      console.log('✅ Post criado na API:', createdPost.id);
      
      // Atualiza o post local com o ID do servidor
      console.log('💾 Atualizando post local com server_id...');
      await this.queueDatabaseWrite(async () => {
        await database.write(async () => {
          const postsCollection = database.get<Post>('posts');
          const localPost = await postsCollection.find(queueItem.entityId as string);
          
          await localPost.update((post: any) => {
            post._setRaw('server_id', createdPost.id);
            post._setRaw('synced', true);
          });
        });
      });
      console.log('✅ Post local atualizado com sucesso');
      
      // Atualiza outras ações na fila que referenciam este post
      await this.updateQueueItemsWithServerId(queueItem.entityId as string, createdPost.id);
    } catch (apiError: any) {
      console.error('❌ Erro ao chamar API:', apiError);
      throw new Error(`Falha ao criar post na API: ${apiError.message || apiError.toString()}`);
    }
  }

  /**
   * Atualiza itens da fila que referenciam um post local com o server_id
   */
  private async updateQueueItemsWithServerId(
    localPostId: string,
    serverId: string | number
  ): Promise<void> {
    try {
      const syncQueueCollection = database.get<SyncQueue>('sync_queue');
      const relatedItems = await syncQueueCollection
        .query(Q.where('entity_id', localPostId))
        .fetch();
      
      if (relatedItems.length > 0) {
        console.log(`🔄 Atualizando ${relatedItems.length} itens da fila com server_id ${serverId}`);
        
        await this.queueDatabaseWrite(async () => {
          await database.write(async () => {
            for (const item of relatedItems) {
              await item.update((queueItem: any) => {
                const data = JSON.parse(queueItem.data);
                data.serverId = serverId;
                queueItem._setRaw('data', JSON.stringify(data));
              });
            }
          });
        });
        
        console.log('✅ Itens da fila atualizados com server_id');
      }
    } catch (error) {
      console.error('⚠️ Erro ao atualizar itens da fila:', error);
      // Não lança erro para não interromper a sincronização
    }
  }

  private async syncLikePost(queueItem: SyncQueue, data: any): Promise<void> {
    // Se não tem serverId nos dados, tenta buscar do post local
    let serverId = data.serverId;
    
    if (!serverId) {
      console.log('⚠️ serverId não encontrado nos dados, buscando do post local...');
      
      try {
        const postsCollection = database.get<Post>('posts');
        const localPost = await postsCollection.find(queueItem.entityId as string);
        
        if (localPost.serverId) {
          serverId = localPost.serverId;
          console.log(`✅ server_id encontrado no post local: ${serverId}`);
          
          // Atualiza os dados da fila com o serverId encontrado
          await this.queueDatabaseWrite(async () => {
            await database.write(async () => {
              await queueItem.update((item: any) => {
                const updatedData = { ...data, serverId };
                item._setRaw('data', JSON.stringify(updatedData));
              });
            });
          });
        } else {
          console.error('❌ Post local também não tem server_id');
          throw new Error('Post ainda não foi sincronizado. Aguardando criação no servidor.');
        }
      } catch (error) {
        console.error('❌ Erro ao buscar post local:', error);
        throw new Error('Post ainda não foi sincronizado. Aguardando criação no servidor.');
      }
    }
    
    // Verifica se tem múltiplos likes consolidados
    const likesCount = data.likesCount || 1;
    
    if (likesCount > 1) {
      console.log(`❤️ Sincronizando ${likesCount} likes consolidados para o post ${serverId}`);
      
      // Envia cada like individualmente para a API
      // A API incrementa o contador de likes a cada chamada
      let successCount = 0;
      for (let i = 0; i < likesCount; i++) {
        try {
          await apiService.like(serverId);
          successCount++;
          
          // Pequeno delay entre likes para evitar rate limiting (50ms)
          if (i < likesCount - 1) {
            await new Promise(resolve => setTimeout(resolve, 50));
          }
        } catch (error) {
          console.error(`❌ Erro ao enviar like ${i + 1}/${likesCount}:`, error);
          // Se falhar, lança erro para que o item seja retentado
          throw new Error(`Falha ao sincronizar like ${i + 1}/${likesCount}: ${error}`);
        }
      }
      
      console.log(`✅ ${successCount}/${likesCount} likes sincronizados com sucesso`);
    } else {
      // Like simples
      await apiService.like(serverId);
    }
    
    // Marca o post como sincronizado
    await this.queueDatabaseWrite(async () => {
      await database.write(async () => {
        const postsCollection = database.get<Post>('posts');
        const localPost = await postsCollection.find(queueItem.entityId as string);
        
        await localPost.update((post: any) => {
          post._setRaw('synced', true);
        });
      });
    });
  }

  private async syncDeletePost(queueItem: SyncQueue, data: any): Promise<void> {
    // Se tem serverId, deleta do servidor
    if (data.serverId) {
      await apiService.delete(data.serverId);
    } else {
      console.log('⚠️ Post não tem server_id, apenas removendo localmente...');
    }
    
    // Remove permanentemente do banco local
    await this.queueDatabaseWrite(async () => {
      await database.write(async () => {
        const postsCollection = database.get<Post>('posts');
        try {
          const localPost = await postsCollection.find(queueItem.entityId as string);
          await localPost.destroyPermanently();
        } catch (error) {
          // Post já pode ter sido removido, não é erro crítico
          console.log('Post já foi removido localmente');
        }
      });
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
      
      // Limpa itens órfãos da fila (posts que não existem mais)
      this.notifyProgress('Limpando fila...');
      const orphanedCount = await this.clearOrphanedItems();
      if (orphanedCount > 0) {
        console.log(`🧹 ${orphanedCount} itens órfãos removidos da fila`);
      }
      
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

  /**
   * Limpa itens da fila que excederam o número máximo de tentativas
   */
  async clearFailedItems(): Promise<number> {
    const syncQueueCollection = database.get<SyncQueue>('sync_queue');
    const allItems = await syncQueueCollection.query().fetch();
    
    const failedItems = allItems.filter(
      (item: any) => (item.retries || 0) >= this.MAX_RETRIES
    );
    
    if (failedItems.length > 0) {
      console.log(`🗑️ Removendo ${failedItems.length} itens com falha permanente...`);
      
      await database.write(async () => {
        for (const item of failedItems) {
          await item.destroyPermanently();
        }
      });
      
      console.log('✅ Itens com falha removidos da fila');
    }
    
    return failedItems.length;
  }

  /**
   * Limpa itens da fila que referenciam posts que não existem mais localmente
   */
  async clearOrphanedItems(): Promise<number> {
    const syncQueueCollection = database.get<SyncQueue>('sync_queue');
    const postsCollection = database.get<Post>('posts');
    
    const allItems = await syncQueueCollection.query().fetch();
    const orphanedItems: SyncQueue[] = [];
    
    for (const item of allItems) {
      try {
        // Tenta buscar o post referenciado
        await postsCollection.find(item.entityId as string);
      } catch (error) {
        // Post não existe mais, item é órfão
        orphanedItems.push(item);
      }
    }
    
    if (orphanedItems.length > 0) {
      console.log(`🗑️ Removendo ${orphanedItems.length} itens órfãos da fila...`);
      
      await database.write(async () => {
        for (const item of orphanedItems) {
          await item.destroyPermanently();
        }
      });
      
      console.log('✅ Itens órfãos removidos da fila');
    }
    
    return orphanedItems.length;
  }

  /**
   * Retorna estatísticas detalhadas da fila de sincronização
   */
  async getQueueStats(): Promise<{
    total: number;
    byAction: Record<string, number>;
    withRetries: number;
    avgRetries: number;
  }> {
    const syncQueueCollection = database.get<SyncQueue>('sync_queue');
    const allItems = await syncQueueCollection.query().fetch();
    
    const stats = {
      total: allItems.length,
      byAction: {} as Record<string, number>,
      withRetries: 0,
      avgRetries: 0,
    };
    
    let totalRetries = 0;
    
    for (const item of allItems) {
      const action = item.action as string;
      stats.byAction[action] = (stats.byAction[action] || 0) + 1;
      
      const retries = (item as any).retries || 0;
      if (retries > 0) {
        stats.withRetries++;
        totalRetries += retries;
      }
    }
    
    stats.avgRetries = allItems.length > 0 ? totalRetries / allItems.length : 0;
    
    return stats;
  }

  /**
   * Diagnóstico detalhado da fila de sincronização
   */
  async diagnoseQueue(): Promise<void> {
    console.log('🔍 ========== DIAGNÓSTICO DA FILA DE SINCRONIZAÇÃO ==========');
    
    const syncQueueCollection = database.get<SyncQueue>('sync_queue');
    const allItems = await syncQueueCollection.query().fetch();
    
    console.log(`📊 Total de itens: ${allItems.length}`);
    
    if (allItems.length === 0) {
      console.log('✅ Fila vazia - tudo sincronizado!');
      return;
    }
    
    // Agrupa por ação
    const byAction: Record<string, number> = {};
    const byRetries: Record<number, number> = {};
    let hasErrors = false;
    
    for (const item of allItems) {
      const action = item.action as string;
      byAction[action] = (byAction[action] || 0) + 1;
      
      const retries = (item as any).retries || 0;
      byRetries[retries] = (byRetries[retries] || 0) + 1;
      
      if (retries >= this.MAX_RETRIES - 1) {
        hasErrors = true;
        console.log(`⚠️ Item próximo ao limite de tentativas:`, {
          action: item.action,
          entityId: item.entityId,
          retries,
          data: item.data,
        });
      }
    }
    
    console.log('📈 Distribuição por ação:');
    Object.entries(byAction).forEach(([action, count]) => {
      console.log(`   ${action}: ${count}`);
    });
    
    console.log('🔄 Distribuição por tentativas:');
    Object.entries(byRetries).forEach(([retries, count]) => {
      const icon = retries === '0' ? '🟢' : retries === '1' ? '🟡' : '🔴';
      console.log(`   ${icon} ${retries} tentativas: ${count} itens`);
    });
    
    if (hasErrors) {
      console.log('⚠️ ATENÇÃO: Há itens com muitas falhas na fila!');
      console.log('💡 Sugestão: Verifique os logs de erro acima ou use clearFailedItems()');
    }
    
    console.log('🔍 =========================================================');
  }
}

export const syncService = new SyncService();
