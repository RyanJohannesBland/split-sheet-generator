import { PDFDocument } from "pdf-lib";
import { getTextFormatting } from "@/pdfGeneration/textFormatting";
import { resolvePlacement } from "@/pdfGeneration/templateLayout";
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";

class PDF {
  constructor() {
    this.pdf = null;
    this.pages = null;
    this.layout = null;
    this.s3Client = new S3Client({
      region: process.env.REGION,
      credentials: {
        accessKeyId: process.env.ACCESS_KEY,
        secretAccessKey: process.env.SECRET_ACCESS_KEY,
      },
    });
  }

  async downloadTemplate(templateKey = "template/base_sheet.pdf", layout) {
    const getCommand = new GetObjectCommand({
      Bucket: process.env.BUCKET_NAME,
      Key: templateKey,
    });
    const { Body } = await this.s3Client.send(getCommand);
    const pdfData = await Body.transformToByteArray();
    const pdfDoc = await PDFDocument.load(pdfData);
    this.pdf = pdfDoc;
    this.pages = pdfDoc.getPages();
    this.layout = layout;
  }

  drawText(section, text, contributorIndex = null) {
    if (typeof text === "number") {
      text = text.toString();
    } else if (text == null) {
      text = "N/A";
    }

    const placement = resolvePlacement(this.layout, section, contributorIndex);
    if (!placement) {
      throw new Error(
        `Missing template placement for ${section}${contributorIndex === null ? "" : ` in contributor slot ${contributorIndex + 1}`}`,
      );
    }
    const sectionForFormatting =
      contributorIndex === null
        ? section
        : section === "contributor.signatureName"
          ? "contributorSignature1"
          : `ownership${section.split(".")[1][0].toUpperCase()}${section.split(".")[1].slice(1)}1`;
    const formatting = getTextFormatting(
      sectionForFormatting,
      String(text),
      placement.fontSize,
      placement.wrapAfter,
    );
    const lines = formatting.text.split("\n");
    const getPdfCoordinates = (linePlacement) => {
      const page = this.pages[linePlacement.page - 1];
      const pageSize = page?.getSize();
      if (!pageSize)
        throw new Error(
          `Template placement references missing page ${linePlacement.page}.`,
        );
      const rotation = ((page.getRotation().angle % 360) + 360) % 360;
      if (rotation === 90)
        return {
          x: (1 - linePlacement.y) * pageSize.width,
          y: linePlacement.x * pageSize.height,
        };
      if (rotation === 180)
        return {
          x: (1 - linePlacement.x) * pageSize.width,
          y: linePlacement.y * pageSize.height,
        };
      if (rotation === 270)
        return {
          x: linePlacement.y * pageSize.width,
          y: (1 - linePlacement.x) * pageSize.height,
        };
      return {
        x: linePlacement.x * pageSize.width,
        y: (1 - linePlacement.y) * pageSize.height,
      };
    };

    lines.forEach((line, index) => {
      const linePlacement =
        index === 1 && placement.secondLine
          ? placement.secondLine
          : index === 0
            ? placement
            : { ...placement, y: placement.y + index * 0.025 };
      const coordinates = getPdfCoordinates(linePlacement);
      this.pages[linePlacement.page - 1].drawText(line, {
        ...coordinates,
        size: linePlacement.fontSize || formatting.size,
      });
    });
  }

  async save(songTitle) {
    const pdfBytes = await this.pdf.save();
    const arrayBuffer = Buffer.from(pdfBytes);

    let Key;
    if (process.env.ENVIRONMENT === "local") {
      Key = `testing/${songTitle}.pdf`;
    } else {
      Key = `sheets/${songTitle}.pdf`;
    }

    const command = new PutObjectCommand({
      Bucket: process.env.BUCKET_NAME,
      Key,
      Body: pdfBytes,
    });
    await this.s3Client.send(command);

    return arrayBuffer;
  }
}

export { PDF };
