// All settings come from environment variables (see .env.example at the project root).

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable: ${name}`);
  }
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 3000),

  databaseUrl: required("DATABASE_URL"),
  redisUrl: required("REDIS_URL"),

  awsRegion: process.env.AWS_REGION ?? "us-east-1",
  queueUrl: required("QUEUE_URL"),
  bucketName: required("BUCKET_NAME"),

  // Only set locally, to point the AWS SDK at ElasticMQ / S3Mock instead of real AWS.
  sqsEndpoint: process.env.SQS_ENDPOINT,
  // Used only to build download links, so it must be reachable from the user's browser.
  s3EndpointForLinks: process.env.S3_ENDPOINT_FOR_LINKS,

  downloadLinkSeconds: 15 * 60, // download links expire after 15 minutes
};
