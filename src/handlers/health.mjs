/**
 * Health Check Handler
 * 
 * Provides a simple health check endpoint for monitoring and load balancers.
 */

import { createResponse } from '../lib/response.mjs';

/**
 * Health check handler
 * @param {string} requestId - Request ID for correlation
 * @returns {Object} API response with health status
 */
export function healthHandler(requestId) {
  return createResponse(200, {
    status: 'healthy',
    service: 'svc-idempotency',
    timestamp: new Date().toISOString(),
    requestId
  });
}
