#!/usr/bin/env bash
set -euo pipefail

# Unchained Laya local sidecar provisioning & lifecycle manager (POSIX / Bash)
# Strictly loopback-only (127.0.0.1), isolated venv in ~/.unchained/laya-venv.

UNCHAINED_HOME="${HOME}/.unchained"
UNCHAINED_LAYA_VENV="${UNCHAINED_LAYA_VENV:-${UNCHAINED_HOME}/laya-venv}"
LAYA_VERSION="${LAYA_VERSION:-0.6.0}"
LAYA_MODEL="${LAYA_MODEL:-laya-multilingual}"
LAYA_REVISION="${LAYA_REVISION:-reviewed}"
LAYA_HOST="${LAYA_HOST:-127.0.0.1}"
LAYA_PORT="${LAYA_PORT:-8000}"
LAYA_IDLE_UNLOAD_SECONDS="${LAYA_IDLE_UNLOAD_SECONDS:-300}"
LAYA_START_TIMEOUT_SECONDS="${LAYA_START_TIMEOUT_SECONDS:-180}"
LAYA_DEVICE="${LAYA_DEVICE:-auto}"
LAYA_EXTRA_MODELS="${LAYA_EXTRA_MODELS:-}"
LAYA_TORCH_CUDA_INDEX_URL="${LAYA_TORCH_CUDA_INDEX_URL:-https://download.pytorch.org/whl/cu124}"
LAYA_ENV_FILE="${LAYA_ENV_FILE:-${UNCHAINED_HOME}/laya.env}"
LAYA_PID_FILE="${LAYA_PID_FILE:-${UNCHAINED_HOME}/laya.pid}"
LAYA_LOG_FILE="${LAYA_LOG_FILE:-${UNCHAINED_HOME}/laya.log}"

SKIP_MODEL_DOWNLOAD="false"
FORCE="false"
DAEMON="false"

fail() {
  echo "[laya-sidecar] ERROR: $*" >&2
  exit 2
}

validate_loopback_host() {
  case "${LAYA_HOST}" in
    127.0.0.1|localhost|::1) ;;
    *) fail "Refusing non-loopback LAYA_HOST '${LAYA_HOST}'. Only 127.0.0.1, localhost, or ::1 are allowed." ;;
  esac
}

validate_port() {
  if ! [[ "${LAYA_PORT}" =~ ^[0-9]+$ ]] || [ "${LAYA_PORT}" -lt 1 ] || [ "${LAYA_PORT}" -gt 65535 ]; then
    fail "Invalid LAYA_PORT '${LAYA_PORT}'. Expected integer 1..65535."
  fi
}

detect_python() {
  local candidate
  for candidate in python3 python; do
    if command -v "${candidate}" >/dev/null 2>&1; then
      if "${candidate}" -c 'import sys; raise SystemExit(0 if (3, 10) <= sys.version_info[:2] < (3, 14) else 1)' >/dev/null 2>&1; then
        echo "${candidate}"
        return 0
      fi
    fi
  done
  return 1
}

is_port_in_use() {
  local py_bin="$1"
  "${py_bin}" -c "
import socket, sys
s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
s.settimeout(0.5)
try:
    res = s.connect_ex(('127.0.0.1', int(sys.argv[1])))
    sys.exit(0 if res == 0 else 1)
finally:
    s.close()
" "${LAYA_PORT}" >/dev/null 2>&1
}

ensure_env_file() {
  mkdir -p "$(dirname "${LAYA_ENV_FILE}")"
  if [ -f "${LAYA_ENV_FILE}" ] && [ "${FORCE}" != "true" ]; then
    chmod 600 "${LAYA_ENV_FILE}"
    echo "[laya-sidecar] Preserving existing ${LAYA_ENV_FILE} (use --force to rotate LAYA_API_KEY)."
    return 0
  fi

  local api_key
  if command -v openssl >/dev/null 2>&1; then
    api_key="$(openssl rand -hex 32)"
  else
    api_key="$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  fi

  umask 077
  printf 'LAYA_API_KEY=%s\n' "${api_key}" > "${LAYA_ENV_FILE}"
  chmod 600 "${LAYA_ENV_FILE}"
  echo "[laya-sidecar] Protected ${LAYA_ENV_FILE} written (chmod 600)."
}

load_env_file() {
  if [ -f "${LAYA_ENV_FILE}" ]; then
    while IFS='=' read -r k v; do
      case "${k}" in
        LAYA_API_KEY)
          v="${v%\"}"
          v="${v#\"}"
          v="${v%\'}"
          v="${v#\'}"
          export LAYA_API_KEY="${v}"
          ;;
      esac
    done < "${LAYA_ENV_FILE}"
  fi
}

detect_nvidia_gpu() {
  if command -v nvidia-smi >/dev/null 2>&1; then
    nvidia-smi --query-gpu=name --format=csv,noheader 2>/dev/null | head -n 1 | tr -d '\r' || true
  fi
}

resolve_effective_device() {
  local py_bin="$1"
  if [ -n "${LAYA_DEVICE}" ] && [ "${LAYA_DEVICE}" != "auto" ]; then
    echo "${LAYA_DEVICE}"
    return 0
  fi
  if [ -x "${py_bin}" ]; then
    local detected
    detected="$("${py_bin}" -c "import torch; print('cuda' if torch.cuda.is_available() else 'cpu')" 2>/dev/null || echo "cpu")"
    if [ "${detected}" = "cuda" ] || [ "${detected}" = "cpu" ]; then
      echo "${detected}"
      return 0
    fi
  fi
  echo "cpu"
}

cmd_setup() {
  validate_loopback_host
  validate_port

  local py_bin
  py_bin="$(detect_python)" || fail "Python >=3.10,<3.14 is required."

  mkdir -p "${UNCHAINED_HOME}"
  local pkg_spec="laya[serve]==${LAYA_VERSION}"
  local gpu_name
  gpu_name="$(detect_nvidia_gpu)"
  local try_cuda="false"
  if [ -n "${gpu_name}" ] && [ "${LAYA_DEVICE}" != "cpu" ]; then
    try_cuda="true"
  fi

  if command -v uv >/dev/null 2>&1; then
    echo "[laya-sidecar] Provisioning ${UNCHAINED_LAYA_VENV} with uv (${pkg_spec})..."
    uv venv --python "${py_bin}" "${UNCHAINED_LAYA_VENV}"
    if [ "${try_cuda}" = "true" ]; then
      echo "[laya-sidecar] NVIDIA GPU detected (${gpu_name}); attempting CUDA PyTorch wheels..."
      uv pip install --python "${UNCHAINED_LAYA_VENV}/bin/python" --index-url "${LAYA_TORCH_CUDA_INDEX_URL}" torch || echo "[laya-sidecar] CUDA wheel install failed; falling back cleanly to CPU wheels."
    fi
    uv pip install --python "${UNCHAINED_LAYA_VENV}/bin/python" "${pkg_spec}"
  else
    echo "[laya-sidecar] Provisioning ${UNCHAINED_LAYA_VENV} with python -m venv (${pkg_spec})..."
    "${py_bin}" -m venv "${UNCHAINED_LAYA_VENV}"
    "${UNCHAINED_LAYA_VENV}/bin/python" -m pip install --upgrade pip
    if [ "${try_cuda}" = "true" ]; then
      echo "[laya-sidecar] NVIDIA GPU detected (${gpu_name}); attempting CUDA PyTorch wheels..."
      "${UNCHAINED_LAYA_VENV}/bin/python" -m pip install --index-url "${LAYA_TORCH_CUDA_INDEX_URL}" torch || echo "[laya-sidecar] CUDA wheel install failed; falling back cleanly to CPU wheels."
    fi
    "${UNCHAINED_LAYA_VENV}/bin/python" -m pip install "${pkg_spec}"
  fi

  ensure_env_file

  if [ "${SKIP_MODEL_DOWNLOAD}" != "true" ]; then
    echo "[laya-sidecar] Pre-downloading Apache-2.0 model '${LAYA_MODEL}' (revision: ${LAYA_REVISION})..."
    LAYA_MODEL="${LAYA_MODEL}" LAYA_REVISION="${LAYA_REVISION}" "${UNCHAINED_LAYA_VENV}/bin/python" -c '
import os
from laya import DEFAULT_MODELS, load
model = os.environ["LAYA_MODEL"]
revision = os.environ["LAYA_REVISION"]
alias = model[5:] if model.startswith("laya-") else model
repo, subfolder = DEFAULT_MODELS.get(alias, DEFAULT_MODELS["multilingual"])
try:
    load(repo, subfolder=subfolder, revision=revision)
except Exception as exc:
    print(f"[laya-sidecar] Model pre-download note: {exc}")
'
  else
    echo "[laya-sidecar] Skipping model pre-download (--skip-model-download)."
  fi

  echo "[laya-sidecar] Setup complete."
}

cmd_start() {
  validate_loopback_host
  validate_port

  local serve_bin="${UNCHAINED_LAYA_VENV}/bin/laya-serve"
  local py_bin="${UNCHAINED_LAYA_VENV}/bin/python"
  if [ ! -x "${serve_bin}" ]; then
    fail "laya-serve not found at ${serve_bin}. Run 'unchained laya setup' first."
  fi

  if is_port_in_use "${py_bin}"; then
    fail "Port ${LAYA_PORT} on 127.0.0.1 is already in use."
  fi

  load_env_file
  local resolved_device
  resolved_device="$(resolve_effective_device "${py_bin}")"
  export LAYA_HOST="127.0.0.1"
  export LAYA_PORT="${LAYA_PORT}"
  export LAYA_MODEL="${LAYA_MODEL}"
  export LAYA_REVISION="${LAYA_REVISION}"
  export LAYA_IDLE_UNLOAD_SECONDS="${LAYA_IDLE_UNLOAD_SECONDS}"
  export LAYA_DEVICE="${resolved_device}"
  if [ -n "${LAYA_EXTRA_MODELS}" ]; then
    export LAYA_EXTRA_MODELS="${LAYA_EXTRA_MODELS}"
  fi
  echo "[laya-sidecar] Effective device: ${resolved_device}"

  mkdir -p "$(dirname "${LAYA_PID_FILE}")" "$(dirname "${LAYA_LOG_FILE}")"

  if [ "${DAEMON}" = "true" ]; then
    nohup "${serve_bin}" --host 127.0.0.1 --port "${LAYA_PORT}" > "${LAYA_LOG_FILE}" 2>&1 &
    local pid=$!
    echo "${pid}" > "${LAYA_PID_FILE}"

    local waited=0
    local max_wait="${LAYA_START_TIMEOUT_SECONDS}"
    while [ "${waited}" -lt "${max_wait}" ]; do
      if ! kill -0 "${pid}" >/dev/null 2>&1; then
        rm -f "${LAYA_PID_FILE}"
        fail "Laya sidecar exited prematurely. Check ${LAYA_LOG_FILE}."
      fi
      if "${py_bin}" -c "
import urllib.request, sys
try:
    with urllib.request.urlopen('http://127.0.0.1:${LAYA_PORT}/health', timeout=1) as r:
        sys.exit(0 if r.status == 200 else 1)
except Exception:
    sys.exit(1)
" >/dev/null 2>&1; then
        echo "[laya-sidecar] Started daemon (PID ${pid}) on http://127.0.0.1:${LAYA_PORT}."
        return 0
      fi
      sleep 1
      waited=$((waited + 1))
    done

    kill "${pid}" >/dev/null 2>&1 || true
    rm -f "${LAYA_PID_FILE}"
    fail "Timed out waiting ${max_wait}s for /health on http://127.0.0.1:${LAYA_PORT}."
  else
    exec "${serve_bin}" --host 127.0.0.1 --port "${LAYA_PORT}"
  fi
}

cmd_stop() {
  if [ ! -f "${LAYA_PID_FILE}" ]; then
    echo "[laya-sidecar] No PID file found at ${LAYA_PID_FILE}."
    return 0
  fi

  local pid
  pid="$(tr -d '[:space:]' < "${LAYA_PID_FILE}")"
  if ! [[ "${pid}" =~ ^[0-9]+$ ]]; then
    rm -f "${LAYA_PID_FILE}"
    echo "[laya-sidecar] Removed invalid PID file."
    return 0
  fi

  if kill -0 "${pid}" >/dev/null 2>&1; then
    local cmdline
    cmdline="$(ps -p "${pid}" -o args= 2>/dev/null || true)"
    if [[ "${cmdline}" != *laya* ]]; then
      fail "PID ${pid} does not appear to be a Laya process ('${cmdline}'). Refusing to kill."
    fi
    kill "${pid}" >/dev/null 2>&1 || true
    echo "[laya-sidecar] Stopped Laya sidecar (PID ${pid})."
  else
    echo "[laya-sidecar] PID ${pid} is not running (stale PID file)."
  fi

  rm -f "${LAYA_PID_FILE}"
}

cmd_status() {
  local installed="false"
  [ -x "${UNCHAINED_LAYA_VENV}/bin/laya-serve" ] && installed="true"

  local pid_state="missing"
  local pid=""
  if [ -f "${LAYA_PID_FILE}" ]; then
    pid="$(tr -d '[:space:]' < "${LAYA_PID_FILE}")"
    if [[ "${pid}" =~ ^[0-9]+$ ]] && kill -0 "${pid}" >/dev/null 2>&1; then
      pid_state="running"
    else
      pid_state="stale"
    fi
  fi

  echo "installed=${installed} pid=${pid:-none} pidState=${pid_state} endpoint=http://127.0.0.1:${LAYA_PORT}"
}

ACTION="${1:-}"
[ -z "${ACTION}" ] && fail "Usage: laya-sidecar.sh <setup|start|stop|status> [options]"
shift

while [ "$#" -gt 0 ]; do
  case "$1" in
    --venv)
      [ "$#" -lt 2 ] && fail "--venv requires a value"
      UNCHAINED_LAYA_VENV="$2"
      shift 2
      ;;
    --model)
      [ "$#" -lt 2 ] && fail "--model requires a value"
      LAYA_MODEL="$2"
      shift 2
      ;;
    --laya-version)
      [ "$#" -lt 2 ] && fail "--laya-version requires a value"
      LAYA_VERSION="$2"
      shift 2
      ;;
    --port)
      [ "$#" -lt 2 ] && fail "--port requires a value"
      LAYA_PORT="$2"
      shift 2
      ;;
    --skip-model-download)
      SKIP_MODEL_DOWNLOAD="true"
      shift
      ;;
    --force)
      FORCE="true"
      shift
      ;;
    --daemon)
      DAEMON="true"
      shift
      ;;
    *)
      fail "Unknown option: $1"
      ;;
  esac
done

case "${ACTION}" in
  setup) cmd_setup ;;
  start) cmd_start ;;
  stop) cmd_stop ;;
  status) cmd_status ;;
  *) fail "Unknown action '${ACTION}'. Expected setup|start|stop|status." ;;
esac
