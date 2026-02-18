/**
 * svc-idempotency - Lambda Handler
 * 
 * Idempotency service component that prevents duplicate processing of requests
 * using idempotency keys stored in DynamoDB.
 * 
 * Runtime: Node.js 24.x
 */

import { healthHandler } from './handlers/health.mjs';
import { checkIdempotencyHandler } from './handlers/check-idempotency.mjs';
import { storeResultHandler } from './handlers/store-result.mjs';
import { getResultHandler } from './handlers/get-result.mjs';
import { DynamoDBBackend } from './lib/dynamodb-backend.mjs';
import { createResponse } from './lib/response.mjs';

// Initialize DynamoDB backend (singleton pattern)
let backend = null;

function getBackend() {
  if (!backend) {
    const tableName = process.env.IDEMPOTENCY_TABLE_NAME || 'idempotency-keys';
    const region = process.env.AWS_REGION || 'us-east-1';
    backend = new DynamoDBBackend(tableName, region);
    console.log(`Initialized DynamoDB backend: table=${tableName}, region=${region}`);
  }
  return backend;
}

/**
 * Lambda handler function
 * @param {Object} event - API Gateway Lambda Proxy Integration event
 * @param {Object} context - Lambda context object
 * @returns {Object} API Gateway Lambda Proxy Integration response
 */
export const handler = async (event, context) => {
  console.log('Event:', JSON.stringify(event, null, 2));
  console.log('Context:', JSON.stringify(context, null, 2));

  try {
    // Extract request information
    const { httpMethod, path, body, headers, queryStringParameters } = event;
    const requestId = context.requestId;

    // Log correlation ID for observability
    console.log('Request ID:', requestId);

    // Parse body if present
    let parsedBody = null;
    if (body) {
      try {
        parsedBody = JSON.parse(body);
      } catch (parseError) {
        console.error('Failed to parse body:', parseError);
        return createResponse(400, {
          error: 'Bad Request',
          message: 'Invalid JSON in request body',
          requestId
        });
      }
    }

    // Get backend instance
    const backendInstance = getBackend();

    // Health check endpoint
    if (path === '/health' && httpMethod === 'GET') {
      return healthHandler(requestId);
    }

    // Route to appropriate handler based on path and method
    switch (`${httpMethod} ${path}`) {
      case 'POST /check-idempotency':
        return await checkIdempotencyHandler(parsedBody, headers, backendInstance, requestId);
      
      case 'POST /store-result':
        return await storeResultHandler(parsedBody, headers, backendInstance, requestId);
      
      case 'GET /get-result':
        return await getResultHandler(queryStringParameters, headers, backendInstance, requestId);
      
      default:
        return createResponse(404, {
          error: 'Not Found',
          message: `Route ${httpMethod} ${path} not found`,
          availableEndpoints: [
            'GET /health',
            'POST /check-idempotency',
            'POST /store-result',
            'GET /get-result'
          ],
          requestId
        });
    }
  } catch (error) {
    console.error('Error:', error);
    return createResponse(500, {
      error: 'Internal Server Error',
      message: error.message,
      requestId: context.requestId
    });
  }
};
