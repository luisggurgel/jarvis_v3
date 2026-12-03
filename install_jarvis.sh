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

echo "==> [1/5] Verificando dependencias nativas Fedora (PortAudio / PipeWire ALSA)..."
if ! python3 -c "import pyaudio" >/dev/null 2>&1; then
  echo "Instalando dependencias leves de captura PipeWire/PortAudio..."
  sudo dnf install -y python3-devel portaudio-devel pipewire-alsa gcc
fi

echo "==> [2/5] Criando virtualenv enxuto (sem scipy/scikit-learn desnecessarios para poupar RAM DDR5)..."
mkdir -p "${BIN_DIR}" "${USER_HOME}/.local/share" "${SYSTEMD_USER_DIR}"
python3 -m venv "${VENV_DIR}"
"${VENV_DIR}/bin/pip" install --upgrade pip
# Instala apenas os runtimes estritamente necessarios para CTranslate2 CUDA + ONNX WakeWord
"${VENV_DIR}/bin/pip" install --no-cache-dir \
  faster-whisper \
  onnxruntime \
  numpy \
  requests \
  tqdm \
  pyaudio \
  nvidia-cublas-cu12 \
  nvidia-cudnn-cu12
"${VENV_DIR}/bin/pip" install --no-cache-dir --no-deps openwakeword==0.6.0

echo "==> [3/5] Baixando modelos locais do openWakeWord..."
"${VENV_DIR}/bin/python" -c "import openwakeword.utils; openwakeword.utils.download_models()"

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
