#!/data/data/com.termux/files/usr/bin/sh
# Instala o Hub de Casa Inteligente no Termux (celular Android como hub).
# Uso: dentro da pasta do repositório clonado:  sh scripts/instalar-termux.sh
set -eu

PASTA="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PASTA"

echo "== Hub de Casa Inteligente no celular =="
echo "Pasta: $PASTA"

if ! command -v node >/dev/null 2>&1; then
  echo "Instalando Node.js (pode demorar)..."
  pkg install -y nodejs
fi
echo "Node: $(node --version)"

# Config com token aleatório, só na primeira vez. Nunca sobrescreve a sua.
if [ ! -f ponte.config.json ]; then
  TOKEN="$(node -e "console.log(require('crypto').randomBytes(24).toString('hex'))")"
  node -e "
    const fs = require('fs');
    fs.writeFileSync('ponte.config.json', JSON.stringify({
      token: process.argv[1], dispositivos: [], cenas: []
    }, null, 2), { mode: 0o600 });
  " "$TOKEN"
  echo ""
  echo "============================================================"
  echo "TOKEN DA PONTE (guarde, mostrado uma única vez):"
  echo "$TOKEN"
  echo "============================================================"
  echo ""
else
  echo "ponte.config.json já existe — mantido como está."
fi

# Subida automática com o Termux:Boot
mkdir -p "$HOME/.termux/boot"
cat > "$HOME/.termux/boot/hub-casa-inteligente" <<EOF
#!/data/data/com.termux/files/usr/bin/sh
termux-wake-lock
cd "$PASTA"
exec node ponte.js >> hub.log 2>&1
EOF
chmod +x "$HOME/.termux/boot/hub-casa-inteligente"
echo "Subida automática registrada (Termux:Boot)."

# Mantém a CPU acordada com a tela apagada, se o Termux:API estiver presente
termux-wake-lock 2>/dev/null || true

echo ""
echo "Iniciando a ponte agora em http://127.0.0.1:8099"
echo "Deixe esta sessão aberta. Para parar: Ctrl+C."
exec node ponte.js
