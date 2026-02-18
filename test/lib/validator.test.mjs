/**
 * Tests for validator module
 */

import { validateInput, validateIdempotencyKey, extractIdempotencyKey } from '../../src/lib/validator.mjs';

describe('Validator', () => {
  describe('validateInput', () => {
    it('should validate object with all required fields', () => {
      const input = {
        name: 'test',
        email: 'test@example.com',
        age: 25
      };

      const result = validateInput(input, ['name', 'email']);

      expect(result.valid).toBe(true);
      expect(result.message).toBe('Valid');
    });

    it('should fail if input is not an object', () => {
      const result = validateInput('not an object', ['name']);

      expect(result.valid).toBe(false);
      expect(result.message).toBe('Input must be an object');
    });

    it('should fail if required field is missing', () => {
      const input = {
        name: 'test'
      };

      const result = validateInput(input, ['name', 'email']);

      expect(result.valid).toBe(false);
      expect(result.message).toContain('email');
    });

    it('should fail if required field is null', () => {
      const input = {
        name: 'test',
        email: null
      };

      const result = validateInput(input, ['name', 'email']);

      expect(result.valid).toBe(false);
      expect(result.message).toContain('email');
    });

    it('should fail if required field is empty string', () => {
      const input = {
        name: 'test',
        email: ''
      };

      const result = validateInput(input, ['name', 'email']);

      expect(result.valid).toBe(false);
      expect(result.message).toContain('email');
    });

    it('should pass with no required fields', () => {
      const input = { name: 'test' };

      const result = validateInput(input, []);

      expect(result.valid).toBe(true);
    });
  });

  describe('validateIdempotencyKey', () => {
    it('should validate valid idempotency key', () => {
      const result = validateIdempotencyKey('valid-key-123');

      expect(result.valid).toBe(true);
      expect(result.message).toBe('Valid');
    });

    it('should validate key with underscores', () => {
      const result = validateIdempotencyKey('valid_key_123');

      expect(result.valid).toBe(true);
    });

    it('should validate key with mixed characters', () => {
      const result = validateIdempotencyKey('ABC-def_123');

      expect(result.valid).toBe(true);
    });

    it('should fail if key is not a string', () => {
      const result = validateIdempotencyKey(123);

      expect(result.valid).toBe(false);
      expect(result.message).toContain('non-empty string');
    });

    it('should fail if key is empty', () => {
      const result = validateIdempotencyKey('');

      expect(result.valid).toBe(false);
      expect(result.message).toContain('non-empty string');
    });

    it('should fail if key is too long', () => {
      const longKey = 'a'.repeat(256);
      const result = validateIdempotencyKey(longKey);

      expect(result.valid).toBe(false);
      expect(result.message).toContain('255 characters');
    });

    it('should fail if key contains spaces', () => {
      const result = validateIdempotencyKey('invalid key');

      expect(result.valid).toBe(false);
      expect(result.message).toContain('alphanumeric');
    });

    it('should fail if key contains special characters', () => {
      const result = validateIdempotencyKey('invalid@key!');

      expect(result.valid).toBe(false);
      expect(result.message).toContain('alphanumeric');
    });

    it('should accept key at maximum length', () => {
      const maxKey = 'a'.repeat(255);
      const result = validateIdempotencyKey(maxKey);

      expect(result.valid).toBe(true);
    });
  });

  describe('extractIdempotencyKey', () => {
    it('should extract key from X-Idempotency-Key header', () => {
      const headers = {
        'X-Idempotency-Key': 'test-key-123'
      };

      const key = extractIdempotencyKey(headers, null);

      expect(key).toBe('test-key-123');
    });

    it('should extract key from lowercase header', () => {
      const headers = {
        'x-idempotency-key': 'test-key-123'
      };

      const key = extractIdempotencyKey(headers, null);

      expect(key).toBe('test-key-123');
    });

    it('should extract key from Idempotency-Key header', () => {
      const headers = {
        'Idempotency-Key': 'test-key-123'
      };

      const key = extractIdempotencyKey(headers, null);

      expect(key).toBe('test-key-123');
    });

    it('should extract key from body', () => {
      const body = {
        idempotencyKey: 'test-key-123'
      };

      const key = extractIdempotencyKey(null, body);

      expect(key).toBe('test-key-123');
    });

    it('should prefer header over body', () => {
      const headers = {
        'X-Idempotency-Key': 'header-key'
      };
      const body = {
        idempotencyKey: 'body-key'
      };

      const key = extractIdempotencyKey(headers, body);

      expect(key).toBe('header-key');
    });

    it('should return null if key not found', () => {
      const key = extractIdempotencyKey({}, {});

      expect(key).toBeNull();
    });

    it('should return null if headers and body are null', () => {
      const key = extractIdempotencyKey(null, null);

      expect(key).toBeNull();
    });
  });
});
