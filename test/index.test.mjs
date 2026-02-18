/**
 * Tests for main Lambda handler
 */

import { jest } from '@jest/globals';
import { handler } from '../src/index.mjs';

// Mock DynamoDB backend
const mockBackend = {
  checkIdempotency: jest.fn(),
  storeResult: jest.fn(),
  getResult: jest.fn(),
  markInProgress: jest.fn(),
  updateToCompleted: jest.fn()
};

// Mock the backend module
jest.mock('../src/lib/dynamodb-backend.mjs', () => ({
  DynamoDBBackend: jest.fn(() => mockBackend)
}));

describe('Lambda Handler', () => {
  const mockContext = {
    requestId: 'test-request-id-123',
    functionName: 'svc-idempotency',
    awsRequestId: 'aws-request-id-456'
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Health Check', () => {
    it('should return healthy status', async () => {
      const event = {
        httpMethod: 'GET',
        path: '/health',
        headers: {},
        body: null
      };

      const response = await handler(event, mockContext);

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.status).toBe('healthy');
      expect(body.service).toBe('svc-idempotency');
      expect(body.requestId).toBe('test-request-id-123');
    });
  });

  describe('Check Idempotency', () => {
    it('should check if idempotency key exists (not found)', async () => {
      mockBackend.checkIdempotency.mockResolvedValue(null);

      const event = {
        httpMethod: 'POST',
        path: '/check-idempotency',
        headers: {
          'X-Idempotency-Key': 'test-key-123'
        },
        body: JSON.stringify({})
      };

      const response = await handler(event, mockContext);

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.exists).toBe(false);
      expect(body.idempotencyKey).toBe('test-key-123');
      expect(mockBackend.checkIdempotency).toHaveBeenCalledWith('test-key-123');
    });

    it('should check if idempotency key exists (found)', async () => {
      mockBackend.checkIdempotency.mockResolvedValue({
        idempotencyKey: 'test-key-123',
        status: 'COMPLETED',
        createdAt: '2026-02-18T10:00:00Z'
      });

      const event = {
        httpMethod: 'POST',
        path: '/check-idempotency',
        headers: {
          'X-Idempotency-Key': 'test-key-123'
        },
        body: JSON.stringify({})
      };

      const response = await handler(event, mockContext);

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.exists).toBe(true);
      expect(body.status).toBe('COMPLETED');
    });

    it('should return error if idempotency key is missing', async () => {
      const event = {
        httpMethod: 'POST',
        path: '/check-idempotency',
        headers: {},
        body: JSON.stringify({})
      };

      const response = await handler(event, mockContext);

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.error).toBe('Bad Request');
    });

    it('should return error if idempotency key is invalid', async () => {
      const event = {
        httpMethod: 'POST',
        path: '/check-idempotency',
        headers: {
          'X-Idempotency-Key': 'invalid key with spaces!'
        },
        body: JSON.stringify({})
      };

      const response = await handler(event, mockContext);

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.error).toBe('Bad Request');
      expect(body.message).toContain('alphanumeric');
    });
  });

  describe('Store Result', () => {
    it('should store result successfully', async () => {
      mockBackend.checkIdempotency.mockResolvedValue(null);
      mockBackend.storeResult.mockResolvedValue({
        idempotencyKey: 'test-key-123',
        status: 'COMPLETED',
        createdAt: '2026-02-18T10:00:00Z',
        ttl: 1708344000
      });

      const event = {
        httpMethod: 'POST',
        path: '/store-result',
        headers: {
          'X-Idempotency-Key': 'test-key-123'
        },
        body: JSON.stringify({
          requestData: { action: 'payment', amount: 100 },
          responseData: { success: true, transactionId: 'txn-123' }
        })
      };

      const response = await handler(event, mockContext);

      expect(response.statusCode).toBe(201);
      const body = JSON.parse(response.body);
      expect(body.message).toContain('stored successfully');
      expect(body.idempotencyKey).toBe('test-key-123');
    });

    it('should return conflict if key already exists with completed status', async () => {
      mockBackend.checkIdempotency.mockResolvedValue({
        idempotencyKey: 'test-key-123',
        status: 'COMPLETED',
        responseData: { success: true, transactionId: 'txn-existing' }
      });

      const event = {
        httpMethod: 'POST',
        path: '/store-result',
        headers: {
          'X-Idempotency-Key': 'test-key-123'
        },
        body: JSON.stringify({
          requestData: { action: 'payment', amount: 100 },
          responseData: { success: true, transactionId: 'txn-123' }
        })
      };

      const response = await handler(event, mockContext);

      expect(response.statusCode).toBe(409);
      const body = JSON.parse(response.body);
      expect(body.error).toBe('Conflict');
    });

    it('should return error if required fields are missing', async () => {
      const event = {
        httpMethod: 'POST',
        path: '/store-result',
        headers: {
          'X-Idempotency-Key': 'test-key-123'
        },
        body: JSON.stringify({
          requestData: { action: 'payment' }
          // Missing responseData
        })
      };

      const response = await handler(event, mockContext);

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.error).toBe('Bad Request');
      expect(body.message).toContain('responseData');
    });
  });

  describe('Get Result', () => {
    it('should get result successfully', async () => {
      mockBackend.getResult.mockResolvedValue({
        status: 'COMPLETED',
        responseData: { success: true, transactionId: 'txn-123' },
        createdAt: '2026-02-18T10:00:00Z'
      });

      const event = {
        httpMethod: 'GET',
        path: '/get-result',
        headers: {},
        queryStringParameters: {
          idempotencyKey: 'test-key-123'
        }
      };

      const response = await handler(event, mockContext);

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.status).toBe('COMPLETED');
      expect(body.responseData).toEqual({ success: true, transactionId: 'txn-123' });
    });

    it('should return 404 if result not found', async () => {
      mockBackend.getResult.mockResolvedValue(null);

      const event = {
        httpMethod: 'GET',
        path: '/get-result',
        headers: {},
        queryStringParameters: {
          idempotencyKey: 'test-key-123'
        }
      };

      const response = await handler(event, mockContext);

      expect(response.statusCode).toBe(404);
      const body = JSON.parse(response.body);
      expect(body.error).toBe('Not Found');
    });

    it('should return 202 if request is in progress', async () => {
      mockBackend.getResult.mockResolvedValue({
        status: 'IN_PROGRESS',
        message: 'Request is still being processed'
      });

      const event = {
        httpMethod: 'GET',
        path: '/get-result',
        headers: {},
        queryStringParameters: {
          idempotencyKey: 'test-key-123'
        }
      };

      const response = await handler(event, mockContext);

      expect(response.statusCode).toBe(202);
      const body = JSON.parse(response.body);
      expect(body.status).toBe('IN_PROGRESS');
    });
  });

  describe('Error Handling', () => {
    it('should handle invalid JSON in body', async () => {
      const event = {
        httpMethod: 'POST',
        path: '/check-idempotency',
        headers: {},
        body: 'invalid json{'
      };

      const response = await handler(event, mockContext);

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.error).toBe('Bad Request');
      expect(body.message).toContain('Invalid JSON');
    });

    it('should return 404 for unknown routes', async () => {
      const event = {
        httpMethod: 'GET',
        path: '/unknown',
        headers: {},
        body: null
      };

      const response = await handler(event, mockContext);

      expect(response.statusCode).toBe(404);
      const body = JSON.parse(response.body);
      expect(body.error).toBe('Not Found');
      expect(body.availableEndpoints).toBeDefined();
    });

    it('should handle backend errors gracefully', async () => {
      mockBackend.checkIdempotency.mockRejectedValue(new Error('DynamoDB connection failed'));

      const event = {
        httpMethod: 'POST',
        path: '/check-idempotency',
        headers: {
          'X-Idempotency-Key': 'test-key-123'
        },
        body: JSON.stringify({})
      };

      const response = await handler(event, mockContext);

      expect(response.statusCode).toBe(500);
      const body = JSON.parse(response.body);
      expect(body.error).toBe('Internal Server Error');
    });
  });
});
