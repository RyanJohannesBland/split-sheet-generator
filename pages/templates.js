import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  TextField,
  Typography,
} from "@mui/material";
import styles from "@/Press.module.css";
import PdfTemplateEditor from "@/components/PdfTemplateEditor";

const MAX_PDF_SIZE = 10 * 1024 * 1024;

export default function TemplatesPage() {
  const [templates, setTemplates] = useState([]);
  const [name, setName] = useState("");
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [loadingTemplate, setLoadingTemplate] = useState(false);

  const fetchTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/templates");
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Unable to load templates.");
      setTemplates(result);
      setError("");
    } catch (fetchError) {
      setError(fetchError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/templates")
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok)
          throw new Error(result.error || "Unable to load templates.");
        if (active) setTemplates(result);
      })
      .catch((fetchError) => {
        if (active) setError(fetchError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function editTemplate(id) {
    setLoadingTemplate(true);
    setError("");
    try {
      const response = await fetch(
        `/api/templates?id=${encodeURIComponent(id)}`,
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Unable to open template.");
      setSelectedTemplate(result);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoadingTemplate(false);
    }
  }

  async function uploadTemplate(event) {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (!name.trim() || !file) {
      setError("Enter a template name and select a PDF.");
      return;
    }
    if (file.type && file.type !== "application/pdf") {
      setError("Select a PDF file.");
      return;
    }
    if (file.size > MAX_PDF_SIZE) {
      setError("PDF files must be 10 MB or smaller.");
      return;
    }

    setUploading(true);
    try {
      const fileData = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.onerror = () =>
          reject(new Error("Could not read the selected file."));
        reader.readAsDataURL(file);
      });
      const response = await fetch("/api/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), fileData }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Upload failed.");
      setName("");
      setFile(null);
      event.target.reset();
      await fetchTemplates();
      await editTemplate(result.id);
    } catch (uploadError) {
      setError(uploadError.message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <Box component="section" className={styles.page}>
      {selectedTemplate ? (
        <PdfTemplateEditor
          template={selectedTemplate}
          onClose={() => setSelectedTemplate(null)}
          onSaved={async () => {
            setSuccess(
              `“${selectedTemplate.name}” layout saved and activated.`,
            );
            setSelectedTemplate(null);
            await fetchTemplates();
          }}
        />
      ) : (
        <>
          <Box className={styles.bar}>
            <Typography variant="h1">Split Sheet Templates</Typography>
          </Box>

          <Card sx={{ mb: 4 }}>
            <CardContent>
              <Typography variant="h4" component="h2" sx={{ mb: 2 }}>
                Upload a template
              </Typography>
              <Box
                component="form"
                onSubmit={uploadTemplate}
                sx={{ display: "grid", gap: 2 }}
              >
                <TextField
                  label="Template name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  inputProps={{ maxLength: 100 }}
                  required
                />
                <Button
                  component="label"
                  variant="outlined"
                  sx={{ justifySelf: "start" }}
                >
                  {file ? file.name : "Choose PDF"}
                  <input
                    hidden
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(event) =>
                      setFile(event.target.files?.[0] || null)
                    }
                  />
                </Button>
                <Typography variant="body2" color="text.secondary">
                  PDF files up to 10 MB. Uploaded templates should use the same
                  layout as the split-sheet generator.
                </Typography>
                <Button
                  type="submit"
                  variant="contained"
                  disabled={uploading}
                  sx={{ justifySelf: "start" }}
                >
                  {uploading ? "Uploading…" : "Upload Template"}
                </Button>
              </Box>
            </CardContent>
          </Card>

          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}
          {success && (
            <Alert severity="success" sx={{ mb: 2 }}>
              {success}
            </Alert>
          )}

          <Typography variant="h4" component="h2" sx={{ mb: 2 }}>
            Available templates
          </Typography>
          {loading && <Typography>Loading templates…</Typography>}
          {!loading &&
            templates.map((template) => (
              <Card key={template.id} sx={{ mb: 1 }}>
                <CardContent
                  sx={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 2,
                    alignItems: "center",
                    flexWrap: "wrap",
                  }}
                >
                  <Box>
                    <Typography>{template.name}</Typography>
                    <Typography
                      variant="body2"
                      color={
                        template.layoutStatus === "ready"
                          ? "success.main"
                          : "warning.main"
                      }
                    >
                      {template.id === "default"
                        ? "Built-in · Ready"
                        : template.layoutStatus === "ready"
                          ? "Ready to use"
                          : "Needs layout"}
                    </Typography>
                  </Box>
                  <Typography variant="body2" color="text.secondary">
                    {template.createdAt
                      ? new Date(template.createdAt).toLocaleString()
                      : "Built-in"}
                  </Typography>
                  <Button
                    variant="outlined"
                    onClick={() => editTemplate(template.id)}
                    disabled={loadingTemplate}
                  >
                    {template.layoutStatus === "ready"
                      ? "View / Edit Layout"
                      : "Configure Layout"}
                  </Button>
                </CardContent>
              </Card>
            ))}
          {!loading && templates.length === 0 && !error && (
            <Typography color="text.secondary">
              No templates are available.
            </Typography>
          )}
          {loadingTemplate && <CircularProgress sx={{ mt: 2 }} />}
        </>
      )}
    </Box>
  );
}
