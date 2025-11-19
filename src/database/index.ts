import { Database } from '@nozbe/watermelondb';
import SQLiteAdapter from '@nozbe/watermelondb/adapters/sqlite';
import Post from './models/Post';
import SyncQueue from './models/SyncQueue';
import { schema } from './schema';

const adapter = new SQLiteAdapter({
  schema,
  jsi: true,
  onSetUpError: (error) => {
    console.error('❌ Database setup error:', error);
  },
});

export const database = new Database({
  adapter,
  modelClasses: [Post, SyncQueue],
});

/**
 * Limpa completamente o banco de dados offline
 */
export async function clearDatabase() {
  try {
    console.log('🗑️ Iniciando limpeza do banco de dados...');
    
    await database.write(async () => {
      // Remove todos os posts
      const postsCollection = database.get<Post>('posts');
      const allPosts = await postsCollection.query().fetch();
      console.log(`📋 Removendo ${allPosts.length} posts...`);
      for (const post of allPosts) {
        await post.destroyPermanently();
      }
      
      // Remove toda a fila de sincronização
      const syncQueueCollection = database.get<SyncQueue>('sync_queue');
      const allSyncItems = await syncQueueCollection.query().fetch();
      console.log(`📋 Removendo ${allSyncItems.length} itens da fila de sincronização...`);
      for (const item of allSyncItems) {
        await item.destroyPermanently();
      }
    });
    
    console.log('✅ Banco de dados limpo com sucesso!');
    return true;
  } catch (error) {
    console.error('❌ Erro ao limpar banco de dados:', error);
    throw error;
  }
}
