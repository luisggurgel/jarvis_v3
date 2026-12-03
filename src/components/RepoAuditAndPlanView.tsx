import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  HardDrive,
  MemoryStick,
  SlidersHorizontal,
  Terminal,
  Zap,
} from 'lucide-react';
import {
  classifyVoiceCommand,
  evaluateHardwareEfficiency,
  HARDWARE_SPECS,
  LEGACY_V2_PYTHON_CONFIG,
  LEGACY_V2_SYSTEMD_CONFIG,
  LEGACY_V2_THERMAL_CONFIG,
  PythonConfig,
  SystemdConfig,
  ThermalGuardConfig,
} from '../lib/jarvisGenerator';

interface RepoAuditAndPlanViewProps {
  pythonConfig: PythonConfig;
  systemdConfig: SystemdConfig;
  thermalConfig: ThermalGuardConfig;
  onApplyPreset: (preset: 'v3_optimized' | 'v2_legacy') => void;
  onNavigateStage: (tab: 'stage1' | 'stage2' | 'stage3' | 'simulator') => void;
}

const PRESET_TEST_COMMANDS = [
  'Por favor Jarvis abra o Google Chrome',
  'Abrir o VS Code',
  'Ativar modo silencioso',
  'Fechar o aplicativo Spotify',
  'Aumentar volume',
  'Analisar logs do kernel de hoje',
];

const BOTTLENECK_DIAGNOSTICS = [
  {
    index: '01',
    component: 'assistente_jarvis.py · GPU RTX 4060 (8 GB)',
    problem:
      'Whisper small (float16) era carregado no boot e mantido 24/7 na VRAM (1180 MB), impedindo a RTX 4060 de entrar em hibernação PCIe D3cold (~11W constantes de consumo e calor no heatpipe compartilhado).',
    solution:
      'Ciclo Lazy/TTL (ttl_ondemand) + quantização int8_float16 nos Tensor Cores Ada Lovelace: inicia em 0 MB VRAM (D3cold 0W), pré-carrega em thread paralela durante o início da fala (~680 MB, -42% VRAM, +30% velocidade) e descarrega após 180s sem uso, com fallback automático para CPU int8 se um jogo ocupar a VRAM.',
    targetTab: 'stage1' as const,
    actionLabel: 'Inspecionar Etapa 1',
  },
  {
    index: '02',
    component: 'assistente_jarvis.py · CPU i5-13420H (4P + 4E)',
    problem:
      'ONNX Runtime (openWakeWord) rodava a cada 80 ms sem limite de threads, disparando spin-wait OpenMP nas 12 threads lógicas e impedindo estados C6/C8 nos 4 P-cores do i5-13420H.',
    solution:
      'Fixação do daemon nos 4 núcleos de eficiência (CPUAffinity=8-11 no systemd), OMP_WAIT_POLICY=PASSIVE, intra_op_num_threads=2 no ONNX e cpu_threads=4 no CTranslate2. Uso de CPU em repouso cai de ~11% para ~0.7%.',
    targetTab: 'stage2' as const,
    actionLabel: 'Inspecionar Etapa 2',
  },
  {
    index: '03',
    component: 'assistente_jarvis.py · Loop PipeWire & Buffer',
    problem:
      'A cada 1.2s de fala, np.concatenate() realocava arrays e re-transcrevia todo o áudio acumulado desde t=0 (custo O(N²) na GPU), além de subprocess.run(["agy", ...]) síncrono congelar a leitura do microfone.',
    solution:
      'PreallocatedAudioBuffer contíguo O(1) na DDR5 + Single-Shot VAD (transcreve 1 única vez ao detectar 640ms de silêncio ou inspeciona apenas a cauda de 1.6s para stop-words) + worker agy assíncrono com BoundedSemaphore(1) e timeout.',
    targetTab: 'stage1' as const,
    actionLabel: 'Ver Código Python',
  },
  {
    index: '04',
    component: 'jarvis-thermal-guard.sh · Bateria & Histerese',
    problem:
      'Executava nvidia-smi a cada 5s incondicionalmente (acordando a RTX 4060 do estado D3cold a cada 5s!) e nunca religava o assistente após fechar um jogo.',
    solution:
      'Zero-Wake PCIe Check via /sys/bus/pci/devices/*/power/runtime_status (pula nvidia-smi quando a GPU está em suspended), leitura direta de /sys/firmware/acpi/platform_profile e /proc/meminfo sem forks, e Auto-Resume com histerese de 3 ciclos.',
    targetTab: 'stage3' as const,
    actionLabel: 'Simular Etapa 3',
  },
  {
    index: '05',
    component: 'install_jarvis.sh & systemd · 16 GB RAM DDR5',
    problem:
      'Instalava scipy e scikit-learn desnecessariamente, acumulava objetos em bg_threads sem poda, retinha arenas livres da glibc após descarregar modelos e não possuía teto de RAM no cgroup.',
    solution:
      'Venv enxuto compatível com Fedora Python 3.14 (--system-site-packages herdando python3-pyaudio binário sem compilar Python.h + stub de openwakeword sem scipy/sklearn), libc.malloc_trim(0) após unload CUDA e limites MemoryHigh=1400M / MemoryMax=1900M nos 16 GB DDR5.',
    targetTab: 'stage2' as const,
    actionLabel: 'Ajustar Limites DDR5',
  },
];

export function RepoAuditAndPlanView({
  pythonConfig,
  systemdConfig,
  thermalConfig,
  onApplyPreset,
  onNavigateStage,
}: RepoAuditAndPlanViewProps) {
  const [testPhrase, setTestPhrase] = useState(PRESET_TEST_COMMANDS[0]);
  const decision = classifyVoiceCommand(
    testPhrase,
    pythonConfig.commandBinary,
    pythonConfig.commandSubcommand
  );

  const baselineMetrics = evaluateHardwareEfficiency(
    LEGACY_V2_PYTHON_CONFIG,
    LEGACY_V2_SYSTEMD_CONFIG,
    LEGACY_V2_THERMAL_CONFIG
  );
  const currentMetrics = evaluateHardwareEfficiency(pythonConfig, systemdConfig, thermalConfig);

  const isOptimizedActive =
    pythonConfig.vramStrategy === 'ttl_ondemand' &&
    pythonConfig.computeType === 'int8_float16' &&
    systemdConfig.pinEfficiencyCores;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="max-w-3xl">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Auditoria de Desempenho &amp; Refatoração v3.0
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            Análise completa de{' '}
            <code className="font-mono text-xs text-slate-900">
              github.com/luisggurgel/jarvisV2
            </code>{' '}
            recalibrada especificamente para{' '}
            <strong className="font-semibold text-slate-900">
              16 GB RAM DDR5 + RTX 4060 (8 GB VRAM) + Intel Core i5-13420H
            </strong>
            .
          </p>
        </div>

        <div
          role="group"
          aria-label="Seletor de perfil de comparação"
          className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 shrink-0"
        >
          <button
            type="button"
            onClick={() => onApplyPreset('v3_optimized')}
            aria-pressed={isOptimizedActive}
            className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              isOptimizedActive
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Perfil v3.0 Otimizado (Seu Hardware)
          </button>
          <button
            type="button"
            onClick={() => onApplyPreset('v2_legacy')}
            aria-pressed={!isOptimizedActive}
            className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              !isOptimizedActive
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Baseline jarvisV2 (Original)
          </button>
        </div>
      </div>

      <section
        aria-label="Topologia do hardware analisado"
        className="grid grid-cols-1 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-3 sm:divide-y-0 sm:divide-x"
      >
        <div className="p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Cpu className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
            <span>Processador Híbrido</span>
          </div>
          <p className="mt-1 font-display text-sm font-semibold text-slate-900">
            {HARDWARE_SPECS.cpuModel}
          </p>
          <p className="mt-0.5 font-mono text-xs text-slate-600 tabular-nums">
            {HARDWARE_SPECS.cpuTopology}
          </p>
        </div>

        <div className="p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Zap className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
            <span>Acelerador Dedicado</span>
          </div>
          <p className="mt-1 font-display text-sm font-semibold text-slate-900">
            {HARDWARE_SPECS.gpuModel}
          </p>
          <p className="mt-0.5 font-mono text-xs text-slate-600 tabular-nums">
            {HARDWARE_SPECS.gpuVram}
          </p>
        </div>

        <div className="p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <MemoryStick className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
            <span>Memória Principal</span>
          </div>
          <p className="mt-1 font-display text-sm font-semibold text-slate-900">
            {HARDWARE_SPECS.ramSpec}
          </p>
          <p className="mt-0.5 font-mono text-xs text-slate-600 tabular-nums">
            Teto cgroup: {systemdConfig.memoryHighMb || 'Sem limite'} MB High · malloc_trim(0)
          </p>
        </div>
      </section>

      <section
        aria-label="Matriz quantitativa de eficiência jarvisV2 vs configuração atual"
        className="overflow-hidden rounded-lg border border-slate-200 bg-white"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Impacto Quantitativo no Seu Hardware (jarvisV2 Original vs Configuração Atual)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Os indicadores na coluna direita refletem em tempo real os parâmetros configurados nas Etapas 1, 2 e 3.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            Estado GPU ocioso:{' '}
            <strong className="text-teal-800">
              {currentMetrics.d3ColdCapable ? 'D3cold (0W)' : 'Acordada (~11W)'}
            </strong>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600">
                <th className="px-5 py-3 font-medium">Métrica de Sistema</th>
                <th className="px-5 py-3 text-right font-medium whitespace-nowrap">jarvisV2 Original</th>
                <th className="px-5 py-3 text-right font-medium whitespace-nowrap">Configuração Atual</th>
                <th className="px-5 py-3 font-medium">Mecanismo Técnico Aplicado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              <tr className="hover:bg-slate-50/70">
                <td className="px-5 py-3 font-medium text-slate-900">
                  VRAM Ocupada em Repouso (Escuta)
                </td>
                <td className="px-5 py-3 text-right font-mono text-slate-500 whitespace-nowrap">
                  {baselineMetrics.idleVramMb} MB
                </td>
                <td
                  data-testid="metric-idle-vram"
                  className="px-5 py-3 text-right font-mono font-semibold text-teal-800 whitespace-nowrap"
                >
                  {currentMetrics.idleVramMb} MB
                </td>
                <td className="px-5 py-3 text-slate-600">
                  Lazy Load sob demanda + descarga automática após {pythonConfig.vramIdleTtlSec}s (permite D3cold)
                </td>
              </tr>

              <tr className="hover:bg-slate-50/70">
                <td className="px-5 py-3 font-medium text-slate-900">
                  VRAM em Pico de Transcrição (RTX 4060)
                </td>
                <td className="px-5 py-3 text-right font-mono text-slate-500 whitespace-nowrap">
                  {baselineMetrics.activeVramMb} MB
                </td>
                <td
                  data-testid="metric-active-vram"
                  className="px-5 py-3 text-right font-mono font-semibold text-teal-800 whitespace-nowrap"
                >
                  {currentMetrics.activeVramMb} MB
                </td>
                <td className="px-5 py-3 text-slate-600">
                  Quantização <code className="font-mono">{pythonConfig.computeType}</code> nos Tensor Cores Ada Lovelace ({pythonConfig.whisperModel})
                </td>
              </tr>

              <tr className="hover:bg-slate-50/70">
                <td className="px-5 py-3 font-medium text-slate-900">
                  Carga de CPU em Escuta (i5-13420H)
                </td>
                <td className="px-5 py-3 text-right font-mono text-slate-500 whitespace-nowrap">
                  {baselineMetrics.idleCpuPercent.toFixed(1)}% (12T spin)
                </td>
                <td
                  data-testid="metric-idle-cpu"
                  className="px-5 py-3 text-right font-mono font-semibold text-teal-800 whitespace-nowrap"
                >
                  {currentMetrics.idleCpuPercent.toFixed(1)}% ({systemdConfig.pinEfficiencyCores ? 'E-cores 8–11' : 'Global'})
                </td>
                <td className="px-5 py-3 text-slate-600">
                  <code className="font-mono">OMP_WAIT_POLICY=PASSIVE</code> + {pythonConfig.onnxThreads} threads ONNX + <code className="font-mono">CPUAffinity=8-11</code>
                </td>
              </tr>

              <tr className="hover:bg-slate-50/70">
                <td className="px-5 py-3 font-medium text-slate-900">
                  Inferências CUDA em Comando de 8s
                </td>
                <td className="px-5 py-3 text-right font-mono text-slate-500 whitespace-nowrap">
                  {baselineMetrics.cudaCallsPer8sSpeech}x cumulativas O(N²)
                </td>
                <td
                  data-testid="metric-cuda-calls"
                  className="px-5 py-3 text-right font-mono font-semibold text-teal-800 whitespace-nowrap"
                >
                  {currentMetrics.cudaCallsPer8sSpeech}x {pythonConfig.singleShotVad ? 'Single-Shot VAD' : 'periódicas'}
                </td>
                <td className="px-5 py-3 text-slate-600">
                  <code className="font-mono">PreallocatedAudioBuffer</code> contíguo + disparo único por silêncio RMS (640 ms)
                </td>
              </tr>

              <tr className="hover:bg-slate-50/70">
                <td className="px-5 py-3 font-medium text-slate-900">
                  RSS do Daemon nos 16 GB DDR5
                </td>
                <td className="px-5 py-3 text-right font-mono text-slate-500 whitespace-nowrap">
                  ~{baselineMetrics.daemonRssMb} MB (sem teto)
                </td>
                <td className="px-5 py-3 text-right font-mono font-semibold text-teal-800 whitespace-nowrap">
                  ~{currentMetrics.daemonRssMb} MB (cap {systemdConfig.memoryHighMb || 'off'}M)
                </td>
                <td className="px-5 py-3 text-slate-600">
                  Remoção de scipy/sklearn + <code className="font-mono">libc.malloc_trim(0)</code> + <code className="font-mono">BoundedSemaphore(1)</code>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section
        aria-label="Gargalos diagnosticados no jarvisV2 e soluções implementadas"
        className="rounded-lg border border-slate-200 bg-white p-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3.5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              5 Gargalos Encontrados no Repositório <code className="font-mono text-sm">jarvisV2</code> &amp; Refatorações Aplicadas
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Todos os arquivos do projeto já foram refatorados e validados por testes unitários.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <HardDrive className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
            <span>5 artefatos atualizados</span>
          </span>
        </div>

        <ol className="divide-y divide-slate-100">
          {BOTTLENECK_DIAGNOSTICS.map((item) => (
            <li
              key={item.index}
              className="grid grid-cols-1 gap-4 py-4 first:pt-4 last:pb-1 lg:grid-cols-12 lg:items-start"
            >
              <div className="lg:col-span-4">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-mono text-xs font-semibold text-teal-700 tabular-nums">
                    {item.index}.
                  </span>
                  <h3 className="text-sm font-semibold text-slate-900">{item.component}</h3>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  <strong className="font-medium text-slate-800">Problema no v2.0: </strong>
                  {item.problem}
                </p>
              </div>

              <div className="lg:col-span-6">
                <p className="text-xs leading-relaxed text-slate-700">
                  <strong className="font-medium text-teal-900">Refatoração v3.0: </strong>
                  {item.solution}
                </p>
              </div>

              <div className="flex lg:col-span-2 lg:justify-end">
                <button
                  type="button"
                  onClick={() => onNavigateStage(item.targetTab)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                  <span>{item.actionLabel}</span>
                  <ArrowRight className="h-3 w-3 text-slate-400" aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section
        aria-label="Verificador interativo de roteamento Zero-Sandbox"
        className="rounded-lg border border-slate-200 bg-white p-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Testador do Roteador Zero-Sandbox &amp; Atalhos Locais
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Verifique quais comandos resolvem localmente em &lt; 15 ms (sem acordar o LLM <code className="font-mono">agy</code> e livres da CPUAffinity dos E-cores via <code className="font-mono">systemd-run --scope</code>).
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-teal-800 tabular-nums">
            Latência estimada: ~{decision.estimatedLatencyMs} ms
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-6">
            <label htmlFor="audit-test-phrase" className="block text-xs font-medium text-slate-700">
              Comando de Voz Transcrito
            </label>
            <input
              id="audit-test-phrase"
              type="text"
              value={testPhrase}
              onChange={(e) => setTestPhrase(e.target.value)}
              className="block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
            <div className="flex flex-wrap gap-1.5">
              {PRESET_TEST_COMMANDS.map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  onClick={() => setTestPhrase(cmd)}
                  className="min-h-[34px] rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                >
                  {cmd}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-[#0F172A] p-4 text-slate-100 lg:col-span-6">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5 text-xs">
              <span className="flex items-center gap-1.5 font-mono font-medium text-teal-300">
                <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                <span data-testid="audit-route-code">{decision.route}</span>
              </span>
              <span className="flex items-center gap-1 text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Imune ao Sandbox</span>
              </span>
            </div>
            <p className="mt-2.5 text-xs text-slate-300">{decision.summary}</p>
            <pre className="mt-3 overflow-x-auto rounded bg-[#0B1120] p-3 font-mono text-xs text-slate-100">
              <code data-testid="audit-route-argv">{decision.argv.join(' ')}</code>
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
