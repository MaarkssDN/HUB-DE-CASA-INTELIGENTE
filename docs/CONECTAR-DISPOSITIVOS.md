# Guia Prático de Conexão: Spotify, Positivo, Lâmpadas Izy, Roku e eWeLink

Este guia cobre exatamente como conectar os 5 ecossistemas na ponte local (`ponte.js`) e no painel do Hub.

## 1. Positivo Casa Inteligente + Lâmpadas Izy Smart (Intelbras) — via Tuya Cloud

Tanto **Positivo Casa Inteligente** quanto **Izy Smart (Intelbras)** usam a plataforma **Tuya**.

1. Crie uma conta gratuita em `https://iot.tuya.com` e crie um **Cloud Project** selecionando o Data Center **Western America (`https://openapi.tuyaus.com`)** (padrão para o Brasil).
2. Ative a API **IoT Core** no projeto.
3. Em **Devices → Link Tuya App Account**, escaneie o QR Code pelo app **Smart Life** / **Tuya Smart** (ou vincule seus dispositivos Positivo e Izy nele).
4. Copie **Access ID (`clientId`)**, **Access Secret (`secret`)** e o **UID** exibido na aba *Link Tuya App Account*.
5. No painel do Hub → **Configurações → Tuya Cloud**:
   - Preencha **Access ID**, **Access Secret**, **Data Center (`tuyaus`)** e **UID**.
   - Clique em **Salvar Tuya na ponte** (o segredo fica salvo apenas em `ponte.config.json`, nunca no navegador).
   - Clique em **Importar Positivo / Izy** para trazer todos os aparelhos automaticamente (lâmpadas Izy já entram com `codigo: "switch_led"` + brilho e cor RGB/HSV; tomadas Positivo com `codigo: "switch_1"`).

## 2. Roku (TV / Express / Stick) — LAN local (ECP)

1. Na TV Roku, vá em **Configurações → Sistema → Configurações avançadas do sistema → Controle por apps móveis → Acesso à rede → Ativado**.
2. No painel do Hub → **Configurações → Roku e Spotify**:
   - Clique em **Buscar Roku na rede local** para descobrir o IP automaticamente (ou informe o IP fixo da TV, ex.: `192.168.1.120`).
   - Clique em **Importar apps da Roku** para preencher Netflix, YouTube, Prime Video, Globoplay e Spotify com os IDs reais instalados na sua TV.
   - Salve as alterações.

## 3. eWeLink (Sonoff) — Modo DIY local (porta 8081)

1. Coloque o dispositivo Sonoff/eWeLink compatível em **Modo DIY** na mesma rede Wi-Fi da ponte.
2. Pegue o **IP local** (no roteador TP-Link Archer C6 → Lista de Clientes DHCP) e o **Device ID** (10 caracteres hex).
3. No painel do Hub → **Configurações → Dispositivos da Casa**:
   - Escolha **Integração: eWeLink DIY**.
   - Informe o **IP local** e o **Device ID**.
   - Salve as alterações. A ponte controla via `/zeroconf/switch` e sincroniza o estado real via `/zeroconf/info`.

## 4. Spotify — OAuth PKCE (sem precisar de Client Secret)

1. Acesse `https://developer.spotify.com/dashboard` e crie um app.
2. Em **Redirect URIs**, adicione exatamente a URL exibida no campo **Redirect URI atual** em *Configurações → Roku e Spotify* (ex.: `http://127.0.0.1:8099/` ou a URL do seu Hub).
3. Copie o **Client ID** e cole em **Configurações → Spotify Client ID**.
4. Salve e clique em **Conectar Spotify** na aba **Mídia**.
