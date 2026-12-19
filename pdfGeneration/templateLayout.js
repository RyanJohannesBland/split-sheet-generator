import { getTextLocation } from "@/pdfGeneration/textLocation";

export const LAYOUT_VERSION = 3;

export const CONTRIBUTOR_FIELDS = [
  ["writerName", "Writer name"],
  ["writerPRO", "Writer affiliation (PRO)"],
  ["writerIPI", "Writer IPI"],
  ["writerPercentage", "Writer percentage"],
  ["publisherName", "Publisher name"],
  ["publisherPRO", "Publisher affiliation (PRO)"],
  ["publisherIPI", "Publisher IPI"],
  ["publisherPercentage", "Publisher percentage"],
  ["masterPercentage", "Master percentage"],
  ["artistEmail", "Artist email"],
  ["artistPhone", "Artist phone"],
  ["signatureName", "Signature name"],
];

const LEGACY_FIELD_IDS = {
  writers: "artists",
  writerNamePercentages1: "compositionPublishingPercent",
  writerNamePercentages2: "songwriterPercent",
  publisherNamePercentages: "publisherPercent",
  writerNamePercentages3: "masterRecordingPercent",
};

export const SINGLE_FIELDS = [
  ["title", "Song title"],
  ["key", "Key"],
  ["bpm", "BPM"],
  ["producers", "Producer(s)"],
  ["artists", "Artist(s)"],
  ["compositionPublishingPercent", "Composition (Publishing) ownership %"],
  ["songwriterPercent", "Songwriter %"],
  ["publisherPercent", "Publisher %"],
  ["masterRecordingPercent", "Sound Recording (Master) ownership %"],
];

// Default maximum characters per line for each field. These match how much
// text the generator already fit on a line at each field's default font size
// (11 pt for fixed fields and signatures, 10 pt for other contributor fields),
// so existing templates keep producing the same sheets. Users can override
// them per field, and per line for fields that wrap onto a second line.
export const DEFAULT_MAX_CHARS = {
  title: 31,
  key: 6,
  bpm: 6,
  producers: 56,
  artists: 58,
  compositionPublishingPercent: 64,
  songwriterPercent: 49,
  publisherPercent: 49,
  masterRecordingPercent: 64,
  "contributor.writerName": 28,
  "contributor.writerPRO": 24,
  "contributor.writerIPI": 20,
  "contributor.writerPercentage": 4,
  "contributor.publisherName": 25,
  "contributor.publisherPRO": 23,
  "contributor.publisherIPI": 20,
  "contributor.publisherPercentage": 4,
  "contributor.masterPercentage": 4,
  "contributor.artistEmail": 26,
  "contributor.artistPhone": 26,
  "contributor.signatureName": 18,
};

export const MAX_CHARS_LIMIT = 500;

// A field's text can be placed on up to this many lines: the placement itself
// plus up to MAX_LINES - 1 entries in placement.extraLines.
export const MAX_LINES = 5;

// Every line a field defines, first line first. Older layouts stored at most
// one extra line as placement.secondLine.
export function getDefinedLines(placement) {
  if (!placement) return [];
  const extraLines = Array.isArray(placement.extraLines)
    ? placement.extraLines
    : placement.secondLine
      ? [placement.secondLine]
      : [];
  return [placement, ...extraLines];
}

// Maximum characters for each line a field defines. fieldId is a
// FIELD_CATALOG id such as "title" or "contributor.writerName". A line with no
// limit of its own uses the previous line's. Older layouts stored a single
// wrapAfter for wrapped fields; it still applies until the user sets limits.
export function getLineLimits(fieldId, placement) {
  const limits = [];
  for (const [index, line] of getDefinedLines(placement || {}).entries()) {
    limits.push(
      index === 0
        ? (line.maxChars ?? line.wrapAfter ?? DEFAULT_MAX_CHARS[fieldId] ?? 40)
        : (line.maxChars ?? limits[index - 1]),
    );
  }
  return limits;
}

// Where each line of a field's text goes. Lines past the ones the field
// defines continue below the last defined line, one line height apart.
export function getLinePlacements(layout, placement, lineCount) {
  const defined = getDefinedLines(placement);
  const last = defined.at(-1);
  const pageHeight = layout?.pageSizes?.[last.page - 1]?.height || 792;
  const lineStep = ((last.fontSize || 11) * 1.2) / pageHeight;
  return Array.from({ length: lineCount }, (_, index) =>
    index < defined.length
      ? defined[index]
      : {
          ...last,
          y: Math.min(1, last.y + (index - defined.length + 1) * lineStep),
        },
  );
}

export const FIELD_CATALOG = [
  ...SINGLE_FIELDS.map(([id, label]) => ({ id, label, kind: "single" })),
  ...CONTRIBUTOR_FIELDS.map(([fieldId, label]) => ({
    id: `contributor.${fieldId}`,
    label,
    kind: "contributor",
    fieldId,
  })),
];

export function getPageSizes(pdfPages) {
  return pdfPages.map((page) => {
    const { width, height } = page.getSize();
    const rotation = ((page.getRotation().angle % 360) + 360) % 360;
    const isQuarterTurn = rotation === 90 || rotation === 270;
    return {
      width: isQuarterTurn ? height : width,
      height: isQuarterTurn ? width : height,
      rotation,
    };
  });
}

export function createEmptyLayout(pageSizes) {
  return {
    version: LAYOUT_VERSION,
    coordinateSystem: "normalized-top-left",
    pageSizes,
    fields: {},
    contributors: [],
  };
}

export function migrateLayout(layout) {
  if (!layout || layout.version === LAYOUT_VERSION) return layout;
  if (layout.version === 1) {
    const fields = { ...(layout.fields || {}) };
    for (const [legacyId, currentId] of Object.entries(LEGACY_FIELD_IDS)) {
      if (fields[legacyId] && !fields[currentId])
        fields[currentId] = fields[legacyId];
      delete fields[legacyId];
    }
    delete fields["agree-er1"];
    delete fields["agree-er2"];
    layout = { ...layout, version: 2, fields };
  }
  if (layout.version !== 2) return layout;

  const capacity = Math.min(
    getLegacyGroupCapacity(layout, "ownership"),
    getLegacyGroupCapacity(layout, "signatures"),
  );
  const contributors = Array.from({ length: capacity }, (_, index) => {
    const fields = {};
    for (const [fieldId] of CONTRIBUTOR_FIELDS) {
      const legacyFieldId =
        fieldId === "signatureName"
          ? "signatures.writerName"
          : `ownership.${fieldId}`;
      const placement = resolveLegacyPlacement(layout, legacyFieldId, index);
      if (placement) fields[fieldId] = placement;
    }
    return { id: `contributor-${index + 1}`, fields };
  });
  const migratedLayout = { ...layout };
  delete migratedLayout.groups;
  return { ...migratedLayout, version: LAYOUT_VERSION, contributors };
}

export function createDefaultLayout(pageSizes) {
  const layout = createEmptyLayout(pageSizes);
  const dimensions = (page) => pageSizes[page - 1];

  for (const [section] of SINGLE_FIELDS) {
    let location;
    try {
      location = getTextLocation(section);
    } catch {
      continue;
    }
    const [page, x, y] = location;
    const size = dimensions(page);
    if (!size) continue;
    layout.fields[section] = {
      page,
      x: x / size.width,
      y: 1 - y / size.height,
      fontSize: 11,
    };
  }

  const contributorCount = 4;
  layout.contributors = Array.from({ length: contributorCount }, (_, index) => {
    const row = index + 1;
    const fields = {};
    for (const [fieldId] of CONTRIBUTOR_FIELDS) {
      const locationId =
        fieldId === "signatureName"
          ? `contributorSignature${row}`
          : `ownership${fieldId[0].toUpperCase()}${fieldId.slice(1)}${row}`;
      try {
        const [page, x, y] = getTextLocation(locationId);
        const size = dimensions(page);
        if (size)
          fields[fieldId] = {
            page,
            x: x / size.width,
            y: 1 - y / size.height,
            fontSize: fieldId === "signatureName" ? 11 : 10,
          };
      } catch {
        // The default PDF may not define every optional contributor field.
      }
    }
    return { id: `contributor-${row}`, fields };
  });

  return layout;
}

export function validateLayout(
  layout,
  pageSizes,
  { requireComplete = false } = {},
) {
  const errors = [];
  if (!layout || layout.version !== LAYOUT_VERSION) {
    return ["Unsupported or missing layout version."];
  }
  if (!Array.isArray(pageSizes) || pageSizes.length === 0) {
    return ["Template has no pages."];
  }
  if (
    layout.coordinateSystem !== "normalized-top-left" ||
    !Array.isArray(layout.pageSizes) ||
    layout.pageSizes.length !== pageSizes.length ||
    layout.pageSizes.some(
      (size, index) =>
        !size ||
        Math.abs(size.width - pageSizes[index].width) > 0.1 ||
        Math.abs(size.height - pageSizes[index].height) > 0.1 ||
        (size.rotation || 0) !== (pageSizes[index].rotation || 0),
    )
  ) {
    errors.push("Layout page dimensions do not match the template PDF.");
  }

  const fields = isRecord(layout.fields) ? layout.fields : {};
  for (const [fieldId, placement] of Object.entries(fields)) {
    if (!SINGLE_FIELDS.some(([id]) => id === fieldId)) {
      errors.push(`Unknown field: ${fieldId}`);
      continue;
    }
    if (
      !isValidPlacement(placement, pageSizes) ||
      (placement.wrapAfter !== undefined &&
        (!Number.isInteger(placement.wrapAfter) ||
          placement.wrapAfter < 10 ||
          placement.wrapAfter > 500)) ||
      !hasValidLines(placement, pageSizes)
    ) {
      errors.push(`Invalid placement: ${fieldId}`);
    }
  }

  const contributors = Array.isArray(layout.contributors)
    ? layout.contributors
    : [];
  if (requireComplete && contributors.length === 0) {
    errors.push("Add at least one contributor slot.");
  }
  if (contributors.length > 50)
    errors.push("A template cannot contain more than 50 contributor slots.");
  for (const [index, contributor] of contributors.entries()) {
    if (
      !isRecord(contributor) ||
      typeof contributor.id !== "string" ||
      !contributor.id
    ) {
      errors.push(`Invalid contributor slot ${index + 1}.`);
      continue;
    }
    const contributorFields = isRecord(contributor.fields)
      ? contributor.fields
      : {};
    for (const [fieldId, placement] of Object.entries(contributorFields)) {
      if (!CONTRIBUTOR_FIELDS.some(([id]) => id === fieldId)) {
        errors.push(`Unknown contributor field: ${fieldId}`);
      } else if (!hasValidLines(placement, pageSizes)) {
        errors.push(`Invalid placement: contributor ${index + 1} ${fieldId}`);
      }
    }
    if (requireComplete) {
      for (const [fieldId, label] of CONTRIBUTOR_FIELDS) {
        if (!contributorFields[fieldId])
          errors.push(`Place ${label} for contributor ${index + 1}.`);
      }
    }
  }

  if (requireComplete) {
    for (const [fieldId, label] of SINGLE_FIELDS) {
      if (!fields[fieldId]) errors.push(`Place ${label}.`);
    }
  }
  return [...new Set(errors)];
}

function isNormalized(value) {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

// Checks the placement and every extra line it defines.
function hasValidLines(placement, pageSizes) {
  if (!isRecord(placement)) return false;
  if (
    placement.extraLines !== undefined &&
    (!Array.isArray(placement.extraLines) ||
      placement.extraLines.length > MAX_LINES - 1)
  )
    return false;
  if (placement.secondLine && !isValidLine(placement.secondLine, pageSizes))
    return false;
  return getDefinedLines(placement).every((line) =>
    isValidLine(line, pageSizes),
  );
}

function isValidLine(line, pageSizes) {
  return isValidPlacement(line, pageSizes) && isValidMaxChars(line.maxChars);
}

function isValidMaxChars(value) {
  return (
    value === undefined ||
    (Number.isInteger(value) && value >= 1 && value <= MAX_CHARS_LIMIT)
  );
}

function validFontSize(value) {
  return Number.isFinite(value) && value >= 4 && value <= 72;
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isValidPlacement(placement, pageSizes) {
  return (
    Number.isInteger(placement?.page) &&
    !!pageSizes[placement.page - 1] &&
    isNormalized(placement.x) &&
    isNormalized(placement.y) &&
    validFontSize(placement.fontSize)
  );
}

export function resolvePlacement(layout, fieldId, contributorIndex = null) {
  if (contributorIndex === null) return layout.fields?.[fieldId] || null;
  if (!Number.isInteger(contributorIndex) || contributorIndex < 0) return null;
  const [, subFieldId] = fieldId.split(".");
  return layout.contributors?.[contributorIndex]?.fields?.[subFieldId] || null;
}

export function getContributorCapacity(layout) {
  return layout.contributors?.length || 0;
}

function getLegacyGroupCapacity(layout, groupId) {
  const group = layout.groups?.[groupId];
  return group
    ? (group.pageStarts || []).reduce(
        (total, pageStart) => total + (pageStart.rows || group.rowsPerPage),
        0,
      )
    : 0;
}

function resolveLegacyPlacement(layout, fieldId, repeatIndex) {
  const [groupId, subFieldId] = fieldId.split(".");
  const group = layout.groups?.[groupId];
  const placement = group?.fields?.[subFieldId];
  if (!group || !placement || !Number.isInteger(repeatIndex) || repeatIndex < 0)
    return null;
  let remaining = repeatIndex;
  for (const pageStart of group.pageStarts || []) {
    const rows = pageStart.rows || group.rowsPerPage;
    if (remaining < rows) {
      return {
        page: pageStart.page,
        x: placement.x,
        y: pageStart.y + placement.yOffset + remaining * group.rowGap,
        fontSize: placement.fontSize,
      };
    }
    remaining -= rows;
  }
  return null;
}
