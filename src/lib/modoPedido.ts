// Modo de pedido híbrido (motor 1.1.0). Una misma app sirve para:
//   · domicilio y recogida (enlace normal),
//   · pedido desde la mesa: QR con ?mesa=<n> (se recuerda mientras dure la visita, en sessionStorage),
//   · kiosko de autoservicio: tablet del local abierta una vez con ?kiosko=1 (se recuerda en el aparato; ?kiosko=0 lo quita).
// Cada modo solo se activa si la marca tiene su módulo (pedidoEnMesa / kiosko) y el local lo tiene encendido (servidor).
import { BRAND_CONFIG } from '../config/brandConfig';

export type ModoLocal = { tipo: 'mesa'; mesa: string } | { tipo: 'kiosko' } | null;

const CLAVE_MESA = 'dk_mesa';
const CLAVE_KIOSKO = 'dk_kiosko';
const MESA_VALIDA = /^[A-Za-z0-9ÁÉÍÓÚáéíóúÑñ -]{1,12}$/;

function leerUrl() {
  if (typeof window === 'undefined') return;
  const u = new URL(window.location.href);
  let cambia = false;
  const mesa = u.searchParams.get('mesa');
  if (mesa !== null) {
    const m = mesa.trim();
    if (MESA_VALIDA.test(m) && BRAND_CONFIG.modulosActivos.pedidoEnMesa) sessionStorage.setItem(CLAVE_MESA, m);
    u.searchParams.delete('mesa');
    cambia = true;
  }
  const kiosko = u.searchParams.get('kiosko');
  if (kiosko !== null) {
    if (kiosko === '1' && BRAND_CONFIG.modulosActivos.kiosko) localStorage.setItem(CLAVE_KIOSKO, '1');
    else localStorage.removeItem(CLAVE_KIOSKO);
    u.searchParams.delete('kiosko');
    cambia = true;
  }
  if (cambia) window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
}
leerUrl();

export function modoLocal(): ModoLocal {
  if (typeof window === 'undefined') return null;
  try {
    if (BRAND_CONFIG.modulosActivos.kiosko && localStorage.getItem(CLAVE_KIOSKO) === '1') return { tipo: 'kiosko' };
    const mesa = sessionStorage.getItem(CLAVE_MESA);
    if (BRAND_CONFIG.modulosActivos.pedidoEnMesa && mesa && MESA_VALIDA.test(mesa)) return { tipo: 'mesa', mesa };
  } catch {
    /* almacenamiento bloqueado: modo normal */
  }
  return null;
}

export function salirDeMesa() {
  try { sessionStorage.removeItem(CLAVE_MESA); } catch { /* nada */ }
}

/** Texto que llega a cocina y al ticket como «dirección» del pedido en el local. */
export function textoLocal(modo: ModoLocal, paraLlevar = false): string {
  if (!modo) return 'Local';
  if (modo.tipo === 'mesa') return `Mesa ${modo.mesa}`;
  return paraLlevar ? 'Kiosko · para llevar' : 'Kiosko · para tomar aquí';
}
