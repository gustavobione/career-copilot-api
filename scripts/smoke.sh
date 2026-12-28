#!/usr/bin/env bash
# Teste de fumaça do servidor compilado: /health, seed, PDF e encerramento por SIGTERM.
# Rode `npm run build` antes e aponte DATABASE_URL para um banco descartável, sem perfil.
set -euo pipefail
cd "$(dirname "$0")/.."

: "${DATABASE_URL:?defina DATABASE_URL com um banco descartável}"
export PORT="${PORT:-3001}"
url="http://127.0.0.1:$PORT"

fail() {
  echo "smoke: $*" >&2
  exit 1
}

healthy() {
  curl -fsS --max-time 2 "$url/health" >/dev/null 2>&1
}

# Sem isto, o teste poderia passar falando com outro servidor.
if healthy; then fail "já existe um servidor na porta $PORT"; fi

npx prisma migrate deploy

tmp=$(mktemp -d)
node dist/main >"$tmp/server.log" 2>&1 &
pid=$!

finish() {
  status=$?
  kill -KILL "$pid" 2>/dev/null || true
  if [ "$status" -ne 0 ]; then
    echo '--- log do servidor ---'
    cat "$tmp/server.log"
  fi
  rm -rf "$tmp"
}
trap finish EXIT

for _ in $(seq 60); do
  if healthy; then break; fi
  kill -0 "$pid" 2>/dev/null || fail 'o servidor saiu antes de responder'
  sleep 0.5
done
healthy || fail '/health não respondeu'
echo 'smoke: /health respondeu'

npm run seed

curl -fsS --max-time 60 -o "$tmp/cv.pdf" "$url/resumes/variants/qa-pt/pdf" ||
  fail 'o PDF não foi gerado'
[ "$(head -c 4 "$tmp/cv.pdf")" = '%PDF' ] || fail 'a resposta não é um PDF'
echo 'smoke: PDF gerado'

kill -TERM "$pid"
for _ in $(seq 50); do
  kill -0 "$pid" 2>/dev/null || break
  sleep 0.1
done
if kill -0 "$pid" 2>/dev/null; then
  fail 'o servidor continuou vivo 5 s depois do SIGTERM'
fi
echo 'smoke: servidor encerrado pelo SIGTERM'
