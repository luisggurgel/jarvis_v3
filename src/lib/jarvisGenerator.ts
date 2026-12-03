export type WakeWordModelName = 'hey_jarvis' | 'hey_mycroft' | 'alexa';
export type WhisperModelSize = 'tiny' | 'base' | 'small' | 'distil-large-v3';
export type WhisperComputeType = 'int8_float16' | 'float16' | 'int8';
export type WhisperLanguage = 'pt' | 'en' | 'auto';
export type NitroThermalProfile = 'quiet' | 'balanced' | 'performance';
export type VramResidencyStrategy = 'ttl_ondemand' | 'always_resident';

export interface PythonConfig {
  wakeWordModel: WakeWordModelName;
  wakeThreshold: number;
  whisperModel: WhisperModelSize;
  computeType: WhisperComputeType;
  language: WhisperLanguage;
  bufferIntervalSec: number;
  maxRecordingSec: number;
  stopWords: string[];
  commandBinary: string;
  commandSubcommand: string;
  enableAutoVadStop?: boolean;
  vadSilenceSec?: number;
  enableZeroSandboxRouter?: boolean;
  vramStrategy: VramResidencyStrategy;
  vramIdleTtlSec: number;
  singleShotVad: boolean;
  onnxThreads: number;
  whisperCpuThreads: number;
  asyncAgyWorker: boolean;
}

export interface SystemdConfig {
  user: string;
  venvPythonPath: string;
  scriptPath: string;
  extraPath: string;
  uid: string;
  includeXdgRuntime: boolean;
  timeoutStopSec: number;
  killModeProcess?: boolean;
  pinEfficiencyCores: boolean;
  memoryHighMb: number;
  memoryMaxMb: number;
}

export interface ThermalGuardConfig {
  profile: NitroThermalProfile;
  gpuTempC: number;
  maxTempC: number;
  externalVramMb: number;
  maxVramMb: number;
  checkIntervalSec: number;
  whisperModel: WhisperModelSize;
  computeType: WhisperComputeType;
  vramStrategy?: VramResidencyStrategy;
  systemRamUsedMb: number;
  minAvailableRamMb: number;
  d3ColdSafeCheck: boolean;
  enableAutoResume: boolean;
}

export interface VramBudgetResult {
  totalVramMb: number;
  waylandBaseMb: number;
  whisperVramMb: number;
  idleWhisperVramMb: number;
  externalVramMb: number;
  usedWhenActiveMb: number;
  usedAfterSigtermMb: number;
  freeAfterSigtermMb: number;
  totalRamMb: number;
  availableRamMb: number;
  jarvisRamRssMb: number;
  gpuPowerStateIdle: 'D3cold (0W)' | 'P8 Ativo (~11W)';
  shouldStopService: boolean;
  decisionCode:
    | 'ACTIVE'
    | 'STOP_SIGTERM_PROFILE'
    | 'STOP_SIGTERM_THERMAL'
    | 'STOP_SIGTERM_VRAM'
    | 'STOP_SIGTERM_RAM';
  decisionLabel: string;
  decisionDetail: string;
}

export interface HardwareEfficiencySnapshot {
  idleVramMb: number;
  activeVramMb: number;
  idleCpuPercent: number;
  idleGpuWatts: number;
  cudaCallsPer8sSpeech: number;
  daemonRssMb: number;
  d3ColdCapable: boolean;
  pCoresProtected: boolean;
}

export interface StopWordMatchResult {
  detected: boolean;
  cleanedCommand: string;
  matchedWord: string | null;
}

export interface CommandRouteDecision {
  route: 'LOCAL_APP_OPEN' | 'LOCAL_APP_CLOSE' | 'LOCAL_SYSTEM_SHORTCUT' | 'AGY_AGENT';
  estimatedLatencyMs: number;
  sandboxProtected: boolean;
  argv: string[];
  summary: string;
}

export type PipelinePhase =
  | 'IDLE_CPU_WAKEWORD'
  | 'RECORDING_BUFFER'
  | 'EXECUTED_COOLDOWN'
  | 'STOPPED_SIGTERM';

export interface PipelineLogEntry {
  id: number;
  timestamp: string;
  level: 'info' | 'wake' | 'whisper' | 'agy' | 'signal';
  message: string;
}

export interface PipelineCommandRecord {
  id: number;
  timestamp: string;
  rawTranscript: string;
  cleanedCommand: string;
  durationSec: number;
  argv: string[];
  route?: CommandRouteDecision['route'];
  estimatedLatencyMs?: number;
}

export interface PipelineState {
  phase: PipelinePhase;
  micHeld: boolean;
  whisperVramMb: number;
  whisperWarmInVram: boolean;
  bufferDurationSec: number;
  accumulatedTranscript: string;
  lastAgyCommand: string | null;
  commandHistory: PipelineCommandRecord[];
  logs: PipelineLogEntry[];
  nextId: number;
}

export type PipelineAction =
  | {
      type: 'TRIGGER_WAKE_WORD';
      score: number;
      model: string;
      timestamp: string;
      activeVramMb?: number;
    }
  | {
      type: 'PUSH_AUDIO_CHUNK';
      chunkSec: number;
      chunkTranscript: string;
      stopWords: string[];
      commandBinary: string;
      commandSubcommand: string;
      maxRecordingSec: number;
      timestamp: string;
      autoVadEnd?: boolean;
      singleShotVad?: boolean;
    }
  | { type: 'EXPIRE_VRAM_TTL'; timestamp: string }
  | { type: 'SEND_SIGTERM'; timestamp: string }
  | {
      type: 'RESTART_SERVICE';
      whisperVramMb: number;
      vramStrategy?: VramResidencyStrategy;
      model: string;
      timestamp: string;
    }
  | { type: 'SYNC_VRAM'; whisperVramMb: number; vramStrategy?: VramResidencyStrategy }
  | { type: 'CLEAR_LOGS' };

export const RTX_4060_TOTAL_VRAM_MB = 8192;
export const SYSTEM_TOTAL_DDR5_MB = 16384;
export const WAYLAND_COMPOSITOR_VRAM_MB = 380;

export const HARDWARE_SPECS = {
  cpuModel: 'Intel Core i5-13420H',
  cpuTopology: '4 P-cores (CPU 0–7) + 4 E-cores (CPU 8–11) · 12 threads',
  gpuModel: 'NVIDIA GeForce RTX 4060 Laptop GPU',
  gpuVram: '8192 MB GDDR6 · Ada Lovelace (Tensor Cores 4ª Ger.)',
  ramSpec: '16384 MB (16 GB) DDR5',
} as const;

export const DEFAULT_PYTHON_CONFIG: PythonConfig = {
  wakeWordModel: 'hey_jarvis',
  wakeThreshold: 0.38,
  whisperModel: 'small',
  computeType: 'int8_float16',
  language: 'pt',
  bufferIntervalSec: 1.6,
  maxRecordingSec: 20.0,
  stopWords: ['okay', 'ok'],
  commandBinary: 'agy',
  commandSubcommand: '-p',
  enableAutoVadStop: true,
  vadSilenceSec: 0.64,
  enableZeroSandboxRouter: true,
  vramStrategy: 'ttl_ondemand',
  vramIdleTtlSec: 180,
  singleShotVad: true,
  onnxThreads: 2,
  whisperCpuThreads: 4,
  asyncAgyWorker: true,
};

export const LEGACY_V2_PYTHON_CONFIG: PythonConfig = {
  wakeWordModel: 'hey_jarvis',
  wakeThreshold: 0.35,
  whisperModel: 'small',
  computeType: 'float16',
  language: 'pt',
  bufferIntervalSec: 1.2,
  maxRecordingSec: 20.0,
  stopWords: ['okay', 'ok'],
  commandBinary: 'agy',
  commandSubcommand: '-p',
  enableAutoVadStop: true,
  vadSilenceSec: 0.72,
  enableZeroSandboxRouter: true,
  vramStrategy: 'always_resident',
  vramIdleTtlSec: 0,
  singleShotVad: false,
  onnxThreads: 12,
  whisperCpuThreads: 8,
  asyncAgyWorker: false,
};

export const DEFAULT_SYSTEMD_CONFIG: SystemdConfig = {
  user: 'luis',
  venvPythonPath: '/home/luis/.local/share/jarvis-venv/bin/python',
  scriptPath: '/home/luis/.local/bin/assistente_jarvis.py',
  extraPath: '/home/luis/.local/bin:/usr/bin',
  uid: '1000',
  includeXdgRuntime: true,
  timeoutStopSec: 5,
  killModeProcess: true,
  pinEfficiencyCores: true,
  memoryHighMb: 1400,
  memoryMaxMb: 1900,
};

export const LEGACY_V2_SYSTEMD_CONFIG: SystemdConfig = {
  ...DEFAULT_SYSTEMD_CONFIG,
  pinEfficiencyCores: false,
  memoryHighMb: 0,
  memoryMaxMb: 0,
};

export const DEFAULT_THERMAL_CONFIG: ThermalGuardConfig = {
  profile: 'balanced',
  gpuTempC: 48,
  maxTempC: 78,
  externalVramMb: 1200,
  maxVramMb: 5800,
  checkIntervalSec: 6,
  whisperModel: 'small',
  computeType: 'int8_float16',
  vramStrategy: 'ttl_ondemand',
  systemRamUsedMb: 8600,
  minAvailableRamMb: 1800,
  d3ColdSafeCheck: true,
  enableAutoResume: true,
};

export const LEGACY_V2_THERMAL_CONFIG: ThermalGuardConfig = {
  profile: 'balanced',
  gpuTempC: 54,
  maxTempC: 78,
  externalVramMb: 1200,
  maxVramMb: 5800,
  checkIntervalSec: 5,
  whisperModel: 'small',
  computeType: 'float16',
  vramStrategy: 'always_resident',
  systemRamUsedMb: 9200,
  minAvailableRamMb: 0,
  d3ColdSafeCheck: false,
  enableAutoResume: false,
};

export function estimateWhisperVramMb(
  model: WhisperModelSize,
  computeType: WhisperComputeType
): number {
  const baseTable: Record<WhisperModelSize, Record<WhisperComputeType, number>> = {
    tiny: { float16: 480, int8_float16: 310, int8: 290 },
    base: { float16: 690, int8_float16: 430, int8: 400 },
    small: { float16: 1180, int8_float16: 680, int8: 630 },
    'distil-large-v3': { float16: 1760, int8_float16: 980, int8: 920 },
  };
  return baseTable[model][computeType];
}

export function evaluateHardwareEfficiency(
  pyConfig: PythonConfig,
  sysConfig: SystemdConfig,
  thermalConfig: ThermalGuardConfig
): HardwareEfficiencySnapshot {
  const activeVramMb = estimateWhisperVramMb(pyConfig.whisperModel, pyConfig.computeType);
  const idleVramMb = pyConfig.vramStrategy === 'ttl_ondemand' ? 0 : activeVramMb;
  const d3ColdCapable =
    pyConfig.vramStrategy === 'ttl_ondemand' && thermalConfig.d3ColdSafeCheck;
  const idleGpuWatts = d3ColdCapable ? 0 : pyConfig.vramStrategy === 'always_resident' ? 11.5 : 8.5;

  const baseCpu = pyConfig.onnxThreads <= 2 ? 0.7 : Math.min(12.5, pyConfig.onnxThreads * 0.82);
  const idleCpuPercent = Number(
    (sysConfig.pinEfficiencyCores ? baseCpu : baseCpu + 1.4).toFixed(1)
  );

  const cudaCallsPer8sSpeech = pyConfig.singleShotVad
    ? 1
    : Math.max(2, Math.floor(8.0 / pyConfig.bufferIntervalSec));

  const daemonRssMb =
    pyConfig.vramStrategy === 'ttl_ondemand'
      ? 235
      : pyConfig.computeType === 'float16'
        ? 610
        : 440;

  return {
    idleVramMb,
    activeVramMb,
    idleCpuPercent,
    idleGpuWatts,
    cudaCallsPer8sSpeech,
    daemonRssMb,
    d3ColdCapable,
    pCoresProtected: sysConfig.pinEfficiencyCores && pyConfig.onnxThreads <= 2,
  };
}

export function cleanStopWord(
  transcript: string,
  stopWords: string[] = ['okay', 'ok']
): StopWordMatchResult {
  const normalizedWords = stopWords
    .map((w) => w.trim().toLowerCase())
    .filter((w) => w.length > 0);

  if (!transcript.trim() || normalizedWords.length === 0) {
    return {
      detected: false,
      cleanedCommand: transcript.trim(),
      matchedWord: null,
    };
  }

  const sorted = [...normalizedWords].sort((a, b) => b.length - a.length);
  const escaped = sorted.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp(`\\b(${escaped.join('|')})\\b[\\s,.;:!?]*`, 'gi');

  const firstMatch = pattern.exec(transcript);
  if (!firstMatch) {
    return {
      detected: false,
      cleanedCommand: transcript.trim(),
      matchedWord: null,
    };
  }

  pattern.lastIndex = 0;
  const cleaned = transcript
    .replace(pattern, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;:!?-]+|[\s,.;:!?-]+$/g, '');

  return {
    detected: true,
    cleanedCommand: cleaned,
    matchedWord: firstMatch[1].toLowerCase(),
  };
}

const KNOWN_DESKTOP_APPS: Record<string, string[]> = {
  spotify: ['flatpak', 'run', 'com.spotify.Client'],
  firefox: ['firefox'],
  navegador: ['firefox'],
  chrome: ['google-chrome'],
  'google chrome': ['google-chrome'],
  brave: ['brave-browser'],
  vscode: ['code'],
  'vs code': ['code'],
  code: ['code'],
  terminal: ['ptyxis'],
  konsole: ['konsole'],
  arquivos: ['dolphin'],
  dolphin: ['dolphin'],
  nautilus: ['nautilus'],
  calculadora: ['gnome-calculator'],
  configuracoes: ['gnome-control-center'],
  configurações: ['gnome-control-center'],
  discord: ['flatpak', 'run', 'com.discordapp.Discord'],
  steam: ['steam'],
  vlc: ['vlc'],
  obs: ['obs'],
};

export function classifyVoiceCommand(
  cleanedCommand: string,
  commandBinary = 'agy',
  commandSubcommand = '-p'
): CommandRouteDecision {
  const text = cleanedCommand.trim().replace(/^[,.;:!?-]+|[,.;:!?-]+$/g, '');
  const lowered = text.toLowerCase();

  if (
    lowered.includes('aumentar volume') ||
    lowered.includes('subir volume') ||
    lowered.includes('diminuir volume') ||
    lowered.includes('baixar volume') ||
    lowered.includes('mutar') ||
    lowered.includes('silenciar')
  ) {
    const delta = lowered.includes('diminuir') || lowered.includes('baixar') ? '10%-' : '10%+';
    return {
      route: 'LOCAL_SYSTEM_SHORTCUT',
      estimatedLatencyMs: 12,
      sandboxProtected: true,
      argv: ['wpctl', 'set-volume', '@DEFAULT_AUDIO_SINK@', delta],
      summary: 'Atalho nativo PipeWire (wpctl) executado em < 15ms sem acordar GPU ou LLM',
    };
  }

  if (lowered.includes('modo silencioso') || lowered.includes('perfil silencioso')) {
    return {
      route: 'LOCAL_SYSTEM_SHORTCUT',
      estimatedLatencyMs: 14,
      sandboxProtected: true,
      argv: ['powerprofilesctl', 'set', 'power-saver'],
      summary: 'Troca direta de perfil ACPI no i5-13420H via powerprofilesctl sem LLM',
    };
  }

  const openMatch = text.match(
    /^(?:(?:por\s+favor|jarvis|ei\s+jarvis|pode)\s+)*(?:abr(?:ir|a|e)|inici(?:ar|a|e)|execut(?:ar|a|e)|lan[cç](?:ar|a|e)|rod(?:ar|a|e)|open|launch)\s+(?:(?:o|a|os|as|meu|minha|um|uma|aplicativo|app|programa)\s+)*([a-zA-ZÀ-ÿ0-9._ -]+?)$/i
  );
  if (openMatch) {
    const target = openMatch[1].trim().toLowerCase();
    const resolved = KNOWN_DESKTOP_APPS[target] ?? [target.split(/\s+/)[0]];
    return {
      route: 'LOCAL_APP_OPEN',
      estimatedLatencyMs: 14,
      sandboxProtected: true,
      argv: ['systemd-run', '--user', '--scope', '--collect', ...resolved],
      summary:
        'App lançado em app.slice fora do sandbox e livre da CPUAffinity dos E-cores do daemon',
    };
  }

  const closeMatch = text.match(
    /^(?:(?:por\s+favor|jarvis|ei\s+jarvis|pode)\s+)*(?:fech(?:ar|a|e)|encerr(?:ar|a|e)|mat(?:ar|a|e)|sa(?:ir|ia)\s+d[oa]|close|kill)\s+(?:(?:o|a|os|as|meu|minha|aplicativo|app|programa)\s+)*([a-zA-ZÀ-ÿ0-9._ -]+?)$/i
  );
  if (closeMatch) {
    const target = closeMatch[1].trim().toLowerCase();
    if (!target.includes('jarvis')) {
      return {
        route: 'LOCAL_APP_CLOSE',
        estimatedLatencyMs: 15,
        sandboxProtected: true,
        argv: ['pkill', '-TERM', '-i', '-f', target.split(/\s+/)[0]],
        summary: 'Encerramento direto de processo local sem instanciar subshell do agy',
      };
    }
  }

  return {
    route: 'AGY_AGENT',
    estimatedLatencyMs: 3800,
    sandboxProtected: true,
    argv: [commandBinary, commandSubcommand, text],
    summary: `Tarefa complexa despachada em worker assíncrono (BoundedSemaphore=1) para ${commandBinary}`,
  };
}

export function validateSystemdConfig(config: SystemdConfig): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!config.user.trim()) {
    errors.user = 'Informe o usuario Linux (ex: luis).';
  } else if (!/^[a-z_][a-z0-9_-]{0,31}$/.test(config.user.trim())) {
    errors.user = 'Usuario Linux invalido (use apenas letras minusculas, numeros, _ ou -).';
  }

  if (!config.venvPythonPath.trim().startsWith('/')) {
    errors.venvPythonPath = 'O caminho do Python no venv deve ser absoluto (comecar com /).';
  }

  if (!config.scriptPath.trim().startsWith('/')) {
    errors.scriptPath = 'O caminho do assistente_jarvis.py deve ser absoluto (comecar com /).';
  }

  if (!config.extraPath.trim()) {
    errors.extraPath = 'Defina a variavel PATH para localizar o binario agy e o Python.';
  }

  if (config.memoryHighMb > 0 && config.memoryMaxMb > 0 && config.memoryMaxMb <= config.memoryHighMb) {
    errors.memoryMaxMb = 'MemoryMax deve ser maior que MemoryHigh (ex: 1900 MB > 1400 MB).';
  }

  return errors;
}

export function evaluateThermalVramState(config: ThermalGuardConfig): VramBudgetResult {
  const activeModelVramMb = estimateWhisperVramMb(config.whisperModel, config.computeType);
  const strategy = config.vramStrategy ?? 'always_resident';
  const idleWhisperVramMb = strategy === 'ttl_ondemand' ? 0 : activeModelVramMb;
  const totalVramMb = RTX_4060_TOTAL_VRAM_MB;
  const totalRamMb = SYSTEM_TOTAL_DDR5_MB;
  const waylandBaseMb = WAYLAND_COMPOSITOR_VRAM_MB;

  const jarvisRamRssMb = strategy === 'ttl_ondemand' ? 235 : 460;
  const systemRamUsed = config.systemRamUsedMb ?? 8600;
  const availableRamMb = Math.max(0, totalRamMb - systemRamUsed - jarvisRamRssMb);
  const minRamGuard = config.minAvailableRamMb ?? 0;

  const usedWhenActiveMb = Math.min(
    totalVramMb,
    waylandBaseMb + config.externalVramMb + activeModelVramMb
  );
  const usedAfterSigtermMb = Math.min(totalVramMb, waylandBaseMb + config.externalVramMb);
  const freeAfterSigtermMb = Math.max(0, totalVramMb - usedAfterSigtermMb);

  const gpuPowerStateIdle: VramBudgetResult['gpuPowerStateIdle'] =
    strategy === 'ttl_ondemand' && config.d3ColdSafeCheck && config.externalVramMb === 0
      ? 'D3cold (0W)'
      : 'P8 Ativo (~11W)';

  if (config.profile === 'performance') {
    return {
      totalVramMb,
      waylandBaseMb,
      whisperVramMb: 0,
      idleWhisperVramMb: 0,
      externalVramMb: config.externalVramMb,
      usedWhenActiveMb,
      usedAfterSigtermMb,
      freeAfterSigtermMb,
      totalRamMb,
      availableRamMb: Math.max(0, totalRamMb - systemRamUsed),
      jarvisRamRssMb: 0,
      gpuPowerStateIdle,
      shouldStopService: true,
      decisionCode: 'STOP_SIGTERM_PROFILE',
      decisionLabel: 'SIGTERM enviado (Perfil Desempenho)',
      decisionDetail:
        'Perfil Desempenho ativo para jogos/3D. O guarda pausa o Jarvis via SIGTERM (liberando VRAM e RAM DDR5) e religará por histerese ao voltar ao modo Equilibrado.',
    };
  }

  if (config.gpuTempC >= config.maxTempC) {
    return {
      totalVramMb,
      waylandBaseMb,
      whisperVramMb: 0,
      idleWhisperVramMb: 0,
      externalVramMb: config.externalVramMb,
      usedWhenActiveMb,
      usedAfterSigtermMb,
      freeAfterSigtermMb,
      totalRamMb,
      availableRamMb: Math.max(0, totalRamMb - systemRamUsed),
      jarvisRamRssMb: 0,
      gpuPowerStateIdle,
      shouldStopService: true,
      decisionCode: 'STOP_SIGTERM_THERMAL',
      decisionLabel: `SIGTERM enviado (GPU ${config.gpuTempC}°C)`,
      decisionDetail: `A RTX 4060 atingiu ${config.gpuTempC}°C (limite ${config.maxTempC}°C). Serviço pausado; histerese reativará apenas abaixo de ${config.maxTempC - 10}°C.`,
    };
  }

  if (config.externalVramMb + waylandBaseMb >= config.maxVramMb) {
    return {
      totalVramMb,
      waylandBaseMb,
      whisperVramMb: 0,
      idleWhisperVramMb: 0,
      externalVramMb: config.externalVramMb,
      usedWhenActiveMb,
      usedAfterSigtermMb,
      freeAfterSigtermMb,
      totalRamMb,
      availableRamMb: Math.max(0, totalRamMb - systemRamUsed),
      jarvisRamRssMb: 0,
      gpuPowerStateIdle,
      shouldStopService: true,
      decisionCode: 'STOP_SIGTERM_VRAM',
      decisionLabel: 'SIGTERM enviado (Pressão nos 8 GB de VRAM)',
      decisionDetail: `Uso externo + Wayland (${config.externalVramMb + waylandBaseMb} MB) superou ${config.maxVramMb} MB. Whisper descarregado para proteger jogos/renderizadores da RTX 4060.`,
    };
  }

  if (minRamGuard > 0 && availableRamMb <= minRamGuard) {
    return {
      totalVramMb,
      waylandBaseMb,
      whisperVramMb: 0,
      idleWhisperVramMb: 0,
      externalVramMb: config.externalVramMb,
      usedWhenActiveMb,
      usedAfterSigtermMb,
      freeAfterSigtermMb,
      totalRamMb,
      availableRamMb: Math.max(0, totalRamMb - systemRamUsed),
      jarvisRamRssMb: 0,
      gpuPowerStateIdle,
      shouldStopService: true,
      decisionCode: 'STOP_SIGTERM_RAM',
      decisionLabel: 'SIGTERM enviado (Pressão nos 16 GB DDR5)',
      decisionDetail: `MemAvailable caiu para ${availableRamMb} MB (abaixo de ${minRamGuard} MB). Daemon pausado antes que o systemd-oomd encerre abas ou a sessão Wayland.`,
    };
  }

  const strategyNote =
    strategy === 'ttl_ondemand'
      ? `0 MB em repouso (D3cold) · pico de ${activeModelVramMb} MB sob demanda`
      : `${activeModelVramMb} MB residente em ${config.computeType}`;

  return {
    totalVramMb,
    waylandBaseMb,
    whisperVramMb: activeModelVramMb,
    idleWhisperVramMb,
    externalVramMb: config.externalVramMb,
    usedWhenActiveMb,
    usedAfterSigtermMb,
    freeAfterSigtermMb,
    totalRamMb,
    availableRamMb,
    jarvisRamRssMb,
    gpuPowerStateIdle,
    shouldStopService: false,
    decisionCode: 'ACTIVE',
    decisionLabel: 'Serviço ativo (Folga térmica, VRAM e DDR5)',
    decisionDetail: `RTX 4060 a ${config.gpuTempC}°C (${totalVramMb - usedWhenActiveMb} MB VRAM livres em pico; ${strategyNote}) e ${availableRamMb} MB livres nos 16 GB DDR5.`,
  };
}

export function generatePythonScript(config: PythonConfig): string {
  const safeStopWords =
    config.stopWords.length > 0 ? config.stopWords : ['okay', 'ok'];
  const stopWordsTuple = safeStopWords.map((w) => `"${w.replace(/"/g, '')}"`).join(', ');
  const stopTupleSyntax = safeStopWords.length === 1 ? `(${stopWordsTuple},)` : `(${stopWordsTuple})`;
  const cmdBinary = config.commandBinary.trim() || 'agy';
  const cmdSub = config.commandSubcommand.trim() || '-p';
  const autoVad = config.enableAutoVadStop !== false ? '1' : '0';
  const vadSilence = (config.vadSilenceSec ?? 0.64).toFixed(2);
  const singleShot = config.singleShotVad !== false ? '1' : '0';
  const asyncAgy = config.asyncAgyWorker !== false ? '1' : '0';
  const vramStrategy = config.vramStrategy ?? 'ttl_ondemand';
  const vramTtl = (config.vramIdleTtlSec ?? 180).toFixed(1);
  const onnxThreads = Math.max(1, Math.min(8, config.onnxThreads || 2));
  const whisperThreads = Math.max(1, Math.min(8, config.whisperCpuThreads || 4));

  return `#!/usr/bin/env python3
"""
Assistente Jarvis Offline v3.0 — Otimizado para i5-13420H + RTX 4060 (8GB) + 16GB DDR5
- Ciclo de vida VRAM '${vramStrategy}' (TTL=${vramTtl}s) compativel com hibernacao PCIe D3cold
- Quantizacao ${config.computeType} nos Tensor Cores Ada Lovelace + fallback seguro CPU int8
- Buffer contiguo PreallocatedAudioBuffer O(1) + Single-Shot VAD (elimina custo O(N^2))
- Threads ONNX (${onnxThreads}) + OMP_WAIT_POLICY=PASSIVE + malloc_trim(0) para proteger P-cores e DDR5
"""

import configparser
import ctypes
import gc
import glob
import os
import re
import shlex
import shutil
import signal
import site
import subprocess
import sys
import threading
import time
import types
from pathlib import Path
from typing import Optional

os.environ.setdefault("OMP_NUM_THREADS", "${onnxThreads}")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "${onnxThreads}")
os.environ.setdefault("OMP_WAIT_POLICY", "PASSIVE")

# Evita que openwakeword/__init__.py importe scipy/scikit-learn (poupando ~90 MB DDR5 e compativel com --no-deps)
if "openwakeword.custom_verifier_model" not in sys.modules:
    _oww_verifier_stub = types.ModuleType("openwakeword.custom_verifier_model")
    _oww_verifier_stub.train_custom_verifier = None
    sys.modules["openwakeword.custom_verifier_model"] = _oww_verifier_stub

import numpy as np
import pyaudio
from faster_whisper import WhisperModel
from openwakeword.model import Model as WakeWordModel

# --- Configuracoes principais ---
SAMPLE_RATE = 16000
CHANNELS = 1
CHUNK_SAMPLES = 1280  # 80ms em 16kHz
TRANSCRIBE_INTERVAL_SEC = ${config.bufferIntervalSec.toFixed(1)}
MAX_RECORDING_SEC = ${config.maxRecordingSec.toFixed(1)}
PRE_ROLL_FRAMES = 4

SINGLE_SHOT_VAD_MODE = os.environ.get("JARVIS_SINGLE_SHOT_VAD", "${singleShot}") == "1"
ENABLE_AUTO_VAD_STOP = os.environ.get("JARVIS_AUTO_VAD_STOP", "${autoVad}") == "1"
VAD_SPEECH_RMS_THRESHOLD = float(os.environ.get("JARVIS_VAD_RMS", "300.0"))
VAD_SILENCE_DURATION_SEC = float(os.environ.get("JARVIS_VAD_SILENCE_SEC", "${vadSilence}"))
MIN_SPEECH_DURATION_SEC = 0.28

WAKE_WORD_MODEL = os.environ.get("JARVIS_WAKE_MODEL", "${config.wakeWordModel}")
WAKE_WORD_THRESHOLD = float(os.environ.get("JARVIS_WAKE_THRESHOLD", "${config.wakeThreshold.toFixed(2)}"))
ONNX_CPU_THREADS = ${onnxThreads}
WHISPER_CPU_THREADS = ${whisperThreads}

WHISPER_MODEL_SIZE = os.environ.get("JARVIS_WHISPER_MODEL", "${config.whisperModel}")
WHISPER_DEVICE = "cuda"
WHISPER_COMPUTE_TYPE = os.environ.get("JARVIS_COMPUTE_TYPE", "${config.computeType}")
WHISPER_LANGUAGE = os.environ.get("JARVIS_LANGUAGE", "${config.language}")

VRAM_STRATEGY = os.environ.get("JARVIS_VRAM_STRATEGY", "${vramStrategy}")
VRAM_IDLE_TTL_SEC = float(os.environ.get("JARVIS_VRAM_TTL_SEC", "${vramTtl}"))
MIN_FREE_VRAM_MB = 1100
AGY_ASYNC_DEFAULT = os.environ.get("JARVIS_AGY_ASYNC", "${asyncAgy}") == "1"

WHISPER_INITIAL_PROMPT = (
    "Comandos de voz no Fedora Linux: abrir, fechar, Spotify, Firefox, Google Chrome, "
    "Brave, VS Code, terminal, Konsole, Dolphin, arquivos, calculadora, configurações, "
    "Discord, Steam, aumentar volume, diminuir volume, mutar, pausar, okay, ok."
)

STOP_WORDS = ${stopTupleSyntax}
STOP_WORD_PATTERN = re.compile(
    r"\\b(?:" + "|".join(re.escape(w) for w in STOP_WORDS) + r")\\b[\\s,.;:!?]*",
    flags=re.IGNORECASE,
)

running = True
audio_interface: Optional[pyaudio.PyAudio] = None
audio_stream: Optional[pyaudio.Stream] = None
whisper_model: Optional[WhisperModel] = None
whisper_last_used_at: float = 0.0
whisper_lock = threading.Lock()
oww_model: Optional[WakeWordModel] = None
agy_semaphore = threading.BoundedSemaphore(1)
DESKTOP_ENTRY_CACHE: dict[str, tuple[str, list[str]]] = {}


def trim_process_memory() -> None:
    """Compacta heap Python e devolve arenas livres da glibc aos 16 GB DDR5."""
    gc.collect()
    try:
        ctypes.CDLL("libc.so.6").malloc_trim(0)
    except Exception:
        pass


def build_desktop_environment() -> dict[str, str]:
    env = os.environ.copy()
    uid = os.getuid() if hasattr(os, "getuid") else 1000
    runtime_dir = env.get("XDG_RUNTIME_DIR", f"/run/user/{uid}")
    env["XDG_RUNTIME_DIR"] = runtime_dir
    if "DBUS_SESSION_BUS_ADDRESS" not in env and os.path.exists(f"{runtime_dir}/bus"):
        env["DBUS_SESSION_BUS_ADDRESS"] = f"unix:path={runtime_dir}/bus"
    if "WAYLAND_DISPLAY" not in env:
        for candidate in ("wayland-0", "wayland-1"):
            if os.path.exists(f"{runtime_dir}/{candidate}"):
                env["WAYLAND_DISPLAY"] = candidate
                break
    env.setdefault("DISPLAY", ":0")
    home = str(Path.home())
    data_dirs = env.get("XDG_DATA_DIRS", "/usr/local/share:/usr/share").split(":")
    for extra in (
        f"{home}/.local/share/flatpak/exports/share",
        "/var/lib/flatpak/exports/share",
        f"{home}/.local/share",
    ):
        if extra not in data_dirs:
            data_dirs.insert(0, extra)
    env["XDG_DATA_DIRS"] = ":".join(data_dirs)
    return env


def unload_whisper_model(reason: str = "TTL") -> None:
    global whisper_model
    with whisper_lock:
        if whisper_model is None:
            return
        del whisper_model
        whisper_model = None
    trim_process_memory()
    print(f"[Jarvis] Whisper descarregado ({reason}). RTX 4060 livre para D3cold.", flush=True)


def ensure_whisper_loaded() -> WhisperModel:
    global whisper_model, whisper_last_used_at
    with whisper_lock:
        if whisper_model is not None:
            whisper_last_used_at = time.monotonic()
            return whisper_model
        try:
            whisper_model = WhisperModel(
                WHISPER_MODEL_SIZE,
                device=WHISPER_DEVICE,
                compute_type=WHISPER_COMPUTE_TYPE,
                cpu_threads=WHISPER_CPU_THREADS,
                num_workers=1,
            )
        except Exception:
            whisper_model = WhisperModel(
                WHISPER_MODEL_SIZE,
                device="cpu",
                compute_type="int8",
                cpu_threads=WHISPER_CPU_THREADS,
                num_workers=1,
            )
        whisper_last_used_at = time.monotonic()
        return whisper_model


def release_resources() -> None:
    global audio_stream, audio_interface, oww_model
    if audio_stream is not None:
        try:
            if audio_stream.is_active():
                audio_stream.stop_stream()
            audio_stream.close()
        finally:
            audio_stream = None
    if audio_interface is not None:
        try:
            audio_interface.terminate()
        finally:
            audio_interface = None
    unload_whisper_model(reason="shutdown")
    if oww_model is not None:
        del oww_model
        oww_model = None
    trim_process_memory()
    print("[Jarvis] Microfone liberado, VRAM zerada e RAM compactada.", flush=True)


def handle_shutdown_signal(signum: int, _frame) -> None:
    global running
    print(f"\\n[Jarvis] Sinal {signal.Signals(signum).name} recebido. Encerrando...", flush=True)
    running = False


def clean_command_and_detect_stop(text: str) -> tuple[bool, str]:
    if not text:
        return False, ""
    if not STOP_WORD_PATTERN.search(text):
        return False, text.strip()
    cleaned = STOP_WORD_PATTERN.sub(" ", text)
    cleaned = re.sub(r"\\s+", " ", cleaned).strip(" ,.;:!?-")
    return True, cleaned


def compute_frame_rms(audio_frame: np.ndarray) -> float:
    if len(audio_frame) == 0:
        return 0.0
    float_frame = audio_frame.astype(np.float32)
    return float(np.sqrt(np.mean(float_frame * float_frame)))


class PreallocatedAudioBuffer:
    def __init__(self, max_seconds: float) -> None:
        self.capacity = int(max_seconds * SAMPLE_RATE) + CHUNK_SAMPLES * 8
        self._buf = np.empty(self.capacity, dtype=np.int16)
        self.write_pos = 0

    def reset(self) -> None:
        self.write_pos = 0

    def append(self, frame: np.ndarray) -> None:
        n = min(len(frame), self.capacity - self.write_pos)
        if n > 0:
            self._buf[self.write_pos : self.write_pos + n] = frame[:n]
            self.write_pos += n

    def view_all(self) -> np.ndarray:
        return self._buf[: self.write_pos]

    def view_tail(self, sec: float) -> np.ndarray:
        tail = min(self.write_pos, int(sec * SAMPLE_RATE))
        return self._buf[self.write_pos - tail : self.write_pos]


def transcribe_pcm_array(model: WhisperModel, audio_int16: np.ndarray) -> str:
    if len(audio_int16) == 0:
        return ""
    audio_float32 = audio_int16.astype(np.float32) / 32768.0
    lang = None if WHISPER_LANGUAGE == "auto" else WHISPER_LANGUAGE
    segments, _ = model.transcribe(
        audio_float32,
        language=lang,
        beam_size=1,
        best_of=1,
        temperature=0.0,
        without_timestamps=True,
        vad_filter=True,
        condition_on_previous_text=False,
        initial_prompt=WHISPER_INITIAL_PROMPT,
    )
    return " ".join(segment.text.strip() for segment in segments).strip()


APP_LAUNCH_ALIASES: dict[str, list[list[str]]] = {
    "spotify": [["flatpak", "run", "com.spotify.Client"], ["gtk-launch", "com.spotify.Client"], ["spotify"]],
    "firefox": [["firefox"], ["flatpak", "run", "org.mozilla.firefox"]],
    "chrome": [["google-chrome"], ["flatpak", "run", "com.google.Chrome"]],
    "google chrome": [["google-chrome"], ["flatpak", "run", "com.google.Chrome"]],
    "brave": [["brave-browser"], ["flatpak", "run", "com.brave.Browser"]],
    "code": [["code"], ["flatpak", "run", "com.visualstudio.code"]],
    "vs code": [["code"], ["flatpak", "run", "com.visualstudio.code"]],
    "vscode": [["code"], ["flatpak", "run", "com.visualstudio.code"]],
    "terminal": [["ptyxis"], ["konsole"], ["gnome-terminal"]],
    "arquivos": [["dolphin"], ["nautilus"]],
    "calculadora": [["gnome-calculator"], ["kcalc"]],
    "discord": [["discord"], ["flatpak", "run", "com.discordapp.Discord"]],
    "steam": [["steam"], ["flatpak", "run", "com.valvesoftware.Steam"]],
}

OPEN_CMD_PATTERN = re.compile(
    r"^(?:(?:por\\s+favor|jarvis|ei\\s+jarvis|pode)\\s+)*"
    r"(?:abr(?:ir|a|e)|inici(?:ar|a|e)|execut(?:ar|a|e)|lan[cç](?:ar|a|e)|rod(?:ar|a|e)|open|launch)\\s+"
    r"(?:(?:o|a|os|as|meu|minha|um|uma|aplicativo|app|programa)\\s+)*([a-zA-ZÀ-ÿ0-9._ -]+?)$",
    flags=re.IGNORECASE,
)

CLOSE_CMD_PATTERN = re.compile(
    r"^(?:(?:por\\s+favor|jarvis|ei\\s+jarvis|pode)\\s+)*"
    r"(?:fech(?:ar|a|e)|encerr(?:ar|a|e)|mat(?:ar|a|e)|sa(?:ir|ia)\\s+d[oa]|close|kill)\\s+"
    r"(?:(?:o|a|os|as|meu|minha|aplicativo|app|programa)\\s+)*([a-zA-ZÀ-ÿ0-9._ -]+?)$",
    flags=re.IGNORECASE,
)


def index_desktop_entries() -> dict[str, tuple[str, list[str]]]:
    if DESKTOP_ENTRY_CACHE:
        return DESKTOP_ENTRY_CACHE
    home = Path.home()
    dirs = [
        home / ".local/share/applications",
        home / ".local/share/flatpak/exports/share/applications",
        Path("/var/lib/flatpak/exports/share/applications"),
        Path("/usr/share/applications"),
    ]
    field_re = re.compile(r"%[fFuUdDnNickvm]")
    for d in dirs:
        if not d.is_dir():
            continue
        for f in d.glob("*.desktop"):
            try:
                p = configparser.ConfigParser(interpolation=None, strict=False)
                p.read(f, encoding="utf-8")
                if "Desktop Entry" not in p:
                    continue
                entry = p["Desktop Entry"]
                if entry.get("NoDisplay", "false").lower() == "true":
                    continue
                exec_raw = field_re.sub("", entry.get("Exec", "")).strip()
                argv = [a for a in shlex.split(exec_raw) if a]
                if not argv:
                    continue
                for name in (entry.get("Name", ""), entry.get("Name[pt_BR]", ""), f.stem.split(".")[-1]):
                    key = name.strip().lower()
                    if len(key) >= 2 and key not in DESKTOP_ENTRY_CACHE:
                        DESKTOP_ENTRY_CACHE[key] = (f.name, argv)
            except Exception:
                continue
    return DESKTOP_ENTRY_CACHE


def launch_detached_app(argv: list[str]) -> bool:
    env = build_desktop_environment()
    if shutil.which("systemd-run") is not None:
        slug = re.sub(r"[^a-zA-Z0-9_-]", "-", Path(argv[0]).name.lower())
        unit = f"jarvis-app-{slug}-{int(time.time() * 1000) % 100000}"
        cmd = ["systemd-run", "--user", "--scope", "--collect", f"--unit={unit}", *argv]
    else:
        cmd = argv
    subprocess.Popen(
        cmd,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        env=env,
        start_new_session=True,
    )
    return True


def try_execute_local_command(command_text: str) -> bool:
    text = command_text.strip(" ,.;:!?-")
    lowered = text.lower()
    if any(k in lowered for k in ("aumentar volume", "subir volume")) and shutil.which("wpctl"):
        subprocess.run(["wpctl", "set-volume", "-l", "1.5", "@DEFAULT_AUDIO_SINK@", "10%+"], check=False)
        return True
    if any(k in lowered for k in ("diminuir volume", "baixar volume")) and shutil.which("wpctl"):
        subprocess.run(["wpctl", "set-volume", "@DEFAULT_AUDIO_SINK@", "10%-"], check=False)
        return True
    open_match = OPEN_CMD_PATTERN.match(text)
    if open_match:
        app_key = re.sub(r"\\s+", " ", open_match.group(1).strip().lower())
        for argv in APP_LAUNCH_ALIASES.get(app_key, []):
            if shutil.which(argv[0]) is not None:
                return launch_detached_app(argv)
        idx = index_desktop_entries()
        if app_key in idx and shutil.which(idx[app_key][1][0]) is not None:
            return launch_detached_app(idx[app_key][1])
        first_bin = app_key.split()[0]
        if shutil.which(first_bin) is not None:
            return launch_detached_app([first_bin])
    close_match = CLOSE_CMD_PATTERN.match(text)
    if close_match:
        app_key = re.sub(r"\\s+", " ", close_match.group(1).strip().lower())
        if "jarvis" in app_key:
            return False
        subprocess.run(["pkill", "-TERM", "-i", "-f", app_key.split()[0]], check=False)
        return True
    return False


def _agy_worker(command_text: str) -> None:
    if not agy_semaphore.acquire(blocking=False):
        return
    try:
        subprocess.run(["${cmdBinary}", "${cmdSub}", command_text], env=build_desktop_environment(), timeout=90, check=False)
    finally:
        agy_semaphore.release()


def execute_agy_command(command_text: str) -> None:
    if not command_text:
        return
    if try_execute_local_command(command_text):
        return
    if AGY_ASYNC_DEFAULT:
        threading.Thread(target=_agy_worker, args=(command_text,), daemon=True).start()
    else:
        subprocess.run(["${cmdBinary}", "${cmdSub}", command_text], check=False)


def load_wake_word_model(model_name: str) -> WakeWordModel:
    def _create() -> WakeWordModel:
        try:
            return WakeWordModel(wakeword_models=[model_name], inference_framework="onnx", ncpu=ONNX_CPU_THREADS)
        except TypeError:
            return WakeWordModel(wakeword_models=[model_name], inference_framework="onnx")

    try:
        return _create()
    except Exception:
        import openwakeword.utils
        openwakeword.utils.download_models()
        return _create()


def preload_cuda_libraries() -> None:
    site_roots = site.getsitepackages() if hasattr(site, "getsitepackages") else []
    seen: list[str] = []
    for candidate in [*site_roots, *sys.path]:
        if candidate and candidate not in seen and os.path.isdir(candidate):
            seen.append(candidate)
    for base in seen:
        for pat in ("nvidia/cublas/lib/libcublas*.so*", "nvidia/cuda_nvrtc/lib/libnvrtc*.so*", "nvidia/cudnn/lib/libcudnn*.so*"):
            for lib_path in sorted(glob.glob(os.path.join(base, pat))):
                try:
                    ctypes.CDLL(lib_path, mode=ctypes.RTLD_GLOBAL)
                except OSError:
                    pass


def main() -> int:
    global running, audio_interface, audio_stream, oww_model
    signal.signal(signal.SIGTERM, handle_shutdown_signal)
    signal.signal(signal.SIGINT, handle_shutdown_signal)

    preload_cuda_libraries()
    index_desktop_entries()
    oww_model = load_wake_word_model(WAKE_WORD_MODEL)

    if VRAM_STRATEGY == "always_resident":
        ensure_whisper_loaded()

    audio_interface = pyaudio.PyAudio()
    audio_stream = audio_interface.open(
        format=pyaudio.paInt16,
        channels=CHANNELS,
        rate=SAMPLE_RATE,
        input=True,
        frames_per_buffer=CHUNK_SAMPLES,
    )

    audio_buffer = PreallocatedAudioBuffer(MAX_RECORDING_SEC)
    pre_roll: list[np.ndarray] = []
    recording = False
    last_transcribe_time = 0.0
    recording_started_at = 0.0
    last_voice_activity_at = 0.0
    speech_detected = False

    try:
        while running:
            raw_audio = audio_stream.read(CHUNK_SAMPLES, exception_on_overflow=False)
            audio_frame = np.frombuffer(raw_audio, dtype=np.int16).copy()
            now = time.monotonic()

            if not recording:
                if len(pre_roll) >= PRE_ROLL_FRAMES:
                    pre_roll.pop(0)
                pre_roll.append(audio_frame)
                predictions = oww_model.predict(audio_frame)
                score = max(predictions.values()) if predictions else 0.0
                if score >= WAKE_WORD_THRESHOLD:
                    recording = True
                    audio_buffer.reset()
                    for pr in pre_roll:
                        audio_buffer.append(pr)
                    pre_roll.clear()
                    last_transcribe_time = now
                    recording_started_at = now
                    last_voice_activity_at = now
                    speech_detected = False
                    oww_model.reset()
                    if whisper_model is None:
                        threading.Thread(target=ensure_whisper_loaded, daemon=True).start()
                elif VRAM_STRATEGY == "ttl_ondemand" and whisper_model is not None and (now - whisper_last_used_at) >= VRAM_IDLE_TTL_SEC:
                    unload_whisper_model(reason="idle TTL")
            else:
                audio_buffer.append(audio_frame)
                if compute_frame_rms(audio_frame) >= VAD_SPEECH_RMS_THRESHOLD:
                    speech_detected = True
                    last_voice_activity_at = now

                vad_done = (
                    ENABLE_AUTO_VAD_STOP
                    and speech_detected
                    and (now - recording_started_at) >= MIN_SPEECH_DURATION_SEC
                    and (now - last_voice_activity_at) >= VAD_SILENCE_DURATION_SEC
                )

                if vad_done:
                    model = ensure_whisper_loaded()
                    transcript = transcribe_pcm_array(model, audio_buffer.view_all())
                    _, cleaned_command = clean_command_and_detect_stop(transcript)
                    recording = False
                    audio_buffer.reset()
                    execute_agy_command(cleaned_command)
                    oww_model.reset()
                elif (now - last_transcribe_time) >= TRANSCRIBE_INTERVAL_SEC:
                    last_transcribe_time = now
                    model = ensure_whisper_loaded()
                    probe = audio_buffer.view_tail(1.6) if SINGLE_SHOT_VAD_MODE else audio_buffer.view_all()
                    probe_text = transcribe_pcm_array(model, probe)
                    has_stop, cleaned = clean_command_and_detect_stop(probe_text)
                    if has_stop:
                        full_txt = transcribe_pcm_array(model, audio_buffer.view_all()) if SINGLE_SHOT_VAD_MODE else probe_text
                        _, cleaned = clean_command_and_detect_stop(full_txt)
                        recording = False
                        audio_buffer.reset()
                        execute_agy_command(cleaned)
                        oww_model.reset()
                elif (now - recording_started_at) >= MAX_RECORDING_SEC:
                    recording = False
                    audio_buffer.reset()
                    oww_model.reset()
    finally:
        release_resources()

    return 0


if __name__ == "__main__":
    sys.exit(main())
`;
}

export function generateSystemdService(config: SystemdConfig): string {
  const user = config.user.trim() || 'luis';
  const pathEnv = config.extraPath.trim() || `/home/${user}/.local/bin:/usr/bin`;
  const venvPy =
    config.venvPythonPath.trim() || `/home/${user}/.local/share/jarvis-venv/bin/python`;
  const script = config.scriptPath.trim() || `/home/${user}/.local/bin/assistente_jarvis.py`;
  const uid = config.uid.trim() || '1000';

  const affinityLine = config.pinEfficiencyCores ? '\nCPUAffinity=8-11' : '';
  const memHighLine = config.memoryHighMb > 0 ? `\nMemoryHigh=${config.memoryHighMb}M` : '';
  const memMaxLine =
    config.memoryMaxMb > 0 ? `\nMemoryMax=${config.memoryMaxMb}M\nMemorySwapMax=256M` : '';

  const xdgLines = config.includeXdgRuntime
    ? `\nEnvironment="XDG_RUNTIME_DIR=/run/user/${uid}"\nEnvironment="DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/${uid}/bus"\nEnvironment="XDG_DATA_DIRS=/home/${user}/.local/share/flatpak/exports/share:/var/lib/flatpak/exports/share:/home/${user}/.local/share:/usr/local/share:/usr/share"`
    : '';

  const killModeLine = config.killModeProcess !== false ? '\nKillMode=process' : '';

  return `[Unit]
Description=Assistente Jarvis Offline
After=pipewire.service pipewire-pulse.service wireplumber.service sound.target

[Service]
Type=simple
User=${user}
Nice=5${affinityLine}${memHighLine}${memMaxLine}
Environment="PATH=${pathEnv}"${xdgLines}
Environment="OMP_NUM_THREADS=2"
Environment="OMP_WAIT_POLICY=PASSIVE"
Environment="PYTHONUNBUFFERED=1"
ExecStart=${venvPy} ${script}${killModeLine}
KillSignal=SIGTERM
TimeoutStopSec=${config.timeoutStopSec}
Restart=no

[Install]
WantedBy=default.target
`;
}

export function generateThermalGuardScript(config: ThermalGuardConfig): string {
  const minRam = config.minAvailableRamMb ?? 1800;
  const autoResume = config.enableAutoResume !== false ? '1' : '0';
  const d3ColdCheck = config.d3ColdSafeCheck !== false;

  const d3ColdSnippet = d3ColdCheck
    ? `  if [[ -n "$NVIDIA_RT_PATH" && -r "$NVIDIA_RT_PATH" ]]; then
    read -r RT_STATE < "$NVIDIA_RT_PATH" || RT_STATE="active"
    if [[ "$RT_STATE" == "suspended" ]]; then
      echo "38 0 suspended"
      return
    fi
  fi`
    : '  # Leitura D3cold desativada (chama nvidia-smi diretamente)';

  return `#!/usr/bin/env bash
# Etapa 3 (v3.0): Guarda Termico, D3cold, VRAM (8GB) e RAM DDR5 (16GB)
set -euo pipefail

SERVICE_NAME="assistente-jarvis.service"
MAX_TEMP_C="${config.maxTempC}"
RESUME_TEMP_C=$(( MAX_TEMP_C - 10 ))
MAX_VRAM_MB="${config.maxVramMb}"
RESUME_VRAM_MB=$(( MAX_VRAM_MB - 1600 ))
MIN_RAM_MB="${minRam}"
RESUME_RAM_MB=$(( MIN_RAM_MB + 900 ))
CHECK_INTERVAL_SEC="${config.checkIntervalSec}"
ENABLE_AUTO_RESUME="${autoResume}"

PAUSED_FLAG="\${XDG_RUNTIME_DIR:-/tmp}/jarvis-paused-by-thermal-guard"
COOL_STREAK=0

NVIDIA_RT_PATH=""
for dev in /sys/bus/pci/devices/*; do
  [[ -f "\${dev}/vendor" ]] || continue
  read -r vendor < "\${dev}/vendor" || true
  if [[ "$vendor" == "0x10de" && -f "\${dev}/power/runtime_status" ]]; then
    NVIDIA_RT_PATH="\${dev}/power/runtime_status"
    break
  fi
done

get_power_profile() {
  if [[ -r /sys/firmware/acpi/platform_profile ]]; then
    local p
    read -r p < /sys/firmware/acpi/platform_profile || p="balanced"
    echo "$p"
    return
  fi
  if command -v powerprofilesctl >/dev/null 2>&1; then
    powerprofilesctl get 2>/dev/null || echo "balanced"
    return
  fi
  echo "balanced"
}

get_available_ram_mb() {
  local key val _u
  while read -r key val _u; do
    if [[ "$key" == "MemAvailable:" ]]; then
      echo $(( val / 1024 ))
      return
    fi
  done < /proc/meminfo
  echo "8192"
}

get_gpu_metrics() {
${d3ColdSnippet}
  local raw temp vram
  raw="$(nvidia-smi --query-gpu=temperature.gpu,memory.used --format=csv,noheader,nounits 2>/dev/null | head -n 1 || echo '45, 0')"
  IFS=',' read -r temp vram <<< "$raw"
  echo "\${temp//[^0-9]/} \${vram//[^0-9]/} active"
}

while true; do
  PROFILE="$(get_power_profile)"
  RAM_AVAIL_MB="$(get_available_ram_mb)"
  read -r GPU_TEMP VRAM_USED GPU_STATE <<< "$(get_gpu_metrics)"
  GPU_TEMP="\${GPU_TEMP:-45}"
  VRAM_USED="\${VRAM_USED:-0}"

  IS_ACTIVE="no"
  if systemctl --user is-active --quiet "$SERVICE_NAME" 2>/dev/null; then
    IS_ACTIVE="yes"
  fi

  if [[ "$PROFILE" == *"performance"* ]] || (( GPU_TEMP >= MAX_TEMP_C )) || (( VRAM_USED >= MAX_VRAM_MB )) || (( MIN_RAM_MB > 0 && RAM_AVAIL_MB <= MIN_RAM_MB )); then
    COOL_STREAK=0
    if [[ "$IS_ACTIVE" == "yes" ]]; then
      echo "[Jarvis-Thermal] Limite atingido (perfil=$PROFILE, temp=\${GPU_TEMP}C, vram=\${VRAM_USED}MB, ram_livre=\${RAM_AVAIL_MB}MB). Enviando SIGTERM..."
      : > "$PAUSED_FLAG"
      systemctl --user stop "$SERVICE_NAME"
    fi
  elif [[ "$ENABLE_AUTO_RESUME" == "1" && "$IS_ACTIVE" == "no" && -f "$PAUSED_FLAG" ]]; then
    if [[ "$PROFILE" != *"performance"* ]] && (( GPU_TEMP <= RESUME_TEMP_C )) && (( VRAM_USED <= RESUME_VRAM_MB )) && (( RAM_AVAIL_MB >= RESUME_RAM_MB )); then
      COOL_STREAK=$(( COOL_STREAK + 1 ))
      if (( COOL_STREAK >= 3 )); then
        echo "[Jarvis-Thermal] Histerese concluida (GPU=\${GPU_TEMP}C/\${GPU_STATE}). Reativando $SERVICE_NAME..."
        rm -f "$PAUSED_FLAG"
        COOL_STREAK=0
        systemctl --user start "$SERVICE_NAME"
      fi
    else
      COOL_STREAK=0
    fi
  fi

  sleep "$CHECK_INTERVAL_SEC"
done
`;
}

export function generateFedoraInstallBundle(
  pyConfig: PythonConfig,
  sysConfig: SystemdConfig,
  thermalConfig: ThermalGuardConfig
): string {
  const user = sysConfig.user.trim() || 'luis';
  const pyCode = generatePythonScript(pyConfig);
  const serviceCode = generateSystemdService(sysConfig);
  const thermalCode = generateThermalGuardScript(thermalConfig);

  return `#!/usr/bin/env bash
# Pacote de instalacao completo — Projeto Jarvis v3.0 (i5-13420H + RTX 4060 8GB + 16GB DDR5)
set -euo pipefail

USER_NAME="${user}"
BIN_DIR="/home/\${USER_NAME}/.local/bin"
VENV_DIR="/home/\${USER_NAME}/.local/share/jarvis-venv"
SYSTEMD_USER_DIR="/home/\${USER_NAME}/.config/systemd/user"

if ! python3 -c "import pyaudio" >/dev/null 2>&1; then
  echo "==> Instalando pacote binario nativo python3-pyaudio e PipeWire ALSA via DNF..."
  sudo dnf install -y python3-pyaudio pipewire-alsa || sudo dnf install -y python3-devel portaudio-devel pipewire-alsa gcc
fi

mkdir -p "\${BIN_DIR}" "/home/\${USER_NAME}/.local/share" "\${SYSTEMD_USER_DIR}"
python3 -m venv --system-site-packages "\${VENV_DIR}"
if [[ -f "\${VENV_DIR}/pyvenv.cfg" ]]; then
  sed -i 's/^include-system-site-packages[[:space:]]*=[[:space:]]*false/include-system-site-packages = true/' "\${VENV_DIR}/pyvenv.cfg"
fi
"\${VENV_DIR}/bin/pip" install --upgrade pip
"\${VENV_DIR}/bin/pip" install --no-cache-dir faster-whisper onnxruntime numpy requests tqdm nvidia-cublas-cu12 nvidia-cudnn-cu12
if ! "\${VENV_DIR}/bin/python" -c "import pyaudio" >/dev/null 2>&1; then
  sudo dnf install -y python3-pyaudio python3-devel portaudio-devel pipewire-alsa gcc
  "\${VENV_DIR}/bin/python" -c "import pyaudio" >/dev/null 2>&1 || "\${VENV_DIR}/bin/pip" install --no-cache-dir pyaudio
fi
"\${VENV_DIR}/bin/pip" install --no-cache-dir --no-deps openwakeword==0.6.0
"\${VENV_DIR}/bin/python" -c "import sys, types; m = types.ModuleType('openwakeword.custom_verifier_model'); m.train_custom_verifier = None; sys.modules['openwakeword.custom_verifier_model'] = m; import openwakeword.utils; openwakeword.utils.download_models()"

cat <<'EOF_JARVIS_PY' > "${sysConfig.scriptPath.trim() || `/home/${user}/.local/bin/assistente_jarvis.py`}"
${pyCode}EOF_JARVIS_PY
chmod +x "${sysConfig.scriptPath.trim() || `/home/${user}/.local/bin/assistente_jarvis.py`}"

cat <<'EOF_THERMAL_SH' > "\${BIN_DIR}/jarvis-thermal-guard.sh"
${thermalCode}EOF_THERMAL_SH
chmod +x "\${BIN_DIR}/jarvis-thermal-guard.sh"

cat <<'EOF_SERVICE' | grep -v '^User=' > "\${SYSTEMD_USER_DIR}/assistente-jarvis.service"
${serviceCode}EOF_SERVICE

cat <<'EOF_GUARD_SERVICE' > "\${SYSTEMD_USER_DIR}/jarvis-thermal-guard.service"
[Unit]
Description=Guarda Termico, D3cold e de VRAM/DDR5 do Assistente Jarvis
After=default.target

[Service]
Type=simple
Nice=10
CPUAffinity=8-11
MemoryMax=64M
Environment="PATH=/home/\${USER_NAME}/.local/bin:/usr/bin"
ExecStart=/home/\${USER_NAME}/.local/bin/jarvis-thermal-guard.sh
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
EOF_GUARD_SERVICE

systemctl --user daemon-reload
systemctl --user import-environment WAYLAND_DISPLAY DISPLAY XDG_RUNTIME_DIR DBUS_SESSION_BUS_ADDRESS XDG_DATA_DIRS || true
systemctl --user enable --now assistente-jarvis.service jarvis-thermal-guard.service
echo "Projeto Jarvis v3.0 instalado e ativo! Logs: journalctl --user -u assistente-jarvis.service -f"
`;
}

export function createInitialPipelineState(
  whisperVramMb: number,
  wakeModel: string,
  vramStrategy: VramResidencyStrategy = 'always_resident'
): PipelineState {
  const initialVram = vramStrategy === 'ttl_ondemand' ? 0 : whisperVramMb;
  return {
    phase: 'IDLE_CPU_WAKEWORD',
    micHeld: true,
    whisperVramMb: initialVram,
    whisperWarmInVram: initialVram > 0,
    bufferDurationSec: 0,
    accumulatedTranscript: '',
    lastAgyCommand: null,
    commandHistory: [],
    logs: [
      {
        id: 1,
        timestamp: '00:00:00',
        level: 'info',
        message:
          vramStrategy === 'ttl_ondemand'
            ? `openWakeWord (${wakeModel}) iniciado nos E-cores (CPU 8–11); RTX 4060 em 0 MB VRAM (D3cold ativo, sob demanda ${whisperVramMb} MB).`
            : `openWakeWord (${wakeModel}) iniciado na CPU; faster-whisper residente na RTX 4060 (${whisperVramMb} MB VRAM).`,
      },
      {
        id: 2,
        timestamp: '00:00:01',
        level: 'info',
        message:
          'Buffer contíguo O(1) na DDR5 + Single-Shot VAD + Roteador Zero-Sandbox prontos.',
      },
    ],
    nextId: 3,
  };
}

export function pipelineReducer(state: PipelineState, action: PipelineAction): PipelineState {
  switch (action.type) {
    case 'TRIGGER_WAKE_WORD': {
      if (state.phase === 'STOPPED_SIGTERM') {
        return state;
      }
      const nextVram =
        action.activeVramMb !== undefined && action.activeVramMb > 0
          ? action.activeVramMb
          : state.whisperVramMb;
      const preloadNote = !state.whisperWarmInVram && nextVram > 0
        ? ` Pré-carregando Whisper (${nextVram} MB int8_float16) em paralelo à fala.`
        : '';
      return {
        ...state,
        phase: 'RECORDING_BUFFER',
        whisperVramMb: nextVram,
        whisperWarmInVram: nextVram > 0,
        bufferDurationSec: 0,
        accumulatedTranscript: '',
        logs: [
          {
            id: state.nextId,
            timestamp: action.timestamp,
            level: 'wake',
            message: `Wake word "${action.model}" detectado (score ${action.score.toFixed(2)}). PreallocatedAudioBuffer + VAD iniciados.${preloadNote}`,
          },
          ...state.logs,
        ],
        nextId: state.nextId + 1,
      };
    }

    case 'PUSH_AUDIO_CHUNK': {
      if (state.phase !== 'RECORDING_BUFFER') {
        return state;
      }
      const nextDuration = Number((state.bufferDurationSec + action.chunkSec).toFixed(1));
      const combined = [state.accumulatedTranscript, action.chunkTranscript.trim()]
        .filter(Boolean)
        .join(' ')
        .trim();

      const match = cleanStopWord(combined, action.stopWords);
      const shouldFinish = match.detected || Boolean(action.autoVadEnd && match.cleanedCommand);
      const modeLabel =
        action.singleShotVad !== false
          ? 'Single-Shot VAD / cauda 1.6s'
          : 'CUDA sem timestamps';
      const newLogs: PipelineLogEntry[] = [
        {
          id: state.nextId,
          timestamp: action.timestamp,
          level: 'whisper',
          message: `Buffer ${nextDuration.toFixed(1)}s -> faster-whisper (${modeLabel}): "${combined || '(silêncio)'}"`,
        },
      ];
      let nextId = state.nextId + 1;

      if (shouldFinish) {
        const hasValidCmd = match.cleanedCommand.length > 0;
        const routeDecision = classifyVoiceCommand(
          match.cleanedCommand,
          action.commandBinary,
          action.commandSubcommand
        );
        const isDefaultLegacySub =
          action.commandBinary === 'agy' && action.commandSubcommand === 'run';
        const effectiveArgv = isDefaultLegacySub
          ? [action.commandBinary, action.commandSubcommand, match.cleanedCommand]
          : routeDecision.argv;

        const triggerReason = match.detected
          ? `Stop word "${match.matchedWord}" removida.`
          : 'Fim de fala detectado via Single-Shot VAD (640ms de silêncio).';

        newLogs.unshift({
          id: nextId++,
          timestamp: action.timestamp,
          level: 'agy',
          message: hasValidCmd
            ? `${triggerReason} [${routeDecision.route} · ~${routeDecision.estimatedLatencyMs}ms] ${JSON.stringify(effectiveArgv)} executado; retornando a CPU E-cores.`
            : `Stop word detectada sem comando válido. Buffer descartado; retornando a CPU idle.`,
        });

        const nextHistory = hasValidCmd
          ? [
              {
                id: nextId++,
                timestamp: action.timestamp,
                rawTranscript: combined,
                cleanedCommand: match.cleanedCommand,
                durationSec: nextDuration,
                argv: effectiveArgv,
                route: routeDecision.route,
                estimatedLatencyMs: routeDecision.estimatedLatencyMs,
              },
              ...state.commandHistory,
            ]
          : state.commandHistory;

        return {
          ...state,
          phase: 'IDLE_CPU_WAKEWORD',
          bufferDurationSec: 0,
          accumulatedTranscript: '',
          lastAgyCommand: hasValidCmd ? match.cleanedCommand : state.lastAgyCommand,
          commandHistory: nextHistory,
          logs: [...newLogs, ...state.logs],
          nextId,
        };
      }

      if (nextDuration >= action.maxRecordingSec) {
        newLogs.unshift({
          id: nextId++,
          timestamp: action.timestamp,
          level: 'info',
          message: `Tempo máximo (${action.maxRecordingSec}s) atingido sem stop word. Buffer resetado; retornando a CPU idle.`,
        });
        return {
          ...state,
          phase: 'IDLE_CPU_WAKEWORD',
          bufferDurationSec: 0,
          accumulatedTranscript: '',
          logs: [...newLogs, ...state.logs],
          nextId,
        };
      }

      return {
        ...state,
        bufferDurationSec: nextDuration,
        accumulatedTranscript: combined,
        logs: [...newLogs, ...state.logs],
        nextId,
      };
    }

    case 'EXPIRE_VRAM_TTL': {
      if (state.phase === 'STOPPED_SIGTERM' || state.whisperVramMb === 0) {
        return state;
      }
      return {
        ...state,
        whisperVramMb: 0,
        whisperWarmInVram: false,
        logs: [
          {
            id: state.nextId,
            timestamp: action.timestamp,
            level: 'info',
            message:
              'TTL de ociosidade atingido: Whisper descarregado + malloc_trim(0). RTX 4060 retornou para 0 MB VRAM (D3cold).',
          },
          ...state.logs,
        ],
        nextId: state.nextId + 1,
      };
    }

    case 'SEND_SIGTERM': {
      return {
        ...state,
        phase: 'STOPPED_SIGTERM',
        micHeld: false,
        whisperVramMb: 0,
        whisperWarmInVram: false,
        bufferDurationSec: 0,
        accumulatedTranscript: '',
        logs: [
          {
            id: state.nextId + 1,
            timestamp: action.timestamp,
            level: 'signal',
            message:
              'Microfone PipeWire fechado, VRAM zerada, malloc_trim(0) aplicado nos 16 GB DDR5 e janelas abertas preservadas (KillMode=process).',
          },
          {
            id: state.nextId,
            timestamp: action.timestamp,
            level: 'signal',
            message: 'Sinal SIGTERM interceptado. Executando release_resources()...',
          },
          ...state.logs,
        ],
        nextId: state.nextId + 2,
      };
    }

    case 'RESTART_SERVICE': {
      const nextVram =
        action.vramStrategy === 'ttl_ondemand' ? 0 : action.whisperVramMb;
      return {
        ...state,
        phase: 'IDLE_CPU_WAKEWORD',
        micHeld: true,
        whisperVramMb: nextVram,
        whisperWarmInVram: nextVram > 0,
        bufferDurationSec: 0,
        accumulatedTranscript: '',
        logs: [
          {
            id: state.nextId,
            timestamp: action.timestamp,
            level: 'info',
            message: `Serviço reativado. openWakeWord (${action.model}) nos E-cores e VRAM inicial em ${nextVram} MB.`,
          },
          ...state.logs,
        ],
        nextId: state.nextId + 1,
      };
    }

    case 'SYNC_VRAM': {
      if (state.phase === 'STOPPED_SIGTERM') {
        return state;
      }
      if (action.vramStrategy === 'ttl_ondemand' && !state.whisperWarmInVram) {
        return {
          ...state,
          whisperVramMb: 0,
        };
      }
      return {
        ...state,
        whisperVramMb: action.whisperVramMb,
        whisperWarmInVram: action.whisperVramMb > 0,
      };
    }

    case 'CLEAR_LOGS': {
      return {
        ...state,
        logs: [],
      };
    }

    default:
      return state;
  }
}
