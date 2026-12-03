/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useReducer, useState } from 'react';
import { Activity, Cpu, Download, FileCode2, Gauge, Server } from 'lucide-react';
import { triggerTextDownload } from './components/CodeArtifactPanel';
import { PipelineSimulatorView } from './components/PipelineSimulatorView';
import { RepoAuditAndPlanView } from './components/RepoAuditAndPlanView';
import { StageOnePythonView } from './components/StageOnePythonView';
import { StageThreeThermalView } from './components/StageThreeThermalView';
import { StageTwoSystemdView } from './components/StageTwoSystemdView';
import {
  createInitialPipelineState,
  DEFAULT_PYTHON_CONFIG,
  DEFAULT_SYSTEMD_CONFIG,
  DEFAULT_THERMAL_CONFIG,
  estimateWhisperVramMb,
  generateFedoraInstallBundle,
  LEGACY_V2_PYTHON_CONFIG,
  LEGACY_V2_SYSTEMD_CONFIG,
  LEGACY_V2_THERMAL_CONFIG,
  pipelineReducer,
  PythonConfig,
  SystemdConfig,
  ThermalGuardConfig,
} from './lib/jarvisGenerator';

type TabId = 'audit' | 'stage1' | 'stage2' | 'stage3' | 'simulator';

interface NavItem {
  id: TabId;
  label: string;
  shortLabel: string;
  breadcrumb: string;
  fileHint: string;
  icon: typeof FileCode2;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'audit',
    label: 'Auditoria & Hardware v3.0',
    shortLabel: 'Auditoria',
    breadcrumb: 'Auditoria · i5-13420H + RTX 4060 + 16GB DDR5',
    fileHint: 'luisggurgel/jarvisV2',
    icon: Gauge,
  },
  {
    id: 'stage1',
    label: 'Etapa 1 · Daemon Python',
    shortLabel: 'Etapa 1',
    breadcrumb: 'Etapa 1 · assistente_jarvis.py (v3.0)',
    fileHint: 'assistente_jarvis.py',
    icon: FileCode2,
  },
  {
    id: 'stage2',
    label: 'Etapa 2 · Systemd & DDR5',
    shortLabel: 'Etapa 2',
    breadcrumb: 'Etapa 2 · E-Cores & Limites DDR5',
    fileHint: 'assistente-jarvis.service',
    icon: Server,
  },
  {
    id: 'stage3',
    label: 'Etapa 3 · D3cold & VRAM',
    shortLabel: 'Etapa 3',
    breadcrumb: 'Etapa 3 · Guarda Térmico & Histerese',
    fileHint: 'jarvis-thermal-guard.sh',
    icon: Cpu,
  },
  {
    id: 'simulator',
    label: 'Simulador de Pipeline',
    shortLabel: 'Simulador',
    breadcrumb: 'Simulador · Ciclo D3cold, VAD e SIGTERM',
    fileHint: 'Teste interativo',
    icon: Activity,
  },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('audit');
  const [pythonConfig, setPythonConfig] = useState<PythonConfig>(DEFAULT_PYTHON_CONFIG);
  const [systemdConfig, setSystemdConfig] = useState<SystemdConfig>(DEFAULT_SYSTEMD_CONFIG);
  const [thermalConfig, setThermalConfig] = useState<ThermalGuardConfig>(DEFAULT_THERMAL_CONFIG);

  const [pipelineState, dispatchPipeline] = useReducer(
    pipelineReducer,
    undefined,
    () =>
      createInitialPipelineState(
        estimateWhisperVramMb(DEFAULT_PYTHON_CONFIG.whisperModel, DEFAULT_PYTHON_CONFIG.computeType),
        DEFAULT_PYTHON_CONFIG.wakeWordModel,
        DEFAULT_PYTHON_CONFIG.vramStrategy
      )
  );

  function handlePythonConfigChange(next: PythonConfig) {
    setPythonConfig(next);
    setThermalConfig((prev) => ({
      ...prev,
      whisperModel: next.whisperModel,
      computeType: next.computeType,
      vramStrategy: next.vramStrategy,
    }));
    dispatchPipeline({
      type: 'SYNC_VRAM',
      whisperVramMb: estimateWhisperVramMb(next.whisperModel, next.computeType),
      vramStrategy: next.vramStrategy,
    });
  }

  function handleApplyPreset(preset: 'v3_optimized' | 'v2_legacy') {
    if (preset === 'v3_optimized') {
      setPythonConfig(DEFAULT_PYTHON_CONFIG);
      setSystemdConfig(DEFAULT_SYSTEMD_CONFIG);
      setThermalConfig(DEFAULT_THERMAL_CONFIG);
      dispatchPipeline({
        type: 'RESTART_SERVICE',
        whisperVramMb: estimateWhisperVramMb(
          DEFAULT_PYTHON_CONFIG.whisperModel,
          DEFAULT_PYTHON_CONFIG.computeType
        ),
        vramStrategy: DEFAULT_PYTHON_CONFIG.vramStrategy,
        model: DEFAULT_PYTHON_CONFIG.wakeWordModel,
        timestamp: new Date().toTimeString().slice(0, 8),
      });
    } else {
      setPythonConfig(LEGACY_V2_PYTHON_CONFIG);
      setSystemdConfig(LEGACY_V2_SYSTEMD_CONFIG);
      setThermalConfig(LEGACY_V2_THERMAL_CONFIG);
      dispatchPipeline({
        type: 'RESTART_SERVICE',
        whisperVramMb: estimateWhisperVramMb(
          LEGACY_V2_PYTHON_CONFIG.whisperModel,
          LEGACY_V2_PYTHON_CONFIG.computeType
        ),
        vramStrategy: LEGACY_V2_PYTHON_CONFIG.vramStrategy,
        model: LEGACY_V2_PYTHON_CONFIG.wakeWordModel,
        timestamp: new Date().toTimeString().slice(0, 8),
      });
    }
  }

  function handleDownloadBundle() {
    const bundle = generateFedoraInstallBundle(pythonConfig, systemdConfig, thermalConfig);
    triggerTextDownload('install_jarvis_v3.sh', bundle);
  }

  const currentNav = NAV_ITEMS.find((item) => item.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 lg:flex">
      <aside
        aria-label="Navegação do projeto Jarvis"
        className="hidden w-[272px] shrink-0 flex-col justify-between border-r border-slate-200 bg-white lg:sticky lg:top-0 lg:flex lg:h-screen"
      >
        <div>
          <div className="flex h-16 items-center border-b border-slate-200 px-6">
            <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              Jarvis v3.0 · Nitro Lab
            </span>
          </div>

          <nav className="space-y-1 p-3" aria-label="Etapas do projeto">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex min-h-[44px] w-full items-start gap-3 rounded-md px-3 py-2.5 text-left transition-colors ${
                    isActive
                      ? 'bg-teal-50 text-teal-900'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      isActive ? 'text-teal-700' : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{item.label}</span>
                    <span className="mt-0.5 block truncate font-mono text-[11px] text-slate-500">
                      {item.fileHint}
                    </span>
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-slate-200 px-5 py-4 text-xs text-slate-500">
          <p className="font-medium text-slate-800">Hardware Calibrado</p>
          <p className="mt-1 leading-relaxed tabular-nums">
            i5-13420H (4P + 4E) · RTX 4060 (8 GB) · 16 GB DDR5 · Fedora Wayland
          </p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between gap-6 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <span className="font-display font-bold text-slate-900 whitespace-nowrap lg:hidden">
              Jarvis v3.0
            </span>
            <span className="text-slate-300 lg:hidden" aria-hidden="true">
              /
            </span>
            <span className="hidden text-slate-500 whitespace-nowrap lg:inline">
              jarvisV2 Refatorado
            </span>
            <span className="hidden text-slate-300 lg:inline" aria-hidden="true">
              /
            </span>
            <span className="truncate font-medium text-slate-900">{currentNav.breadcrumb}</span>
          </div>

          <button
            type="button"
            onClick={handleDownloadBundle}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Baixar Instalador v3.0 (.sh)</span>
          </button>
        </header>

        <nav
          aria-label="Navegação móvel"
          className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2 lg:hidden"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`min-h-[40px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {item.shortLabel}
              </button>
            );
          })}
        </nav>

        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {activeTab === 'audit' && (
            <RepoAuditAndPlanView
              pythonConfig={pythonConfig}
              systemdConfig={systemdConfig}
              thermalConfig={thermalConfig}
              onApplyPreset={handleApplyPreset}
              onNavigateStage={(stage) => setActiveTab(stage)}
            />
          )}
          {activeTab === 'stage1' && (
            <StageOnePythonView config={pythonConfig} onChange={handlePythonConfigChange} />
          )}
          {activeTab === 'stage2' && (
            <StageTwoSystemdView config={systemdConfig} onChange={setSystemdConfig} />
          )}
          {activeTab === 'stage3' && (
            <StageThreeThermalView config={thermalConfig} onChange={setThermalConfig} />
          )}
          {activeTab === 'simulator' && (
            <PipelineSimulatorView
              pythonConfig={pythonConfig}
              state={pipelineState}
              dispatch={dispatchPipeline}
            />
          )}
        </main>
      </div>
    </div>
  );
}
