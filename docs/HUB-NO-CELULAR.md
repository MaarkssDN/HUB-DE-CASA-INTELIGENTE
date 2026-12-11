# O celular Android como hub (sem depender do PC)

Decisão do Marcelo (2026-12-11): o celular Android é o hub — a ponte roda
nele, ligada 24/7 na tomada, e ele acessa a plataforma pelo próprio celular
(e de fora, pelo Tailscale).

## Por que funciona
- A ponte é Node puro, zero dependências: roda no Termux sem compilar nada.
- O celular já está na rede de casa: alcança Roku, eWeLink, Shelly, Hue,
  Kasa e ESPHome na LAN, igual ao PC alcançaria.
- Consumo: poucos watts na tomada. O PC pode ficar desligado.

## Instalação (uma vez)
1. Instale o **Termux** pelo F-Droid (a versão da Play Store está
   desatualizada): https://f-droid.org/packages/com.termux/
2. Instale também o **Termux:Boot** (mesma fonte) para a ponte subir
   sozinha quando o celular reiniciar.
3. No Termux, rode o instalador do repositório:

   ```sh
   pkg install -y git
   git clone https://github.com/MaarkssDN/HUB-DE-CASA-INTELIGENTE.git hub
   cd hub
   sh scripts/instalar-termux.sh
   ```

4. O instalador: instala o Node, cria o `ponte.config.json` com token
   aleatório (mostrado uma única vez — guarde), registra a subida
   automática no Termux:Boot e já inicia a ponte.
5. Abra `http://127.0.0.1:8099` no navegador do celular, cole o token em
   ⚙️ Configurações e adicione à tela inicial (PWA).

## Para não cair
- **Bateria:** Ajustes → Apps → Termux → Bateria → **Sem restrições**
  (senão o Android mata a ponte em segundo plano).
- **Tomada:** deixe o celular sempre carregando; tela pode ficar apagada.
- **Wi-Fi:** mantenha o Wi-Fi sempre ligado (sem economia que desligue).
- **Tailscale:** instale o app, entre com o GitHub; de fora de casa,
  acesse `http://IP-TAILSCALE-DO-CELULAR:8099`.

## Limites honestos
- Se o celular sair de casa, o hub sai junto — para uso fora, o ideal é um
  Android antigo dedicado, sempre em casa na tomada.
- Atualização do Android/reinício: o Termux:Boot sobe a ponte de novo,
  desde que você abra o Termux uma vez após o boot (regra do Android).
