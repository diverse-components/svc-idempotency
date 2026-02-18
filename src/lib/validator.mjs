/**
 * Input Validator
 * 
 * Validates request inputs and idempotency keys.
 */

/**
 * Validate required fields in input object
 * @param {Object} input - Input object to validate
 * @param {string[]} requiredFields - Array of required field names
 * @returns {Object} Validation result with valid flag and message
 */
export function validateInput(input, requiredFields) {
  if (!input || typeof input !== 'object') {
    return {
      valid: false,
      message: 'Input must be an object'
    };
  }

  for (const field of requiredFields) {
    if (!(field in input) || input[field] === null || input[field] === undefined || input[field] === '') {
      return {
        valid: false,
        message: `Missing required field: ${field}`
      };
    }
  }

  return {
    valid: true,
    message: 'Valid'
  };
}

/**
 * Validate idempotency key format
 * @param {string} key - Idempotency key to validate
 * @returns {Object} Validation result with valid flag and message
 */
export function validateIdempotencyKey(key) {
  if (!key || typeof key !== 'string') {
    return {
      valid: false,
      message: 'Idempotency key must be a non-empty string'
    };
  }

  // Key should be between 1 and 255 characters
  if (key.length < 1 || key.length > 255) {
    return {
      valid: false,
      message: 'Idempotency key must be between 1 and 255 characters'
    };
  }

  // Key should only contain alphanumeric characters, hyphens, and underscores
  const validPattern = /^[a-zA-Z0-9_-]+$/;
  if (!validPattern.test(key)) {
    return {
      valid: false,
      message: 'Idempotency key must contain only alphanumeric characters, hyphens, and underscores'
    };
  }

  return {
    valid: true,
    message: 'Valid'
  };
}

/**
 * Extract idempotency key from headers or body
 * @param {Object} headers - Request headers
 * @param {Object} body - Request body
 * @returns {string|null} Idempotency key or null if not found
 */
export function extractIdempotencyKey(headers, body) {
  // Check headers first (case-insensitive)
  if (headers) {
    const headerKey = headers['X-Idempotency-Key'] || 
                     headers['x-idempotency-key'] ||
                     headers['Idempotency-Key'] ||
                     headers['idempotency-key'];
    if (headerKey) return headerKey;
  }

  // Check body
  if (body && typeof body === 'object' && body.idempotencyKey) {
    return body.idempotencyKey;
  }

  return null;
}
