import styles from "@/Press.module.css";
import React, { useState, useEffect } from "react";
import Fuse from "fuse.js";
import { FieldArray, Formik } from "formik";
import {
  Autocomplete,
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Alert,
  InputAdornment,
  MenuItem,
  Typography,
  TextField,
} from "@mui/material";
import FormikTextField from "@/components/formik/FormikTextField";
import sheetSchema from "@/schema/sheet";
import SearchIcon from "@mui/icons-material/Search";

export default function Sheets() {
  const [search, setSearch] = useState("");
  const [generationError, setGenerationError] = useState("");

  // Load artists on mount.
  const [artists, setArtists] = useState([]);
  useEffect(() => fetchArtists(), []);

  const [templates, setTemplates] = useState([
    { id: "default", name: "Default Template", layoutStatus: "ready" },
  ]);
  useEffect(() => {
    fetch("/api/templates")
      .then((res) => res.json())
      .then((json) => {
        if (Array.isArray(json))
          setTemplates(
            json.filter((template) => template.layoutStatus === "ready"),
          );
      })
      .catch((error) => console.error("Unable to load templates:", error));
  }, []);

  // Load previous sheets on mount.
  const [sheets, setSheets] = useState([]);
  useEffect(() => fetchSheets(), []);

  const [openPreviousSheetsDialog, setOpenPreviousSheetsDialog] =
    useState(false);

  function fetchArtists() {
    fetch("/api/artists", { method: "GET" })
      .then((res) => res.json())
      .then((json) => setArtists(json));
  }

  function fetchSheets() {
    fetch("/api/sheets", { method: "GET" })
      .then((res) => res.json())
      .then((json) => setSheets(json));
  }

  function createSheet(values) {
    setGenerationError("");
    fetchAndDownloadPdf(
      "/api/sheets",
      {
        method: "POST",
        body: JSON.stringify(values),
      },
      values.songTitle,
      () => fetchSheets(),
      (error) => setGenerationError(error),
    );
  }

  function downloadSheet(key) {
    fetch(`/api/sheets?key=${key}`, { method: "GET" })
      .then((res) => res.json())
      .then((json) =>
        fetchAndDownloadPdf(
          json.url,
          { method: "GET" },
          key.replace(".pdf", ""),
        ),
      );
  }

  function fetchAndDownloadPdf(url, args, fileName, callback, onError) {
    fetch(url, args)
      .then(async (res) => {
        if (!res.ok) {
          const result = await res.json().catch(() => ({}));
          throw new Error(result.error || "The PDF request failed.");
        }
        return res.arrayBuffer();
      })
      .then((buffer) => {
        const blob = new Blob([buffer], { type: "application/pdf" });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.style.display = "none";
        a.href = url;
        a.download = `${fileName}.pdf`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
      })
      .then(() => callback?.())
      .catch((error) => onError?.(error.message));
  }

  function filteredSheets() {
    if (!search) return sheets;
    const fuse = new Fuse(sheets, {
      threshold: 0.5,
      keys: ["name"],
    });
    const items = fuse.search(search);
    return items.map((item) => item.item);
  }

  return (
    <Box component="section" className={styles.page}>
      <Box className={styles.bar}>
        <Typography variant="h1">Create New Sheet</Typography>
        <Button
          variant="outlined"
          onClick={() => setOpenPreviousSheetsDialog(true)}
        >
          Previous Sheets
        </Button>
      </Box>

      <Formik
        initialValues={{ templateId: "default", contributors: [] }}
        validationSchema={sheetSchema}
        onSubmit={createSheet}
      >
        {(formikProps) => (
          <Card>
            <CardContent
              sx={{
                display: "flex",
                flexDirection: "column",
                gapt: 3,
              }}
            >
              <Typography variant="h4" component="h2">
                Fixed sheet details
              </Typography>
              <FormikTextField
                formikProps={formikProps}
                formikKey="songTitle"
                label="Sheet Title"
              />
              <TextField
                select
                required
                id="templateId"
                name="templateId"
                label="Split Sheet Template"
                value={formikProps.values.templateId || ""}
                onChange={formikProps.handleChange}
                onBlur={formikProps.handleBlur}
                error={
                  formikProps.touched.templateId &&
                  !!formikProps.errors.templateId
                }
                helperText={
                  formikProps.touched.templateId &&
                  formikProps.errors.templateId
                }
                sx={{ mt: 2 }}
              >
                {templates.map((template) => (
                  <MenuItem key={template.id} value={template.id}>
                    {template.name}
                  </MenuItem>
                ))}
              </TextField>
              {generationError && (
                <Alert severity="error">{generationError}</Alert>
              )}
              <Box className={styles.song}>
                <FormikTextField
                  formikProps={formikProps}
                  formikKey="title"
                  label="Song Title"
                />
                <FormikTextField
                  formikProps={formikProps}
                  formikKey="bpm"
                  label="BPM"
                />
                <FormikTextField
                  formikProps={formikProps}
                  formikKey="key"
                  label="Key"
                />
              </Box>

              <FieldArray name="contributors">
                {({ push, remove }) => (
                  <Box sx={{ display: "grid", gap: 2, mt: 3 }}>
                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 2,
                        flexWrap: "wrap",
                      }}
                    >
                      <Box>
                        <Typography variant="h4" component="h2">
                          Contributors
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          Add each producer or artist separately and set their
                          split.
                        </Typography>
                      </Box>
                      <Button
                        variant="outlined"
                        onClick={() =>
                          push({ role: "artist", artist: null, percentage: "" })
                        }
                      >
                        Add contributor
                      </Button>
                    </Box>
                    {formikProps.values.contributors.map(
                      (contributor, index) => (
                        <Card
                          key={`${contributor.artist?.id || "new"}-${index}`}
                          variant="outlined"
                        >
                          <CardContent
                            sx={{
                              display: "grid",
                              gridTemplateColumns: {
                                xs: "1fr",
                                md: "1fr 2fr 1fr auto",
                              },
                              gap: 2,
                              alignItems: "center",
                            }}
                          >
                            <TextField
                              select
                              label="Role"
                              value={contributor.role}
                              onChange={(event) =>
                                formikProps.setFieldValue(
                                  `contributors.${index}.role`,
                                  event.target.value,
                                )
                              }
                            >
                              <MenuItem value="artist">
                                Artist / songwriter
                              </MenuItem>
                              <MenuItem value="producer">Producer</MenuItem>
                            </TextField>
                            <Autocomplete
                              options={artists}
                              value={contributor.artist || null}
                              onChange={(_, artist) =>
                                formikProps.setFieldValue(
                                  `contributors.${index}.artist`,
                                  artist,
                                )
                              }
                              isOptionEqualToValue={(option, value) =>
                                option.id === value.id
                              }
                              getOptionLabel={(option) =>
                                option.artistName || ""
                              }
                              renderInput={(params) => (
                                <TextField
                                  {...params}
                                  label="Artist"
                                  required
                                />
                              )}
                            />
                            <TextField
                              type="number"
                              label="Percentage (%)"
                              inputProps={{ min: 0, max: 100, step: 0.1 }}
                              value={contributor.percentage}
                              onChange={(event) =>
                                formikProps.setFieldValue(
                                  `contributors.${index}.percentage`,
                                  event.target.value,
                                )
                              }
                            />
                            <Button color="error" onClick={() => remove(index)}>
                              Remove
                            </Button>
                          </CardContent>
                        </Card>
                      ),
                    )}
                    {formikProps.touched.contributors &&
                      formikProps.errors.contributors &&
                      typeof formikProps.errors.contributors === "string" && (
                        <Alert severity="error">
                          {formikProps.errors.contributors}
                        </Alert>
                      )}
                  </Box>
                )}
              </FieldArray>
            </CardContent>
            <CardActions sx={{ justifyContent: "end" }}>
              <Button
                variant="contained"
                color="primary"
                onClick={() => formikProps.submitForm()}
              >
                Generate Sheet
              </Button>
            </CardActions>
          </Card>
        )}
      </Formik>

      <Dialog
        open={openPreviousSheetsDialog}
        onClose={() => setOpenPreviousSheetsDialog(false)}
      >
        <DialogTitle>Previously Created Sheet PDFs</DialogTitle>
        <DialogContent>
          <Box
            sx={{
              display: "flex",
              flexWrap: "wrap",
              gap: 2,
            }}
          >
            <TextField
              label="Search..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <SearchIcon />
                  </InputAdornment>
                ),
              }}
            />
            {filteredSheets().map((sheet) => (
              <Card sx={{ marginTop: 1, width: "100%" }} key={sheet.key}>
                <CardContent>
                  <Box
                    sx={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 1,
                      flexWrap: "wrap",
                      overflowWrap: "anywhere",
                    }}
                  >
                    <Typography>{sheet.name}</Typography>
                    <Typography>
                      {new Date(sheet.timeCreated).toLocaleString()}
                    </Typography>
                    <Button
                      variant="contained"
                      onClick={() => downloadSheet(sheet.key)}
                    >
                      Download
                    </Button>
                  </Box>
                </CardContent>
              </Card>
            ))}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button
            variant="outlined"
            onClick={() => setOpenPreviousSheetsDialog(false)}
          >
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
