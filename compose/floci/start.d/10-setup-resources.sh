#!/bin/bash

# S3 buckets
#aws s3 mb s3://my-bucket

# SQS queues
#aws sqs create-queue --queue-name my-queue

# The packaging file upload: where the CDP uploader puts a clean file
aws s3 mb s3://waste-submit-packaging-files

# What the CDP uploader itself needs (as its own compose/01-start-localstack.sh): where a file
# waits to be scanned, the scanner's results, its callbacks, and the mock scanner's queue, which
# is told of each file that arrives in quarantine
aws s3 mb s3://cdp-uploader-quarantine
aws sqs create-queue --queue-name cdp-clamav-results
aws sqs create-queue --queue-name cdp-uploader-scan-results-callback.fifo --attributes '{"FifoQueue":"true","ContentBasedDeduplication":"true"}'
aws sqs create-queue --queue-name cdp-uploader-download-requests
aws sqs create-queue --queue-name mock-clamav
aws s3api put-bucket-notification-configuration --bucket cdp-uploader-quarantine --notification-configuration '{"QueueConfigurations": [{"QueueArn": "arn:aws:sqs:eu-west-2:000000000000:mock-clamav","Events": ["s3:ObjectCreated:*"]}]}'
