import React, { Component, useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { apiFetch } from "./api/client.js";
import { ALL_NAV_ITEMS, Sidebar } from "./components/Sidebar.jsx";
import { TopBar } from "./components/TopBar.jsx";
import BenchmarksTab from "./tabs/BenchmarksTab.jsx";
import CorridorMapTab from "./tabs/CorridorMapTab.jsx";
import DatasetStudioTab from "./tabs/DatasetStudioTab.jsx";
import DocsTab from "./tabs/DocsTab.jsx";
import EdgeCasesTab from "./tabs/EdgeCasesTab.jsx";
import HistoryAnalyticsTab from "./tabs/HistoryAnalyticsTab.jsx";
import OptimizerTab from "./tabs/OptimizerTab.jsx";
import RunComparisonTab from "./tabs/RunComparisonTab.jsx";
import TraceTab from "./tabs/TraceTab.jsx";

class TabErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidUpdate(prev) { if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }); }
  render() {
    if (this.state.error) {
      return (
        <div className="card p-6 border border-rose-500/40 text-sm space-y-2">
          <div className="font-bold text-rose-500">This tab hit an unexpected error</div>
          <pre className="text-xs font-mono text-[var(--text-secondary)] whitespace-pre-wrap">{String(this.state.error?.message || this.state.error)}</pre>
          <button type="button" onClick={() => this.setState({ error: null })} className="px-3 py-1.5 rounded-xl cf-gradient text-white text-xs font-bold">Retry Tab</button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState("optimizer");
  const [collapsed, setCollapsed] = useState(() => typeof window !== "undefined" && window.innerWidth < 1024);
  const [dark, setDark] = useState(() => localStorage.getItem("corridorfit_theme") !== "light");
  const [health, setHealth] = useState(null);
  const [storageWarning, setStorageWarning] = useState("");
  const [corridors, setCorridors] = useState([]);
  const [selectedId, setSelectedId] = useState("spec_ev_exercise");
  const [lastResult, setLastResult] = useState(null);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("theme-switching");
    root.classList.toggle("dark", dark);
    localStorage.setItem("corridorfit_theme", dark ? "dark" : "light");
    const raf = requestAnimationFrame(() => root.classList.remove("theme-switching"));
    return () => cancelAnimationFrame(raf);
  }, [dark]);

  useEffect(() => {
    const onResize = () => { if (window.innerWidth < 1024) setCollapsed(true); };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const refreshHealth = () => apiFetch("/api/health").then(({ data }) => {
    setHealth(data);
    setStorageWarning(data.storage_warning || "");
  }).catch(() => {});

  const refreshCorridors = async () => {
    try {
      const { data } = await apiFetch("/api/corridors");
      const list = data.corridors || [];
      setCorridors(list);
      if (data.storage_warning) setStorageWarning(data.storage_warning);
      try { localStorage.setItem("corridorfit_offline_presets", JSON.stringify(list.slice(0, 20))); } catch {}
      setSelectedId((prev) => (list.some((c) => c.corridor_id === prev) ? prev : list[0]?.corridor_id || ""));
      return list;
    } catch {
      try {
        const cached = JSON.parse(localStorage.getItem("corridorfit_offline_presets") || "[]");
        if (cached.length) setCorridors(cached);
      } catch {}
      return [];
    }
  };

  useEffect(() => { refreshHealth(); refreshCorridors(); }, []);

  const handleSeedDemos = async () => {
    try {
      await apiFetch("/api/corridors/seed", { method: "POST" });
      await refreshCorridors();
      await refreshHealth();
    } catch {}
  };

  const activeLabel = ALL_NAV_ITEMS.find((i) => i.id === activeTab)?.label || "CorridorFit";

  return (
    <div className="flex min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)]">
      <Sidebar activeTab={activeTab} onSelect={setActiveTab} collapsed={collapsed} onToggleCollapse={() => setCollapsed((v) => !v)} />
      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar activeLabel={activeLabel} health={health} dark={dark} onToggleTheme={() => setDark((v) => !v)} onSeedDemos={handleSeedDemos} />
        <main className="flex-1 p-4 md:p-6 max-w-[1440px] w-full mx-auto space-y-4">
          {storageWarning && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/12 px-4 py-2 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
              <AlertTriangle size={14} className="shrink-0 text-amber-500" />
              <span>{storageWarning}</span>
            </div>
          )}
          <TabErrorBoundary resetKey={activeTab}>
            {activeTab === "optimizer" && (
              <OptimizerTab
                corridors={corridors}
                selectedId={selectedId}
                onSelectCorridor={setSelectedId}
                onRefreshCorridors={refreshCorridors}
                lastResult={lastResult}
                onSolved={setLastResult}
                onJumpToMap={() => setActiveTab("map")}
                onJumpToTrace={() => setActiveTab("trace")}
                onJumpToHistory={() => setActiveTab("history")}
              />
            )}
            {activeTab === "map" && <CorridorMapTab lastResult={lastResult} dark={dark} />}
            {activeTab === "trace" && <TraceTab lastResult={lastResult} />}
            {activeTab === "benchmarks" && <BenchmarksTab dark={dark} />}
            {activeTab === "edge-cases" && <EdgeCasesTab />}
            {activeTab === "datasets" && (
              <DatasetStudioTab
                corridors={corridors}
                selectedId={selectedId}
                onSelectCorridor={setSelectedId}
                onRefreshCorridors={refreshCorridors}
                onUseInOptimizer={(cid) => { setSelectedId(cid); setLastResult(null); setActiveTab("optimizer"); }}
                onDeletedActive={() => setLastResult(null)}
              />
            )}
            {activeTab === "compare" && <RunComparisonTab lastResult={lastResult} />}
            {activeTab === "history" && <HistoryAnalyticsTab dark={dark} onReplay={(res) => { setLastResult(res); setActiveTab("trace"); }} />}
            {activeTab === "docs" && <DocsTab />}
          </TabErrorBoundary>
        </main>
      </div>
    </div>
  );
}
