import { Client } from '@elastic/elasticsearch';
import { logger } from '../utils/logger';

class ElasticsearchService {
  private client: Client;
  private isConnected = false;

  constructor() {
    this.client = new Client({
      node: process.env.ELASTICSEARCH_URL || 'http://localhost:9200',
      auth: {
        username: process.env.ELASTICSEARCH_USERNAME || 'elastic',
        password: process.env.ELASTICSEARCH_PASSWORD || 'supersplax123',
      },
      maxRetries: 5,
      requestTimeout: 60000,
      sniffOnStart: true,
    });
  }

  async connect(): Promise<void> {
    try {
      // Wait for Elasticsearch to be ready
      await new Promise(resolve => setTimeout(resolve, 30000));
      
      const health = await this.client.cluster.health();
      logger.info('🔍 Connected to Elasticsearch:', {
        cluster: health.cluster_name,
        status: health.status,
        nodes: health.number_of_nodes,
      });
      
      this.isConnected = true;
      await this.ensureIndices();
    } catch (error) {
      logger.error('❌ Failed to connect to Elasticsearch:', error);
      this.isConnected = false;
    }
  }

  async disconnect(): Promise<void> {
    if (this.client) {
      await this.client.close();
      this.isConnected = false;
      logger.info('🔍 Disconnected from Elasticsearch');
    }
  }

  private async ensureIndices(): Promise<void> {
    const indices = [
      'supersplax-mail-email',
      'supersplax-mail-user',
      'supersplax-mail-notification',
      'supersplax-mail-security',
      'supersplax-mail-performance',
    ];

    for (const index of indices) {
      try {
        const exists = await this.client.indices.exists({ index });
        if (!exists) {
          await this.client.indices.create({
            index,
            body: {
              settings: {
                number_of_shards: 1,
                number_of_replicas: 0,
              },
              mappings: {
                properties: {
                  '@timestamp': { type: 'date' },
                  timestamp: { type: 'date' },
                  userId: { type: 'keyword' },
                  type: { type: 'keyword' },
                  level: { type: 'keyword' },
                  message: { type: 'text' },
                  metadata: { type: 'object', dynamic: true },
                },
              },
            },
          });
          logger.info(`📊 Created Elasticsearch index: ${index}`);
        }
      } catch (error) {
        logger.error(`❌ Failed to create index ${index}:`, error);
      }
    }
  }

  async indexDocument(index: string, document: any): Promise<void> {
    if (!this.isConnected) {
      logger.warn('Elasticsearch not connected, skipping indexing');
      return;
    }

    try {
      await this.client.index({
        index: `supersplax-mail-${index}-${new Date().toISOString().split('T')[0]}`,
        body: {
          '@timestamp': new Date().toISOString(),
          ...document,
        },
      });
    } catch (error) {
      logger.error(`❌ Failed to index document to ${index}:`, error);
    }
  }

  async search(index: string, query: any): Promise<any> {
    if (!this.isConnected) {
      throw new Error('Elasticsearch not connected');
    }

    try {
      const response = await this.client.search({
        index: `supersplax-mail-${index}-*`,
        body: query,
      });
      return response.body;
    } catch (error) {
      logger.error(`❌ Search failed for index ${index}:`, error);
      throw error;
    }
  }

  async getStats(): Promise<any> {
    if (!this.isConnected) {
      return { status: 'disconnected' };
    }

    try {
      const [health, stats] = await Promise.all([
        this.client.cluster.health(),
        this.client.cluster.stats(),
      ]);

      return {
        status: 'connected',
        health: health.body,
        stats: stats.body,
      };
    } catch (error) {
      logger.error('❌ Failed to get Elasticsearch stats:', error);
      return { status: 'error', error: error.message };
    }
  }

  // Analytics methods
  async getEmailAnalytics(userId?: string, timeRange = '24h'): Promise<any> {
    const query = {
      size: 0,
      query: {
        bool: {
          must: [
            { range: { '@timestamp': { gte: `now-${timeRange}` } } },
            ...(userId ? [{ term: { userId } }] : []),
          ],
        },
      },
      aggs: {
        email_events: {
          terms: { field: 'type' },
        },
        emails_over_time: {
          date_histogram: {
            field: '@timestamp',
            calendar_interval: '1h',
          },
        },
        top_users: {
          terms: { field: 'userId', size: 10 },
        },
      },
    };

    return this.search('email', query);
  }

  async getUserAnalytics(timeRange = '24h'): Promise<any> {
    const query = {
      size: 0,
      query: {
        bool: {
          must: [
            { range: { '@timestamp': { gte: `now-${timeRange}` } } },
          ],
        },
      },
      aggs: {
        user_events: {
          terms: { field: 'type' },
        },
        users_over_time: {
          date_histogram: {
            field: '@timestamp',
            calendar_interval: '1h',
          },
        },
        unique_users: {
          cardinality: { field: 'userId' },
        },
      },
    };

    return this.search('user', query);
  }

  async getSecurityAlerts(timeRange = '24h'): Promise<any> {
    const query = {
      size: 100,
      query: {
        bool: {
          must: [
            { range: { '@timestamp': { gte: `now-${timeRange}` } } },
            { term: { level: 'error' } },
          ],
        },
      },
      sort: [{ '@timestamp': { order: 'desc' } }],
    };

    return this.search('security', query);
  }
}

export const elasticsearchService = new ElasticsearchService();
export default ElasticsearchService;
