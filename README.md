# Idempotency Service

AWS Lambda service for preventing duplicate processing of requests using idempotency keys stored in DynamoDB

**Version:** 1.0.0  
**Runtime:** Node.js 24.x  
**Handler:** `src/index.handler`

---

## 1. Purpose & Use Cases

### Overview
The Idempotency Service provides exactly-once processing semantics for distributed systems by tracking idempotency keys in DynamoDB. It prevents duplicate processing of requests, which is critical for financial transactions, payment processing, and other operations where duplicate execution could cause serious issues. The service stores request/response pairs and returns cached responses for duplicate requests.

### Primary Use Cases
- **Payment Processing**: Prevent duplicate charges when users retry failed payment requests
- **Financial Transactions**: Ensure exactly-once semantics for money transfers and account operations
- **Order Processing**: Prevent duplicate order creation from network retries or user double-clicks
- **API Idempotency**: Implement idempotent APIs that safely handle retries
- **Webhook Processing**: Prevent duplicate processing of webhook events
- **Distributed Systems**: Coordinate duplicate detection across multiple services
- **Replay Attack Prevention**: Detect and reject replayed requests

### Key Features
- ✅ Idempotency key validation and tracking
- ✅ Request/response caching for duplicate detection
- ✅ TTL-based automatic cleanup of old keys
- ✅ Concurrent request handling (first request wins)
- ✅ IN_PROGRESS state for long-running operations
- ✅ DynamoDB backend for distributed state management
- ✅ Flexible key extraction (headers or body)
- ✅ Correlation ID propagation for distributed tracing
- ✅ Comprehensive test coverage (80%+ coverage)
- ✅ No cold start penalty (stateless Lambda with DynamoDB state)

### How It Works
1. **Check Idempotency**: Client sends request with unique idempotency key
2. **First Request**: Service marks key as IN_PROGRESS, processes request, stores result
3. **Duplicate Request**: Service detects existing key, returns cached response
4. **TTL Cleanup**: Old idempotency records automatically expire after configured TTL
5. **Race Conditions**: Concurrent requests with same key - first wins, others wait or get cached result

---

## 2. Configuration Matrix

### Environment Variables

| Variable | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `IDEMPOTENCY_TABLE_NAME` | string | **Yes** | `idempotency-keys` | DynamoDB table name for storing idempotency records |
| `AWS_REGION` | string | No | `us-east-1` | AWS region for DynamoDB client |

### DynamoDB Table Schema

**Table Name**: Configured via `IDEMPOTENCY_TABLE_NAME` environment variable

| Attribute | Type | Key | Description |
|-----------|------|-----|-------------|
| `idempotencyKey` | String | HASH | Unique idempotency key (1-255 chars, alphanumeric + hyphens/underscores) |
| `status` | String | - | Record status: `IN_PROGRESS` or `COMPLETED` |
| `requestData` | Map | - | Original request data (for audit/debugging) |
| `responseData` | Map | - | Cached response data to return for duplicates |
| `createdAt` | String | - | ISO 8601 timestamp of record creation |
| `updatedAt` | String | - | ISO 8601 timestamp of last update |
| `ttl` | Number | TTL | TTL for automatic cleanup (Unix timestamp in seconds) |

**Table Configuration:**
- **Billing Mode**: On-Demand (recommended) or Provisioned
- **TTL Attribute**: `ttl` (enable TTL for automatic cleanup)
- **Encryption**: AWS managed key (recommended)
- **Optional GSI**: `StatusIndex` on `status` attribute (for monitoring/debugging)

**Terraform Example:**
```hcl
resource "aws_dynamodb_table" "idempotency_keys" {
  name           = "idempotency-keys-${var.environment}"
  billing_mode   = "PAY_PER_REQUEST"
  hash_key       = "idempotencyKey"

  attribute {
    name = "idempotencyKey"
    type = "S"
  }

  attribute {
    name = "status"
    type = "S"
  }

  ttl {
    attribute_name = "ttl"
    enabled        = true
  }

  global_secondary_index {
    name            = "StatusIndex"
    hash_key        = "status"
    projection_type = "ALL"
  }

  tags = {
    Environment = var.environment
    Service     = "idempotency"
  }
}
```

### Lambda Configuration

| Setting | Dev | QA | Prod | Notes |
|---------|-----|----|----|-------|
| Memory | 256 MB | 512 MB | 512 MB | DynamoDB SDK requires more memory |
| Timeout | 30s | 30s | 30s | Maximum execution time |
| Concurrency | 10 | 50 | 100 | Reserved concurrent executions |

### TTL Configuration

| Use Case | Recommended TTL | Rationale |
|----------|----------------|-----------|
| Payment Processing | 24 hours | Allow retries within business day |
| Order Processing | 1 hour | Short window for duplicate prevention |
| Webhook Processing | 7 days | Long retention for debugging |
| API Idempotency | 24 hours | Standard API retry window |
| IN_PROGRESS Records | 1 hour | Cleanup stale processing records |

---

## 3. API Reference

### Endpoints

#### GET /health
Health check endpoint for monitoring and load balancers.

**Request:**
```bash
GET /health
```

**Response (200 OK):**
```json
{
  "status": "healthy",
  "service": "svc-idempotency",
  "timestamp": "2026-02-18T15:30:00.000Z",
  "requestId": "abc-123"
}
```

---

#### POST /check-idempotency
Check if an idempotency key has already been processed.

**Request:**
```bash
POST /check-idempotency
Headers:
  X-Idempotency-Key: payment-abc-123
  Content-Type: application/json

Body: {}
```

**Response - Key Not Found (200 OK):**
```json
{
  "exists": false,
  "idempotencyKey": "payment-abc-123",
  "message": "Idempotency key not found - request can be processed",
  "requestId": "abc-123"
}
```

**Response - Key Exists, Completed (200 OK):**
```json
{
  "exists": true,
  "idempotencyKey": "payment-abc-123",
  "status": "COMPLETED",
  "createdAt": "2026-02-18T15:00:00.000Z",
  "message": "Request already processed - use GET /get-result to retrieve cached response",
  "requestId": "abc-123"
}
```

**Response - Key Exists, In Progress (200 OK):**
```json
{
  "exists": true,
  "idempotencyKey": "payment-abc-123",
  "status": "IN_PROGRESS",
  "createdAt": "2026-02-18T15:00:00.000Z",
  "message": "Request is currently being processed",
  "requestId": "abc-123"
}
```

**Error Response - Invalid Key (400 Bad Request):**
```json
{
  "error": "Bad Request",
  "message": "Idempotency key must contain only alphanumeric characters, hyphens, and underscores",
  "requestId": "abc-123"
}
```

---

#### POST /store-result
Store the result of a request with an idempotency key for future retrieval.

**Request:**
```bash
POST /store-result
Headers:
  X-Idempotency-Key: payment-abc-123
  Content-Type: application/json

Body:
{
  "requestData": {
    "amount": 100.00,
    "currency": "USD",
    "customerId": "cust-456"
  },
  "responseData": {
    "success": true,
    "transactionId": "txn-789",
    "amount": 100.00,
    "timestamp": "2026-02-18T15:00:00.000Z"
  },
  "ttlSeconds": 86400
}
```

**Response - Stored Successfully (201 Created):**
```json
{
  "message": "Result stored successfully",
  "idempotencyKey": "payment-abc-123",
  "status": "COMPLETED",
  "createdAt": "2026-02-18T15:00:00.000Z",
  "ttl": 1708358400,
  "requestId": "abc-123"
}
```

**Response - Already Exists (409 Conflict):**
```json
{
  "error": "Conflict",
  "message": "Idempotency key already has a completed result",
  "idempotencyKey": "payment-abc-123",
  "existingResult": {
    "success": true,
    "transactionId": "txn-789"
  },
  "requestId": "abc-123"
}
```

**Error Response - Missing Fields (400 Bad Request):**
```json
{
  "error": "Bad Request",
  "message": "Missing required field: responseData",
  "requestId": "abc-123"
}
```

---

#### GET /get-result
Retrieve the cached result for an idempotency key.

**Request:**
```bash
GET /get-result?idempotencyKey=payment-abc-123

# Or with header:
GET /get-result
Headers:
  X-Idempotency-Key: payment-abc-123
```

**Response - Result Found (200 OK):**
```json
{
  "idempotencyKey": "payment-abc-123",
  "status": "COMPLETED",
  "responseData": {
    "success": true,
    "transactionId": "txn-789",
    "amount": 100.00
  },
  "createdAt": "2026-02-18T15:00:00.000Z",
  "requestId": "abc-123"
}
```

**Response - In Progress (202 Accepted):**
```json
{
  "status": "IN_PROGRESS",
  "message": "Request is still being processed",
  "idempotencyKey": "payment-abc-123",
  "requestId": "abc-123"
}
```

**Response - Not Found (404 Not Found):**
```json
{
  "error": "Not Found",
  "message": "No result found for this idempotency key",
  "idempotencyKey": "payment-abc-123",
  "requestId": "abc-123"
}
```

---

## 4. Integration Examples

### Example 1: Payment Processing with Idempotency

```javascript
// Payment service with idempotency protection
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';

const lambdaClient = new LambdaClient({ region: 'us-east-1' });
const IDEMPOTENCY_FUNCTION = 'svc-idempotency-prod';

async function processPayment(paymentRequest, idempotencyKey) {
  // Step 1: Check if payment already processed
  const checkResult = await invokeIdempotencyService({
    httpMethod: 'POST',
    path: '/check-idempotency',
    headers: { 'X-Idempotency-Key': idempotencyKey },
    body: '{}'
  });

  const checkData = JSON.parse(checkResult.body);
  
  if (checkData.exists && checkData.status === 'COMPLETED') {
    // Payment already processed - get cached result
    const cachedResult = await invokeIdempotencyService({
      httpMethod: 'GET',
      path: '/get-result',
      queryStringParameters: { idempotencyKey }
    });
    
    const cached = JSON.parse(cachedResult.body);
    console.log('Returning cached payment result:', cached.responseData);
    return cached.responseData;
  }

  if (checkData.exists && checkData.status === 'IN_PROGRESS') {
    // Another request is processing - wait and retry
    await new Promise(resolve => setTimeout(resolve, 1000));
    return processPayment(paymentRequest, idempotencyKey);
  }

  // Step 2: Process payment (first time)
  try {
    const paymentResult = await chargeCustomer(paymentRequest);
    
    // Step 3: Store result for future duplicate requests
    await invokeIdempotencyService({
      httpMethod: 'POST',
      path: '/store-result',
      headers: { 'X-Idempotency-Key': idempotencyKey },
      body: JSON.stringify({
        requestData: paymentRequest,
        responseData: paymentResult,
        ttlSeconds: 86400 // 24 hours
      })
    });
    
    return paymentResult;
  } catch (error) {
    console.error('Payment failed:', error);
    throw error;
  }
}

async function invokeIdempotencyService(event) {
  const command = new InvokeCommand({
    FunctionName: IDEMPOTENCY_FUNCTION,
    Payload: JSON.stringify(event)
  });
  
  const response = await lambdaClient.send(command);
  return JSON.parse(new TextDecoder().decode(response.Payload));
}

// Usage
const paymentRequest = {
  amount: 100.00,
  currency: 'USD',
  customerId: 'cust-456',
  paymentMethod: 'card-789'
};

const idempotencyKey = `payment-${paymentRequest.customerId}-${Date.now()}`;
const result = await processPayment(paymentRequest, idempotencyKey);
console.log('Payment result:', result);
```

### Example 2: API Gateway Integration

```javascript
// API Gateway Lambda with idempotency
export const handler = async (event) => {
  const idempotencyKey = event.headers['X-Idempotency-Key'] || 
                         event.headers['x-idempotency-key'];
  
  if (!idempotencyKey) {
    return {
      statusCode: 400,
      body: JSON.stringify({
        error: 'Bad Request',
        message: 'X-Idempotency-Key header is required'
      })
    };
  }

  // Check idempotency before processing
  const idempotencyCheck = await fetch(
    `${IDEMPOTENCY_SERVICE_URL}/check-idempotency`,
    {
      method: 'POST',
      headers: {
        'X-Idempotency-Key': idempotencyKey,
        'Content-Type': 'application/json'
      },
      body: '{}'
    }
  );

  const checkData = await idempotencyCheck.json();

  if (checkData.exists && checkData.status === 'COMPLETED') {
    // Return cached response
    const cachedResponse = await fetch(
      `${IDEMPOTENCY_SERVICE_URL}/get-result?idempotencyKey=${idempotencyKey}`
    );
    const cached = await cachedResponse.json();
    
    return {
      statusCode: 200,
      headers: { 'X-Idempotency-Replay': 'true' },
      body: JSON.stringify(cached.responseData)
    };
  }

  // Process request
  const result = await processRequest(JSON.parse(event.body));

  // Store result
  await fetch(`${IDEMPOTENCY_SERVICE_URL}/store-result`, {
    method: 'POST',
    headers: {
      'X-Idempotency-Key': idempotencyKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      requestData: JSON.parse(event.body),
      responseData: result,
      ttlSeconds: 3600
    })
  });

  return {
    statusCode: 200,
    body: JSON.stringify(result)
  };
};
```

### Example 3: Webhook Processing

```javascript
// Webhook handler with idempotency
export const handler = async (event) => {
  const webhook = JSON.parse(event.body);
  
  // Use webhook ID as idempotency key
  const idempotencyKey = `webhook-${webhook.id}`;

  // Check if webhook already processed
  const checkResponse = await idempotencyService.checkIdempotency(idempotencyKey);

  if (checkResponse.exists) {
    console.log('Webhook already processed, skipping');
    return { statusCode: 200, body: JSON.stringify({ status: 'duplicate' }) };
  }

  // Process webhook
  const result = await processWebhook(webhook);

  // Store result to prevent reprocessing
  await idempotencyService.storeResult(
    idempotencyKey,
    webhook,
    result,
    604800 // 7 days TTL
  );

  return { statusCode: 200, body: JSON.stringify(result) };
};
```

### Example 4: Concurrent Request Handling

```javascript
// Handle concurrent requests with same idempotency key
async function handleConcurrentRequests(request, idempotencyKey) {
  const maxRetries = 5;
  const retryDelay = 500; // ms

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const check = await checkIdempotency(idempotencyKey);

    if (!check.exists) {
      // First request - process it
      return await processAndStore(request, idempotencyKey);
    }

    if (check.status === 'COMPLETED') {
      // Another request completed - return cached result
      const cached = await getResult(idempotencyKey);
      return cached.responseData;
    }

    if (check.status === 'IN_PROGRESS') {
      // Another request is processing - wait and retry
      console.log(`Request in progress, waiting... (attempt ${attempt + 1})`);
      await new Promise(resolve => setTimeout(resolve, retryDelay * (attempt + 1)));
      continue;
    }
  }

  throw new Error('Max retries exceeded waiting for concurrent request');
}
```

---

## 5. Development & Testing

### Local Development

**Prerequisites:**
- Node.js 24.x or later
- AWS credentials configured (for DynamoDB access)
- DynamoDB table created (or use DynamoDB Local)

**Install Dependencies:**
```bash
npm install
```

**Run Tests:**
```bash
# Run all tests
npm test

# Run tests with coverage
npm run test:coverage

# Run tests in watch mode
npm run test:watch
```

**Run Local Server:**
```bash
# Set environment variables
export IDEMPOTENCY_TABLE_NAME=idempotency-keys-local
export AWS_REGION=us-east-1

# Start local server
npm run local

# Server runs on http://localhost:3000
```

**Test Endpoints Locally:**
```bash
# Health check
curl http://localhost:3000/health

# Check idempotency
curl -X POST http://localhost:3000/check-idempotency \
  -H "X-Idempotency-Key: test-123" \
  -H "Content-Type: application/json" \
  -d '{}'

# Store result
curl -X POST http://localhost:3000/store-result \
  -H "X-Idempotency-Key: test-123" \
  -H "Content-Type: application/json" \
  -d '{
    "requestData": {"action": "payment", "amount": 100},
    "responseData": {"success": true, "transactionId": "txn-456"}
  }'

# Get result
curl "http://localhost:3000/get-result?idempotencyKey=test-123"
```

### Testing Strategy

**Unit Tests (80%+ coverage):**
- ✅ Validator functions (key validation, extraction)
- ✅ DynamoDB backend operations (CRUD, TTL, race conditions)
- ✅ Handler functions (check, store, get)
- ✅ Main Lambda handler (routing, error handling)

**Integration Tests:**
- ✅ End-to-end idempotency flow
- ✅ Concurrent request handling
- ✅ TTL expiration behavior
- ✅ Error scenarios and edge cases

**Test Coverage Report:**
```bash
npm run test:coverage

# Expected coverage:
# Statements: 80%+
# Branches: 80%+
# Functions: 80%+
# Lines: 80%+
```

### Building for Deployment

```bash
# Install production dependencies and create deployment package
npm run build

# Output: dist/lambda.zip and dist/manifest.json
```

### Deployment

**Using AWS CLI:**
```bash
# Update function code
aws lambda update-function-code \
  --function-name svc-idempotency-dev \
  --zip-file fileb://dist/lambda.zip \
  --region us-east-1

# Update environment variables
aws lambda update-function-configuration \
  --function-name svc-idempotency-dev \
  --environment Variables="{IDEMPOTENCY_TABLE_NAME=idempotency-keys-dev}" \
  --region us-east-1
```

**Using Terraform:**
```hcl
resource "aws_lambda_function" "idempotency" {
  filename         = "dist/lambda.zip"
  function_name    = "svc-idempotency-${var.environment}"
  role            = aws_iam_role.idempotency_lambda.arn
  handler         = "src/index.handler"
  runtime         = "nodejs24.x"
  timeout         = 30
  memory_size     = 512

  environment {
    variables = {
      IDEMPOTENCY_TABLE_NAME = aws_dynamodb_table.idempotency_keys.name
      AWS_REGION            = var.aws_region
    }
  }
}
```

---

## 6. Troubleshooting & Best Practices

### Common Issues

#### Issue: "Idempotency key already processed" Error

**Symptoms:**
- 409 Conflict response when storing result
- Error message: "Idempotency key already has a completed result"

**Causes:**
- Duplicate idempotency key used for different requests
- Race condition where multiple requests completed simultaneously

**Solutions:**
1. Ensure idempotency keys are truly unique per request
2. Include timestamp or UUID in key generation
3. Check for existing key before processing
4. Handle 409 responses gracefully by retrieving cached result

**Example:**
```javascript
// Good: Unique key per request
const key = `payment-${customerId}-${requestId}-${timestamp}`;

// Bad: Same key for different requests
const key = `payment-${customerId}`; // Will conflict!
```

---

#### Issue: "Request is still being processed" (IN_PROGRESS)

**Symptoms:**
- 202 Accepted response when getting result
- Status shows IN_PROGRESS for extended period

**Causes:**
- Long-running operation not yet completed
- Original request failed without updating status
- Stale IN_PROGRESS record (orphaned)

**Solutions:**
1. Implement retry logic with exponential backoff
2. Set appropriate TTL for IN_PROGRESS records (1 hour)
3. Monitor for stale IN_PROGRESS records
4. Implement timeout handling in client code

**Example:**
```javascript
async function waitForResult(key, maxWait = 30000) {
  const start = Date.now();
  while (Date.now() - start < maxWait) {
    const result = await getResult(key);
    if (result.status === 'COMPLETED') return result;
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error('Timeout waiting for result');
}
```

---

#### Issue: Invalid Idempotency Key Format

**Symptoms:**
- 400 Bad Request response
- Error: "Idempotency key must contain only alphanumeric characters, hyphens, and underscores"

**Causes:**
- Key contains invalid characters (spaces, special chars)
- Key is too long (>255 characters)
- Key is empty or null

**Solutions:**
1. Validate key format before sending request
2. Use only alphanumeric, hyphens, and underscores
3. Keep keys under 255 characters
4. URL-encode if necessary

**Example:**
```javascript
// Valid keys
const validKeys = [
  'payment-123',
  'order_abc_456',
  'webhook-event-789'
];

// Invalid keys
const invalidKeys = [
  'payment 123',      // Space
  'order@abc',        // Special char
  'a'.repeat(256)     // Too long
];
```

---

### Best Practices

#### 1. Idempotency Key Generation

**DO:**
- ✅ Include unique identifiers (user ID, request ID, timestamp)
- ✅ Use consistent format across your application
- ✅ Generate keys on client side for retry consistency
- ✅ Include operation type in key for clarity

**DON'T:**
- ❌ Reuse keys for different operations
- ❌ Include sensitive data in keys
- ❌ Use sequential numbers (predictable)
- ❌ Generate keys on server side (defeats purpose)

**Example:**
```javascript
// Good key generation
function generateIdempotencyKey(operation, userId, requestId) {
  return `${operation}-${userId}-${requestId}-${Date.now()}`;
}

const key = generateIdempotencyKey('payment', 'user-123', 'req-456');
// Result: "payment-user-123-req-456-1708272000000"
```

---

#### 2. TTL Configuration

**Guidelines:**
- Use 24 hours for payment/financial operations
- Use 1 hour for short-lived operations
- Use 7 days for audit/debugging requirements
- Use 1 hour for IN_PROGRESS records (cleanup stale)

**Example:**
```javascript
const TTL_CONFIG = {
  payment: 86400,      // 24 hours
  order: 3600,         // 1 hour
  webhook: 604800,     // 7 days
  inProgress: 3600     // 1 hour
};
```

---

#### 3. Error Handling

**Always handle these scenarios:**
- ✅ 409 Conflict (key already exists)
- ✅ 404 Not Found (key doesn't exist)
- ✅ 202 Accepted (still processing)
- ✅ 400 Bad Request (invalid key format)
- ✅ 500 Internal Server Error (DynamoDB issues)

**Example:**
```javascript
async function safeStoreResult(key, request, response) {
  try {
    await storeResult(key, request, response);
  } catch (error) {
    if (error.statusCode === 409) {
      // Key already exists - get cached result
      return await getResult(key);
    }
    throw error; // Re-throw other errors
  }
}
```

---

#### 4. Monitoring & Observability

**Key Metrics to Track:**
- Idempotency hit rate (cached vs new requests)
- IN_PROGRESS record duration
- TTL expiration rate
- DynamoDB read/write capacity
- Lambda execution time and errors

**CloudWatch Metrics:**
```javascript
// Log idempotency metrics
console.log(JSON.stringify({
  metric: 'idempotency_check',
  key: idempotencyKey,
  exists: checkResult.exists,
  status: checkResult.status,
  duration: Date.now() - startTime
}));
```

---

#### 5. Security Considerations

**DO:**
- ✅ Validate idempotency keys (format, length)
- ✅ Use IAM roles for DynamoDB access
- ✅ Enable DynamoDB encryption at rest
- ✅ Implement rate limiting on endpoints
- ✅ Log all idempotency operations for audit

**DON'T:**
- ❌ Store sensitive data in idempotency keys
- ❌ Expose internal IDs in keys
- ❌ Allow predictable key patterns
- ❌ Skip key validation

---

#### 6. Performance Optimization

**Tips:**
- Use DynamoDB On-Demand billing for variable traffic
- Enable DynamoDB auto-scaling for provisioned mode
- Set appropriate Lambda memory (512 MB recommended)
- Use Lambda reserved concurrency for critical workloads
- Implement client-side caching for frequently checked keys

**Example:**
```javascript
// Client-side cache to reduce DynamoDB calls
const keyCache = new Map();

async function checkIdempotencyWithCache(key) {
  if (keyCache.has(key)) {
    return keyCache.get(key);
  }
  
  const result = await checkIdempotency(key);
  keyCache.set(key, result);
  
  // Expire cache after 5 minutes
  setTimeout(() => keyCache.delete(key), 300000);
  
  return result;
}
```

---

## Support & Contribution

**Issues:** Report issues via GitHub Issues  
**Documentation:** See `/docs` directory for additional guides  
**License:** UNLICENSED (Private)  
**Maintainer:** Diverse Platform Team

---

**Last Updated:** 2026-02-18  
**Component Version:** 1.0.0  
**Node.js Version:** 24.x
