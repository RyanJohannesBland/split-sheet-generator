import { createTheme } from "@mui/material/styles";

const serif = 'Georgia, "Times New Roman", serif';
const heading = { fontFamily: serif, fontWeight: 400, letterSpacing: "-0.05em", lineHeight: 1.05 };

export default createTheme({
  palette: {
    primary: { main: "#111" },
    secondary: { main: "#444" },
    text: { primary: "#111", secondary: "#595959" },
    divider: "#aaa",
  },
  shape: { borderRadius: 0 },
  typography: {
    fontFamily: '-apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif',
    h1: { ...heading, fontSize: "clamp(2.25rem, 4vw, 3.5rem)" },
    h4: { ...heading, fontSize: "1.6rem", letterSpacing: "-0.025em" },
    h6: { ...heading, fontSize: "1.85rem", letterSpacing: "-0.035em" },
    button: { textTransform: "none", fontWeight: 600 },
  },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: { padding: "10px 20px", minHeight: 44 },
        outlined: { borderColor: "#aaa" },
      },
    },
    MuiTextField: {
      defaultProps: { variant: "standard", fullWidth: true, InputLabelProps: { shrink: true } },
      styleOverrides: { root: { minWidth: 0 } },
    },
    MuiInputLabel: { styleOverrides: { root: { fontSize: "1.125rem", color: "#333" } } },
    MuiInput: { styleOverrides: { root: { minHeight: 44 } } },
    MuiChip: { styleOverrides: { root: { borderRadius: 0 } } },
    MuiCard: {
      defaultProps: { elevation: 0 },
      styleOverrides: { root: { borderTop: "1px solid #aaa", overflow: "visible" } },
    },
    MuiCardContent: {
      styleOverrides: { root: { padding: "20px 0", "&:last-child": { paddingBottom: 20 } } },
    },
    MuiCardActions: { styleOverrides: { root: { padding: "8px 0" } } },
    MuiDialog: {
      defaultProps: { fullWidth: true },
      styleOverrides: {
        paper: { margin: 16, width: "calc(100% - 32px)", maxHeight: "calc(100% - 32px)" },
      },
    },
    MuiDialogTitle: { styleOverrides: { root: { padding: "24px" } } },
    MuiDialogActions: { styleOverrides: { root: { padding: "16px 24px 24px" } } },
  },
});
