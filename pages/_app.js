import React from "react";
import { ThemeProvider } from "@mui/material/styles";
import { AppCacheProvider } from "@mui/material-nextjs/v16-pagesRouter";
import CssBaseline from "@mui/material/CssBaseline";
import Layout from "@/layout";
import theme from "@/theme";

function App({ Component, pageProps, emotionCache }) {
  return (
    <AppCacheProvider emotionCache={emotionCache}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <Layout>
          <Component {...pageProps}></Component>
        </Layout>
      </ThemeProvider>
    </AppCacheProvider>
  );
}

export default App;
