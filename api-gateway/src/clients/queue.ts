// Sends document jobs to the SQS queue. The Python worker reads them.
import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";
import { config } from "../config.js";

const sqs = new SQSClient({
  region: config.awsRegion,
  endpoint: config.sqsEndpoint, // undefined in production = real AWS
});

export async function sendDocumentJob(documentId: string): Promise<void> {
  await sqs.send(
    new SendMessageCommand({
      QueueUrl: config.queueUrl,
      MessageBody: JSON.stringify({ documentId }),
    }),
  );
}
