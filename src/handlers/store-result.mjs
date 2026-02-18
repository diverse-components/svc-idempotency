/**
 * Store Result Handler
 * 
 * Stores the result of a request with an idempotency key for future retrieval.
 */

import { createResponse, errorResponse } from '../lib/response.mjs';
import { validateIdempotencyKey, validateInput, extractIdempotencyKey } from '../lib/validator.mjs';

/**
 * Store result handler
 * @param {Object} body - Request body
 * @param {Object} headers - Request headers
 * @param {Object} backend - DynamoDB backend instance
 * @param {string} requestId - Request ID for correlation
 * @returns {Promise<Object>} API response
 */
export async function storeResultHandler(body, headers, backend, requestId) {
  try {
    // Extract idempotency key
    const idempotencyKey = extractIdempotencyKey(headers, body);
    
    if (!idempotencyKey) {
      return errorResponse(400, 'Bad Request', 'Idempotency key is required (provide via X-Idempotency-Key header or idempotencyKey in body)', requestId);
    }

    // Validate idempotency key
    const keyValidation = validateIdempotencyKey(idempotencyKey);
    if (!keyValidation.valid) {
      return errorResponse(400, 'Bad Request', keyValidation.message, requestId);
    }

    // Validate required fields
    const validation = validateInput(body, ['requestData', 'responseData']);
    if (!validation.valid) {
      return errorResponse(400, 'Bad Request', validation.message, requestId);
    }

    const { requestData, responseData, ttlSeconds } = body;

    console.log(`Storing result for idempotency key: ${idempotencyKey}`);

    // Check if already exists
    const existingRecord = await backend.checkIdempotency(idempotencyKey);
    
    if (existingRecord) {
      if (existingRecord.status === 'COMPLETED') {
        return createResponse(409, {
          error: 'Conflict',
          message: 'Idempotency key already has a completed result',
          idempotencyKey,
          existingResult: existingRecord.responseData,
          requestId
        });
      }
      
      // If IN_PROGRESS, update to completed
      try {
        const updated = await backend.updateToCompleted(idempotencyKey, responseData, ttlSeconds);
        return createResponse(200, {
          message: 'Result stored successfully (updated from IN_PROGRESS)',
          idempotencyKey,
          status: updated.status,
          createdAt: updated.createdAt,
          updatedAt: updated.updatedAt,
          requestId
        });
      } catch (updateError) {
        return errorResponse(409, 'Conflict', updateError.message, requestId);
      }
    }

    // Store new result
    const stored = await backend.storeResult(idempotencyKey, requestData, responseData, ttlSeconds);

    return createResponse(201, {
      message: 'Result stored successfully',
      idempotencyKey,
      status: stored.status,
      createdAt: stored.createdAt,
      ttl: stored.ttl,
      requestId
    });

  } catch (error) {
    console.error('Error in storeResultHandler:', error);
    
    if (error.message.includes('already processed')) {
      return errorResponse(409, 'Conflict', error.message, requestId);
    }
    
    return errorResponse(500, 'Internal Server Error', error.message, requestId);
  }
}
