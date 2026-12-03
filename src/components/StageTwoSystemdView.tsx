import { useState } from 'react';
import { AlertTriangle, Check, Copy, Terminal } from 'lucide-react';
import {
  generateSystemdService,
  SystemdConfig,
  validateSystemdConfig,
} from '../lib/jarvisGenerator';
import { CodeArtifactPanel } from './CodeArtifactPanel';

interface StageTwoSystemdViewProps {
  config: SystemdConfig;
  onChange: (next: SystemdConfig) => void;
}

export function StageTwoSystemdView({ config, onChange }: StageTwoSystemdViewProps) {
  const [copiedCmds, setCopiedCmds] = useState(false);
  const errors = validateSystemdConfig(config);
  const hasErrors = Object.keys(errors).length > 0;
  const generatedUnit = generateSystemdService(config);

  const deployCommands = `mkdir -p ~/.config/systemd/user
grep -v '^User=' assistente-jarvis.service > ~/.config/systemd/user/assistente-jarvis.service
systemctl --user daemon-reload
systemctl --user import-environment WAYLAND_DISPLAY DISPLAY XDG_RUNTIME_DIR DBUS_SESSION_BUS_ADDRESS XDG_DATA_DIRS
systemctl --user enable --now assistente-jarvis.service
# Inspecionar consumo de RAM cgroup v2 e afinidade nos E-cores (CPU 8-11):
systemctl --user status assistente-jarvis.service`;

  function handleUserChange(nextUser: string) {
    const cleanPrev = config.user.trim() || 'luis';
    const cleanNext = nextUser.trim();
    const shouldSyncPaths = cleanNext.length > 0 && /^[a-z_][a-z0-9_-]*$/.test(cleanNext);

    onChange({
      ...config,
      user: nextUser,
      extraPath: shouldSyncPaths
        ? config.extraPath.replace(`/home/${cleanPrev}`, `/home/${cleanNext}`)
        : config.extraPath,
      venvPythonPath: shouldSyncPaths
        ? config.venvPythonPath.replace(`/home/${cleanPrev}`, `/home/${cleanNext}`)
        : config.venvPythonPath,
      scriptPath: shouldSyncPaths
        ? config.scriptPath.replace(`/home/${cleanPrev}`, `/home/${cleanNext}`)
        : config.scriptPath,
    });
  }

  async function handleCopyCommands() {
    try {
      await navigator.clipboard.writeText(deployCommands);
      setCopiedCmds(true);
      window.setTimeout(() => setCopiedCmds(false), 2000);
    } catch {
      setCopiedCmds(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Etapa 2 · Unidade Systemd, E-Cores &amp; Limites DDR5
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Isolamento em cgroup v2 para proteger os 4 P-cores do i5-13420H (<code className="font-mono text-xs">CPUAffinity=8-11</code>) e impor teto de memória sobre os 16 GB DDR5.
          </p>
        </div>
        <div className="shrink-0 pt-1 text-sm text-slate-600 whitespace-nowrap">
          <span>Escopo: </span>
          <code className="font-mono text-xs text-slate-900">
            ~/.config/systemd/user/assistente-jarvis.service
          </code>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-5">
          <section
            aria-label="Configuração da unidade Systemd"
            className="rounded-lg border border-slate-200 bg-white p-5"
          >
            <h2 className="text-base font-semibold text-slate-900">
              Diretivas de Serviço e Cgroup v2
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Ajuste caminhos, limites de RAM DDR5 e afinidade híbrida do processador Intel Raptor Lake-H.
            </p>

            {hasErrors && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                <span>Corrija os campos inválidos antes de exportar a unidade systemd.</span>
              </div>
            )}

            <div className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="systemd-user" className="block text-xs font-medium text-slate-700">
                    Usuário Linux (User)
                  </label>
                  <input
                    id="systemd-user"
                    type="text"
                    value={config.user}
                    onChange={(e) => handleUserChange(e.target.value)}
                    aria-invalid={Boolean(errors.user)}
                    className={`mt-1.5 block min-h-[40px] w-full rounded-md border bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:outline-none focus:ring-2 ${
                      errors.user
                        ? 'border-red-400 focus:border-red-600 focus:ring-red-600/20'
                        : 'border-slate-300 focus:border-teal-700 focus:ring-teal-700/20'
                    }`}
                  />
                  {errors.user && <p className="mt-1 text-xs text-red-700">{errors.user}</p>}
                </div>

                <div>
                  <label htmlFor="systemd-timeout" className="block text-xs font-medium text-slate-700">
                    TimeoutStopSec (s)
                  </label>
                  <input
                    id="systemd-timeout"
                    type="number"
                    min={2}
                    max={30}
                    value={config.timeoutStopSec}
                    onChange={(e) =>
                      onChange({
                        ...config,
                        timeoutStopSec: Math.max(2, Math.min(30, Number(e.target.value) || 5)),
                      })
                    }
                    className="mt-1.5 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="mem-high" className="block text-xs font-medium text-slate-700">
                    MemoryHigh (MB · 16GB DDR5)
                  </label>
                  <input
                    id="mem-high"
                    type="number"
                    min={0}
                    max={8000}
                    step={100}
                    value={config.memoryHighMb}
                    onChange={(e) =>
                      onChange({ ...config, memoryHighMb: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="mt-1.5 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                  />
                </div>

                <div>
                  <label htmlFor="mem-max" className="block text-xs font-medium text-slate-700">
                    MemoryMax (MB · Hard Cap)
                  </label>
                  <input
                    id="mem-max"
                    type="number"
                    min={0}
                    max={10000}
                    step={100}
                    value={config.memoryMaxMb}
                    onChange={(e) =>
                      onChange({ ...config, memoryMaxMb: Math.max(0, Number(e.target.value) || 0) })
                    }
                    aria-invalid={Boolean(errors.memoryMaxMb)}
                    className={`mt-1.5 block min-h-[40px] w-full rounded-md border bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 ${
                      errors.memoryMaxMb
                        ? 'border-red-400 focus:border-red-600 focus:ring-red-600/20'
                        : 'border-slate-300 focus:border-teal-700 focus:ring-teal-700/20'
                    }`}
                  />
                  {errors.memoryMaxMb && (
                    <p className="mt-1 text-xs text-red-700">{errors.memoryMaxMb}</p>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="systemd-venv" className="block text-xs font-medium text-slate-700">
                  Binário Python no Virtualenv
                </label>
                <input
                  id="systemd-venv"
                  type="text"
                  value={config.venvPythonPath}
                  onChange={(e) => onChange({ ...config, venvPythonPath: e.target.value })}
                  aria-invalid={Boolean(errors.venvPythonPath)}
                  className={`mt-1.5 block min-h-[40px] w-full rounded-md border bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:outline-none focus:ring-2 ${
                    errors.venvPythonPath
                      ? 'border-red-400 focus:border-red-600 focus:ring-red-600/20'
                      : 'border-slate-300 focus:border-teal-700 focus:ring-teal-700/20'
                  }`}
                />
                {errors.venvPythonPath && (
                  <p className="mt-1 text-xs text-red-700">{errors.venvPythonPath}</p>
                )}
              </div>

              <div>
                <label htmlFor="systemd-script" className="block text-xs font-medium text-slate-700">
                  Caminho do assistente_jarvis.py
                </label>
                <input
                  id="systemd-script"
                  type="text"
                  value={config.scriptPath}
                  onChange={(e) => onChange({ ...config, scriptPath: e.target.value })}
                  aria-invalid={Boolean(errors.scriptPath)}
                  className={`mt-1.5 block min-h-[40px] w-full rounded-md border bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:outline-none focus:ring-2 ${
                    errors.scriptPath
                      ? 'border-red-400 focus:border-red-600 focus:ring-red-600/20'
                      : 'border-slate-300 focus:border-teal-700 focus:ring-teal-700/20'
                  }`}
                />
                {errors.scriptPath && (
                  <p className="mt-1 text-xs text-red-700">{errors.scriptPath}</p>
                )}
              </div>

              <div>
                <label htmlFor="systemd-path" className="block text-xs font-medium text-slate-700">
                  Environment PATH (localiza agy e python)
                </label>
                <input
                  id="systemd-path"
                  type="text"
                  value={config.extraPath}
                  onChange={(e) => onChange({ ...config, extraPath: e.target.value })}
                  aria-invalid={Boolean(errors.extraPath)}
                  className={`mt-1.5 block min-h-[40px] w-full rounded-md border bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:outline-none focus:ring-2 ${
                    errors.extraPath
                      ? 'border-red-400 focus:border-red-600 focus:ring-red-600/20'
                      : 'border-slate-300 focus:border-teal-700 focus:ring-teal-700/20'
                  }`}
                />
                {errors.extraPath && (
                  <p className="mt-1 text-xs text-red-700">{errors.extraPath}</p>
                )}
              </div>

              <div className="space-y-2.5 border-t border-slate-100 pt-3">
                <div className="flex items-start gap-3">
                  <input
                    id="pin-ecores"
                    type="checkbox"
                    checked={config.pinEfficiencyCores}
                    onChange={(e) =>
                      onChange({ ...config, pinEfficiencyCores: e.target.checked })
                    }
                    className="mt-1 h-4 w-4 rounded border-slate-300 accent-teal-700"
                  />
                  <label htmlFor="pin-ecores" className="text-xs leading-relaxed text-slate-700">
                    Fixar nos 4 E-Cores do i5-13420H (<code className="font-mono text-slate-900">CPUAffinity=8-11</code> + <code className="font-mono text-slate-900">Nice=5</code>). Apps abertos via <code className="font-mono">systemd-run --scope</code> continuam usando todos os P-cores!
                  </label>
                </div>

                <div className="flex items-start gap-3">
                  <input
                    id="include-xdg"
                    type="checkbox"
                    checked={config.includeXdgRuntime}
                    onChange={(e) =>
                      onChange({ ...config, includeXdgRuntime: e.target.checked })
                    }
                    className="mt-1 h-4 w-4 rounded border-slate-300 accent-teal-700"
                  />
                  <label htmlFor="include-xdg" className="text-xs leading-relaxed text-slate-700">
                    Incluir <code className="font-mono text-slate-900">XDG_RUNTIME_DIR</code>, <code className="font-mono text-slate-900">DBUS_SESSION_BUS_ADDRESS</code> e <code className="font-mono text-slate-900">XDG_DATA_DIRS</code> (Flatpak + Wayland).
                  </label>
                </div>

                <div className="flex items-start gap-3">
                  <input
                    id="killmode-process"
                    type="checkbox"
                    checked={config.killModeProcess !== false}
                    onChange={(e) =>
                      onChange({ ...config, killModeProcess: e.target.checked })
                    }
                    className="mt-1 h-4 w-4 rounded border-slate-300 accent-teal-700"
                  />
                  <label htmlFor="killmode-process" className="text-xs leading-relaxed text-slate-700">
                    Usar <code className="font-mono text-slate-900">KillMode=process</code> para encerrar apenas o daemon Python sem matar janelas abertas.
                  </label>
                </div>
              </div>
            </div>
          </section>

          <section
            aria-label="Comandos de implantação no Fedora"
            className="rounded-lg border border-slate-200 bg-white p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 whitespace-nowrap">
                <Terminal className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
                <span>Implantação systemctl --user</span>
              </h2>
              <button
                type="button"
                onClick={handleCopyCommands}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                {copiedCmds ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copiar Comandos</span>
                  </>
                )}
              </button>
            </div>
            <pre className="mt-3 overflow-x-auto rounded-md bg-[#0F172A] p-3.5 font-mono text-xs leading-relaxed text-slate-200">
              <code>{deployCommands}</code>
            </pre>
          </section>
        </div>

        <div className="space-y-6 xl:col-span-7">
          <CodeArtifactPanel
            filename="assistente-jarvis.service"
            targetPath="~/.config/systemd/user/assistente-jarvis.service"
            languageLabel="Systemd Unit · E-Cores + DDR5 Guard"
            code={generatedUnit}
            downloadDisabled={hasErrors}
          />

          <section
            aria-label="Requisitos obrigatórios verificados"
            className="rounded-lg border border-slate-200 bg-white p-5"
          >
            <h2 className="text-base font-semibold text-slate-900">
              Garantias de Hardware na Unidade Systemd
            </h2>
            <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="border-t border-slate-100 pt-3">
                <dt className="text-xs text-slate-500">Topologia i5-13420H</dt>
                <dd className="mt-1 font-mono text-xs font-medium text-slate-900">
                  {config.pinEfficiencyCores ? 'CPUAffinity=8-11 (4 E-cores)' : 'Sem afinidade fixa'}
                </dd>
              </div>
              <div className="border-t border-slate-100 pt-3">
                <dt className="text-xs text-slate-500">Teto Cgroup 16 GB DDR5</dt>
                <dd className="mt-1 font-mono text-xs font-medium text-slate-900 tabular-nums">
                  {config.memoryHighMb > 0
                    ? `High=${config.memoryHighMb}M / Max=${config.memoryMaxMb}M`
                    : 'Ilimitado'}
                </dd>
              </div>
              <div className="border-t border-slate-100 pt-3">
                <dt className="text-xs text-slate-500">Isolamento de Janelas</dt>
                <dd className="mt-1 font-mono text-xs font-medium text-slate-900">
                  KillMode=process · SIGTERM
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
