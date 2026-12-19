import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Chip,
  Divider,
  MenuItem,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import {
  CONTRIBUTOR_FIELDS,
  DEFAULT_MAX_CHARS,
  FIELD_CATALOG,
  getDefinedLines,
  getLineLimits,
  getLinePlacements,
  MAX_CHARS_LIMIT,
  MAX_LINES,
  validateLayout,
} from "@/pdfGeneration/templateLayout";
import { splitTextIntoLines } from "@/pdfGeneration/textFormatting";

// Rough average character width for the PDF's Helvetica text, as a share of
// the font size. Used to draw each preview box at its maximum width.
const AVERAGE_CHAR_WIDTH = 0.55;

// One marker per line of sample text, laid out exactly as the PDF generator
// will lay out real text: split at each line's max characters, with extra
// lines continuing below the last line the field defines.
function getVisibleMarkers(layout, pageNumber) {
  const contributorCount = layout.contributors?.length || 0;
  const entries = Object.entries(layout.fields || {}).map(
    ([id, placement]) => ({ id, catalogId: id, placement }),
  );
  (layout.contributors || []).forEach((contributor, contributorIndex) => {
    for (const [fieldId, placement] of Object.entries(
      contributor.fields || {},
    )) {
      entries.push({
        id: `contributor.${contributorIndex}.${fieldId}`,
        catalogId: `contributor.${fieldId}`,
        placement,
        contributorIndex,
      });
    }
  });

  const markers = [];
  for (const { id, catalogId, placement, contributorIndex } of entries) {
    const limits = getLineLimits(catalogId, placement);
    const lines = splitTextIntoLines(
      getSampleText({ id, contributorIndex }, contributorCount),
      limits,
    );
    const linePlacements = getLinePlacements(
      layout,
      placement,
      Math.max(lines.length, limits.length),
    );
    linePlacements.forEach((linePlacement, lineIndex) => {
      if (linePlacement.page !== pageNumber) return;
      markers.push({
        id,
        x: linePlacement.x,
        y: linePlacement.y,
        fontSize: linePlacement.fontSize,
        lineIndex,
        definedLineCount: limits.length,
        maxChars: limits[Math.min(lineIndex, limits.length - 1)],
        text: lines[lineIndex] ?? "",
      });
    });
  }
  return markers;
}

const SAMPLE_PROS = ["ASCAP", "BMI", "SESAC"];

// Splits 100% evenly across the contributors, handing any remainder to the
// first slots so the sample percentages always add up to 100.
function getSamplePercentages(contributorCount) {
  const base = Math.floor(100 / contributorCount);
  const remainder = 100 - base * contributorCount;
  return Array.from(
    { length: contributorCount },
    (_, index) => base + (index < remainder ? 1 : 0),
  );
}

function getSampleContributor(index, contributorCount) {
  const number = index + 1;
  return {
    writerName: `Artist Name ${number}`,
    writerPRO: SAMPLE_PROS[index % SAMPLE_PROS.length],
    writerIPI: String(100000000 + number * 1111111).slice(0, 9),
    publisherName: `Publisher Name ${number}`,
    publisherPRO: SAMPLE_PROS[index % SAMPLE_PROS.length],
    publisherIPI: String(200000000 + number * 1111111).slice(0, 9),
    percentage: `${getSamplePercentages(contributorCount)[index] ?? 0}%`,
    artistEmail: `artist.name.${number}@example.com`,
    artistPhone: `(555) 555-${String(number).padStart(4, "0")}`,
  };
}

// Sample text mirrors how pages/api/sheets.js fills each field, sized to the
// template's contributor slots so the preview grows and shrinks with them.
function getSampleText(marker, contributorCount) {
  const count = Math.max(1, contributorCount || 0);
  const contributors = Array.from({ length: count }, (_, index) =>
    getSampleContributor(index, count),
  );
  const listWithPercentages = (field) =>
    contributors
      .map((contributor) => `${contributor[field]} ${contributor.percentage}`)
      .join(", ");

  let sampleText;
  if (marker.id === "title") return "Midnight on Sunset";
  if (marker.id === "key") return "F♯ minor";
  if (marker.id === "bpm") return "104";
  if (marker.id === "producers") {
    sampleText = contributors
      .map((_, index) => `Producer Name ${index + 1}`)
      .join(" & ");
  } else if (marker.id === "artists") {
    sampleText = contributors.map(({ writerName }) => writerName).join(" & ");
  } else if (marker.id.startsWith("contributor.")) {
    const contributor = getSampleContributor(marker.contributorIndex, count);
    const fieldId = marker.id.split(".").at(-1);
    sampleText =
      {
        ...contributor,
        writerPercentage: contributor.percentage,
        publisherPercentage: contributor.percentage,
        masterPercentage: contributor.percentage,
        signatureName: contributor.writerName,
      }[fieldId] || "Sample text";
  } else if (
    [
      "compositionPublishingPercent",
      "songwriterPercent",
      "masterRecordingPercent",
    ].includes(marker.id)
  ) {
    sampleText = listWithPercentages("writerName");
  } else if (marker.id === "publisherPercent") {
    sampleText = listWithPercentages("publisherName");
  } else {
    sampleText = "Sample text";
  }
  return sampleText;
}

// Older layouts kept one wrapAfter limit for every line and at most one
// extra line in secondLine. Convert both to the current shape (per-line
// maxChars, extra lines in extraLines) before the user edits the field.
function normalizePlacement(placement) {
  const updated = { ...placement };
  if (updated.secondLine) {
    updated.extraLines ??= [updated.secondLine];
    delete updated.secondLine;
  }
  if (updated.wrapAfter !== undefined) {
    updated.maxChars ??= updated.wrapAfter;
    if (updated.extraLines) {
      updated.extraLines = updated.extraLines.map((line) => ({
        ...line,
        maxChars: line.maxChars ?? updated.wrapAfter,
      }));
    }
    delete updated.wrapAfter;
  }
  if (updated.extraLines) updated.extraLines = [...updated.extraLines];
  return updated;
}

// Applies patch to one line of a placement. A patch value of undefined
// removes that setting (used to go back to the default max characters).
function patchLine(placement, lineIndex, patch) {
  const updated = normalizePlacement(placement);
  const apply = (line) => {
    const next = { ...line, ...patch };
    for (const [key, value] of Object.entries(patch))
      if (value === undefined) delete next[key];
    return next;
  };
  if (lineIndex === 0) return apply(updated);
  if (!updated.extraLines?.[lineIndex - 1]) return placement;
  updated.extraLines[lineIndex - 1] = apply(updated.extraLines[lineIndex - 1]);
  return updated;
}

function MaxCharsInput({ label, value, defaultValue, onChange }) {
  return (
    <TextField
      type="number"
      label={label}
      placeholder={String(defaultValue)}
      helperText={`Default ${defaultValue}. Clear to use the default. Longer text continues on the next line.`}
      InputLabelProps={{ shrink: true }}
      inputProps={{ min: 1, max: MAX_CHARS_LIMIT, step: 1 }}
      value={value ?? ""}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export default function PdfTemplateEditor({ template, onClose, onSaved }) {
  const [layout, setLayout] = useState(template.layout);
  const [editorMode, setEditorMode] = useState("fixed");
  const [activeFieldId, setActiveFieldId] = useState("");
  const [activeLineIndex, setActiveLineIndex] = useState(0);
  const [activeContributorIndex, setActiveContributorIndex] = useState(0);
  const [expandedContributorIndex, setExpandedContributorIndex] =
    useState(null);
  const [pageCanvases, setPageCanvases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const canvasRefs = useRef([]);

  const validationErrors = useMemo(
    () => validateLayout(layout, template.pageSizes, { requireComplete: true }),
    [layout, template.pageSizes],
  );
  const activeField = FIELD_CATALOG.find((field) => field.id === activeFieldId);
  const activePlacement =
    activeField?.kind === "single"
      ? layout.fields[activeField.id]
      : activeField?.kind === "contributor"
        ? layout.contributors[activeContributorIndex]?.fields?.[
            activeField.fieldId
          ]
        : undefined;
  const activeLines = getDefinedLines(activePlacement);
  // The selected line, kept within the lines the selected field has.
  const lineIndex = Math.min(
    activeLineIndex,
    Math.max(activeLines.length - 1, 0),
  );
  const activeLinePlacement = activeLines[lineIndex];

  useEffect(() => {
    let cancelled = false;
    async function renderPdf() {
      setLoading(true);
      setError("");
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.min.mjs",
          import.meta.url,
        ).toString();
        const pdf = await pdfjs.getDocument(template.previewUrl).promise;
        const renderData = [];
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          const page = await pdf.getPage(pageNumber);
          const baseViewport = page.getViewport({ scale: 1 });
          const scale = Math.min(1.35, 900 / baseViewport.width);
          const viewport = page.getViewport({ scale });
          renderData.push({ page, viewport, pageNumber });
        }
        if (cancelled) return;
        setPageCanvases(renderData);
      } catch (renderError) {
        if (!cancelled)
          setError(`Could not render this PDF: ${renderError.message}`);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    renderPdf();
    return () => {
      cancelled = true;
    };
  }, [template.previewUrl]);

  useEffect(() => {
    if (!pageCanvases.length) return undefined;
    let cancelled = false;
    async function paintPages() {
      for (const { page, viewport, pageNumber } of pageCanvases) {
        if (cancelled) return;
        const canvas = canvasRefs.current[pageNumber - 1];
        if (!canvas) continue;
        const context = canvas.getContext("2d");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        canvas.style.width = "100%";
        canvas.style.height = "auto";
        await page.render({ canvasContext: context, viewport }).promise;
      }
    }
    paintPages().catch((renderError) =>
      setError(`Could not render page: ${renderError.message}`),
    );
    return () => {
      cancelled = true;
    };
  }, [pageCanvases]);

  // Replaces the selected field's placement with updater(placement). The
  // updater returns its argument unchanged to leave the layout as it is.
  function updateActivePlacement(updater) {
    if (!activeField) return;
    setLayout((current) => {
      if (activeField.kind === "single") {
        const placement = current.fields[activeField.id];
        const next = updater(placement);
        if (next === placement) return current;
        return {
          ...current,
          fields: { ...current.fields, [activeField.id]: next },
        };
      }
      const contributor = current.contributors[activeContributorIndex];
      if (activeField.kind !== "contributor" || !contributor) return current;
      const placement = contributor.fields[activeField.fieldId];
      const next = updater(placement);
      if (next === placement) return current;
      return {
        ...current,
        contributors: current.contributors.map((item, index) =>
          index === activeContributorIndex
            ? {
                ...item,
                fields: { ...item.fields, [activeField.fieldId]: next },
              }
            : item,
        ),
      };
    });
  }

  function updateActiveLine(patch) {
    updateActivePlacement((placement) =>
      placement ? patchLine(placement, lineIndex, patch) : placement,
    );
  }

  function updatePlacement(event, pageNumber) {
    if (!activeField) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = Math.min(
      1,
      Math.max(0, (event.clientX - bounds.left) / bounds.width),
    );
    const y = Math.min(
      1,
      Math.max(0, (event.clientY - bounds.top) / bounds.height),
    );
    const defaultFontSize = activeField.kind === "single" ? 11 : 10;
    updateActivePlacement((placement) =>
      placement
        ? patchLine(placement, lineIndex, { page: pageNumber, x, y })
        : { page: pageNumber, x, y, fontSize: defaultFontSize },
    );
  }

  function updateFontSize(value) {
    const fontSize = Number(value);
    if (!Number.isFinite(fontSize)) return;
    updateActiveLine({ fontSize });
  }

  function updateCoordinate(axis, value) {
    const coordinate = Number(value) / 100;
    if (!Number.isFinite(coordinate) || coordinate < -1 || coordinate > 1)
      return;
    updateActiveLine({ [axis === "x" ? "x" : "y"]: coordinate });
  }

  // An empty value goes back to the default limit.
  function updateMaxChars(value) {
    const maxChars = value === "" ? undefined : Number(value);
    if (
      maxChars !== undefined &&
      (!Number.isInteger(maxChars) ||
        maxChars < 1 ||
        maxChars > MAX_CHARS_LIMIT)
    )
      return;
    updateActiveLine({ maxChars });
  }

  // Adds a line just below the field's current last line and selects it, so
  // the user can click to place it.
  function addLine() {
    if (!activePlacement || activeLines.length >= MAX_LINES) return;
    const newLineIndex = activeLines.length;
    updateActivePlacement((placement) => {
      if (!placement) return placement;
      const updated = normalizePlacement(placement);
      const lines = getDefinedLines(updated);
      if (lines.length >= MAX_LINES) return placement;
      const { page, x, y, fontSize } = getLinePlacements(
        layout,
        updated,
        lines.length + 1,
      ).at(-1);
      updated.extraLines = [
        ...(updated.extraLines || []),
        { page, x, y, fontSize },
      ];
      return updated;
    });
    setActiveLineIndex(newLineIndex);
  }

  function removeLine(lineIndexToRemove) {
    if (lineIndexToRemove < 1) return;
    updateActivePlacement((placement) => {
      if (!placement) return placement;
      const updated = normalizePlacement(placement);
      updated.extraLines = (updated.extraLines || []).filter(
        (_, index) => index !== lineIndexToRemove - 1,
      );
      if (!updated.extraLines.length) delete updated.extraLines;
      return updated;
    });
    setActiveLineIndex((current) =>
      current >= lineIndexToRemove ? current - 1 : current,
    );
  }

  // Line picker and settings for the selected field. Shared by fixed and
  // contributor fields.
  function renderLineControls() {
    if (!activePlacement) {
      return (
        <Typography variant="body2" color="text.secondary">
          Click the page to place this field.
        </Typography>
      );
    }
    const lineCount = activeLines.length;
    const limits = getLineLimits(activeField.id, activePlacement);
    const prefix = lineCount > 1 ? `Line ${lineIndex + 1} ` : "";
    const lineMaxChars =
      activeLinePlacement.maxChars ??
      (activePlacement.secondLine === activeLinePlacement || lineIndex === 0
        ? activePlacement.wrapAfter
        : undefined);
    return (
      <>
        {lineCount > 1 && (
          <ToggleButtonGroup
            exclusive
            fullWidth
            size="small"
            value={lineIndex}
            onChange={(_, value) => {
              if (value !== null) setActiveLineIndex(value);
            }}
            aria-label="Select text line to place"
          >
            {activeLines.map((_, index) => (
              <ToggleButton key={index} value={index}>
                Line {index + 1}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        )}
        <TextField
          type="number"
          label={`${prefix}X position (%)`}
          inputProps={{ min: 0, max: 100, step: 0.1 }}
          value={(activeLinePlacement.x * 100).toFixed(2)}
          onChange={(event) => updateCoordinate("x", event.target.value)}
        />
        <TextField
          type="number"
          label={`${prefix}Y position (%)`}
          inputProps={{ min: 0, max: 100, step: 0.1 }}
          value={(activeLinePlacement.y * 100).toFixed(2)}
          onChange={(event) => updateCoordinate("y", event.target.value)}
        />
        <TextField
          type="number"
          label={`${prefix}Font size (pt)`}
          inputProps={{ min: 4, max: 72, step: 0.5 }}
          value={activeLinePlacement.fontSize}
          onChange={(event) => updateFontSize(event.target.value)}
        />
        <MaxCharsInput
          label={`${prefix}Max characters`}
          value={lineMaxChars}
          defaultValue={
            lineIndex === 0
              ? DEFAULT_MAX_CHARS[activeField.id]
              : limits[lineIndex - 1]
          }
          onChange={updateMaxChars}
        />
        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
          <Button
            variant="outlined"
            size="small"
            onClick={addLine}
            disabled={template.readOnly || lineCount >= MAX_LINES}
          >
            {lineCount >= MAX_LINES
              ? `Up to ${MAX_LINES} lines`
              : `Add line ${lineCount + 1}`}
          </Button>
          {lineIndex > 0 && (
            <Button
              size="small"
              color="error"
              onClick={() => removeLine(lineIndex)}
              disabled={template.readOnly}
            >
              Remove line {lineIndex + 1}
            </Button>
          )}
        </Box>
      </>
    );
  }

  function addContributorSlot() {
    const index = layout.contributors.length;
    setActiveContributorIndex(index);
    setExpandedContributorIndex(index);
    setLayout((current) => ({
      ...current,
      contributors: [
        ...current.contributors,
        {
          id: `contributor-${Date.now()}-${index}`,
          fields: {},
        },
      ],
    }));
  }

  function removeContributorSlot(index) {
    setLayout((current) => ({
      ...current,
      contributors: current.contributors.filter(
        (_, itemIndex) => itemIndex !== index,
      ),
    }));
    setActiveContributorIndex((current) =>
      Math.max(0, Math.min(current, layout.contributors.length - 2)),
    );
    setExpandedContributorIndex((current) =>
      current === index ? null : current > index ? current - 1 : current,
    );
    if (activeFieldId.startsWith("contributor.")) setActiveFieldId("");
  }

  function selectContributorField(contributorIndex, fieldId) {
    setActiveLineIndex(0);
    setEditorMode("contributor");
    setActiveContributorIndex(contributorIndex);
    setExpandedContributorIndex(contributorIndex);
    setActiveFieldId(`contributor.${fieldId}`);
  }

  function isContributorComplete(contributor) {
    return CONTRIBUTOR_FIELDS.every(
      ([fieldId]) => contributor.fields?.[fieldId],
    );
  }

  async function saveLayout(activate) {
    setSaving(true);
    setError("");
    setSaveMessage("");
    try {
      const response = await fetch("/api/templates", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: template.id, layout, activate }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          [result.error, ...(result.details || [])].filter(Boolean).join(" "),
        );
      if (activate) onSaved(template.id);
      else
        setSaveMessage(
          "Draft saved. You can return to finish the layout later.",
        );
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Box sx={{ display: "grid", gap: 2, minWidth: 0 }}>
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 2,
          flexWrap: "wrap",
        }}
      >
        <Box>
          <Typography variant="h4" component="h2">
            Layout: {template.name}
          </Typography>
          <Typography color="text.secondary">
            Place fixed fields and each contributor’s fields independently. No
            shared row spacing is assumed.
          </Typography>
        </Box>
        <Button onClick={onClose}>Close editor</Button>
      </Box>

      {error && <Alert severity="error">{error}</Alert>}
      {saveMessage && <Alert severity="success">{saveMessage}</Alert>}
      {template.readOnly && (
        <Alert severity="info">
          This built-in template is read-only and already has its layout
          configured.
        </Alert>
      )}

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "280px minmax(0, 1fr)" },
          gap: 2,
          alignItems: "start",
        }}
      >
        <Paper
          variant="outlined"
          sx={{
            p: 2,
            display: "grid",
            gap: 2,
            position: { md: "sticky" },
            top: 16,
            maxHeight: { md: "75vh" },
            overflow: "auto",
          }}
        >
          <Typography variant="subtitle1">Choose an action</Typography>
          <Box sx={{ display: "flex", gap: 1 }}>
            <Button
              fullWidth
              variant={editorMode === "fixed" ? "contained" : "outlined"}
              onClick={() => {
                setEditorMode("fixed");
                if (activeField?.kind === "contributor") setActiveFieldId("");
              }}
              disabled={template.readOnly}
            >
              Place fixed Field
            </Button>
            <Button
              fullWidth
              variant={editorMode === "contributor" ? "contained" : "outlined"}
              onClick={() => {
                setEditorMode("contributor");
                if (activeField?.kind === "single") setActiveFieldId("");
              }}
              disabled={template.readOnly}
            >
              Add a contributor
            </Button>
          </Box>
          <Divider />

          <Box sx={{ display: "grid", gap: 2 }}>
            {editorMode === "fixed" ? (
            <>
              <Typography variant="subtitle1">Fixed field placement</Typography>
              <TextField
                select
                label="Fixed field to place"
                value={activeField?.kind === "single" ? activeFieldId : ""}
                onChange={(event) => {
                  setActiveFieldId(event.target.value);
                  setActiveLineIndex(0);
                }}
                disabled={template.readOnly}
              >
                <MenuItem value="">Choose a fixed field</MenuItem>
                {FIELD_CATALOG.filter((field) => field.kind === "single").map(
                  (field) => (
                    <MenuItem key={field.id} value={field.id}>
                      {field.label}
                    </MenuItem>
                  ),
                )}
              </TextField>
            </>
          ) : (
            <>
              <Typography variant="subtitle1">
                Contributors ({layout.contributors.length})
              </Typography>
              <Button
                variant="outlined"
                onClick={addContributorSlot}
                disabled={template.readOnly || layout.contributors.length >= 50}
              >
                Add contributor
              </Button>
              {layout.contributors.length > 0 ? (
            <TableContainer component={Paper} variant="outlined">
              <Table size="small" aria-label="Contributor placement status">
                <TableHead>
                  <TableRow>
                    <TableCell>Contributor</TableCell>
                    <TableCell align="right">Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {layout.contributors.map((contributor, index) => {
                    const complete = isContributorComplete(contributor);
                    const expanded = expandedContributorIndex === index;
                    return (
                      <Fragment key={contributor.id}>
                        <TableRow
                          hover
                          onClick={() => {
                            setExpandedContributorIndex(
                              expanded ? null : index,
                            );
                            setActiveContributorIndex(index);
                            setActiveLineIndex(0);
                            if (activeField?.kind === "contributor")
                              setActiveFieldId("");
                          }}
                          sx={{ cursor: "pointer" }}
                        >
                          <TableCell>Contributor {index + 1}</TableCell>
                          <TableCell align="right">
                            <Chip
                              size="small"
                              color={complete ? "success" : "warning"}
                              label={complete ? "Finished" : "Unfinished"}
                            />
                          </TableCell>
                        </TableRow>
                        {expanded && (
                          <TableRow>
                            <TableCell
                              colSpan={2}
                              sx={{ bgcolor: "action.hover" }}
                            >
                              <Box sx={{ display: "grid", gap: 1.5 }}>
                                <Box
                                  sx={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                  }}
                                >
                                  <Typography variant="subtitle2">
                                    Contributor {index + 1} fields
                                  </Typography>
                                  <Button
                                    size="small"
                                    color="error"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      removeContributorSlot(index);
                                    }}
                                    disabled={template.readOnly}
                                  >
                                    Remove contributor
                                  </Button>
                                </Box>
                                <TextField
                                  select
                                  fullWidth
                                  label="Contributor field to place"
                                  value={
                                    activeContributorIndex === index &&
                                    activeField?.kind === "contributor"
                                      ? activeField.fieldId
                                      : ""
                                  }
                                  onChange={(event) =>
                                    selectContributorField(index, event.target.value)
                                  }
                                  disabled={template.readOnly}
                                >
                                  <MenuItem value="">Choose a field</MenuItem>
                                  {CONTRIBUTOR_FIELDS.map(([fieldId, label]) => (
                                    <MenuItem key={fieldId} value={fieldId}>
                                      {label}{contributor.fields?.[fieldId] ? " · placed" : " · not placed"}
                                    </MenuItem>
                                  ))}
                                </TextField>
                                {activeContributorIndex === index &&
                                  activeField?.kind === "contributor" &&
                                  renderLineControls()}
                              </Box>
                            </TableCell>
                          </TableRow>
                        )}
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          ) : (
            <Typography variant="body2" color="text.secondary">
              No contributors added yet.
            </Typography>
          )}
            </>
            )}

            {activeField?.kind === "single" && renderLineControls()}
          </Box>

          <Divider />
          <Typography
            variant="body2"
            color={validationErrors.length ? "warning.main" : "success.main"}
          >
            {validationErrors.length
              ? `${validationErrors.length} placements still needed`
              : "Layout is complete"}
          </Typography>
          {!template.readOnly && (
            <>
              <Button
                variant="outlined"
                onClick={() => saveLayout(false)}
                disabled={saving}
              >
                {saving ? "Saving…" : "Save draft"}
              </Button>
              <Button
                variant="contained"
                onClick={() => saveLayout(true)}
                disabled={saving || validationErrors.length > 0}
              >
                {saving ? "Saving…" : "Activate template"}
              </Button>
            </>
          )}
        </Paper>

        <Box
          sx={{
            display: "grid",
            gap: 3,
            justifyItems: "center",
            overflow: "auto",
            maxHeight: "75vh",
            width: "100%",
          }}
        >
          {loading && <CircularProgress />}
          {!loading &&
            pageCanvases.map(({ pageNumber, viewport }) => (
              <Box
                key={pageNumber}
                sx={{
                  position: "relative",
                  width: viewport.width,
                  maxWidth: "100%",
                  boxShadow: 2,
                  lineHeight: 0,
                  flex: "none",
                }}
              >
                <canvas
                  ref={(element) => {
                    canvasRefs.current[pageNumber - 1] = element;
                  }}
                  aria-label={`Template page ${pageNumber}`}
                  style={{ display: "block", maxWidth: "100%", height: "auto" }}
                />
                <Box
                  onClick={(event) => updatePlacement(event, pageNumber)}
                  sx={{
                    position: "absolute",
                    inset: 0,
                    cursor:
                      activeField && !template.readOnly
                        ? "crosshair"
                        : "default",
                  }}
                >
                  {getVisibleMarkers(layout, pageNumber).map(
                    (marker, index) => {
                      const selectedMarkerId =
                        activeField?.kind === "contributor"
                          ? `contributor.${activeContributorIndex}.${activeField.fieldId}`
                          : activeField?.id;
                      const selected =
                        marker.id === selectedMarkerId &&
                        Math.min(
                          marker.lineIndex,
                          marker.definedLineCount - 1,
                        ) === lineIndex;
                      const fontPx = (marker.fontSize || 11) * viewport.scale;
                      const isExtraLine =
                        marker.lineIndex >= marker.definedLineCount;
                      const field = marker.id.startsWith("contributor.")
                        ? CONTRIBUTOR_FIELDS.find(
                            ([id]) => id === marker.id.split(".").at(-1),
                          )?.[1]
                        : FIELD_CATALOG.find(({ id }) => id === marker.id)
                            ?.label;
                      return (
                        <Box
                          key={`${marker.id}-${index}`}
                          title={`${field || marker.id} · max ${marker.maxChars} characters${isExtraLine ? " · extra line for longer text" : ""}`}
                          sx={{
                            position: "absolute",
                            left: `${marker.x * 100}%`,
                            top: `${marker.y * 100}%`,
                            transform: "translateY(-100%)",
                            // Always the full width the field's max
                            // characters can take, however short the text.
                            width: `${marker.maxChars * AVERAGE_CHAR_WIDTH * fontPx}px`,
                            boxSizing: "content-box",
                            px: 0.35,
                            py: 0.1,
                            whiteSpace: "pre",
                            fontFamily: "Arial, sans-serif",
                            fontSize: `${fontPx}px`,
                            lineHeight: 1.15,
                            color: selected ? "#b71c1c" : "#1565c0",
                            bgcolor: selected
                              ? "rgba(255,235,238,.92)"
                              : "rgba(255,255,255,.82)",
                            border: "1px solid",
                            borderStyle: isExtraLine ? "dashed" : "solid",
                            borderColor: selected
                              ? "#e53935"
                              : "rgba(25,101,192,.55)",
                            borderRadius: "2px",
                            pointerEvents: "none",
                          }}
                        >
                          {marker.text}
                        </Box>
                      );
                    },
                  )}
                </Box>
                <Typography
                  sx={{
                    position: "absolute",
                    top: 8,
                    right: 8,
                    bgcolor: "white",
                    px: 1,
                    py: 0.5,
                    lineHeight: 1.4,
                  }}
                >
                  Page {pageNumber}
                </Typography>
              </Box>
            ))}
          {!loading && !pageCanvases.length && !error && (
            <Typography>No PDF pages to display.</Typography>
          )}
        </Box>
      </Box>
    </Box>
  );
}
