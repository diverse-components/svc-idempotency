/**
 * Response Builder
 * 
 * Creates standardized API Gateway responses with consistent headers and formatting.
 */

/**
 * Create standardized API Gateway response
 * @param {number} statusCode - HTTP status code
 * @param {Object} body - Response body
 * @param {Object} additionalHeaders - Optional additional headers
 * @returns {Object} API Gateway Lambda Proxy Integration response
 */
export function createResponse(statusCode, body, additionalHeaders = {}) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Correlation-ID,X-Idempotency-Key',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
      ...additionalHeaders
    },
    body: JSON.stringify(body)
  };
}

/**
 * Create success response (200)
 * @param {Object} data - Response data
 * @param {string} requestId - Request ID for correlation
 * @returns {Object} API Gateway response
 */
export function successResponse(data, requestId) {
  return createResponse(200, {
    ...data,
    requestId
  });
}

/**
 * Create created response (201)
 * @param {Object} data - Created resource data
 * @param {string} requestId - Request ID for correlation
 * @returns {Object} API Gateway response
 */
export function createdResponse(data, requestId) {
  return createResponse(201, {
    ...data,
    requestId
  });
}

/**
 * Create error response
 * @param {number} statusCode - HTTP status code
 * @param {string} error - Error type
 * @param {string} message - Error message
 * @param {string} requestId - Request ID for correlation
 * @returns {Object} API Gateway response
 */
export function errorResponse(statusCode, error, message, requestId) {
  return createResponse(statusCode, {
    error,
    message,
    requestId
  });
}
