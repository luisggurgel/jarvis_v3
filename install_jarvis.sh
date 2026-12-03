#!/usr/bin/env bash
# Instalador automatizado do Projeto Jarvis v3.0 para Fedora Linux (Wayland / PipeWire)
# Calibrado para: Intel Core i5-13420H + NVIDIA RTX 4060 (8GB VRAM) + 16GB RAM DDR5
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
USER_NAME="${USER:-luis}"
USER_HOME="${HOME:-/home/${USER_NAME}}"
VENV_DIR="${USER_HOME}/.local/share/jarvis-venv"
BIN_DIR="${USER_HOME}/.local/bin"
SYSTEMD_USER_DIR="${USER_HOME}/.config/systemd/user"

echo "==> [1/5] Verificando dependencias nativas Fedora (PortAudio / PipeWire ALSA / PyAudio)..."
if ! python3 -c "import pyaudio" >/dev/null 2>&1; then
  echo "Instalando pacote binario nativo python3-pyaudio e PipeWire ALSA via DNF..."
  sudo dnf install -y python3-pyaudio pipewire-alsa || sudo dnf install -y python3-devel portaudio-devel pipewire-alsa gcc
fi

echo "==> [2/5] Configurando virtualenv enxuto compativel com Python 3.14 (reaproveitando PyAudio nativo)..."
mkdir -p "${BIN_DIR}" "${USER_HOME}/.local/share" "${SYSTEMD_USER_DIR}"
python3 -m venv --system-site-packages "${VENV_DIR}"
if [[ -f "${VENV_DIR}/pyvenv.cfg" ]]; then
  sed -i 's/^include-system-site-packages[[:space:]]*=[[:space:]]*false/include-system-site-packages = true/' "${VENV_DIR}/pyvenv.cfg"
fi
"${VENV_DIR}/bin/pip" install --upgrade pip
# Instala apenas wheels binarios necessarios para CTranslate2 CUDA + ONNX WakeWord (sem compilar PyAudio sem Python.h)
"${VENV_DIR}/bin/pip" install --no-cache-dir \
  faster-whisper \
  onnxruntime \
  numpy \
  requests \
  tqdm \
  nvidia-cublas-cu12 \
  nvidia-cudnn-cu12

if ! "${VENV_DIR}/bin/python" -c "import pyaudio" >/dev/null 2>&1; then
  echo "==> PyAudio ausente no venv; instalando python3-pyaudio / headers Python.h (python3-devel)..."
  sudo dnf install -y python3-pyaudio python3-devel portaudio-devel pipewire-alsa gcc
  if ! "${VENV_DIR}/bin/python" -c "import pyaudio" >/dev/null 2>&1; then
    "${VENV_DIR}/bin/pip" install --no-cache-dir pyaudio
  fi
fi

"${VENV_DIR}/bin/pip" install --no-cache-dir --no-deps openwakeword==0.6.0

echo "==> [3/5] Baixando modelos locais do openWakeWord (sem exigir scipy/scikit-learn)..."
"${VENV_DIR}/bin/python" -c "import sys, types; m = types.ModuleType('openwakeword.custom_verifier_model'); m.train_custom_verifier = None; sys.modules['openwakeword.custom_verifier_model'] = m; import openwakeword.utils; openwakeword.utils.download_models()"

echo "==> [4/5] Instalando assistente_jarvis.py e jarvis-thermal-guard.sh em ${BIN_DIR}..."
install -m 755 "${SCRIPT_DIR}/assistente_jarvis.py" "${BIN_DIR}/assistente_jarvis.py"
install -m 755 "${SCRIPT_DIR}/jarvis-thermal-guard.sh" "${BIN_DIR}/jarvis-thermal-guard.sh"

echo "==> [5/5] Registrando unidades systemd --user (KillMode=process + CPUAffinity=8-11 + MemoryHigh)..."
grep -v '^User=' "${SCRIPT_DIR}/assistente-jarvis.service" > "${SYSTEMD_USER_DIR}/assistente-jarvis.service"
install -m 644 "${SCRIPT_DIR}/jarvis-thermal-guard.service" "${SYSTEMD_USER_DIR}/jarvis-thermal-guard.service"
systemctl --user daemon-reload
systemctl --user import-environment WAYLAND_DISPLAY DISPLAY XDG_RUNTIME_DIR DBUS_SESSION_BUS_ADDRESS XDG_DATA_DIRS || true
systemctl --user enable --now assistente-jarvis.service jarvis-thermal-guard.service

echo "Concluido! Jarvis v3.0 ativo (RTX 4060 D3cold-ready + E-cores i5-13420H)."
echo "Logs: journalctl --user -u assistente-jarvis.service -f"
