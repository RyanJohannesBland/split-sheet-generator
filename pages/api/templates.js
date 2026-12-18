import { randomUUID } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { PDFDocument } from "pdf-lib";
import {
  createDefaultLayout,
  createEmptyLayout,
  getPageSizes,
  LAYOUT_VERSION,
  migrateLayout,
  validateLayout,
} from "@/pdfGeneration/templateLayout";

const TABLE_NAME = "split_sheet_generator.V1";
const MAX_PDF_SIZE = 10 * 1024 * 1024;

const awsRegion = process.env.REGION || process.env.AWS_REGION;
const credentials =
  process.env.ACCESS_KEY && process.env.SECRET_ACCESS_KEY
    ? {
        accessKeyId: process.env.ACCESS_KEY,
        secretAccessKey: process.env.SECRET_ACCESS_KEY,
      }
    : undefined;
const dbClient = new DynamoDBClient({
  region: awsRegion,
  credentials,
});
const docClient = DynamoDBDocumentClient.from(dbClient);
const s3Client = new S3Client({
  region: awsRegion,
  credentials,
});

function missingAwsConfiguration() {
  return [
    ...(!awsRegion ? ["REGION (or AWS_REGION)"] : []),
    ...(!process.env.BUCKET_NAME ? ["BUCKET_NAME"] : []),
  ];
}

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "14mb",
    },
  },
};

async function listTemplates(res) {
  const templates = [
    {
      id: "default",
      name: "Default Template",
      key: "template/base_sheet.pdf",
      createdAt: null,
      layoutStatus: "ready",
      layoutVersion: LAYOUT_VERSION,
    },
  ];
  let lastEvaluatedKey;

  do {
    const result = await docClient.send(
      new QueryCommand({
        TableName: TABLE_NAME,
        KeyConditionExpression: "objectType = :objectType",
        ExpressionAttributeValues: { ":objectType": "template" },
        ExclusiveStartKey: lastEvaluatedKey,
      }),
    );
    templates.push(...(result.Items || []));
    lastEvaluatedKey = result.LastEvaluatedKey;
  } while (lastEvaluatedKey);

  const publicTemplates = templates.map((template) => ({
    id: template.id,
    name: template.name,
    key: template.key,
    createdAt: template.createdAt || null,
    layoutStatus:
      template.id === "default"
        ? "ready"
        : template.layoutStatus === "ready" && template.layout
          ? "ready"
          : "draft",
    layoutVersion:
      template.layout?.version || template.layoutVersion || LAYOUT_VERSION,
  }));

  publicTemplates.sort((a, b) => {
    if (a.id === "default") return -1;
    if (b.id === "default") return 1;
    return a.name.localeCompare(b.name);
  });
  res.status(200).json(publicTemplates);
}

async function getTemplate(req, res) {
  const { id } = req.query;
  if (typeof id !== "string" || !id) {
    return res.status(400).json({ error: "A template ID is required." });
  }

  let template;
  if (id === "default") {
    template = {
      id: "default",
      name: "Default Template",
      key: "template/base_sheet.pdf",
      layoutStatus: "ready",
    };
  } else {
    const result = await docClient.send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: { objectType: "template", id },
      }),
    );
    template = result.Item;
    if (!template)
      return res.status(404).json({ error: "Template not found." });
  }

  const object = await s3Client.send(
    new GetObjectCommand({
      Bucket: process.env.BUCKET_NAME,
      Key: template.key,
    }),
  );
  const bytes = await object.Body.transformToByteArray();
  const pdf = await PDFDocument.load(bytes);
  const pageSizes = getPageSizes(pdf.getPages());

  const layout =
    id === "default"
      ? createDefaultLayout(pageSizes)
      : template.layout
        ? migrateLayout(template.layout)
        : createEmptyLayout(pageSizes);
  return res.status(200).json({
    id: template.id,
    name: template.name,
    key: template.key,
    createdAt: template.createdAt || null,
    layoutStatus:
      id === "default"
        ? "ready"
        : template.layoutStatus === "ready" && template.layout
          ? "ready"
          : "draft",
    layoutVersion:
      template.layout?.version || template.layoutVersion || LAYOUT_VERSION,
    layout,
    pageSizes,
    previewUrl: `/api/templates?pdf=${encodeURIComponent(id)}`,
    readOnly: id === "default",
  });
}

async function getTemplatePdf(req, res) {
  const { pdf: id } = req.query;
  let key;
  if (id === "default") {
    key = "template/base_sheet.pdf";
  } else if (typeof id === "string" && id) {
    const result = await docClient.send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: { objectType: "template", id },
      }),
    );
    if (!result.Item)
      return res.status(404).json({ error: "Template not found." });
    key = result.Item.key;
  } else {
    return res.status(400).json({ error: "A template ID is required." });
  }

  const object = await s3Client.send(
    new GetObjectCommand({ Bucket: process.env.BUCKET_NAME, Key: key }),
  );
  const bytes = await object.Body.transformToByteArray();
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Length", bytes.byteLength);
  res.setHeader("Cache-Control", "private, max-age=300");
  return res.status(200).send(Buffer.from(bytes));
}

async function saveTemplateLayout(req, res) {
  const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
  const { id, layout } = body || {};
  if (typeof id !== "string" || !id || id === "default") {
    return res
      .status(400)
      .json({ error: "The built-in template cannot be edited." });
  }

  const result = await docClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: { objectType: "template", id },
    }),
  );
  const template = result.Item;
  if (!template) return res.status(404).json({ error: "Template not found." });

  const object = await s3Client.send(
    new GetObjectCommand({
      Bucket: process.env.BUCKET_NAME,
      Key: template.key,
    }),
  );
  const pdf = await PDFDocument.load(await object.Body.transformToByteArray());
  const pageSizes = getPageSizes(pdf.getPages());
  const activate = body?.activate === true;
  const errors = validateLayout(layout, pageSizes, {
    requireComplete: activate,
  });
  if (errors.length) {
    return res
      .status(400)
      .json({ error: "Layout is incomplete or invalid.", details: errors });
  }

  await docClient.send(
    new PutCommand({
      TableName: TABLE_NAME,
      Item: {
        ...template,
        layout,
        layoutVersion: layout.version,
        layoutStatus: activate ? "ready" : "draft",
        updatedAt: new Date().toISOString(),
      },
    }),
  );
  return res
    .status(200)
    .json({ id, layoutStatus: activate ? "ready" : "draft" });
}

async function uploadTemplate(req, res) {
  const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const fileData = body?.fileData;

  if (!name || name.length > 100) {
    return res
      .status(400)
      .json({ error: "Enter a template name (up to 100 characters)." });
  }
  if (
    typeof fileData !== "string" ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(fileData)
  ) {
    return res.status(400).json({ error: "Upload a valid PDF file." });
  }

  const pdfBytes = Buffer.from(fileData, "base64");
  if (pdfBytes.length > MAX_PDF_SIZE) {
    return res
      .status(413)
      .json({ error: "PDF files must be 10 MB or smaller." });
  }
  if (!pdfBytes.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
    return res
      .status(400)
      .json({ error: "The uploaded file is not a valid PDF." });
  }
  let pdf;
  try {
    pdf = await PDFDocument.load(pdfBytes);
  } catch {
    return res
      .status(400)
      .json({ error: "The uploaded PDF could not be opened." });
  }

  const id = randomUUID();
  const key = `template/${id}.pdf`;
  await s3Client.send(
    new PutObjectCommand({
      Bucket: process.env.BUCKET_NAME,
      Key: key,
      Body: pdfBytes,
      ContentType: "application/pdf",
    }),
  );

  const template = {
    objectType: "template",
    id,
    name,
    key,
    createdAt: new Date().toISOString(),
  };
  try {
    await docClient.send(
      new PutCommand({
        TableName: TABLE_NAME,
        Item: {
          ...template,
          layout: createEmptyLayout(getPageSizes(pdf.getPages())),
          layoutVersion: LAYOUT_VERSION,
          layoutStatus: "draft",
        },
      }),
    );
  } catch (error) {
    await s3Client.send(
      new DeleteObjectCommand({ Bucket: process.env.BUCKET_NAME, Key: key }),
    );
    throw error;
  }

  res.status(201).json({
    id: template.id,
    name: template.name,
    key: template.key,
    createdAt: template.createdAt,
  });
}

export default async function handler(req, res) {
  const missingConfiguration = missingAwsConfiguration();
  if (missingConfiguration.length) {
    return res.status(503).json({
      error: `Template storage is not configured. Set ${missingConfiguration.join(" and ")} in .env.local. For local AWS authentication, configure ACCESS_KEY and SECRET_ACCESS_KEY or an AWS profile.`,
    });
  }
  try {
    if (req.method === "GET" && req.query?.id) {
      return await getTemplate(req, res);
    }
    if (req.method === "GET" && req.query?.pdf) {
      return await getTemplatePdf(req, res);
    }
    if (req.method === "GET") {
      return await listTemplates(res);
    }
    if (req.method === "PUT") {
      return await saveTemplateLayout(req, res);
    }
    if (req.method === "POST") {
      return await uploadTemplate(req, res);
    }
    res.setHeader("Allow", ["GET", "POST"]);
    return res.status(405).json({ error: "Method not allowed." });
  } catch (error) {
    console.error("Template API error:", error);
    return res.status(500).json({ error: "Unable to process templates." });
  }
}
