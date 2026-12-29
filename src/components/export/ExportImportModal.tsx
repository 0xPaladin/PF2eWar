import React, { useMemo, useState } from 'react';
import { Check, Code2, Copy, Download, FileJson, Upload, X } from 'lucide-react';
import { useContentStore } from '../../store/contentStore';
import { useGameStore } from '../../store/gameStore';
import {
  exportEngineBundleToJson,
  exportFactionPackToJson,
  exportScenarioToJson,
  generateFactionTypeScriptCode,
  generateScenarioTypeScriptCode,
  parseAndValidateImportedJson,
} from '../../utils/contentExport';

type ExportTab = 'JSON' | 'TS' | 'IMPORT';

export const ExportImportModal: React.FC = () => {
  const { exportModalOpen, setExportModalOpen, showToast } = useGameStore();
  const {
    factions,
    scenarios,
    activeFactionId,
    activeScenarioId,
    importContent,
  } = useContentStore();

  const [tab, setTab] = useState<ExportTab>('JSON');
  const [jsonScope, setJsonScope] = useState<'FACTION' | 'SCENARIO' | 'BUNDLE'>('FACTION');
  const [tsScope, setTsScope] = useState<'FACTION' | 'SCENARIO'>('FACTION');
  const [targetFactionId, setTargetFactionId] = useState(activeFactionId);
  const [targetScenarioId, setTargetScenarioId] = useState(activeScenarioId);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const selectedFaction =
    factions.find((f) => f.meta.id === targetFactionId) ??
    factions.find((f) => f.meta.id === activeFactionId) ??
    factions[0];
  const selectedScenario =
    scenarios.find((s) => s.id === targetScenarioId) ??
    scenarios.find((s) => s.id === activeScenarioId) ??
    scenarios[0];

  const outputCode = useMemo(() => {
    if (tab === 'JSON') {
      if (jsonScope === 'FACTION' && selectedFaction) {
        return exportFactionPackToJson(selectedFaction);
      }
      if (jsonScope === 'SCENARIO' && selectedScenario) {
        return exportScenarioToJson(selectedScenario);
      }
      return exportEngineBundleToJson(factions, scenarios);
    }
    if (tab === 'TS') {
      if (tsScope === 'FACTION' && selectedFaction) {
        return generateFactionTypeScriptCode(selectedFaction);
      }
      if (tsScope === 'SCENARIO' && selectedScenario) {
        return generateScenarioTypeScriptCode(selectedScenario);
      }
    }
    return '';
  }, [tab, jsonScope, tsScope, selectedFaction, selectedScenario, factions, scenarios]);

  if (!exportModalOpen) return null;

  const downloadFilename = (() => {
    if (tab === 'JSON') {
      if (jsonScope === 'FACTION') return `${selectedFaction.meta.id.toLowerCase()}.faction.json`;
      if (jsonScope === 'SCENARIO') return `${selectedScenario.id.toLowerCase()}.map.json`;
      return 'pf2ewar-bundle.pf2ewar.json';
    }
    if (tsScope === 'FACTION') return `${selectedFaction.meta.id.toLowerCase()}.ts`;
    return 'scenario.ts';
  })();

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(outputCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      showToast('Copied to clipboard!', 'success');
    } catch {
      showToast('Clipboard permission unavailable — select text to copy manually.', 'info');
    }
  };

  const handleDownload = () => {
    const blob = new Blob([outputCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = downloadFilename;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Downloaded ${downloadFilename}`, 'success');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportText(reader.result);
        setImportError(null);
      }
    };
    reader.readAsText(file);
  };

  const handleImportSubmit = () => {
    const res = parseAndValidateImportedJson(importText);
    if (!res.ok) {
      setImportError(res.error);
      return;
    }
    importContent(res.factions, res.scenarios);
    setImportError(null);
    setImportText('');
    showToast(
      `Imported ${res.factions.length} faction(s) and ${res.scenarios.length} map(s)!`,
      'success'
    );
    setExportModalOpen(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-950/70 border-b border-slate-800 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-sky-400">
              PF2eWar Engine Portability
            </div>
            <h3 className="text-base font-extrabold text-white">
              Export &amp; Import Factions, Units, Gear &amp; Maps
            </h3>
          </div>
          <button
            onClick={() => setExportModalOpen(false)}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 border-b border-slate-800 flex gap-2">
          {[
            { id: 'JSON' as const, label: 'Export JSON (.json)', icon: FileJson },
            { id: 'TS' as const, label: 'Export TypeScript (.ts)', icon: Code2 },
            { id: 'IMPORT' as const, label: 'Import JSON', icon: Upload },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-t-lg text-xs font-bold border-b-2 cursor-pointer ${
                  tab === item.id
                    ? 'border-sky-400 text-sky-300 bg-slate-800/40'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="p-5 flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto">
          {tab === 'JSON' && (
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={jsonScope}
                  onChange={(e) => setJsonScope(e.target.value as 'FACTION' | 'SCENARIO' | 'BUNDLE')}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                >
                  <option value="FACTION">Single Faction Pack (.faction.json)</option>
                  <option value="SCENARIO">Single Map / Scenario (.map.json)</option>
                  <option value="BUNDLE">Full Engine Bundle (All Factions + Maps)</option>
                </select>
                {jsonScope === 'FACTION' && (
                  <select
                    value={selectedFaction.meta.id}
                    onChange={(e) => setTargetFactionId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                  >
                    {factions.map((f) => (
                      <option key={f.meta.id} value={f.meta.id}>{f.meta.name}</option>
                    ))}
                  </select>
                )}
                {jsonScope === 'SCENARIO' && (
                  <select
                    value={selectedScenario.id}
                    onChange={(e) => setTargetScenarioId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                  >
                    {scenarios.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                )}
              </div>
              <textarea
                readOnly
                value={outputCode}
                rows={15}
                className="w-full flex-1 p-3 rounded-xl bg-slate-950 border border-slate-800 font-mono text-[11px] text-slate-200 resize-none"
              />
            </>
          )}

          {tab === 'TS' && (
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={tsScope}
                  onChange={(e) => setTsScope(e.target.value as 'FACTION' | 'SCENARIO')}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                >
                  <option value="FACTION">Faction Module (src/data/factions/*.ts)</option>
                  <option value="SCENARIO">Scenario Module (src/data/scenario.ts)</option>
                </select>
                {tsScope === 'FACTION' ? (
                  <select
                    value={selectedFaction.meta.id}
                    onChange={(e) => setTargetFactionId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                  >
                    {factions.map((f) => (
                      <option key={f.meta.id} value={f.meta.id}>{f.meta.name}</option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={selectedScenario.id}
                    onChange={(e) => setTargetScenarioId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                  >
                    {scenarios.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                )}
              </div>
              <textarea
                readOnly
                value={outputCode}
                rows={15}
                className="w-full flex-1 p-3 rounded-xl bg-slate-950 border border-slate-800 font-mono text-[11px] text-emerald-200 resize-none"
              />
            </>
          )}

          {tab === 'IMPORT' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-slate-300">
                  Upload a `.json` file or paste exported PF2eWar Faction / Map / Bundle JSON:
                </span>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Choose File</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </div>
              <textarea
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                rows={13}
                placeholder='Paste {"format": "pf2ewar-faction" | "pf2ewar-scenario" | "pf2ewar-bundle", ...} JSON here...'
                className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 font-mono text-[11px] text-slate-200"
              />
              {importError && (
                <div className="px-3 py-2 rounded-lg bg-rose-950/70 border border-rose-500/60 text-xs text-rose-200">
                  {importError}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3 bg-slate-950/80 border-t border-slate-800 flex items-center justify-end gap-2">
          {tab !== 'IMPORT' ? (
            <>
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-white cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download {downloadFilename}</span>
              </button>
            </>
          ) : (
            <button
              onClick={handleImportSubmit}
              disabled={!importText.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-bold text-white cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Validate &amp; Import</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
