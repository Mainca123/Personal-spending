import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { client } from "./lib/data";
import { env } from "./lib/env";
import "./styles/app.css";
import "./styles/mobile.css";
import "./styles/desktop.css";
document.title = env.appName;
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>
  </BrowserRouter>,
);
