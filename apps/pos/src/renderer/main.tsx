import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App"
import { reportProblems } from "./lib/reportProblems"
import "./styles.css"

reportProblems()
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
