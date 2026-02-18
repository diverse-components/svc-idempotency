/**
 * DynamoDB Backend for Idempotency
 * 
 * Manages idempotency records in DynamoDB with TTL support.
 */

import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';

/**
 * DynamoDB Backend class
 */
export class DynamoDBBackend {
  constructor(tableName, region = 'us-east-1') {
    this.tableName = tableName;
    
    const client = new DynamoDBClient({ region });
    this.docClient = DynamoDBDocumentClient.from(client, {
      marshallOptions: {
        removeUndefinedValues: true,
        convertEmptyValues: false
      }
    });
  }

  /**
   * Check if idempotency key exists
   * @param {string} idempotencyKey - The idempotency key
   * @returns {Promise<Object|null>} Existing record or null
   */
  async checkIdempotency(idempotencyKey) {
    try {
      const command = new GetCommand({
        TableName: this.tableName,
        Key: {
          idempotencyKey
        }
      });

      const response = await this.docClient.send(command);
      
      if (!response.Item) {
        return null;
      }

      // Check if record has expired (TTL)
      const now = Math.floor(Date.now() / 1000);
      if (response.Item.ttl && response.Item.ttl < now) {
        console.log(`Idempotency key ${idempotencyKey} has expired`);
        return null;
      }

      return response.Item;
    } catch (error) {
      console.error('Error checking idempotency:', error);
      throw new Error(`Failed to check idempotency: ${error.message}`);
    }
  }

  /**
   * Store idempotency result
   * @param {string} idempotencyKey - The idempotency key
   * @param {Object} requestData - Original request data
   * @param {Object} responseData - Response data to cache
   * @param {number} ttlSeconds - TTL in seconds (default: 24 hours)
   * @returns {Promise<Object>} Stored record
   */
  async storeResult(idempotencyKey, requestData, responseData, ttlSeconds = 86400) {
    try {
      const now = Math.floor(Date.now() / 1000);
      const ttl = now + ttlSeconds;

      const item = {
        idempotencyKey,
        requestData,
        responseData,
        status: 'COMPLETED',
        createdAt: new Date().toISOString(),
        ttl
      };

      const command = new PutCommand({
        TableName: this.tableName,
        Item: item,
        ConditionExpression: 'attribute_not_exists(idempotencyKey) OR #status = :inProgress',
        ExpressionAttributeNames: {
          '#status': 'status'
        },
        ExpressionAttributeValues: {
          ':inProgress': 'IN_PROGRESS'
        }
      });

      await this.docClient.send(command);
      return item;
    } catch (error) {
      if (error.name === 'ConditionalCheckFailedException') {
        // Record already exists and is completed - this is a race condition
        console.log(`Idempotency key ${idempotencyKey} already completed by another request`);
        throw new Error('Idempotency key already processed');
      }
      console.error('Error storing result:', error);
      throw new Error(`Failed to store result: ${error.message}`);
    }
  }

  /**
   * Mark idempotency key as in-progress (for concurrent request handling)
   * @param {string} idempotencyKey - The idempotency key
   * @param {Object} requestData - Original request data
   * @param {number} ttlSeconds - TTL in seconds (default: 1 hour for in-progress)
   * @returns {Promise<boolean>} True if successfully marked, false if already exists
   */
  async markInProgress(idempotencyKey, requestData, ttlSeconds = 3600) {
    try {
      const now = Math.floor(Date.now() / 1000);
      const ttl = now + ttlSeconds;

      const item = {
        idempotencyKey,
        requestData,
        status: 'IN_PROGRESS',
        createdAt: new Date().toISOString(),
        ttl
      };

      const command = new PutCommand({
        TableName: this.tableName,
        Item: item,
        ConditionExpression: 'attribute_not_exists(idempotencyKey)'
      });

      await this.docClient.send(command);
      return true;
    } catch (error) {
      if (error.name === 'ConditionalCheckFailedException') {
        // Record already exists - another request is processing or completed
        return false;
      }
      console.error('Error marking in progress:', error);
      throw new Error(`Failed to mark in progress: ${error.message}`);
    }
  }

  /**
   * Update in-progress record to completed
   * @param {string} idempotencyKey - The idempotency key
   * @param {Object} responseData - Response data to cache
   * @param {number} ttlSeconds - TTL in seconds (default: 24 hours)
   * @returns {Promise<Object>} Updated record
   */
  async updateToCompleted(idempotencyKey, responseData, ttlSeconds = 86400) {
    try {
      const now = Math.floor(Date.now() / 1000);
      const ttl = now + ttlSeconds;

      const command = new UpdateCommand({
        TableName: this.tableName,
        Key: {
          idempotencyKey
        },
        UpdateExpression: 'SET #status = :completed, responseData = :responseData, ttl = :ttl, updatedAt = :updatedAt',
        ConditionExpression: '#status = :inProgress',
        ExpressionAttributeNames: {
          '#status': 'status'
        },
        ExpressionAttributeValues: {
          ':completed': 'COMPLETED',
          ':inProgress': 'IN_PROGRESS',
          ':responseData': responseData,
          ':ttl': ttl,
          ':updatedAt': new Date().toISOString()
        },
        ReturnValues: 'ALL_NEW'
      });

      const response = await this.docClient.send(command);
      return response.Attributes;
    } catch (error) {
      if (error.name === 'ConditionalCheckFailedException') {
        console.log(`Idempotency key ${idempotencyKey} is not in IN_PROGRESS state`);
        throw new Error('Record is not in IN_PROGRESS state');
      }
      console.error('Error updating to completed:', error);
      throw new Error(`Failed to update to completed: ${error.message}`);
    }
  }

  /**
   * Get result by idempotency key
   * @param {string} idempotencyKey - The idempotency key
   * @returns {Promise<Object|null>} Cached result or null
   */
  async getResult(idempotencyKey) {
    try {
      const record = await this.checkIdempotency(idempotencyKey);
      
      if (!record) {
        return null;
      }

      if (record.status !== 'COMPLETED') {
        return {
          status: record.status,
          message: 'Request is still being processed'
        };
      }

      return {
        status: 'COMPLETED',
        responseData: record.responseData,
        createdAt: record.createdAt
      };
    } catch (error) {
      console.error('Error getting result:', error);
      throw new Error(`Failed to get result: ${error.message}`);
    }
  }

  /**
   * Query records by status (for monitoring/debugging)
   * @param {string} status - Status to filter by
   * @param {number} limit - Maximum number of records to return
   * @returns {Promise<Array>} Array of records
   */
  async queryByStatus(status, limit = 10) {
    try {
      // Note: This requires a GSI on status field
      const command = new QueryCommand({
        TableName: this.tableName,
        IndexName: 'StatusIndex',
        KeyConditionExpression: '#status = :status',
        ExpressionAttributeNames: {
          '#status': 'status'
        },
        ExpressionAttributeValues: {
          ':status': status
        },
        Limit: limit
      });

      const response = await this.docClient.send(command);
      return response.Items || [];
    } catch (error) {
      console.error('Error querying by status:', error);
      // Don't throw - this is optional functionality
      return [];
    }
  }
}
