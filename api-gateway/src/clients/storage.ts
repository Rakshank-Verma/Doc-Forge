// Creates temporary download links for finished PDFs stored in S3.
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { config } from "../config.js";

const s3 = new S3Client({
  region: config.awsRegion,
  endpoint: config.s3EndpointForLinks, // undefined in production = real AWS
  forcePathStyle: Boolean(config.s3EndpointForLinks), // local S3Mock needs path-style URLs
});

export async function createDownloadLink(fileKey: string): Promise<string> {
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: config.bucketName, Key: fileKey }), {
    expiresIn: config.downloadLinkSeconds,
  });
}
