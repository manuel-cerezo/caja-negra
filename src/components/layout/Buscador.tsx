import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import type { PaletteHandle } from "@manuel-cerezo/savia/palette";
import { DATOS_PATH } from "@/lib/caja";
import { importWithReload } from "@/lib/lazyWithReload";

const importa = () => import("./Paleta");
/** Si no se puede descargar, se va a la lista de todos los datos, que también busca. */
const Paleta = lazy(() => importWithReload(importa).catch(() => ({ default: (_: { alConectar: unknown }) => <Navigate to={DATOS_PATH} /> })));

/** «Ctrl», o «Cmd» en un Mac: Geist no tiene la tecla ⌘. */
const tecla = () => (typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "Cmd" : "Ctrl");

/**
 * El botón de buscar y el atajo Ctrl K o Cmd K (OD-110). La paleta se descarga la primera vez que se abre;
 * desde entonces el atajo lo lleva ella (palette, de Savia).
 */
export function Buscador() {
  const [pedida, setPedida] = useState(false);
  const paleta = useRef<PaletteHandle | null>(null);
  // Tras el primer pintado, para que sea igual que el del HTML ya hecho.
  const [mod, setMod] = useState("Ctrl");
  useEffect(() => setMod(tecla()), []);

  useEffect(() => {
    if (pedida) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      setPedida(true);
    };
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [pedida]);

  return (
    <>
      <button
        type="button"
        className="sv-btn sv-btn--secondary buscador"
        aria-label="Buscar páginas y datos"
        aria-keyshortcuts="Control+K Meta+K"
        aria-haspopup="dialog"
        title={`Buscar (${mod} K)`}
        onPointerEnter={() => void importa().catch(() => {})}
        onClick={() => (paleta.current ? paleta.current.open() : setPedida(true))}
      >
        <svg className="sv-btn__icon" width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5" />
          <path d="m10.5 10.5 3 3" />
        </svg>
        <span className="buscador__texto" aria-hidden="true">
          Buscar <kbd className="sv-kbd">{mod}</kbd> <kbd className="sv-kbd">K</kbd>
        </span>
      </button>
      {pedida && (
        <Suspense fallback={null}>
          <Paleta alConectar={(p: PaletteHandle | null) => (paleta.current = p)} />
        </Suspense>
      )}
    </>
  );
}
