#!/bin/bash
# Example AWS CLI invocations for testing the idempotency service
# Replace FUNCTION_NAME with your actual Lambda function name

FUNCTION_NAME="svc-idempotency-dev"
REGION="us-east-1"

echo "================================================"
echo "Idempotency Service - AWS Lambda Examples"
echo "================================================"
echo ""

# Health check
echo "1. Health Check"
echo "   aws lambda invoke --function-name $FUNCTION_NAME --region $REGION \\"
echo "     --payload '{\"httpMethod\":\"GET\",\"path\":\"/health\"}' \\"
echo "     response.json"
echo ""

# Check idempotency (key doesn't exist)
echo "2. Check Idempotency (New Key)"
echo "   aws lambda invoke --function-name $FUNCTION_NAME --region $REGION \\"
echo "     --payload '{\"httpMethod\":\"POST\",\"path\":\"/check-idempotency\",\"headers\":{\"X-Idempotency-Key\":\"payment-12345\"},\"body\":\"{}\"}' \\"
echo "     response.json"
echo ""

# Store result
echo "3. Store Result"
echo "   aws lambda invoke --function-name $FUNCTION_NAME --region $REGION \\"
echo "     --payload '{\"httpMethod\":\"POST\",\"path\":\"/store-result\",\"headers\":{\"X-Idempotency-Key\":\"payment-12345\"},\"body\":\"{\\\"requestData\\\":{\\\"amount\\\":100,\\\"currency\\\":\\\"USD\\\"},\\\"responseData\\\":{\\\"success\\\":true,\\\"transactionId\\\":\\\"txn-abc123\\\"}}\"}' \\"
echo "     response.json"
echo ""

# Check idempotency (key exists)
echo "4. Check Idempotency (Existing Key)"
echo "   aws lambda invoke --function-name $FUNCTION_NAME --region $REGION \\"
echo "     --payload '{\"httpMethod\":\"POST\",\"path\":\"/check-idempotency\",\"headers\":{\"X-Idempotency-Key\":\"payment-12345\"},\"body\":\"{}\"}' \\"
echo "     response.json"
echo ""

# Get result
echo "5. Get Cached Result"
echo "   aws lambda invoke --function-name $FUNCTION_NAME --region $REGION \\"
echo "     --payload '{\"httpMethod\":\"GET\",\"path\":\"/get-result\",\"queryStringParameters\":{\"idempotencyKey\":\"payment-12345\"}}' \\"
echo "     response.json"
echo ""

# Store result with custom TTL
echo "6. Store Result with Custom TTL (2 hours)"
echo "   aws lambda invoke --function-name $FUNCTION_NAME --region $REGION \\"
echo "     --payload '{\"httpMethod\":\"POST\",\"path\":\"/store-result\",\"headers\":{\"X-Idempotency-Key\":\"payment-67890\"},\"body\":\"{\\\"requestData\\\":{\\\"amount\\\":200},\\\"responseData\\\":{\\\"success\\\":true},\\\"ttlSeconds\\\":7200}\"}' \\"
echo "     response.json"
echo ""

echo "================================================"
echo "To run these commands, uncomment and execute:"
echo "================================================"

# Uncomment to run:
# aws lambda invoke --function-name $FUNCTION_NAME --region $REGION \
#   --payload '{"httpMethod":"GET","path":"/health"}' \
#   response.json && cat response.json && echo ""
