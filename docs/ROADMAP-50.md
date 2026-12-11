# Mais 50 funcionalidades — roadmap dos próximos PRs

Ordem do Marcelo (2026-12-11). Cada item entra real ou não entra: sem
simulação, sem dado inventado, limite declarado quando depender de
hardware/conta dele.

## PR5 — Voz e conversa (1–10)
1. Palavra de ativação personalizável (nome que ele escolher)
2. Conversa contínua: depois de responder, continua ouvindo por 10 s
3. Voz do hub escolhível (vozes do aparelho) e velocidade da fala
4. "Repete" / "mais devagar" para a última resposta
5. Ditado de nota longa por voz com revisão antes de salvar
6. Tradutor falado PT↔EN/ES (API gratuita, com limite declarado)
7. Calculadora e conversor de unidades por voz
8. Soletrar e ler texto colado em voz alta
9. Alarme com nome e dias da semana, falado ao tocar
10. Cronômetro e timer de cozinha por voz com aviso falado

## PR6 — Mídia (11–20)
11. Fila de rádios favoritas com próximo/anterior
12. Gravar trecho da rádio (MediaRecorder, arquivo local)
13. Letra da música atual do Spotify (fonte pública, se houver)
14. Playlists do Spotify por voz ("tocar playlist treino")
15. Deezer e Tidal por busca/abertura, igual ao Amazon Music
16. TV aberta online: canais públicos com stream aberto
17. Filmes/séries: busca onde assistir (catálogo público)
18. Audiolivros de domínio público (LibriVox) com player
19. Sons para dormir (chuva, mar) gerados no aparelho, sem stream
20. Equalizador simples do player de rádio/podcast (WebAudio)

## PR7 — Casa e energia (21–30)
21. Conta de luz estimada do mês com tarifa declarada e alerta de meta
22. Ranking de consumo por aparelho e horário de pico
23. Desligar tudo ao sair (com confirmação e exceções declaradas)
24. Simulação de presença aprimorada (horários aprendidos do uso real)
25. Sensor de porta/janela via HA com aviso falado
26. Câmera: snapshot no painel via HA/URL declarada
27. Campainha inteligente: aviso no painel quando tocar (via HA/webhook)
28. Qualidade do ar e CO2 no briefing quando houver sensor
29. Irrigação programada com pausa se chover (previsão real)
30. Manutenção: lembrete de filtro do ar-condicionado por horas de uso

## PR8 — Vida e organização (31–40)
31. Agenda do dia falada (Google Calendar, com a conta dele)
32. Aniversários com aviso antecipado falado
33. Remédios: horários, dose e confirmação "já tomei" por voz
34. Lista de compras com categorias e total estimado declarado
35. Receitas por voz passo a passo com timer embutido
36. Treino guiado por voz (séries, descanso cronometrado)
37. Diário falado transcrito e salvo na ponte
38. Cofre de documentos locais (arquivos no celular-hub)
39. QR code do hub para visita conectar no painel visitante
40. Modo visita: painel limitado com PIN temporário

## PR9 — Plataforma e segurança (41–50)
41. Atualização do hub em 1 toque (git pull + reinício, com backup antes)
42. Saúde do celular-hub: bateria, temperatura, espaço (Termux:API)
43. Alerta se o hub ficar offline (webhook de heartbeat)
44. Usuários da casa com nome e papel por pessoa
45. Registro de quem comandou o quê, por pessoa
46. HTTPS local com certificado próprio para a LAN
47. Exportar/importar tudo num arquivo só (config, notas, lembretes)
48. Modo offline do painel (PWA com cache real, sem segredo)
49. Acessibilidade: fonte grande, alto contraste, leitor de tela
50. Testes de fumaça automáticos pós-atualização com relatório falado
