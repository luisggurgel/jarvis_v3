import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyVoiceCommand,
  cleanStopWord,
  createInitialPipelineState,
  DEFAULT_PYTHON_CONFIG,
  DEFAULT_SYSTEMD_CONFIG,
  DEFAULT_THERMAL_CONFIG,
  estimateWhisperVramMb,
  evaluateHardwareEfficiency,
  evaluateThermalVramState,
  generateFedoraInstallBundle,
  generatePythonScript,
  generateSystemdService,
  generateThermalGuardScript,
  LEGACY_V2_PYTHON_CONFIG,
  LEGACY_V2_SYSTEMD_CONFIG,
  LEGACY_V2_THERMAL_CONFIG,
  pipelineReducer,
  validateSystemdConfig,
} from './jarvisGenerator';

test('cleanStopWord detects and strips "okay" and "ok" without corrupting words like notebook', () => {
  const res1 = cleanStopWord('abrir o terminal e verificar a gpu okay');
  assert.equal(res1.detected, true);
  assert.equal(res1.matchedWord, 'okay');
  assert.equal(res1.cleanedCommand, 'abrir o terminal e verificar a gpu');

  const res2 = cleanStopWord('checar temperatura do notebook ok!');
  assert.equal(res2.detected, true);
  assert.equal(res2.matchedWord, 'ok');
  assert.equal(res2.cleanedCommand, 'checar temperatura do notebook');

  const res3 = cleanStopWord('verificar bateria do notebook');
  assert.equal(res3.detected, false);
  assert.equal(res3.cleanedCommand, 'verificar bateria do notebook');

  const res4 = cleanStopWord('abrir configuração do áudio OKAY.');
  assert.equal(res4.detected, true);
  assert.equal(res4.cleanedCommand, 'abrir configuração do áudio');

  const res5 = cleanStopWord('ok.');
  assert.equal(res5.detected, true);
  assert.equal(res5.cleanedCommand, '');
});

test('evaluateHardwareEfficiency quantifies v3.0 gains over v2.0 baseline on i5-13420H + RTX 4060 + 16GB DDR5', () => {
  const v2 = evaluateHardwareEfficiency(
    LEGACY_V2_PYTHON_CONFIG,
    LEGACY_V2_SYSTEMD_CONFIG,
    LEGACY_V2_THERMAL_CONFIG
  );
  const v3 = evaluateHardwareEfficiency(
    DEFAULT_PYTHON_CONFIG,
    DEFAULT_SYSTEMD_CONFIG,
    DEFAULT_THERMAL_CONFIG
  );

  assert.equal(v2.idleVramMb, 1180);
  assert.equal(v3.idleVramMb, 0);
  assert.ok(v3.activeVramMb < v2.activeVramMb);
  assert.equal(v3.activeVramMb, 680);
  assert.ok(v3.idleCpuPercent < 1.5);
  assert.ok(v2.idleCpuPercent > 8.0);
  assert.equal(v3.cudaCallsPer8sSpeech, 1);
  assert.ok(v2.cudaCallsPer8sSpeech >= 6);
  assert.equal(v3.d3ColdCapable, true);
  assert.equal(v3.pCoresProtected, true);
});

test('classifyVoiceCommand routes open/close apps, PipeWire volume and power profiles outside agy sandbox', () => {
  const openChrome = classifyVoiceCommand('Por favor Jarvis abra o Google Chrome');
  assert.equal(openChrome.route, 'LOCAL_APP_OPEN');
  assert.equal(openChrome.sandboxProtected, true);
  assert.ok(openChrome.estimatedLatencyMs < 50);
  assert.deepEqual(openChrome.argv, [
    'systemd-run',
    '--user',
    '--scope',
    '--collect',
    'google-chrome',
  ]);

  const closeSpotify = classifyVoiceCommand('Fechar o aplicativo Spotify');
  assert.equal(closeSpotify.route, 'LOCAL_APP_CLOSE');
  assert.deepEqual(closeSpotify.argv, ['pkill', '-TERM', '-i', '-f', 'spotify']);

  const vol = classifyVoiceCommand('Aumentar volume');
  assert.equal(vol.route, 'LOCAL_SYSTEM_SHORTCUT');
  assert.equal(vol.argv[0], 'wpctl');

  const silentMode = classifyVoiceCommand('Ativar modo silencioso');
  assert.equal(silentMode.route, 'LOCAL_SYSTEM_SHORTCUT');
  assert.deepEqual(silentMode.argv, ['powerprofilesctl', 'set', 'power-saver']);

  const agyTask = classifyVoiceCommand('Analisar uso de CPU e gerar resumo');
  assert.equal(agyTask.route, 'AGY_AGENT');
  assert.deepEqual(agyTask.argv, ['agy', '-p', 'Analisar uso de CPU e gerar resumo']);
});

test('generatePythonScript includes v3.0 D3cold TTL, int8_float16, PreallocatedAudioBuffer, malloc_trim and BoundedSemaphore', () => {
  const code = generatePythonScript({
    ...DEFAULT_PYTHON_CONFIG,
    wakeWordModel: 'alexa',
    bufferIntervalSec: 1.5,
  });

  for (const required of [
    'import pyaudio',
    'import numpy as np',
    'from faster_whisper import WhisperModel',
    'from openwakeword.model import Model',
    'OMP_WAIT_POLICY',
    'PreallocatedAudioBuffer',
    'malloc_trim(0)',
    'BoundedSemaphore(1)',
    'ensure_whisper_loaded',
    'unload_whisper_model',
    'int8_float16',
    'without_timestamps=True',
    'index_desktop_entries()',
    'systemd-run',
    'WAKE_WORD_MODEL = os.environ.get("JARVIS_WAKE_MODEL", "alexa")',
    'TRANSCRIBE_INTERVAL_SEC = 1.5',
  ]) {
    assert.ok(code.includes(required), `Expected generated python code to include: ${required}`);
  }
});

test('generatePythonScript handles single stop word tuple syntax cleanly', () => {
  const code = generatePythonScript({
    ...DEFAULT_PYTHON_CONFIG,
    stopWords: ['encerrar'],
  });
  assert.ok(code.includes('STOP_WORDS = ("encerrar",)'));
});

test('generateSystemdService emits CPUAffinity=8-11, MemoryHigh/MemoryMax, KillMode=process and Flatpak XDG_DATA_DIRS', () => {
  const unit = generateSystemdService(DEFAULT_SYSTEMD_CONFIG);

  for (const required of [
    '[Unit]',
    'Description=Assistente Jarvis Offline',
    'After=pipewire.service pipewire-pulse.service wireplumber.service sound.target',
    '[Service]',
    'Type=simple',
    'User=luis',
    'CPUAffinity=8-11',
    'MemoryHigh=1400M',
    'MemoryMax=1900M',
    'OMP_WAIT_POLICY=PASSIVE',
    'Environment="PATH=/home/luis/.local/bin:/usr/bin"',
    'Environment="XDG_RUNTIME_DIR=/run/user/1000"',
    'flatpak/exports/share',
    'ExecStart=/home/luis/.local/share/jarvis-venv/bin/python /home/luis/.local/bin/assistente_jarvis.py',
    'KillMode=process',
    'KillSignal=SIGTERM',
    'Restart=no',
  ]) {
    assert.ok(unit.includes(required), `Expected systemd unit to include: ${required}`);
  }
});

test('validateSystemdConfig catches invalid username, relative paths, empty PATH, and inverted MemoryMax', () => {
  const errors = validateSystemdConfig({
    ...DEFAULT_SYSTEMD_CONFIG,
    user: 'Invalid User',
    venvPythonPath: 'venv/bin/python',
    scriptPath: 'assistente_jarvis.py',
    extraPath: '',
    memoryHighMb: 1800,
    memoryMaxMb: 1500,
  });
  assert.ok(errors.user);
  assert.ok(errors.venvPythonPath);
  assert.ok(errors.scriptPath);
  assert.ok(errors.extraPath);
  assert.ok(errors.memoryMaxMb);

  const valid = validateSystemdConfig(DEFAULT_SYSTEMD_CONFIG);
  assert.equal(Object.keys(valid).length, 0);
});

test('evaluateThermalVramState triggers SIGTERM on performance profile, high temp, VRAM pressure, or 16GB DDR5 pressure', () => {
  const nominal = evaluateThermalVramState(DEFAULT_THERMAL_CONFIG);
  assert.equal(nominal.shouldStopService, false);
  assert.equal(nominal.decisionCode, 'ACTIVE');
  assert.equal(nominal.whisperVramMb, estimateWhisperVramMb('small', 'int8_float16'));
  assert.equal(nominal.idleWhisperVramMb, 0);

  const perf = evaluateThermalVramState({ ...DEFAULT_THERMAL_CONFIG, profile: 'performance' });
  assert.equal(perf.shouldStopService, true);
  assert.equal(perf.decisionCode, 'STOP_SIGTERM_PROFILE');

  const hot = evaluateThermalVramState({ ...DEFAULT_THERMAL_CONFIG, gpuTempC: 82 });
  assert.equal(hot.shouldStopService, true);
  assert.equal(hot.decisionCode, 'STOP_SIGTERM_THERMAL');

  const vramPressure = evaluateThermalVramState({ ...DEFAULT_THERMAL_CONFIG, externalVramMb: 5600 });
  assert.equal(vramPressure.shouldStopService, true);
  assert.equal(vramPressure.decisionCode, 'STOP_SIGTERM_VRAM');

  const ramPressure = evaluateThermalVramState({ ...DEFAULT_THERMAL_CONFIG, systemRamUsedMb: 14900 });
  assert.equal(ramPressure.shouldStopService, true);
  assert.equal(ramPressure.decisionCode, 'STOP_SIGTERM_RAM');
});

test('generateThermalGuardScript and generateFedoraInstallBundle embed D3cold check, hysteresis, and lean venv', () => {
  const guard = generateThermalGuardScript({
    ...DEFAULT_THERMAL_CONFIG,
    maxTempC: 75,
    maxVramMb: 5200,
  });
  assert.ok(guard.includes('MAX_TEMP_C="75"'));
  assert.ok(guard.includes('MAX_VRAM_MB="5200"'));
  assert.ok(guard.includes('power/runtime_status'));
  assert.ok(guard.includes('COOL_STREAK'));

  const bundle = generateFedoraInstallBundle(
    DEFAULT_PYTHON_CONFIG,
    DEFAULT_SYSTEMD_CONFIG,
    DEFAULT_THERMAL_CONFIG
  );
  assert.ok(bundle.includes('#!/usr/bin/env bash'));
  assert.ok(bundle.includes('EOF_JARVIS_PY'));
  assert.ok(bundle.includes('EOF_THERMAL_SH'));
  assert.ok(bundle.includes('EOF_SERVICE'));
  assert.ok(bundle.includes('--system-site-packages'));
  assert.ok(bundle.includes('include-system-site-packages = true'));
  assert.ok(bundle.includes('python3-pyaudio'));
  assert.ok(bundle.includes('python3-devel'));
  assert.ok(bundle.includes('openwakeword.custom_verifier_model'));
  assert.equal(bundle.includes('tqdm pyaudio nvidia-cublas-cu12'), false);
  assert.equal(/pip["']?\s+install[^\n]*(?:scipy|scikit-learn)/.test(bundle), false);
});

test('pipelineReducer executes D3cold wake preload -> buffer -> stop word -> TTL expire -> SIGTERM lifecycle', () => {
  let state = createInitialPipelineState(680, 'hey_jarvis', 'ttl_ondemand');
  assert.equal(state.phase, 'IDLE_CPU_WAKEWORD');
  assert.equal(state.whisperVramMb, 0);

  state = pipelineReducer(state, {
    type: 'TRIGGER_WAKE_WORD',
    score: 0.87,
    model: 'hey_jarvis',
    timestamp: '10:00:02',
    activeVramMb: 680,
  });
  assert.equal(state.phase, 'RECORDING_BUFFER');
  assert.equal(state.whisperVramMb, 680);

  state = pipelineReducer(state, {
    type: 'PUSH_AUDIO_CHUNK',
    chunkSec: 1.6,
    chunkTranscript: 'abrir monitor de sistema okay',
    stopWords: ['okay', 'ok'],
    commandBinary: 'agy',
    commandSubcommand: 'run',
    maxRecordingSec: 20,
    timestamp: '10:00:04',
  });
  assert.equal(state.phase, 'IDLE_CPU_WAKEWORD');
  assert.equal(state.whisperVramMb, 680);
  assert.equal(state.commandHistory.length, 1);

  state = pipelineReducer(state, {
    type: 'EXPIRE_VRAM_TTL',
    timestamp: '10:03:04',
  });
  assert.equal(state.whisperVramMb, 0);
  assert.equal(state.whisperWarmInVram, false);

  state = pipelineReducer(state, {
    type: 'SEND_SIGTERM',
    timestamp: '10:04:00',
  });
  assert.equal(state.phase, 'STOPPED_SIGTERM');
  assert.equal(state.micHeld, false);
  assert.equal(state.whisperVramMb, 0);
});
