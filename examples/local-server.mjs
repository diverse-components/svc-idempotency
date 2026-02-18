/**
 * Local Development Server
 * 
 * Run the Lambda function locally for development and testing.
 * Simulates API Gateway Lambda Proxy Integration.
 * 
 * Usage: npm run local
 * Then visit: http://localhost:3000
 */

import express from 'express';
import { handler } from '../src/index.mjs';

const app = express();
const PORT = process.env.PORT || 3000;

// Set environment variables for local testing
process.env.IDEMPOTENCY_TABLE_NAME = process.env.IDEMPOTENCY_TABLE_NAME || 'idempotency-keys-local';
process.env.AWS_REGION = process.env.AWS_REGION || 'us-east-1';

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request logging
app.use((req, res, next) => {
  console.log(`${req.method} ${req.path}`);
  next();
});

// Convert Express request to Lambda event format
function createLambdaEvent(req) {
  return {
    httpMethod: req.method,
    path: req.path,
    headers: req.headers,
    queryStringParameters: Object.keys(req.query).length > 0 ? req.query : null,
    body: req.body && Object.keys(req.body).length > 0 ? JSON.stringify(req.body) : null,
    requestContext: {
      requestId: `local-${Date.now()}`,
      stage: 'local',
      identity: {
        sourceIp: req.ip
      }
    }
  };
}

// Create Lambda context
function createLambdaContext() {
  const requestId = `local-${Date.now()}-${Math.random().toString(36).substring(7)}`;
  return {
    requestId,
    functionName: 'svc-idempotency-local',
    functionVersion: '$LATEST',
    memoryLimitInMB: '128',
    logGroupName: '/aws/lambda/svc-idempotency-local',
    logStreamName: `2026/02/18/[$LATEST]${requestId}`,
    invokedFunctionArn: 'arn:aws:lambda:us-east-1:000000000000:function:svc-idempotency-local',
    awsRequestId: requestId,
    getRemainingTimeInMillis: () => 30000
  };
}

// Catch-all route - forward to Lambda handler
app.all('*', async (req, res) => {
  try {
    const event = createLambdaEvent(req);
    const context = createLambdaContext();
    
    console.log('\n📨 Lambda Event:', JSON.stringify(event, null, 2));
    
    const response = await handler(event, context);
    
    console.log('📤 Lambda Response:', JSON.stringify(response, null, 2));
    
    // Set headers
    if (response.headers) {
      Object.entries(response.headers).forEach(([key, value]) => {
        res.setHeader(key, value);
      });
    }
    
    // Send response
    res.status(response.statusCode).send(response.body);
    
  } catch (error) {
    console.error('❌ Error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: error.message,
      stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
});

// Start server
app.listen(PORT, () => {
  console.log('\n🚀 Local Lambda Server Started');
  console.log(`   URL: http://localhost:${PORT}`);
  console.log(`   Environment: local development`);
  console.log(`   DynamoDB Table: ${process.env.IDEMPOTENCY_TABLE_NAME}`);
  console.log('\n📚 Available Endpoints:');
  console.log('   GET  /health              - Health check');
  console.log('   POST /check-idempotency   - Check if key exists');
  console.log('   POST /store-result        - Store idempotency result');
  console.log('   GET  /get-result          - Get cached result');
  console.log('\n💡 Example requests:');
  console.log(`   curl http://localhost:${PORT}/health`);
  console.log(`   curl -X POST http://localhost:${PORT}/check-idempotency -H "X-Idempotency-Key: test-123" -H "Content-Type: application/json" -d '{}'`);
  console.log(`   curl -X POST http://localhost:${PORT}/store-result -H "X-Idempotency-Key: test-123" -H "Content-Type: application/json" -d '{"requestData":{"action":"payment"},"responseData":{"success":true}}'`);
  console.log(`   curl "http://localhost:${PORT}/get-result?idempotencyKey=test-123"`);
  console.log('\nPress Ctrl+C to stop\n');
});
