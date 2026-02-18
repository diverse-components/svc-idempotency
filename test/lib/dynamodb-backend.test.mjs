/**
 * Tests for DynamoDB backend
 */

import { jest } from '@jest/globals';
import { DynamoDBBackend } from '../../src/lib/dynamodb-backend.mjs';

// Mock AWS SDK
const mockSend = jest.fn();
const mockDocClient = {
  send: mockSend
};

jest.mock('@aws-sdk/client-dynamodb', () => ({
  DynamoDBClient: jest.fn()
}));

jest.mock('@aws-sdk/lib-dynamodb', () => ({
  DynamoDBDocumentClient: {
    from: jest.fn(() => mockDocClient)
  },
  GetCommand: jest.fn((params) => ({ name: 'GetCommand', params })),
  PutCommand: jest.fn((params) => ({ name: 'PutCommand', params })),
  UpdateCommand: jest.fn((params) => ({ name: 'UpdateCommand', params })),
  QueryCommand: jest.fn((params) => ({ name: 'QueryCommand', params }))
}));

describe('DynamoDBBackend', () => {
  let backend;

  beforeEach(() => {
    jest.clearAllMocks();
    backend = new DynamoDBBackend('test-table', 'us-east-1');
  });

  describe('checkIdempotency', () => {
    it('should return null if key does not exist', async () => {
      mockSend.mockResolvedValue({ Item: null });

      const result = await backend.checkIdempotency('test-key');

      expect(result).toBeNull();
    });

    it('should return record if key exists', async () => {
      const mockItem = {
        idempotencyKey: 'test-key',
        status: 'COMPLETED',
        ttl: Math.floor(Date.now() / 1000) + 3600
      };
      mockSend.mockResolvedValue({ Item: mockItem });

      const result = await backend.checkIdempotency('test-key');

      expect(result).toEqual(mockItem);
    });

    it('should return null if record has expired', async () => {
      const mockItem = {
        idempotencyKey: 'test-key',
        status: 'COMPLETED',
        ttl: Math.floor(Date.now() / 1000) - 3600 // Expired 1 hour ago
      };
      mockSend.mockResolvedValue({ Item: mockItem });

      const result = await backend.checkIdempotency('test-key');

      expect(result).toBeNull();
    });

    it('should throw error on DynamoDB failure', async () => {
      mockSend.mockRejectedValue(new Error('DynamoDB error'));

      await expect(backend.checkIdempotency('test-key')).rejects.toThrow('Failed to check idempotency');
    });
  });

  describe('storeResult', () => {
    it('should store result successfully', async () => {
      mockSend.mockResolvedValue({});

      const requestData = { action: 'payment' };
      const responseData = { success: true };
      const result = await backend.storeResult('test-key', requestData, responseData);

      expect(result.idempotencyKey).toBe('test-key');
      expect(result.status).toBe('COMPLETED');
      expect(result.requestData).toEqual(requestData);
      expect(result.responseData).toEqual(responseData);
      expect(result.ttl).toBeDefined();
    });

    it('should use custom TTL', async () => {
      mockSend.mockResolvedValue({});

      const result = await backend.storeResult('test-key', {}, {}, 7200);

      expect(result.ttl).toBeGreaterThan(Math.floor(Date.now() / 1000) + 7100);
    });

    it('should throw error if key already processed', async () => {
      const error = new Error('Conditional check failed');
      error.name = 'ConditionalCheckFailedException';
      mockSend.mockRejectedValue(error);

      await expect(backend.storeResult('test-key', {}, {})).rejects.toThrow('Idempotency key already processed');
    });

    it('should throw error on other DynamoDB failures', async () => {
      mockSend.mockRejectedValue(new Error('DynamoDB error'));

      await expect(backend.storeResult('test-key', {}, {})).rejects.toThrow('Failed to store result');
    });
  });

  describe('markInProgress', () => {
    it('should mark key as in progress successfully', async () => {
      mockSend.mockResolvedValue({});

      const result = await backend.markInProgress('test-key', { action: 'payment' });

      expect(result).toBe(true);
    });

    it('should return false if key already exists', async () => {
      const error = new Error('Conditional check failed');
      error.name = 'ConditionalCheckFailedException';
      mockSend.mockRejectedValue(error);

      const result = await backend.markInProgress('test-key', {});

      expect(result).toBe(false);
    });

    it('should throw error on other DynamoDB failures', async () => {
      mockSend.mockRejectedValue(new Error('DynamoDB error'));

      await expect(backend.markInProgress('test-key', {})).rejects.toThrow('Failed to mark in progress');
    });
  });

  describe('updateToCompleted', () => {
    it('should update record to completed', async () => {
      const mockAttributes = {
        idempotencyKey: 'test-key',
        status: 'COMPLETED',
        responseData: { success: true }
      };
      mockSend.mockResolvedValue({ Attributes: mockAttributes });

      const result = await backend.updateToCompleted('test-key', { success: true });

      expect(result).toEqual(mockAttributes);
    });

    it('should throw error if record is not in progress', async () => {
      const error = new Error('Conditional check failed');
      error.name = 'ConditionalCheckFailedException';
      mockSend.mockRejectedValue(error);

      await expect(backend.updateToCompleted('test-key', {})).rejects.toThrow('not in IN_PROGRESS state');
    });

    it('should throw error on other DynamoDB failures', async () => {
      mockSend.mockRejectedValue(new Error('DynamoDB error'));

      await expect(backend.updateToCompleted('test-key', {})).rejects.toThrow('Failed to update to completed');
    });
  });

  describe('getResult', () => {
    it('should return null if record does not exist', async () => {
      mockSend.mockResolvedValue({ Item: null });

      const result = await backend.getResult('test-key');

      expect(result).toBeNull();
    });

    it('should return completed result', async () => {
      const mockItem = {
        idempotencyKey: 'test-key',
        status: 'COMPLETED',
        responseData: { success: true },
        createdAt: '2026-02-18T10:00:00Z',
        ttl: Math.floor(Date.now() / 1000) + 3600
      };
      mockSend.mockResolvedValue({ Item: mockItem });

      const result = await backend.getResult('test-key');

      expect(result.status).toBe('COMPLETED');
      expect(result.responseData).toEqual({ success: true });
      expect(result.createdAt).toBe('2026-02-18T10:00:00Z');
    });

    it('should return in-progress status', async () => {
      const mockItem = {
        idempotencyKey: 'test-key',
        status: 'IN_PROGRESS',
        ttl: Math.floor(Date.now() / 1000) + 3600
      };
      mockSend.mockResolvedValue({ Item: mockItem });

      const result = await backend.getResult('test-key');

      expect(result.status).toBe('IN_PROGRESS');
      expect(result.message).toContain('still being processed');
    });

    it('should throw error on DynamoDB failure', async () => {
      mockSend.mockRejectedValue(new Error('DynamoDB error'));

      await expect(backend.getResult('test-key')).rejects.toThrow('Failed to get result');
    });
  });

  describe('queryByStatus', () => {
    it('should query records by status', async () => {
      const mockItems = [
        { idempotencyKey: 'key1', status: 'COMPLETED' },
        { idempotencyKey: 'key2', status: 'COMPLETED' }
      ];
      mockSend.mockResolvedValue({ Items: mockItems });

      const result = await backend.queryByStatus('COMPLETED', 10);

      expect(result).toEqual(mockItems);
    });

    it('should return empty array on error', async () => {
      mockSend.mockRejectedValue(new Error('DynamoDB error'));

      const result = await backend.queryByStatus('COMPLETED');

      expect(result).toEqual([]);
    });

    it('should return empty array if no items found', async () => {
      mockSend.mockResolvedValue({ Items: undefined });

      const result = await backend.queryByStatus('COMPLETED');

      expect(result).toEqual([]);
    });
  });
});
