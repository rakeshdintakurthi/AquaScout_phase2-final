import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { I18nProvider } from "./i18n.tsx";
import { BoatProvider } from "./BoatContext.tsx";

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#07111D] p-6 text-slate-100">
          <div className="max-w-lg rounded-2xl border border-[#FF5364]/40 bg-[#0B1B2A] p-6">
            <h1 className="text-base font-bold text-[#FF5364]">AquaScout Render Error</h1>
            <pre className="mt-3 whitespace-pre-wrap font-mono text-xs text-slate-300">
              {this.state.error.message}
            </pre>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <I18nProvider>
        <BoatProvider>
          <App />
        </BoatProvider>
      </I18nProvider>
    </ErrorBoundary>
  </StrictMode>
);
