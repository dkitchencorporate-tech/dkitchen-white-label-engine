// Códigos QR del local (motor 1.1.0): una sola app para domicilio, recogida, mesa y kiosko.
// · Carta: domicilio y recogida (el enlace de siempre).
// · Mesa N: el cliente pide desde su mesa y el pedido llega a cocina como «Mesa N».
// · Kiosko: se abre una vez en la tablet del local y queda en modo autoservicio.
// Las imágenes salen de un generador público de QR: solo reciben la dirección pública de la app.
import { useState } from 'react';
import { BRAND_CONFIG } from '../../config/brandConfig';

const qr = (texto: string) => `https://api.qrserver.com/v1/create-qr-code/?size=480x480&margin=12&data=${encodeURIComponent(texto)}`;

interface Codigo { titulo: string; detalle: string; url: string }

export default function AdminQR() {
  const [mesas, setMesas] = useState(10);
  const base = typeof window !== 'undefined' ? window.location.origin + '/' : '/';
  const m = BRAND_CONFIG.modulosActivos;
  const codigos: Codigo[] = [
    { titulo: 'Carta y pedidos', detalle: [m.domicilio && 'domicilio', m.recogida && 'recogida'].filter(Boolean).join(' y ') || 'carta', url: base },
    ...(m.kiosko ? [{ titulo: 'Kiosko', detalle: 'Ábrelo una vez en la tablet del local', url: `${base}?kiosko=1` }] : []),
    ...(m.pedidoEnMesa
      ? Array.from({ length: mesas }, (_, i) => ({ titulo: `Mesa ${i + 1}`, detalle: 'Pide desde tu mesa', url: `${base}?mesa=${i + 1}` }))
      : [])
  ];

  return (
    <div className="dk-qr p-4 sm:p-8 max-w-6xl mx-auto">
      <style>{`@media print { body * { visibility: hidden; } .dk-qr, .dk-qr * { visibility: visible; } .dk-qr { position: absolute; inset: 0; } .dk-qr-no { display: none !important; } .dk-qr-hoja { break-inside: avoid; } }`}</style>
      <div className="dk-qr-no flex flex-wrap items-end gap-4 mb-6">
        <div className="flex-1 min-w-[16rem]">
          <h2 className="text-2xl font-black text-zinc-900">Códigos QR del local</h2>
          <p className="text-sm text-zinc-600 mt-1">
            Una sola app para todo: reparto, recogida, pedido desde la mesa y kiosko. Imprime y pega cada código en su sitio.
          </p>
        </div>
        {m.pedidoEnMesa && (
          <label className="text-sm font-bold text-zinc-700">
            Mesas
            <input
              type="number"
              min={1}
              max={80}
              value={mesas}
              onChange={(e) => setMesas(Math.min(80, Math.max(1, Number(e.target.value) || 1)))}
              className="ml-2 w-20 rounded-lg border border-zinc-300 px-2 py-1.5"
            />
          </label>
        )}
        <button type="button" onClick={() => window.print()} className="rounded-xl bg-zinc-900 text-white font-bold px-5 py-2.5">
          Imprimir
        </button>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        {codigos.map((c) => (
          <figure key={c.url} className="dk-qr-hoja rounded-2xl border-2 border-zinc-900 bg-white p-4 text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-zinc-500">{BRAND_CONFIG.shortName}</p>
            <img src={qr(c.url)} alt={`QR ${c.titulo}`} loading="lazy" className="w-full aspect-square my-2" />
            <figcaption>
              <strong className="block text-lg font-black text-zinc-900">{c.titulo}</strong>
              <span className="block text-xs text-zinc-600">{c.detalle}</span>
              <a href={c.url} target="_blank" rel="noopener noreferrer" className="dk-qr-no block mt-2 text-[11px] text-blue-700 underline break-all">
                {c.url.replace(/^https?:\/\//, '')}
              </a>
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
