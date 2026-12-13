#!/data/data/com.termux/files/usr/bin/bash
# =============================================================================
#  INSTALAR O HUB NUM CELULAR ANDROID  (via Termux)
#
#  Antes de rodar:
#    1. Instale o Termux pelo F-Droid — a versão da Play Store está abandonada
#       e não recebe mais pacotes.
#    2. Instale também o Termux:Boot (F-Droid) se quiser que o hub suba sozinho
#       quando o celular ligar.
#    3. Mantenha os arquivos do projeto e as pastas src/ e ui/ juntos.
#       deste script e rode:  bash instalar-android.sh
# =============================================================================
set -e

ORIGEM="$(cd "$(dirname "$0")" && pwd)"
DESTINO="$HOME/hub"

echo
echo "  Instalando o hub em $DESTINO"
echo

# --- 1. Node -----------------------------------------------------------------
if ! command -v node > /dev/null; then
  echo "  Instalando o Node…"
  pkg update -y
  pkg install -y nodejs-lts
fi
echo "  Node $(node -v)"

# --- 2. Arquivos -------------------------------------------------------------
mkdir -p "$DESTINO"
for arquivo in ponte.js google-home.js hub_inteligente.html index.html; do
  if [ -f "$ORIGEM/$arquivo" ]; then
    cp "$ORIGEM/$arquivo" "$DESTINO/"
    echo "  copiado: $arquivo"
  else
    echo "  ERRO: falta $arquivo em $ORIGEM — copie e rode de novo" >&2
    exit 1
  fi
done
for pasta in src ui; do
  if [ ! -d "$ORIGEM/$pasta" ]; then
    echo "  ERRO: falta a pasta $pasta/ em $ORIGEM" >&2
    exit 1
  fi
  cp -r "$ORIGEM/$pasta" "$DESTINO/"
  echo "  copiado: $pasta/"
done

# --- 3. Primeira execução para gerar a configuração --------------------------
cd "$DESTINO"
if [ ! -f ponte.config.json ]; then
  echo
  echo "  Gerando ponte.config.json…"
  timeout 6 node ponte.js > /dev/null 2>&1 || true
  if [ ! -f ponte.config.json ]; then
    echo "  ERRO: a ponte não gerou ponte.config.json. Rode 'node ponte.js' e veja o erro." >&2
    exit 1
  fi
  chmod 600 ponte.config.json
fi

# --- 4. Atalho para subir a ponte --------------------------------------------
cat > "$DESTINO/subir.sh" <<'FIM'
#!/data/data/com.termux/files/usr/bin/bash
# Impede o Android de matar o processo quando a tela apaga
termux-wake-lock 2>/dev/null || true
cd "$HOME/hub"
exec node ponte.js
FIM
chmod +x "$DESTINO/subir.sh"

# --- 5. Autostart no boot (se o Termux:Boot estiver instalado) ---------------
mkdir -p "$HOME/.termux/boot"
cat > "$HOME/.termux/boot/hub.sh" <<'FIM'
#!/data/data/com.termux/files/usr/bin/bash
termux-wake-lock 2>/dev/null || true
cd "$HOME/hub"
node ponte.js >> "$HOME/hub/ponte.log" 2>&1
FIM
chmod +x "$HOME/.termux/boot/hub.sh"

TOKEN=$(node -e "try{console.log(JSON.parse(require('fs').readFileSync('$DESTINO/ponte.config.json')).token)}catch(e){console.log('(rode subir.sh para gerar)')}")

cat <<FIM

  ─────────────────────────────────────────────────────────────
  Pronto.

  Subir agora:        bash ~/hub/subir.sh
  Abrir no celular:   http://127.0.0.1:8099
  Token da ponte:     $TOKEN

  Use 127.0.0.1, não "localhost": o Spotify só aceita esse
  formato como endereço de retorno do login.

  Ajustes no Android que fazem diferença:
    • Configurações → Apps → Termux → Bateria → Sem restrições
    • Opções do desenvolvedor → Tela ativa ao carregar
    • No Chrome, menu → Adicionar à tela inicial (instala o hub
      como aplicativo, em tela cheia)

  Depois edite ~/hub/ponte.config.json com seus aparelhos.
  ─────────────────────────────────────────────────────────────

FIM
