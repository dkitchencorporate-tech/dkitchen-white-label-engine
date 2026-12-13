// Aviso fijo cuando el cliente pide desde la mesa (QR) o desde el kiosko del local.
import { useState } from 'react';
import { modoLocal, salirDeMesa } from '../lib/modoPedido';

export default function ChipMesa() {
  const [modo, setModo] = useState(modoLocal);
  if (!modo) return null;
  return (
    <div className="dk-chip-mesa fixed top-[76px] left-1/2 -translate-x-1/2 z-[45] flex items-center gap-2 rounded-full bg-brand-ink text-white pl-4 pr-1.5 py-1.5 text-sm font-bold shadow-lg max-w-[calc(100%-2rem)]">
      <span aria-hidden="true">{modo.tipo === 'mesa' ? '🍽️' : '🖥️'}</span>
      <span className="truncate">{modo.tipo === 'mesa' ? `Pides para la mesa ${modo.mesa}` : 'Kiosko: pide y paga en barra'}</span>
      {modo.tipo === 'mesa' && (
        <button
          type="button"
          onClick={() => { salirDeMesa(); setModo(null); }}
          className="ml-1 rounded-full bg-white/15 hover:bg-white/25 px-2.5 py-1 text-xs font-semibold"
        >
          No estoy en el local
        </button>
      )}
    </div>
  );
}
