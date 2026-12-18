import { PDF } from "@/pdfGeneration/pdf";
import { PDFDocument } from "pdf-lib";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand } from "@aws-sdk/lib-dynamodb";
import {
  S3Client,
  ListObjectsV2Command,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  createDefaultLayout,
  getContributorCapacity,
  getPageSizes,
  migrateLayout,
  validateLayout,
} from "@/pdfGeneration/templateLayout";

const awsConfig = {
  region: process.env.REGION,
  credentials: {
    accessKeyId: process.env.ACCESS_KEY,
    secretAccessKey: process.env.SECRET_ACCESS_KEY,
  },
};
const s3Client = new S3Client(awsConfig);
const docClient = DynamoDBDocumentClient.from(new DynamoDBClient(awsConfig));

async function getSelectedTemplate(templateId) {
  let template;
  if (templateId === "default") {
    template = {
      id: "default",
      key: "template/base_sheet.pdf",
      layoutStatus: "ready",
    };
  } else {
    const result = await docClient.send(
      new GetCommand({
        TableName: "split_sheet_generator.V1",
        Key: { objectType: "template", id: templateId },
      }),
    );
    template = result.Item;
    if (!template || template.layoutStatus !== "ready" || !template.layout) {
      return null;
    }
  }

  const object = await s3Client.send(
    new GetObjectCommand({
      Bucket: process.env.BUCKET_NAME,
      Key: template.key,
    }),
  );
  const pdf = await PDFDocument.load(await object.Body.transformToByteArray());
  const pageSizes = getPageSizes(pdf.getPages());
  const layout =
    templateId === "default"
      ? createDefaultLayout(pageSizes)
      : migrateLayout(template.layout);
  if (validateLayout(layout, pageSizes, { requireComplete: true }).length) {
    return null;
  }
  return { ...template, layout };
}

async function createSheet(req, res) {
  const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
  const {
    songTitle,
    templateId,
    title,
    key,
    bpm,
    contributors: contributorItems,
  } = body;

  if (typeof templateId !== "string" || !templateId) {
    return res.status(400).json({ error: "Choose a split sheet template." });
  }
  const selectedContributors = Array.isArray(contributorItems)
    ? contributorItems.filter(
        (item) => item?.artist && ["producer", "artist"].includes(item.role),
      )
    : [];
  if (
    !selectedContributors.length ||
    selectedContributors.length !== contributorItems?.length
  ) {
    return res
      .status(400)
      .json({ error: "Add at least one valid contributor." });
  }
  const selectedProducers = selectedContributors
    .filter(({ role }) => role === "producer")
    .map(({ artist }) => artist);
  const selectedWriters = selectedContributors
    .filter(({ role }) => role === "artist")
    .map(({ artist }) => artist);

  const selectedTemplate = await getSelectedTemplate(templateId);
  if (!selectedTemplate) {
    return res
      .status(400)
      .json({ error: "Choose a template with a complete, saved layout." });
  }

  const contributors = selectedContributors.map(({ artist, percentage }) => ({
    artist,
    percentage,
  }));
  const contributorCapacity = getContributorCapacity(selectedTemplate.layout);
  if (contributors.length > contributorCapacity) {
    return res.status(400).json({
      error: `This template has ${contributorCapacity} configured contributor slots, but ${contributors.length} contributors were selected.`,
    });
  }

  const pdf = new PDF();
  await pdf.downloadTemplate(selectedTemplate.key, selectedTemplate.layout);

  pdf.drawText("title", title);
  pdf.drawText("key", key);
  pdf.drawText("bpm", bpm);

  const producerNames = selectedProducers.map(
    (producer) => producer.artistName,
  );
  const writerNames = selectedWriters.map((writer) => writer.artistName);
  pdf.drawText("producers", producerNames.join(" & "));
  pdf.drawText("artists", writerNames.join(" & "));

  const contributorPercentages = contributors.map(({ artist, percentage }) => [
    artist,
    percentage,
  ]);

  const getPercentagesList = (field) =>
    contributorPercentages
      .map(
        ([contributor, percentage]) => `${contributor[field]} ${percentage}%`,
      )
      .join(", ");

  pdf.drawText(
    "compositionPublishingPercent",
    getPercentagesList("writerName"),
  );
  pdf.drawText("songwriterPercent", getPercentagesList("writerName"));
  pdf.drawText("publisherPercent", getPercentagesList("publisherName"));
  pdf.drawText("masterRecordingPercent", getPercentagesList("writerName"));

  contributorPercentages.forEach(([artist, percentage], contributorIndex) => {
    const writeContributorField = (fieldId, value) =>
      pdf.drawText(`contributor.${fieldId}`, value, contributorIndex);
    writeContributorField("writerName", artist.writerName);
    writeContributorField("writerPRO", artist.writerPRO);
    writeContributorField("writerIPI", artist.writerIPI);
    writeContributorField("writerPercentage", percentage);
    writeContributorField("publisherName", artist.publisherName);
    writeContributorField("publisherPRO", artist.publisherPRO);
    writeContributorField("publisherIPI", artist.publisherIPI);
    writeContributorField("publisherPercentage", percentage);
    writeContributorField("masterPercentage", percentage);
    writeContributorField("artistEmail", artist.id);
    writeContributorField("artistPhone", artist.phone);
    writeContributorField("signatureName", artist.writerName);
  });

  const arrayBuffer = await pdf.save(songTitle);
  res.status(200).send(arrayBuffer);
}

async function listSheets(req, res) {
  const command = new ListObjectsV2Command({
    Bucket: process.env.BUCKET_NAME,
    Prefix: "sheets/",
  });
  const { Contents } = await s3Client.send(command);

  const pdfFiles = Contents.filter((obj) => obj.Key !== "sheets/").map(
    (obj) => {
      const strippedFileName = obj.Key.replace("sheets/", "").replace(
        ".pdf",
        "",
      );
      return {
        key: obj.Key,
        name: strippedFileName,
        timeCreated: obj.LastModified,
      };
    },
  );
  res.status(200).json(pdfFiles);
}

async function downloadSheet(req, res) {
  const command = new GetObjectCommand({
    Bucket: process.env.BUCKET_NAME,
    Key: req.query.key,
  });
  const url = await getSignedUrl(s3Client, command, { expiresIn: 3600 });
  res.status(200).json({ url });
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    if (req.query?.key) {
      await downloadSheet(req, res);
    } else {
      await listSheets(req, res);
    }
  }

  if (req.method === "POST") {
    await createSheet(req, res);
  }
}
