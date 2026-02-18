/**
 * Get Result Handler
 * 
 * Retrieves the cached result for an idempotency key.
 */

import { createResponse, errorResponse } from '../lib/response.mjs';
import { validateIdempotencyKey, extractIdempotencyKey } from '../lib/validator.mjs';

/**
 * Get result handler
 * @param {Object} queryParams - Query string parameters
 * @param {Object} headers - Request headers
 * @param {Object} backend - DynamoDB backend instance
 * @param {string} requestId - Request ID for correlation
 * @returns {Promise<Object>} API response
 */
export async function getResultHandler(queryParams, headers, backend, requestId) {
  try {
    // Extract idempotency key from query params or headers
    const idempotencyKey = queryParams?.idempotencyKey || extractIdempotencyKey(headers, null);
    
    if (!idempotencyKey) {
      return errorResponse(400, 'Bad Request', 'Idempotency key is required (provide via query parameter ?idempotencyKey=xxx or X-Idempotency-Key header)', requestId);
    }

    // Validate idempotency key
    const validation = validateIdempotencyKey(idempotencyKey);
    if (!validation.valid) {
      return errorResponse(400, 'Bad Request', validation.message, requestId);
    }

    console.log(`Getting result for idempotency key: ${idempotencyKey}`);

    // Get result
    const result = await backend.getResult(idempotencyKey);

    if (!result) {
      return createResponse(404, {
        error: 'Not Found',
        message: 'No result found for this idempotency key',
        idempotencyKey,
        requestId
      });
    }

    if (result.status === 'IN_PROGRESS') {
      return createResponse(202, {
        status: 'IN_PROGRESS',
        message: result.message,
        idempotencyKey,
        requestId
      });
    }

    // Return cached result
    return createResponse(200, {
      idempotencyKey,
      status: result.status,
      responseData: result.responseData,
      createdAt: result.createdAt,
      requestId
    });

  } catch (error) {
    console.error('Error in getResultHandler:', error);
    return errorResponse(500, 'Internal Server Error', error.message, requestId);
  }
}
