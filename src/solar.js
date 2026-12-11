'use strict';
/* Nascer/pôr do sol pelo algoritmo NOAA (precisão de poucos minutos).
   Retorna Date no fuso local do servidor, ou null em dia/noite polar. */
function horariosSolares(data, latitude, longitude){
  const lat = Number(latitude), lon = Number(longitude);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new Error('latitude inválida');
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) throw new Error('longitude inválida');
  const rad = Math.PI / 180;
  const inicioAno = Date.UTC(data.getUTCFullYear(), 0, 0);
  const diaAno = Math.floor((Date.UTC(data.getUTCFullYear(), data.getUTCMonth(), data.getUTCDate()) - inicioAno) / 86400000);
  const gama = (2 * Math.PI / 365) * (diaAno - 1 + 0.5);
  const eqTempo = 229.18 * (0.000075 + 0.001868 * Math.cos(gama) - 0.032077 * Math.sin(gama)
    - 0.014615 * Math.cos(2 * gama) - 0.040849 * Math.sin(2 * gama)); // minutos
  const decl = 0.006918 - 0.399912 * Math.cos(gama) + 0.070257 * Math.sin(gama)
    - 0.006758 * Math.cos(2 * gama) + 0.000907 * Math.sin(2 * gama)
    - 0.002697 * Math.cos(3 * gama) + 0.00148 * Math.sin(3 * gama); // rad
  const cosHa = (Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)))
    - Math.tan(lat * rad) * Math.tan(decl);
  if (cosHa > 1 || cosHa < -1) return { nascer: null, porDoSol: null };
  const ha = Math.acos(cosHa) / rad; // graus
  const nascerMinUtc = 720 - 4 * (lon + ha) - eqTempo;
  const porMinUtc = 720 - 4 * (lon - ha) - eqTempo;
  const paraData = min => new Date(Date.UTC(data.getUTCFullYear(), data.getUTCMonth(), data.getUTCDate()) + min * 60000);
  return { nascer: paraData(nascerMinUtc), porDoSol: paraData(porMinUtc) };
}
module.exports = { horariosSolares };
