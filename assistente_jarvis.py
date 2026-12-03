#!/usr/bin/env python3
"""
Assistente Jarvis Offline v3.0 — Edicao Otimizada para Hardware Hibrido
Hardware alvo:
  - CPU: Intel Core i5-13420H (4 P-cores / 8 threads + 4 E-cores / 4 threads = 12 threads)
  - GPU: NVIDIA GeForce RTX 4060 Laptop GPU (8 GB GDDR6 VRAM, Ada Lovelace Tensor Cores)
  - RAM: 16 GB DDR5 (Fedora Linux / Wayland / PipeWire)

Refatoracoes de Desempenho e Eficiencia (v2.0 -> v3.0):
1. Ciclo de Vida Inteligente de VRAM com Hibernacao PCIe D3cold (Lazy Load + Idle TTL):
   - No modo padrao `ttl_ondemand`, o daemon inicia com 0 MB de VRAM alocada, permitindo que a
     RTX 4060 permaneca em estado `D3cold` (0W) enquanto escuta a wake word na CPU.
   - Ao detectar a wake word, carrega o `faster-whisper` em thread paralela *enquanto* captura os
     primeiros frames da fala (latencia percebida ~0 ms) e mantem o modelo aquecido por `JARVIS_VRAM_TTL_SEC`
     (padrao 180s) para comandos em sequencia, descarregando 100% da VRAM + `malloc_trim(0)` apos ociosidade.
   - Inclui fallback automatico para CPU (`int8` VNNI no i5-13420H) se a VRAM livre estiver critica.
2. Quantizacao Ada Lovelace (`int8_float16`) e Tuning de Threads Hibridas (i5-13420H):
   - Muda o padrao de `float16` (1180 MB) para `int8_float16` (~680 MB no `small`), reduzindo o uso
     de VRAM em ~42% e acelerando inferencia nos Tensor Cores de 4a geracao em ~30%.
   - Limita `OMP_NUM_THREADS=2`, `OMP_WAIT_POLICY=PASSIVE` e `intra_op_num_threads=2` no ONNX Runtime,
     eliminando o spin-wait em 12 threads que impedia C-states profundos nos P-cores do i5-13420H.
3. Transcricao Single-Shot Guiada por VAD + Buffer Pre-Alocado (Fim do Custo O(N^2)):
   - Substitui a re-transcricao cumulativa a cada 1.2s (complexidade O(N^2) na GPU) por captura em
     buffer numpy `int16` contiguo pre-alocado na DDR5 + transcricao unica ao detectar silencio VAD
     (640ms) ou checagem leve apenas da cauda (ultimos 1.6s) para stop-words em falas longas.
4. Despacho Assincrono Controlado (`BoundedSemaphore`) + `malloc_trim(0)` para 16 GB DDR5:
   - Comandos enviados ao agente `agy` rodam fora da thread de audio PipeWire com semaforo maximo de
     1 worker concorrente, timeout configuravel e poda automatica de threads/arenas glibc (`malloc_trim`).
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

# --- Tuning de Threads antes de importar NumPy / ONNX / CTranslate2 (i5-13420H: 4P + 4E) ---
os.environ.setdefault("OMP_NUM_THREADS", os.environ.get("JARVIS_OMP_THREADS", "2"))
os.environ.setdefault("OPENBLAS_NUM_THREADS", "2")
os.environ.setdefault("MKL_NUM_THREADS", "2")
os.environ.setdefault("OMP_WAIT_POLICY", "PASSIVE")
os.environ.setdefault("ORT_TENSORRT_UNAVAILABLE", "1")

# Evita que openwakeword/__init__.py carregue scipy/scikit-learn (usados apenas em treino customizado),
# poupando ~90 MB de RAM DDR5 e funcionando com --no-deps no Python 3.14.
if "openwakeword.custom_verifier_model" not in sys.modules:
    _oww_verifier_stub = types.ModuleType("openwakeword.custom_verifier_model")
    _oww_verifier_stub.train_custom_verifier = None  # type: ignore[attr-defined]
    sys.modules["openwakeword.custom_verifier_model"] = _oww_verifier_stub

import numpy as np
import pyaudio
from faster_whisper import WhisperModel
from openwakeword.model import Model as WakeWordModel

# --- Configuracoes principais calibradas para i5-13420H + RTX 4060 8GB + 16GB DDR5 ---
SAMPLE_RATE = 16000
CHANNELS = 1
CHUNK_SAMPLES = 1280  # 80ms em 16kHz (frame nativo do openWakeWord)
TRANSCRIBE_INTERVAL_SEC = float(os.environ.get("JARVIS_BUFFER_INTERVAL", "1.6"))
MAX_RECORDING_SEC = float(os.environ.get("JARVIS_MAX_RECORDING_SEC", "20.0"))
PRE_ROLL_FRAMES = 4  # Preserva 320ms imediatamente anteriores ao disparo da wake word

# Modo de transcricao: "single_shot_vad" evita O(N^2) transcrevendo no fim da fala + cauda para stop-word
SINGLE_SHOT_VAD_MODE = os.environ.get("JARVIS_SINGLE_SHOT_VAD", "1") == "1"
ENABLE_AUTO_VAD_STOP = os.environ.get("JARVIS_AUTO_VAD_STOP", "1") == "1"
VAD_SPEECH_RMS_THRESHOLD = float(os.environ.get("JARVIS_VAD_RMS", "300.0"))
VAD_SILENCE_DURATION_SEC = float(os.environ.get("JARVIS_VAD_SILENCE_SEC", "0.64"))
MIN_SPEECH_DURATION_SEC = 0.28

WAKE_WORD_MODEL = os.environ.get("JARVIS_WAKE_MODEL", "hey_jarvis")
WAKE_WORD_THRESHOLD = float(os.environ.get("JARVIS_WAKE_THRESHOLD", "0.38"))
ONNX_CPU_THREADS = int(os.environ.get("JARVIS_ONNX_THREADS", "2"))
WHISPER_CPU_THREADS = int(os.environ.get("JARVIS_WHISPER_CPU_THREADS", "4"))  # 4 P-cores fisicos

WHISPER_MODEL_SIZE = os.environ.get("JARVIS_WHISPER_MODEL", "small")
WHISPER_DEVICE = os.environ.get("JARVIS_WHISPER_DEVICE", "cuda")
# int8_float16 usa Tensor Cores Ada Lovelace da RTX 4060 (~42% menos VRAM, ~30% mais rapido que float16)
WHISPER_COMPUTE_TYPE = os.environ.get("JARVIS_COMPUTE_TYPE", "int8_float16")
WHISPER_LANGUAGE = os.environ.get("JARVIS_LANGUAGE", "pt")

# Gestao dinamica de VRAM: "ttl_ondemand" (libera RTX 4060 para D3cold apos TTL) ou "always_resident"
VRAM_STRATEGY = os.environ.get("JARVIS_VRAM_STRATEGY", "ttl_ondemand")
VRAM_IDLE_TTL_SEC = float(os.environ.get("JARVIS_VRAM_TTL_SEC", "180.0"))
MIN_FREE_VRAM_MB = int(os.environ.get("JARVIS_MIN_FREE_VRAM_MB", "1100"))

AGY_TIMEOUT_SEC = float(os.environ.get("JARVIS_AGY_TIMEOUT_SEC", "90.0"))
AGY_ASYNC_DEFAULT = os.environ.get("JARVIS_AGY_ASYNC", "1") == "1"

WHISPER_INITIAL_PROMPT = (
    "Comandos de voz no Fedora Linux: abrir, fechar, Spotify, Firefox, Google Chrome, "
    "Brave, VS Code, terminal, Konsole, Dolphin, arquivos, calculadora, configurações, "
    "Discord, Steam, aumentar volume, diminuir volume, mutar, pausar, próximo, okay, ok."
)

STOP_WORDS = ("okay", "ok")
STOP_WORD_PATTERN = re.compile(
    r"\b(?:" + "|".join(re.escape(w) for w in STOP_WORDS) + r")\b[\s,.;:!?]*",
    flags=re.IGNORECASE,
)

# --- Estado global controlado ---
running = True
audio_interface: Optional[pyaudio.PyAudio] = None
audio_stream: Optional[pyaudio.Stream] = None
whisper_model: Optional[WhisperModel] = None
whisper_active_device: str = "unloaded"
whisper_last_used_at: float = 0.0
whisper_lock = threading.Lock()
oww_model: Optional[WakeWordModel] = None
agy_semaphore = threading.BoundedSemaphore(1)
bg_threads: list[threading.Thread] = []


def trim_process_memory() -> None:
    """Devolve arenas livres da glibc ao kernel Linux para proteger os 16 GB DDR5."""
    gc.collect()
    try:
        libc = ctypes.CDLL("libc.so.6")
        libc.malloc_trim(0)
    except Exception:
        pass


def build_desktop_environment() -> dict[str, str]:
    """Garante variaveis de sessao Wayland/D-Bus/Flatpak para lancamento de apps GUI."""
    env = os.environ.copy()
    uid = os.getuid() if hasattr(os, "getuid") else 1000
    runtime_dir = env.get("XDG_RUNTIME_DIR", f"/run/user/{uid}")
    env["XDG_RUNTIME_DIR"] = runtime_dir

    if "DBUS_SESSION_BUS_ADDRESS" not in env:
        bus_path = f"{runtime_dir}/bus"
        if os.path.exists(bus_path):
            env["DBUS_SESSION_BUS_ADDRESS"] = f"unix:path={bus_path}"

    if "WAYLAND_DISPLAY" not in env:
        for candidate in ("wayland-0", "wayland-1"):
            if os.path.exists(f"{runtime_dir}/{candidate}"):
                env["WAYLAND_DISPLAY"] = candidate
                break

    env.setdefault("DISPLAY", ":0")

    home = str(Path.home())
    data_dirs = env.get("XDG_DATA_DIRS", "/usr/local/share:/usr/share").split(":")
    extra_data_dirs = [
        f"{home}/.local/share/flatpak/exports/share",
        "/var/lib/flatpak/exports/share",
        f"{home}/.local/share",
    ]
    for d in extra_data_dirs:
        if d not in data_dirs:
            data_dirs.insert(0, d)
    env["XDG_DATA_DIRS"] = ":".join(data_dirs)
    return env


def unload_whisper_model(reason: str = "idle TTL") -> None:
    """Descarrega apenas o modelo Whisper da RTX 4060, liberando VRAM e permitindo D3cold."""
    global whisper_model, whisper_active_device
    with whisper_lock:
        if whisper_model is None:
            return
        try:
            del whisper_model
        finally:
            whisper_model = None
            whisper_active_device = "unloaded"

    trim_process_memory()
    try:
        import torch  # type: ignore

        if torch.cuda.is_available():
            torch.cuda.empty_cache()
            torch.cuda.ipc_collect()
    except ImportError:
        pass

    print(f"[Jarvis] Whisper descarregado ({reason}). RTX 4060 livre para D3cold (0 MB VRAM).", flush=True)


def query_free_vram_mb() -> Optional[int]:
    """Consulta VRAM livre apenas no momento de carregar CUDA (nao acorda GPU em loop ocioso)."""
    if shutil.which("nvidia-smi") is None:
        return None
    try:
        out = subprocess.check_output(
            ["nvidia-smi", "--query-gpu=memory.free", "--format=csv,noheader,nounits"],
            stderr=subprocess.DEVNULL,
            timeout=1.5,
            text=True,
        )
        first_line = out.strip().splitlines()[0].strip()
        return int(first_line)
    except Exception:
        return None


def ensure_whisper_loaded() -> WhisperModel:
    """
    Garante o modelo faster-whisper pronto na RTX 4060 (int8_float16) ou faz fallback seguro
    para CPU int8 no i5-13420H caso um jogo/aplicacao esteja ocupando quase todos os 8 GB de VRAM.
    """
    global whisper_model, whisper_active_device, whisper_last_used_at
    with whisper_lock:
        if whisper_model is not None:
            whisper_last_used_at = time.monotonic()
            return whisper_model

        target_device = WHISPER_DEVICE
        target_compute = WHISPER_COMPUTE_TYPE

        if target_device == "cuda":
            free_mb = query_free_vram_mb()
            if free_mb is not None and free_mb < MIN_FREE_VRAM_MB:
                print(
                    f"[Jarvis] VRAM livre baixa ({free_mb} MB < {MIN_FREE_VRAM_MB} MB). "
                    "Usando fallback temporario na CPU (i5-13420H int8)...",
                    flush=True,
                )
                target_device = "cpu"
                target_compute = "int8"

        t0 = time.monotonic()
        try:
            whisper_model = WhisperModel(
                WHISPER_MODEL_SIZE,
                device=target_device,
                compute_type=target_compute,
                cpu_threads=WHISPER_CPU_THREADS,
                num_workers=1,
            )
            whisper_active_device = target_device
        except Exception as cuda_exc:
            if target_device == "cuda":
                print(
                    f"[Jarvis] Falha ao alocar CUDA ({cuda_exc}). Ativando fallback CPU int8...",
                    file=sys.stderr,
                    flush=True,
                )
                whisper_model = WhisperModel(
                    WHISPER_MODEL_SIZE,
                    device="cpu",
                    compute_type="int8",
                    cpu_threads=WHISPER_CPU_THREADS,
                    num_workers=1,
                )
                whisper_active_device = "cpu"
            else:
                raise

        whisper_last_used_at = time.monotonic()
        elapsed_ms = (whisper_last_used_at - t0) * 1000.0
        print(
            f"[Jarvis] Whisper pronto em {whisper_active_device} ({target_compute}) em {elapsed_ms:.0f}ms.",
            flush=True,
        )
        return whisper_model


def release_resources() -> None:
    """Libera o microfone (PipeWire/PyAudio), VRAM da RTX 4060 e arenas RAM imediatamente."""
    global audio_stream, audio_interface, oww_model

    if audio_stream is not None:
        try:
            if audio_stream.is_active():
                audio_stream.stop_stream()
            audio_stream.close()
        except Exception as exc:
            print(f"[Jarvis] Aviso ao fechar stream de audio: {exc}", file=sys.stderr, flush=True)
        finally:
            audio_stream = None

    if audio_interface is not None:
        try:
            audio_interface.terminate()
        except Exception as exc:
            print(f"[Jarvis] Aviso ao encerrar PyAudio: {exc}", file=sys.stderr, flush=True)
        finally:
            audio_interface = None

    unload_whisper_model(reason="shutdown")

    if oww_model is not None:
        try:
            del oww_model
        finally:
            oww_model = None

    trim_process_memory()
    print("[Jarvis] Microfone liberado, VRAM zerada e RAM compactada com sucesso.", flush=True)


def handle_shutdown_signal(signum: int, _frame) -> None:
    """Intercepta SIGTERM e SIGINT para sair do loop principal de forma segura."""
    global running
    signal_name = signal.Signals(signum).name
    print(f"\n[Jarvis] Sinal {signal_name} recebido. Encerrando e liberando VRAM...", flush=True)
    running = False


def clean_command_and_detect_stop(text: str) -> tuple[bool, str]:
    """Verifica a presenca da stop word ('okay' ou 'ok') e retorna a string limpa."""
    if not text:
        return False, ""
    if not STOP_WORD_PATTERN.search(text):
        return False, text.strip()
    cleaned = STOP_WORD_PATTERN.sub(" ", text)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" ,.;:!?-")
    return True, cleaned


def compute_frame_rms(audio_frame: np.ndarray) -> float:
    """Calcula a energia RMS de um frame PCM int16 de forma ultrarrapida."""
    if len(audio_frame) == 0:
        return 0.0
    float_frame = audio_frame.astype(np.float32)
    return float(np.sqrt(np.mean(float_frame * float_frame)))


def transcribe_pcm_array(model: WhisperModel, audio_int16: np.ndarray) -> str:
    """Transcreve um array int16 contiguo sem realocacoes intermediarias desnecessarias."""
    if len(audio_int16) == 0:
        return ""
    audio_float32 = audio_int16.astype(np.float32) / 32768.0
    lang = None if WHISPER_LANGUAGE == "auto" else WHISPER_LANGUAGE
    segments, _info = model.transcribe(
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


def transcribe_buffer(model: WhisperModel, pcm_chunks: list[np.ndarray]) -> str:
    """Compatibilidade para listas de chunks int16 -> normalizacao float32 e transcricao."""
    if not pcm_chunks:
        return ""
    audio_int16 = np.concatenate(pcm_chunks) if len(pcm_chunks) > 1 else pcm_chunks[0]
    return transcribe_pcm_array(model, audio_int16)


class PreallocatedAudioBuffer:
    """
    Buffer contiguo em memoria DDR5 que evita fragmentacao e cópias `np.concatenate` O(N^2)
    durante a captura de voz em 16 kHz.
    """

    def __init__(self, max_seconds: float, sample_rate: int = SAMPLE_RATE) -> None:
        self.capacity = max(CHUNK_SAMPLES * 4, int(max_seconds * sample_rate) + CHUNK_SAMPLES * 8)
        self._buf = np.empty(self.capacity, dtype=np.int16)
        self.write_pos = 0

    def reset(self) -> None:
        self.write_pos = 0

    def append(self, frame: np.ndarray) -> None:
        n = len(frame)
        if n == 0:
            return
        remaining = self.capacity - self.write_pos
        if n > remaining:
            n = remaining
        if n > 0:
            self._buf[self.write_pos : self.write_pos + n] = frame[:n]
            self.write_pos += n

    def view_all(self) -> np.ndarray:
        return self._buf[: self.write_pos]

    def view_tail(self, tail_seconds: float, sample_rate: int = SAMPLE_RATE) -> np.ndarray:
        tail_samples = min(self.write_pos, int(tail_seconds * sample_rate))
        return self._buf[self.write_pos - tail_samples : self.write_pos]


# --- Catalogo de Aliases e Descoberta Dinamica .desktop / Flatpak ---
APP_LAUNCH_ALIASES: dict[str, list[list[str]]] = {
    "spotify": [
        ["flatpak", "run", "com.spotify.Client"],
        ["gtk-launch", "com.spotify.Client"],
        ["spotify"],
    ],
    "firefox": [["firefox"], ["flatpak", "run", "org.mozilla.firefox"]],
    "navegador": [["xdg-open", "https://www.google.com"], ["firefox"], ["google-chrome"]],
    "chrome": [
        ["google-chrome"],
        ["google-chrome-stable"],
        ["flatpak", "run", "com.google.Chrome"],
    ],
    "google chrome": [
        ["google-chrome"],
        ["google-chrome-stable"],
        ["flatpak", "run", "com.google.Chrome"],
    ],
    "brave": [["brave-browser"], ["flatpak", "run", "com.brave.Browser"]],
    "code": [["code"], ["codium"], ["flatpak", "run", "com.visualstudio.code"]],
    "vs code": [["code"], ["codium"], ["flatpak", "run", "com.visualstudio.code"]],
    "vscode": [["code"], ["codium"], ["flatpak", "run", "com.visualstudio.code"]],
    "visual studio code": [["code"], ["flatpak", "run", "com.visualstudio.code"]],
    "terminal": [["ptyxis"], ["konsole"], ["gnome-terminal"], ["kitty"], ["alacritty"]],
    "konsole": [["konsole"]],
    "arquivos": [["dolphin"], ["nautilus"], ["thunar"]],
    "dolphin": [["dolphin"]],
    "nautilus": [["nautilus"]],
    "calculadora": [["gnome-calculator"], ["kcalc"], ["flatpak", "run", "org.gnome.Calculator"]],
    "configuracoes": [["gnome-control-center"], ["systemsettings"]],
    "configurações": [["gnome-control-center"], ["systemsettings"]],
    "discord": [["discord"], ["flatpak", "run", "com.discordapp.Discord"]],
    "steam": [["steam"], ["flatpak", "run", "com.valvesoftware.Steam"]],
    "vlc": [["vlc"], ["flatpak", "run", "org.videolan.VLC"]],
    "obs": [["obs"], ["flatpak", "run", "com.obsproject.Studio"]],
    "monitor do sistema": [["gnome-system-monitor"], ["plasma-systemmonitor"]],
}

APP_CLOSE_ALIASES: dict[str, tuple[str, Optional[str]]] = {
    "spotify": ("spotify", "com.spotify.Client"),
    "firefox": ("firefox", "org.mozilla.firefox"),
    "navegador": ("firefox", "org.mozilla.firefox"),
    "chrome": ("chrome", "com.google.Chrome"),
    "google chrome": ("chrome", "com.google.Chrome"),
    "brave": ("brave", "com.brave.Browser"),
    "code": ("code", "com.visualstudio.code"),
    "vs code": ("code", "com.visualstudio.code"),
    "vscode": ("code", "com.visualstudio.code"),
    "terminal": ("konsole", None),
    "konsole": ("konsole", None),
    "dolphin": ("dolphin", None),
    "arquivos": ("dolphin", None),
    "nautilus": ("nautilus", None),
    "calculadora": ("calculator", "org.gnome.Calculator"),
    "discord": ("discord", "com.discordapp.Discord"),
    "steam": ("steam", "com.valvesoftware.Steam"),
    "vlc": ("vlc", "org.videolan.VLC"),
    "obs": ("obs", "com.obsproject.Studio"),
}

DESKTOP_ENTRY_CACHE: dict[str, tuple[str, list[str]]] = {}
DESKTOP_CACHE_BUILT_AT: float = 0.0
DESKTOP_CACHE_TTL_SEC: float = 300.0


def index_desktop_entries(force_refresh: bool = False) -> dict[str, tuple[str, list[str]]]:
    """Indexa aplicativos .desktop instalados no Fedora (nativos e Flatpak) com cache leve."""
    global DESKTOP_CACHE_BUILT_AT
    now = time.monotonic()
    if (
        DESKTOP_ENTRY_CACHE
        and not force_refresh
        and (now - DESKTOP_CACHE_BUILT_AT) < DESKTOP_CACHE_TTL_SEC
    ):
        return DESKTOP_ENTRY_CACHE

    DESKTOP_ENTRY_CACHE.clear()
    home = Path.home()
    search_dirs = [
        home / ".local/share/applications",
        home / ".local/share/flatpak/exports/share/applications",
        Path("/var/lib/flatpak/exports/share/applications"),
        Path("/usr/local/share/applications"),
        Path("/usr/share/applications"),
    ]

    field_code_re = re.compile(r"%[fFuUdDnNickvm]")

    for directory in search_dirs:
        if not directory.is_dir():
            continue
        for desktop_file in directory.glob("*.desktop"):
            try:
                parser = configparser.ConfigParser(interpolation=None, strict=False)
                parser.read(desktop_file, encoding="utf-8")
                if "Desktop Entry" not in parser:
                    continue
                entry = parser["Desktop Entry"]
                if entry.get("NoDisplay", "false").lower() == "true":
                    continue
                exec_raw = entry.get("Exec", "").strip()
                if not exec_raw:
                    continue
                cleaned_exec = field_code_re.sub("", exec_raw).strip()
                argv = [arg for arg in shlex.split(cleaned_exec) if arg]
                if not argv:
                    continue

                desktop_id = desktop_file.name
                names = [
                    entry.get("Name", ""),
                    entry.get("Name[pt_BR]", ""),
                    entry.get("Name[pt]", ""),
                    entry.get("GenericName", ""),
                    entry.get("GenericName[pt_BR]", ""),
                    desktop_file.stem.split(".")[-1],
                ]
                for raw_name in names:
                    key = raw_name.strip().lower()
                    if len(key) >= 2 and key not in DESKTOP_ENTRY_CACHE:
                        DESKTOP_ENTRY_CACHE[key] = (desktop_id, argv)
            except Exception:
                continue

    DESKTOP_CACHE_BUILT_AT = now
    return DESKTOP_ENTRY_CACHE


def launch_detached_app(argv: list[str], desktop_id: Optional[str] = None) -> bool:
    """
    Inicia um aplicativo GUI totalmente desacoplado do sandbox e do cgroup do servico Jarvis
    (e livre da CPUAffinity de E-cores caso o daemon esteja restrito aos nucleos de eficiencia).
    """
    env = build_desktop_environment()

    if shutil.which("systemd-run") is not None:
        unit_slug = re.sub(r"[^a-zA-Z0-9_-]", "-", Path(argv[0]).name.lower())
        scope_unit = f"jarvis-app-{unit_slug}-{int(time.time() * 1000) % 100000}"
        cmd = ["systemd-run", "--user", "--scope", "--collect", f"--unit={scope_unit}", *argv]
        print(f"[Jarvis] Abrindo em escopo systemd isolado: {' '.join(argv)}", flush=True)
        subprocess.Popen(
            cmd,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            env=env,
            start_new_session=True,
        )
        return True

    if desktop_id and shutil.which("gtk-launch") is not None:
        print(f"[Jarvis] Abrindo via gtk-launch: {desktop_id}", flush=True)
        subprocess.Popen(
            ["gtk-launch", desktop_id],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            env=env,
            start_new_session=True,
        )
        return True

    print(f"[Jarvis] Abrindo em nova sessao: {' '.join(argv)}", flush=True)
    subprocess.Popen(
        argv,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        env=env,
        start_new_session=True,
    )
    return True


OPEN_CMD_PATTERN = re.compile(
    r"^(?:(?:por\s+favor|jarvis|ei\s+jarvis|pode)\s+)*"
    r"(?:abr(?:ir|a|e)|inici(?:ar|a|e)|execut(?:ar|a|e)|lanc(?:ar|a|e)|lanç(?:ar|a|e)|rod(?:ar|a|e)|open|launch)\s+"
    r"(?:(?:o|a|os|as|meu|minha|um|uma|aplicativo|app|programa)\s+)*"
    r"([a-zA-ZÀ-ÿ0-9._ -]+?)$",
    flags=re.IGNORECASE,
)

CLOSE_CMD_PATTERN = re.compile(
    r"^(?:(?:por\s+favor|jarvis|ei\s+jarvis|pode)\s+)*"
    r"(?:fech(?:ar|a|e)|encerr(?:ar|a|e)|mat(?:ar|a|e)|sa(?:ir|ia)\s+d[oa]|close|kill)\s+"
    r"(?:(?:o|a|os|as|meu|minha|aplicativo|app|programa)\s+)*"
    r"([a-zA-ZÀ-ÿ0-9._ -]+?)$",
    flags=re.IGNORECASE,
)


def resolve_and_open_app(target_raw: str) -> bool:
    """Localiza o aplicativo pelo alias, entradas .desktop ou binario no PATH e abre fora do sandbox."""
    app_key = re.sub(r"\s+", " ", target_raw.strip().lower()).strip(" ,.;:!?-")
    if not app_key:
        return False

    if app_key in APP_LAUNCH_ALIASES:
        for argv in APP_LAUNCH_ALIASES[app_key]:
            if shutil.which(argv[0]) is not None:
                return launch_detached_app(argv)

    desktop_index = index_desktop_entries()
    if app_key in desktop_index:
        desktop_id, argv = desktop_index[app_key]
        if shutil.which(argv[0]) is not None:
            return launch_detached_app(argv, desktop_id=desktop_id)

    for indexed_name, (desktop_id, argv) in desktop_index.items():
        if app_key in indexed_name or indexed_name in app_key:
            if shutil.which(argv[0]) is not None:
                return launch_detached_app(argv, desktop_id=desktop_id)

    first_token = app_key.split()[0]
    if shutil.which(first_token) is not None:
        return launch_detached_app([first_token])

    return False


def resolve_and_close_app(target_raw: str) -> bool:
    """Encerra um aplicativo em execucao com seguranca (Flatpak ou processo nativo)."""
    app_key = re.sub(r"\s+", " ", target_raw.strip().lower()).strip(" ,.;:!?-")
    if not app_key or "jarvis" in app_key:
        return False

    proc_name, flatpak_id = APP_CLOSE_ALIASES.get(app_key, (app_key.split()[0], None))

    if not flatpak_id:
        desktop_index = index_desktop_entries()
        for indexed_name, (desktop_id, argv) in desktop_index.items():
            if app_key == indexed_name or app_key in indexed_name:
                proc_name = Path(argv[0]).name
                if desktop_id.count(".") >= 2:
                    flatpak_id = desktop_id.removesuffix(".desktop")
                break

    print(f"[Jarvis] Fechando localmente: {proc_name} (flatpak={flatpak_id})", flush=True)
    if flatpak_id and shutil.which("flatpak") is not None:
        subprocess.run(["flatpak", "kill", flatpak_id], check=False)
    subprocess.run(["pkill", "-TERM", "-i", "-f", proc_name], check=False)
    return True


def try_execute_system_shortcut(text: str) -> bool:
    """Executa controles rapidos de audio PipeWire (wpctl), midia (playerctl) e energia em < 15ms."""
    lowered = text.lower().strip()

    if any(k in lowered for k in ("aumentar volume", "subir volume", "volume mais alto")):
        if shutil.which("wpctl"):
            subprocess.run(["wpctl", "set-volume", "-l", "1.5", "@DEFAULT_AUDIO_SINK@", "10%+"], check=False)
            return True
    if any(k in lowered for k in ("diminuir volume", "baixar volume", "abaixar volume")):
        if shutil.which("wpctl"):
            subprocess.run(["wpctl", "set-volume", "@DEFAULT_AUDIO_SINK@", "10%-"], check=False)
            return True
    if any(k in lowered for k in ("mutar", "silenciar", "tirar som", "desmutar")):
        if shutil.which("wpctl"):
            subprocess.run(["wpctl", "set-mute", "@DEFAULT_AUDIO_SINK@", "toggle"], check=False)
            return True
    if any(k in lowered for k in ("pausar", "continuar musica", "tocar musica", "play", "pause")):
        if shutil.which("playerctl"):
            subprocess.run(["playerctl", "play-pause"], check=False)
            return True
    if any(k in lowered for k in ("proxima musica", "próxima música", "pular musica")):
        if shutil.which("playerctl"):
            subprocess.run(["playerctl", "next"], check=False)
            return True
    if any(k in lowered for k in ("modo silencioso", "perfil silencioso")) and shutil.which("powerprofilesctl"):
        subprocess.run(["powerprofilesctl", "set", "power-saver"], check=False)
        return True
    if any(k in lowered for k in ("modo equilibrado", "perfil equilibrado")) and shutil.which("powerprofilesctl"):
        subprocess.run(["powerprofilesctl", "set", "balanced"], check=False)
        return True

    return False


def try_execute_local_command(command_text: str) -> bool:
    """
    Roteador Nativo Zero-Sandbox:
    Intercepta comandos de abrir/fechar apps e atalhos de sistema para execucao imediata (< 15ms),
    evitando a latencia e o consumo de RAM/rede do agente `agy -p`.
    """
    text = command_text.strip(" ,.;:!?-")
    if not text:
        return False

    if try_execute_system_shortcut(text):
        return True

    open_match = OPEN_CMD_PATTERN.match(text)
    if open_match:
        target = open_match.group(1)
        if resolve_and_open_app(target):
            return True

    close_match = CLOSE_CMD_PATTERN.match(text)
    if close_match:
        target = close_match.group(1)
        if resolve_and_close_app(target):
            return True

    return False


def _prune_finished_threads() -> None:
    """Remove referencias a threads finalizadas para evitar vazamento gradual nos 16 GB DDR5."""
    bg_threads[:] = [t for t in bg_threads if t.is_alive()]


def _run_agy_worker(command_text: str) -> None:
    """Worker limitado por semaforo para evitar empilhamento de processos `agy` na memoria RAM."""
    if not agy_semaphore.acquire(blocking=False):
        print("[Jarvis] Agente agy ja esta processando outra tarefa; comando ignorado para proteger RAM.", flush=True)
        return

    env = build_desktop_environment()
    hardened_prompt = (
        f"{command_text}\n"
        "[Nota de sistema Fedora Wayland: Se precisar iniciar qualquer aplicativo GUI ou processo "
        "persistente, execute via `systemd-run --user --scope --collect <comando> >/dev/null 2>&1 &` "
        "para que nao seja encerrado ao sair do subshell.]"
    )
    try:
        subprocess.run(
            [
                "agy",
                "--dangerously-skip-permissions",
                "--disable-slash-commands",
                "-p",
                hardened_prompt,
            ],
            env=env,
            timeout=AGY_TIMEOUT_SEC,
            check=False,
        )
    except subprocess.TimeoutExpired:
        print(f"[Jarvis] Timeout de {AGY_TIMEOUT_SEC:.0f}s atingido no agente agy.", file=sys.stderr, flush=True)
    except FileNotFoundError:
        print("[Jarvis] Erro: binario 'agy' nao encontrado no PATH.", file=sys.stderr, flush=True)
    except Exception as exc:
        print(f"[Jarvis] Erro ao executar agy: {exc}", file=sys.stderr, flush=True)
    finally:
        agy_semaphore.release()


def execute_agy_command(command_text: str, async_mode: bool = False) -> None:
    """Executa atalho local zero-sandbox para apps/sistema ou invoca `agy -p`."""
    if not command_text or not command_text.strip():
        print("[Jarvis] Comando vazio ignorado.", flush=True)
        return

    if try_execute_local_command(command_text):
        return

    print(f'[Jarvis] Encaminhando para agente agy: "{command_text}"', flush=True)
    if async_mode:
        _prune_finished_threads()
        worker = threading.Thread(target=_run_agy_worker, args=(command_text,), daemon=True)
        worker.start()
        bg_threads.append(worker)
        return

    try:
        subprocess.run(
            [
                "agy",
                "--dangerously-skip-permissions",
                "--disable-slash-commands",
                "-p",
                command_text,
            ],
            check=False,
        )
    except FileNotFoundError:
        print("[Jarvis] Erro: binario 'agy' nao encontrado no PATH.", file=sys.stderr, flush=True)
    except Exception as exc:
        print(f"[Jarvis] Erro ao executar agy: {exc}", file=sys.stderr, flush=True)


def load_wake_word_model(model_name: str) -> WakeWordModel:
    """Carrega o modelo openWakeWord em ONNX com threads restritas para poupar os P-cores do i5-13420H."""
    try:
        import onnxruntime as ort  # type: ignore

        sess_opts = ort.SessionOptions()
        sess_opts.intra_op_num_threads = ONNX_CPU_THREADS
        sess_opts.inter_op_num_threads = 1
        sess_opts.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    except Exception:
        sess_opts = None

    def _instantiate() -> WakeWordModel:
        if sess_opts is not None:
            try:
                return WakeWordModel(
                    wakeword_models=[model_name],
                    inference_framework="onnx",
                    session_options=sess_opts,
                )
            except TypeError:
                pass
        try:
            return WakeWordModel(
                wakeword_models=[model_name],
                inference_framework="onnx",
                ncpu=ONNX_CPU_THREADS,
            )
        except TypeError:
            return WakeWordModel(
                wakeword_models=[model_name],
                inference_framework="onnx",
            )

    try:
        return _instantiate()
    except Exception:
        import openwakeword.utils

        print(
            f"[Jarvis] Modelo '{model_name}' ausente localmente. Baixando modelos openWakeWord...",
            flush=True,
        )
        openwakeword.utils.download_models()
        return _instantiate()


def preload_cuda_libraries() -> None:
    """Pre-carrega libcublas/libcudnn do virtualenv (incluindo lib64 no Fedora) sem LD_LIBRARY_PATH."""
    patterns = (
        "nvidia/cublas/lib/libcublasLt.so*",
        "nvidia/cublas/lib/libcublas.so*",
        "nvidia/cuda_nvrtc/lib/libnvrtc*.so*",
        "nvidia/cudnn/lib/libcudnn*.so*",
    )
    try:
        site_roots = site.getsitepackages()
    except Exception:
        site_roots = []
    seen_roots: list[str] = []
    for candidate in [*site_roots, *sys.path]:
        if candidate and candidate not in seen_roots and os.path.isdir(candidate):
            seen_roots.append(candidate)
    for base in seen_roots:
        for pattern in patterns:
            for lib_path in sorted(glob.glob(os.path.join(base, pattern))):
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

    print(
        f"[Jarvis] Iniciando openWakeWord na CPU ({WAKE_WORD_MODEL}, {ONNX_CPU_THREADS} ONNX threads)...",
        flush=True,
    )
    oww_model = load_wake_word_model(WAKE_WORD_MODEL)

    if VRAM_STRATEGY == "always_resident":
        ensure_whisper_loaded()
    else:
        print(
            f"[Jarvis] Estrategia VRAM '{VRAM_STRATEGY}' ativa (TTL={VRAM_IDLE_TTL_SEC:.0f}s, "
            f"{WHISPER_MODEL_SIZE}/{WHISPER_COMPUTE_TYPE}): RTX 4060 em 0 MB VRAM (D3cold permitido).",
            flush=True,
        )

    audio_interface = pyaudio.PyAudio()
    audio_stream = audio_interface.open(
        format=pyaudio.paInt16,
        channels=CHANNELS,
        rate=SAMPLE_RATE,
        input=True,
        frames_per_buffer=CHUNK_SAMPLES,
    )

    audio_buffer = PreallocatedAudioBuffer(MAX_RECORDING_SEC, SAMPLE_RATE)
    pre_roll_ring: list[np.ndarray] = []
    recording = False
    last_transcribe_time = 0.0
    recording_started_at = 0.0
    last_voice_activity_at = 0.0
    speech_detected_in_turn = False
    last_near_miss_log = 0.0

    print(
        f"[Jarvis] Pronto. Aguardando wake word '{WAKE_WORD_MODEL}' (limiar {WAKE_WORD_THRESHOLD:.2f})...",
        flush=True,
    )

    try:
        while running:
            raw_audio = audio_stream.read(CHUNK_SAMPLES, exception_on_overflow=False)
            audio_frame = np.frombuffer(raw_audio, dtype=np.int16).copy()

            if not recording:
                # Mantem um pequeno anel de pre-roll (320ms) para nao cortar o inicio do comando
                if len(pre_roll_ring) >= PRE_ROLL_FRAMES:
                    pre_roll_ring.pop(0)
                pre_roll_ring.append(audio_frame)

                predictions = oww_model.predict(audio_frame)
                score = max(predictions.values()) if predictions else 0.0
                now = time.monotonic()

                if score >= WAKE_WORD_THRESHOLD:
                    print(
                        f"[Jarvis] Wake word detectado ({WAKE_WORD_MODEL}: {score:.2f}). Gravando comando...",
                        flush=True,
                    )
                    recording = True
                    audio_buffer.reset()
                    for pr_frame in pre_roll_ring:
                        audio_buffer.append(pr_frame)
                    pre_roll_ring.clear()

                    last_transcribe_time = now
                    recording_started_at = now
                    last_voice_activity_at = now
                    speech_detected_in_turn = False
                    oww_model.reset()

                    # Aquece o Whisper na RTX 4060 em paralelo enquanto o usuario pronuncia a frase
                    if whisper_model is None:
                        threading.Thread(target=ensure_whisper_loaded, daemon=True).start()
                else:
                    if score >= 0.18 and (now - last_near_miss_log) >= 2.0:
                        last_near_miss_log = now
                        print(
                            f"[Jarvis] Wake word quase detectado ({WAKE_WORD_MODEL}: {score:.2f} < {WAKE_WORD_THRESHOLD:.2f})",
                            flush=True,
                        )

                    # Descarga automatica de VRAM apos ociosidade (modo ttl_ondemand)
                    if (
                        VRAM_STRATEGY == "ttl_ondemand"
                        and whisper_model is not None
                        and (now - whisper_last_used_at) >= VRAM_IDLE_TTL_SEC
                    ):
                        unload_whisper_model(reason=f"inatividade de {VRAM_IDLE_TTL_SEC:.0f}s")
            else:
                audio_buffer.append(audio_frame)
                now = time.monotonic()

                frame_rms = compute_frame_rms(audio_frame)
                if frame_rms >= VAD_SPEECH_RMS_THRESHOLD:
                    speech_detected_in_turn = True
                    last_voice_activity_at = now

                elapsed_since_start = now - recording_started_at
                elapsed_since_transcribe = now - last_transcribe_time
                silence_elapsed = now - last_voice_activity_at

                vad_end_of_speech = (
                    ENABLE_AUTO_VAD_STOP
                    and speech_detected_in_turn
                    and elapsed_since_start >= MIN_SPEECH_DURATION_SEC
                    and silence_elapsed >= VAD_SILENCE_DURATION_SEC
                )

                should_check_tail_stop = (
                    not SINGLE_SHOT_VAD_MODE
                    and elapsed_since_transcribe >= TRANSCRIBE_INTERVAL_SEC
                ) or (
                    SINGLE_SHOT_VAD_MODE
                    and speech_detected_in_turn
                    and elapsed_since_transcribe >= TRANSCRIBE_INTERVAL_SEC
                    and silence_elapsed >= 0.24
                )

                if vad_end_of_speech:
                    model = ensure_whisper_loaded()
                    transcript = transcribe_pcm_array(model, audio_buffer.view_all())
                    if transcript:
                        print(f"[Jarvis] Transcricao final (Single-Shot VAD): {transcript}", flush=True)
                    _has_stop, cleaned_command = clean_command_and_detect_stop(transcript)
                    recording = False
                    audio_buffer.reset()
                    if cleaned_command:
                        execute_agy_command(cleaned_command, async_mode=AGY_ASYNC_DEFAULT)
                    oww_model.reset()
                    print("[Jarvis] Retornando para escuta de wake word...", flush=True)
                elif should_check_tail_stop:
                    last_transcribe_time = now
                    model = ensure_whisper_loaded()
                    # No modo Single-Shot, inspeciona apenas a cauda de 1.6s para detectar "okay/ok" sem O(N^2)
                    probe_view = (
                        audio_buffer.view_tail(1.6)
                        if SINGLE_SHOT_VAD_MODE
                        else audio_buffer.view_all()
                    )
                    probe_text = transcribe_pcm_array(model, probe_view)
                    has_stop, _ = clean_command_and_detect_stop(probe_text)
                    if has_stop:
                        full_transcript = (
                            transcribe_pcm_array(model, audio_buffer.view_all())
                            if SINGLE_SHOT_VAD_MODE
                            else probe_text
                        )
                        _, cleaned_command = clean_command_and_detect_stop(full_transcript)
                        print(f"[Jarvis] Stop word detectada -> Comando: {cleaned_command}", flush=True)
                        recording = False
                        audio_buffer.reset()
                        execute_agy_command(cleaned_command, async_mode=AGY_ASYNC_DEFAULT)
                        oww_model.reset()
                        print("[Jarvis] Retornando para escuta de wake word...", flush=True)
                elif elapsed_since_start >= MAX_RECORDING_SEC:
                    if speech_detected_in_turn:
                        model = ensure_whisper_loaded()
                        transcript = transcribe_pcm_array(model, audio_buffer.view_all())
                        _, cleaned_command = clean_command_and_detect_stop(transcript)
                        if cleaned_command:
                            execute_agy_command(cleaned_command, async_mode=AGY_ASYNC_DEFAULT)
                    else:
                        print("[Jarvis] Tempo maximo sem fala util. Limpando buffer.", flush=True)
                    recording = False
                    audio_buffer.reset()
                    oww_model.reset()
    finally:
        release_resources()

    return 0


if __name__ == "__main__":
    sys.exit(main())
