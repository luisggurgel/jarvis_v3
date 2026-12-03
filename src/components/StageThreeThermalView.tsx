import { CheckCircle2, ShieldAlert } from 'lucide-react';
import {
  evaluateThermalVramState,
  generateThermalGuardScript,
  NitroThermalProfile,
  ThermalGuardConfig,
} from '../lib/jarvisGenerator';
import { CodeArtifactPanel } from './CodeArtifactPanel';

interface StageThreeThermalViewProps {
  config: ThermalGuardConfig;
  onChange: (next: ThermalGuardConfig) => void;
}

const PROFILES: { id: NitroThermalProfile; label: string; hint: string }[] = [
  { id: 'quiet', label: 'Silencioso', hint: 'Ventoinhas baixas · RTX 4060 em D3cold quando ociosa' },
  { id: 'balanced', label: 'Equilibrado', hint: 'Uso diário Fedora · Jarvis ativo com histerese' },
  { id: 'performance', label: 'Desempenho', hint: 'Jogos / 3D · Pausa Jarvis e religa ao sair do jogo' },
];

export function StageThreeThermalView({ config, onChange }: StageThreeThermalViewProps) {
  const budget = evaluateThermalVramState(config);
  const guardScript = generateThermalGuardScript(config);

  const waylandPct = (budget.waylandBaseMb / budget.totalVramMb) * 100;
  const externalPct = Math.min(
    100 - waylandPct,
    (budget.externalVramMb / budget.totalVramMb) * 100
  );
  const whisperPct = Math.min(
    Math.max(0, 100 - waylandPct - externalPct),
    (budget.whisperVramMb / budget.totalVramMb) * 100
  );

  const activeTotalMb = budget.waylandBaseMb + budget.externalVramMb + budget.whisperVramMb;
  const freeVramMb = Math.max(0, budget.totalVramMb - activeTotalMb);

  const sysRamPct = Math.min(100, ((config.systemRamUsedMb || 0) / budget.totalRamMb) * 100);
  const jarvisRamPct = Math.min(
    Math.max(0, 100 - sysRamPct),
    (budget.jarvisRamRssMb / budget.totalRamMb) * 100
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Etapa 3 · Guarda Térmico D3cold, 8 GB VRAM &amp; 16 GB DDR5
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Monitoramento via sysfs que não acorda a RTX 4060 em repouso, protege os 16 GB DDR5 contra OOM e reativa o Jarvis por histerese.
          </p>
        </div>
        <div className="shrink-0 pt-1 text-sm text-slate-600 tabular-nums whitespace-nowrap">
          <span>RTX 4060: </span>
          <strong className="font-mono font-semibold text-slate-900">8192 MB</strong>
          <span className="mx-1.5 text-slate-400" aria-hidden="true">
            ·
          </span>
          <span>DDR5: </span>
          <strong className="font-mono font-semibold text-slate-900">16384 MB</strong>
        </div>
      </div>

      <section
        aria-label="Decisão do guarda térmico e orçamento de VRAM e RAM"
        className="rounded-lg border border-slate-200 bg-white p-5 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            {budget.shouldStopService ? (
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
            )}
            <div>
              <p
                className={`text-sm font-semibold ${
                  budget.shouldStopService ? 'text-red-800' : 'text-emerald-800'
                }`}
              >
                {budget.decisionLabel}
              </p>
              <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-600">
                {budget.decisionDetail}
              </p>
            </div>
          </div>

          <div className="flex gap-6 text-right font-mono tabular-nums">
            <div>
              <p className="text-xs text-slate-500">VRAM em Repouso</p>
              <p className="text-lg font-semibold text-teal-800">{budget.idleWhisperVramMb} MB</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">VRAM em Pico</p>
              <p
                data-testid="thermal-jarvis-vram"
                className={`text-lg font-semibold ${
                  budget.shouldStopService ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {budget.whisperVramMb} MB
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 border-t border-slate-100 pt-4 lg:grid-cols-2">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
              <span className="font-medium text-slate-800">Orçamento RTX 4060 (8192 MB GDDR6)</span>
              <span className="font-mono">
                {activeTotalMb} MB pico / {freeVramMb} MB livres
              </span>
            </div>
            <svg
              role="img"
              aria-label={`Uso de VRAM: Wayland ${budget.waylandBaseMb} MB, Externo ${budget.externalVramMb} MB, Jarvis Whisper ${budget.whisperVramMb} MB, Livre ${freeVramMb} MB`}
              viewBox="0 0 100 4"
              preserveAspectRatio="none"
              className="mt-2 h-3.5 w-full overflow-hidden rounded bg-slate-100"
            >
              <rect x={0} y={0} width={waylandPct} height={4} className="fill-slate-500" />
              <rect x={waylandPct} y={0} width={externalPct} height={4} className="fill-amber-600" />
              {whisperPct > 0 && (
                <rect
                  x={waylandPct + externalPct}
                  y={0}
                  width={whisperPct}
                  height={4}
                  className="fill-teal-700"
                />
              )}
            </svg>
            <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600 tabular-nums">
              <span>Wayland: {budget.waylandBaseMb} MB</span>
              <span>·</span>
              <span>Apps/Jogos: {budget.externalVramMb} MB</span>
              <span>·</span>
              <span>
                Whisper ({config.computeType}): {budget.whisperVramMb} MB
              </span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
              <span className="font-medium text-slate-800">Orçamento Sistema (16384 MB DDR5)</span>
              <span className="font-mono">{budget.availableRamMb} MB disponíveis</span>
            </div>
            <svg
              role="img"
              aria-label={`Uso de RAM DDR5: Sistema ${config.systemRamUsedMb} MB, Jarvis ${budget.jarvisRamRssMb} MB, Livre ${budget.availableRamMb} MB`}
              viewBox="0 0 100 4"
              preserveAspectRatio="none"
              className="mt-2 h-3.5 w-full overflow-hidden rounded bg-slate-100"
            >
              <rect x={0} y={0} width={sysRamPct} height={4} className="fill-slate-600" />
              {jarvisRamPct > 0 && (
                <rect
                  x={sysRamPct}
                  y={0}
                  width={jarvisRamPct}
                  height={4}
                  className="fill-teal-600"
                />
              )}
            </svg>
            <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600 tabular-nums">
              <span>SO + Apps: {config.systemRamUsedMb} MB</span>
              <span>·</span>
              <span>Jarvis RSS: ~{budget.jarvisRamRssMb} MB</span>
              <span>·</span>
              <span>Guarda OOM: &le; {config.minAvailableRamMb} MB</span>
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section
          aria-label="Simulação de sensores e limites Acer Nitro V15"
          className="rounded-lg border border-slate-200 bg-white p-5 xl:col-span-5 space-y-5"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Sensores e Limiares de Histerese
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Simule pressão térmica, de VRAM ou de RAM DDR5 para testar o disparo de SIGTERM e a retomada automática.
            </p>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-700">
              Perfil ACPI (/sys/firmware/acpi/platform_profile)
            </span>
            <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-lg bg-slate-100 p-1">
              {PROFILES.map((item) => {
                const active = config.profile === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChange({ ...config, profile: item.id })}
                    className={`min-h-[38px] rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-700 hover:bg-white/70 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              {PROFILES.find((p) => p.id === config.profile)?.hint}
            </p>
          </div>

          <div className="space-y-4 border-t border-slate-100 pt-4">
            <div>
              <label
                htmlFor="gpu-temp-slider"
                className="flex items-center justify-between text-xs font-medium text-slate-700"
              >
                <span>Temperatura Atual RTX 4060</span>
                <span className="font-mono text-slate-900 tabular-nums">{config.gpuTempC} °C</span>
              </label>
              <input
                id="gpu-temp-slider"
                type="range"
                min={36}
                max={90}
                step={1}
                value={config.gpuTempC}
                onChange={(e) => onChange({ ...config, gpuTempC: Number(e.target.value) })}
                className="mt-2 h-2 w-full cursor-pointer accent-teal-700"
              />
            </div>

            <div>
              <label
                htmlFor="external-vram-slider"
                className="flex items-center justify-between text-xs font-medium text-slate-700"
              >
                <span>VRAM de Jogos / Apps Externos</span>
                <span className="font-mono text-slate-900 tabular-nums">
                  {config.externalVramMb} MB
                </span>
              </label>
              <input
                id="external-vram-slider"
                type="range"
                min={0}
                max={7200}
                step={100}
                value={config.externalVramMb}
                onChange={(e) => onChange({ ...config, externalVramMb: Number(e.target.value) })}
                className="mt-2 h-2 w-full cursor-pointer accent-teal-700"
              />
            </div>

            <div>
              <label
                htmlFor="sys-ram-slider"
                className="flex items-center justify-between text-xs font-medium text-slate-700"
              >
                <span>Uso Atual de RAM DDR5 (SO + Navegador + IDE)</span>
                <span className="font-mono text-slate-900 tabular-nums">
                  {config.systemRamUsedMb} MB / 16384 MB
                </span>
              </label>
              <input
                id="sys-ram-slider"
                type="range"
                min={3200}
                max={15600}
                step={200}
                value={config.systemRamUsedMb}
                onChange={(e) =>
                  onChange({ ...config, systemRamUsedMb: Number(e.target.value) })
                }
                className="mt-2 h-2 w-full cursor-pointer accent-teal-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3">
            <div>
              <label htmlFor="max-temp-input" className="block text-xs font-medium text-slate-700">
                Teto GPU (°C)
              </label>
              <input
                id="max-temp-input"
                type="number"
                min={60}
                max={88}
                value={config.maxTempC}
                onChange={(e) =>
                  onChange({
                    ...config,
                    maxTempC: Math.max(60, Math.min(88, Number(e.target.value) || 78)),
                  })
                }
                className="mt-1.5 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
            </div>

            <div>
              <label htmlFor="max-vram-input" className="block text-xs font-medium text-slate-700">
                Teto VRAM (MB)
              </label>
              <input
                id="max-vram-input"
                type="number"
                min={3000}
                max={7200}
                step={100}
                value={config.maxVramMb}
                onChange={(e) =>
                  onChange({
                    ...config,
                    maxVramMb: Math.max(3000, Math.min(7200, Number(e.target.value) || 5800)),
                  })
                }
                className="mt-1.5 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
            </div>

            <div>
              <label htmlFor="min-ram-input" className="block text-xs font-medium text-slate-700">
                RAM Livre Mín.
              </label>
              <input
                id="min-ram-input"
                type="number"
                min={0}
                max={6000}
                step={200}
                value={config.minAvailableRamMb}
                onChange={(e) =>
                  onChange({
                    ...config,
                    minAvailableRamMb: Math.max(0, Math.min(6000, Number(e.target.value) || 0)),
                  })
                }
                className="mt-1.5 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
            </div>
          </div>

          <div className="space-y-2.5 border-t border-slate-100 pt-3">
            <div className="flex items-start gap-3">
              <input
                id="d3cold-safe"
                type="checkbox"
                checked={config.d3ColdSafeCheck}
                onChange={(e) => onChange({ ...config, d3ColdSafeCheck: e.target.checked })}
                className="mt-1 h-4 w-4 rounded border-slate-300 accent-teal-700"
              />
              <label htmlFor="d3cold-safe" className="text-xs leading-relaxed text-slate-700">
                <strong className="font-medium text-slate-900">Zero-Wake PCIe D3cold Check</strong>: ler <code className="font-mono">power/runtime_status</code> antes de chamar <code className="font-mono">nvidia-smi</code> para não acordar a RTX 4060 na bateria.
              </label>
            </div>

            <div className="flex items-start gap-3">
              <input
                id="auto-resume"
                type="checkbox"
                checked={config.enableAutoResume}
                onChange={(e) => onChange({ ...config, enableAutoResume: e.target.checked })}
                className="mt-1 h-4 w-4 rounded border-slate-300 accent-teal-700"
              />
              <label htmlFor="auto-resume" className="text-xs leading-relaxed text-slate-700">
                <strong className="font-medium text-slate-900">Auto-Resume por Histerese (3 ciclos)</strong>: religar <code className="font-mono">assistente-jarvis.service</code> automaticamente após encerrar o jogo e resfriar a GPU.
              </label>
            </div>
          </div>
        </section>

        <div className="xl:col-span-7">
          <CodeArtifactPanel
            filename="jarvis-thermal-guard.sh"
            targetPath="~/.local/bin/jarvis-thermal-guard.sh"
            languageLabel="Bash · sysfs D3cold + Histerese VRAM/DDR5"
            code={guardScript}
          />
        </div>
      </div>
    </div>
  );
}
