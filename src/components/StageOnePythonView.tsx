import {
  estimateWhisperVramMb,
  generatePythonScript,
  PythonConfig,
  VramResidencyStrategy,
  WakeWordModelName,
  WhisperComputeType,
  WhisperLanguage,
  WhisperModelSize,
} from '../lib/jarvisGenerator';
import { CodeArtifactPanel } from './CodeArtifactPanel';

interface StageOnePythonViewProps {
  config: PythonConfig;
  onChange: (next: PythonConfig) => void;
}

const EXECUTION_STEPS = [
  {
    index: '01',
    title: 'Escuta ONNX passiva nos E-cores (CPU 8–11)',
    detail:
      'openWakeWord executa com OMP_WAIT_POLICY=PASSIVE e 2 threads, mantendo os 4 P-cores do i5-13420H livres em estados profundos de economia.',
  },
  {
    index: '02',
    title: 'Ciclo D3cold + Pré-carga Paralela na RTX 4060',
    detail:
      'Em repouso o daemon ocupa 0 MB de VRAM. Ao detectar a wake word, carrega int8_float16 (~680 MB) em background enquanto grava os primeiros fonemas.',
  },
  {
    index: '03',
    title: 'PreallocatedAudioBuffer O(1) + Single-Shot VAD',
    detail:
      'Grava em array contíguo na DDR5 com anel de pré-roll (320 ms) e transcreve uma única vez após 640 ms de silêncio RMS, eliminando o custo O(N²).',
  },
  {
    index: '04',
    title: 'Roteador Zero-Sandbox + Worker agy com Semáforo',
    detail:
      'Apps e áudio resolvem localmente em < 15 ms; consultas complexas usam thread assíncrona com BoundedSemaphore(1) sem travar o PipeWire.',
  },
  {
    index: '05',
    title: 'Descarga por TTL ou SIGTERM + malloc_trim(0)',
    detail:
      'Após 180s sem uso ou ao receber SIGTERM, libera o contexto CUDA e devolve páginas livres da glibc aos 16 GB DDR5.',
  },
];

export function StageOnePythonView({ config, onChange }: StageOnePythonViewProps) {
  const generatedCode = generatePythonScript(config);
  const activeVramMb = estimateWhisperVramMb(config.whisperModel, config.computeType);
  const idleVramMb = config.vramStrategy === 'ttl_ondemand' ? 0 : activeVramMb;

  function handleStopWordsInput(value: string) {
    const parsed = value
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
    onChange({
      ...config,
      stopWords: parsed.length > 0 ? parsed : ['okay', 'ok'],
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Etapa 1 · Daemon Python v3.0 (CPU Híbrida + Tensor Cores)
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Ajuste a residência de VRAM na RTX 4060, quantização Tensor Core, threads do i5-13420H e transcrição Single-Shot VAD.
          </p>
        </div>
        <div className="shrink-0 pt-1 text-sm text-slate-600 tabular-nums whitespace-nowrap">
          <span>VRAM Repouso: </span>
          <strong className="font-mono font-semibold text-teal-800">{idleVramMb} MB</strong>
          <span className="mx-1.5 text-slate-400" aria-hidden="true">
            ·
          </span>
          <span>Pico: </span>
          <strong className="font-mono font-semibold text-slate-900">{activeVramMb} MB</strong>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-5">
          <section
            aria-label="Parâmetros do assistente Python"
            className="rounded-lg border border-slate-200 bg-white p-5"
          >
            <h2 className="text-base font-semibold text-slate-900">
              Parâmetros de Inferência e Eficiência
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Calibrado para RTX 4060 (8 GB) + i5-13420H. Qualquer alteração regenera{' '}
              <code className="font-mono">assistente_jarvis.py</code> instantaneamente.
            </p>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label
                  htmlFor="vram-strategy"
                  className="block text-xs font-medium text-slate-700"
                >
                  Estratégia de Residência de VRAM (RTX 4060)
                </label>
                <select
                  id="vram-strategy"
                  value={config.vramStrategy}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      vramStrategy: e.target.value as VramResidencyStrategy,
                    })
                  }
                  className="mt-1.5 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                >
                  <option value="ttl_ondemand">
                    Sob Demanda com TTL ({config.vramIdleTtlSec}s) — 0 MB em repouso / D3cold 0W (Recomendado)
                  </option>
                  <option value="always_resident">
                    Sempre Residente na VRAM — Zero cold-start (mantém dGPU acordada)
                  </option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="whisper-model"
                  className="block text-xs font-medium text-slate-700"
                >
                  Modelo faster-whisper (CUDA)
                </label>
                <select
                  id="whisper-model"
                  value={config.whisperModel}
                  onChange={(e) =>
                    onChange({ ...config, whisperModel: e.target.value as WhisperModelSize })
                  }
                  className="mt-1.5 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                >
                  <option value="small">small (equilíbrio ideal)</option>
                  <option value="distil-large-v3">distil-large-v3 (máxima precisão)</option>
                  <option value="base">base (ultraleve)</option>
                  <option value="tiny">tiny (mínima VRAM)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="compute-type"
                  className="block text-xs font-medium text-slate-700"
                >
                  Quantização Tensor Core
                </label>
                <select
                  id="compute-type"
                  value={config.computeType}
                  onChange={(e) =>
                    onChange({ ...config, computeType: e.target.value as WhisperComputeType })
                  }
                  className="mt-1.5 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                >
                  <option value="int8_float16">int8_float16 (Ada Lovelace · -42% VRAM)</option>
                  <option value="float16">float16 (v2.0 legado)</option>
                  <option value="int8">int8 puro</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="wake-model"
                  className="block text-xs font-medium text-slate-700"
                >
                  Modelo openWakeWord (CPU)
                </label>
                <select
                  id="wake-model"
                  value={config.wakeWordModel}
                  onChange={(e) =>
                    onChange({ ...config, wakeWordModel: e.target.value as WakeWordModelName })
                  }
                  className="mt-1.5 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                >
                  <option value="hey_jarvis">hey_jarvis</option>
                  <option value="hey_mycroft">hey_mycroft</option>
                  <option value="alexa">alexa</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="onnx-threads"
                  className="block text-xs font-medium text-slate-700"
                >
                  Threads ONNX (i5-13420H)
                </label>
                <select
                  id="onnx-threads"
                  value={String(config.onnxThreads)}
                  onChange={(e) =>
                    onChange({ ...config, onnxThreads: Number(e.target.value) })
                  }
                  className="mt-1.5 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                >
                  <option value="1">1 thread (mínimo consumo)</option>
                  <option value="2">2 threads (ideal E-cores)</option>
                  <option value="4">4 threads (todos E-cores)</option>
                  <option value="12">12 threads (padrão sem trava)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="whisper-lang"
                  className="block text-xs font-medium text-slate-700"
                >
                  Idioma da Transcrição
                </label>
                <select
                  id="whisper-lang"
                  value={config.language}
                  onChange={(e) =>
                    onChange({ ...config, language: e.target.value as WhisperLanguage })
                  }
                  className="mt-1.5 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                >
                  <option value="pt">Português (pt)</option>
                  <option value="en">Inglês (en)</option>
                  <option value="auto">Automático</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="wake-threshold"
                  className="flex items-center justify-between text-xs font-medium text-slate-700"
                >
                  <span>Limiar Wake Word</span>
                  <span className="font-mono text-slate-900 tabular-nums">
                    {config.wakeThreshold.toFixed(2)}
                  </span>
                </label>
                <input
                  id="wake-threshold"
                  type="range"
                  min={0.25}
                  max={0.85}
                  step={0.02}
                  value={config.wakeThreshold}
                  onChange={(e) =>
                    onChange({ ...config, wakeThreshold: Number(e.target.value) })
                  }
                  className="mt-3 h-2 w-full cursor-pointer accent-teal-700"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="stop-words"
                  className="block text-xs font-medium text-slate-700"
                >
                  Stop Words (separadas por vírgula)
                </label>
                <input
                  id="stop-words"
                  type="text"
                  defaultValue={config.stopWords.join(', ')}
                  onChange={(e) => handleStopWordsInput(e.target.value)}
                  className="mt-1.5 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                />
              </div>

              <div className="sm:col-span-2 space-y-2.5 border-t border-slate-100 pt-3">
                <div className="flex items-start gap-3">
                  <input
                    id="single-shot-vad"
                    type="checkbox"
                    checked={config.singleShotVad}
                    onChange={(e) => onChange({ ...config, singleShotVad: e.target.checked })}
                    className="mt-1 h-4 w-4 rounded border-slate-300 accent-teal-700"
                  />
                  <label htmlFor="single-shot-vad" className="text-xs leading-relaxed text-slate-700">
                    Usar <strong className="font-medium text-slate-900">Single-Shot VAD + PreallocatedAudioBuffer</strong> (elimina re-transcrições cumulativas O(N²) na RTX 4060).
                  </label>
                </div>

                <div className="flex items-start gap-3">
                  <input
                    id="async-agy-worker"
                    type="checkbox"
                    checked={config.asyncAgyWorker}
                    onChange={(e) => onChange({ ...config, asyncAgyWorker: e.target.checked })}
                    className="mt-1 h-4 w-4 rounded border-slate-300 accent-teal-700"
                  />
                  <label htmlFor="async-agy-worker" className="text-xs leading-relaxed text-slate-700">
                    Executar agente <code className="font-mono text-slate-900">agy</code> em worker assíncrono com <code className="font-mono text-slate-900">BoundedSemaphore(1)</code> (não congela o microfone nem empilha RAM DDR5).
                  </label>
                </div>
              </div>
            </div>
          </section>

          <section
            aria-label="Fluxo de execução e segurança de VRAM"
            className="rounded-lg border border-slate-200 bg-white p-5"
          >
            <h2 className="text-base font-semibold text-slate-900">Arquitetura do Pipeline v3.0</h2>
            <ol className="mt-4 divide-y divide-slate-100">
              {EXECUTION_STEPS.map((step) => (
                <li key={step.index} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                  <span className="pt-0.5 font-mono text-xs font-semibold text-teal-700 tabular-nums">
                    {step.index}
                  </span>
                  <div>
                    <p className="text-sm font-medium text-slate-900">{step.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{step.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="xl:col-span-7">
          <CodeArtifactPanel
            filename="assistente_jarvis.py"
            targetPath="~/.local/bin/assistente_jarvis.py"
            languageLabel="Python 3 · D3cold + Tensor Cores + E-cores"
            code={generatedCode}
          />
        </div>
      </div>
    </div>
  );
}
