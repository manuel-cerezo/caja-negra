import { useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { palette, type PaletteHandle } from "@manuel-cerezo/savia/palette";
import { grupos } from "@/lib/buscador";
import { useLista } from "@/lib/queries";

/** La lista de páginas, gráficos y datos, para ir a cualquiera con el teclado (OD-110). Al montarse, se abre. */
export default function Paleta({ alConectar }: { alConectar: (paleta: PaletteHandle | null) => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { data: lista } = useLista();
  const secciones = useMemo(() => grupos(lista), [lista]);

  const ir = useRef(navigate);
  ir.current = navigate;
  const avisa = useRef(alConectar);
  useEffect(() => {
    const paleta = palette(dialogo.current!, { onSelect: (opcion) => ir.current(opcion.dataset.href!) });
    const avisaDe = avisa.current;
    avisaDe(paleta);
    paleta.open();
    return () => {
      avisaDe(null);
      paleta.destroy();
    };
  }, []);

  // Si los datos llegan con la paleta ya abierta, se vuelve a filtrar con ellos.
  useEffect(() => void campo.current?.dispatchEvent(new Event("input")), [secciones]);

  return (
    <dialog ref={dialogo} className="sv-palette" aria-label="Buscar páginas y datos">
      <div className="sv-palette__search">
        <svg className="sv-palette__icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5" />
          <path d="m10.5 10.5 3 3" />
        </svg>
        <input
          ref={campo}
          className="sv-palette__input"
          type="text"
          role="combobox"
          aria-label="Buscar páginas y datos"
          aria-expanded="true"
          aria-controls="paleta-lista"
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          placeholder="Paro, embalses, gasolina…"
        />
      </div>
      <div className="sv-palette__list sv-scrollbar" id="paleta-lista" role="listbox" aria-label="Páginas y datos">
        {secciones.map(({ titulo, opciones }, i) => (
          <div key={titulo} className="sv-palette__group" role="group" aria-labelledby={`paleta-${i}`}>
            <p className="sv-palette__heading" id={`paleta-${i}`}>
              {titulo}
            </p>
            {opciones.map((o) => (
              <div
                key={o.id}
                id={`paleta-${o.id}`}
                className="sv-palette__option"
                role="option"
                aria-selected="false"
                data-href={o.ruta}
                data-keywords={o.claves}
              >
                <span className="sv-palette__text" data-sv-text={o.texto}>
                  {o.texto}
                </span>
                {o.cifra && <span className="sv-palette__hint">{o.cifra}</span>}
              </div>
            ))}
          </div>
        ))}
      </div>
      <p className="sv-palette__empty" hidden>
        No hay nada con eso. Prueba con una sola palabra.
      </p>
      <div className="sv-palette__footer max-sm:hidden" aria-hidden="true">
        <span>Flechas: moverse</span>
        <span>
          <kbd className="sv-kbd">Intro</kbd> abrir
        </span>
        <span>
          <kbd className="sv-kbd">Esc</kbd> cerrar
        </span>
      </div>
    </dialog>
  );
}
