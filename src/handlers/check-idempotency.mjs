/**
 * Check Idempotency Handler
 * 
 * Checks if an idempotency key has already been processed.
 */

import { createResponse, errorResponse } from '../lib/response.mjs';
import { validateIdempotencyKey, extractIdempotencyKey } from '../lib/validator.mjs';

/**
 * Check idempotency handler
 * @param {Object} body - Request body
 * @param {Object} headers - Request headers
 * @param {Object} backend - DynamoDB backend instance
 * @param {string} requestId - Request ID for correlation
 * @returns {Promise<Object>} API response
 */
export async function checkIdempotencyHandler(body, headers, backend, requestId) {
  try {
    // Extract idempotency key
    const idempotencyKey = extractIdempotencyKey(headers, body);
    
    if (!idempotencyKey) {
      return errorResponse(400, 'Bad Request', 'Idempotency key is required (provide via X-Idempotency-Key header or idempotencyKey in body)', requestId);
    }

    // Validate idempotency key
    const validation = validateIdempotencyKey(idempotencyKey);
    if (!validation.valid) {
      return errorResponse(400, 'Bad Request', validation.message, requestId);
    }

    console.log(`Checking idempotency for key: ${idempotencyKey}`);

    // Check if key exists
    const existingRecord = await backend.checkIdempotency(idempotencyKey);

    if (!existingRecord) {
      return createResponse(200, {
        exists: false,
        idempotencyKey,
        message: 'Idempotency key not found - request can be processed',
        requestId
      });
    }

    // Key exists - return status
    return createResponse(200, {
      exists: true,
      idempotencyKey,
      status: existingRecord.status,
      createdAt: existingRecord.createdAt,
      message: existingRecord.status === 'COMPLETED' 
        ? 'Request already processed - use GET /get-result to retrieve cached response'
        : 'Request is currently being processed',
      requestId
    });

  } catch (error) {
    console.error('Error in checkIdempotencyHandler:', error);
    return errorResponse(500, 'Internal Server Error', error.message, requestId);
  }
}
