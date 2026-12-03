#!/usr/bin/env bash
# Etapa 3 (v3.0): Guarda Termico, Histerese & Protecao D3cold / VRAM / DDR5
# Hardware alvo: Acer Nitro V15 — i5-13420H + RTX 4060 (8GB VRAM) + 16GB RAM DDR5
#
# Otimizacoes v3.0:
# 1. Zero-Wake PCIe Check: le `/sys/bus/pci/devices/*/power/runtime_status` da GPU NVIDIA antes de
#    chamar `nvidia-smi`. Se a RTX 4060 estiver em `suspended` (D3cold), NAO invoca `nvidia-smi`,
#    evitando acordar a GPU dedicada a cada ciclo e economizando 8W-15W na bateria!
# 2. Leitura direta via sysfs (`/sys/firmware/acpi/platform_profile` e `/proc/meminfo`) sem forks
#    desnecessarios de `awk`/`grep`.
# 3. Auto-Resume com Histerese: quando o Jarvis e pausado por jogo/temperatura/RAM, religa o servico
#    automaticamente apenas apos 3 leituras consecutivas com folga termica, de VRAM e de DDR5.

set -euo pipefail

SERVICE_NAME="assistente-jarvis.service"
MAX_TEMP_C="${JARVIS_MAX_TEMP_C:-78}"
RESUME_TEMP_C=$(( MAX_TEMP_C - 10 ))
MAX_EXTERNAL_VRAM_MB="${JARVIS_MAX_VRAM_MB:-5800}"
RESUME_VRAM_MB=$(( MAX_EXTERNAL_VRAM_MB - 1600 ))
MIN_AVAILABLE_RAM_MB="${JARVIS_MIN_RAM_MB:-1800}"
RESUME_RAM_MB=$(( MIN_AVAILABLE_RAM_MB + 900 ))
CHECK_INTERVAL_SEC="${JARVIS_CHECK_INTERVAL:-6}"
ENABLE_AUTO_RESUME="${JARVIS_AUTO_RESUME:-1}"

STATE_DIR="${XDG_RUNTIME_DIR:-/tmp}"
PAUSED_FLAG="${STATE_DIR}/jarvis-paused-by-thermal-guard"
COOL_STREAK=0

find_nvidia_pci_runtime_path() {
  local dev vendor
  for dev in /sys/bus/pci/devices/*; do
    [[ -f "${dev}/vendor" ]] || continue
    read -r vendor < "${dev}/vendor" || true
    if [[ "$vendor" == "0x10de" && -f "${dev}/power/runtime_status" ]]; then
      echo "${dev}/power/runtime_status"
      return
    fi
  done
  echo ""
}

NVIDIA_RUNTIME_PATH="$(find_nvidia_pci_runtime_path)"

get_power_profile() {
  if [[ -r /sys/firmware/acpi/platform_profile ]]; then
    local sys_prof
    read -r sys_prof < /sys/firmware/acpi/platform_profile || sys_prof="balanced"
    echo "$sys_prof"
    return
  fi
  if command -v powerprofilesctl >/dev/null 2>&1; then
    powerprofilesctl get 2>/dev/null || echo "balanced"
    return
  fi
  echo "balanced"
}

get_available_ram_mb() {
  local key val _unit
  while read -r key val _unit; do
    if [[ "$key" == "MemAvailable:" ]]; then
      echo $(( val / 1024 ))
      return
    fi
  done < /proc/meminfo
  echo "8192"
}

get_gpu_metrics_without_waking() {
  # Se a RTX 4060 estiver em D3cold (suspended), nao chame nvidia-smi!
  if [[ -n "$NVIDIA_RUNTIME_PATH" && -r "$NVIDIA_RUNTIME_PATH" ]]; then
    local rt_status
    read -r rt_status < "$NVIDIA_RUNTIME_PATH" || rt_status="active"
    if [[ "$rt_status" == "suspended" ]]; then
      echo "38 0 suspended"
      return
    fi
  fi

  if command -v nvidia-smi >/dev/null 2>&1; then
    local raw temp vram
    raw="$(nvidia-smi --query-gpu=temperature.gpu,memory.used --format=csv,noheader,nounits 2>/dev/null | head -n 1 || echo "45, 0")"
    IFS=',' read -r temp vram <<< "$raw"
    temp="${temp//[^0-9]/}"
    vram="${vram//[^0-9]/}"
    echo "${temp:-45} ${vram:-0} active"
  else
    echo "45 0 unknown"
  fi
}

echo "[Jarvis-Thermal v3.0] Monitorando i5-13420H + RTX 4060 (8GB) + 16GB DDR5 a cada ${CHECK_INTERVAL_SEC}s (D3cold-safe)..."

while true; do
  PROFILE="$(get_power_profile)"
  RAM_AVAIL_MB="$(get_available_ram_mb)"
  read -r GPU_TEMP VRAM_USED GPU_STATE <<< "$(get_gpu_metrics_without_waking)"

  IS_ACTIVE="no"
  if systemctl --user is-active --quiet "$SERVICE_NAME" 2>/dev/null; then
    IS_ACTIVE="yes"
  fi

  SHOULD_STOP="no"
  REASON=""

  if [[ "$PROFILE" == *"performance"* ]]; then
    SHOULD_STOP="yes"
    REASON="Perfil termico em modo performance (${PROFILE})"
  elif (( GPU_TEMP >= MAX_TEMP_C )); then
    SHOULD_STOP="yes"
    REASON="Temperatura RTX 4060 (${GPU_TEMP}C) >= limite (${MAX_TEMP_C}C)"
  elif (( VRAM_USED >= MAX_EXTERNAL_VRAM_MB )); then
    SHOULD_STOP="yes"
    REASON="Pressao de VRAM (${VRAM_USED}MB / 8192MB)"
  elif (( RAM_AVAIL_MB <= MIN_AVAILABLE_RAM_MB )); then
    SHOULD_STOP="yes"
    REASON="Pressao de RAM DDR5 (${RAM_AVAIL_MB}MB livres de 16GB)"
  fi

  if [[ "$SHOULD_STOP" == "yes" ]]; then
    COOL_STREAK=0
    if [[ "$IS_ACTIVE" == "yes" ]]; then
      echo "[Jarvis-Thermal] ${REASON}. Enviando SIGTERM para ${SERVICE_NAME}..."
      : > "$PAUSED_FLAG"
      systemctl --user stop "$SERVICE_NAME" || true
    fi
  elif [[ "$ENABLE_AUTO_RESUME" == "1" && "$IS_ACTIVE" == "no" && -f "$PAUSED_FLAG" ]]; then
    if [[ "$PROFILE" != *"performance"* ]] && (( GPU_TEMP <= RESUME_TEMP_C )) && (( VRAM_USED <= RESUME_VRAM_MB )) && (( RAM_AVAIL_MB >= RESUME_RAM_MB )); then
      COOL_STREAK=$(( COOL_STREAK + 1 ))
      if (( COOL_STREAK >= 3 )); then
        echo "[Jarvis-Thermal] Histerese satisfeita (GPU=${GPU_TEMP}C/${GPU_STATE}, VRAM=${VRAM_USED}MB, RAM livre=${RAM_AVAIL_MB}MB). Reativando ${SERVICE_NAME}..."
        rm -f "$PAUSED_FLAG"
        COOL_STREAK=0
        systemctl --user start "$SERVICE_NAME" || true
      fi
    else
      COOL_STREAK=0
    fi
  fi

  sleep "$CHECK_INTERVAL_SEC"
done
