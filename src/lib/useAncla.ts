import { useEffect } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

/** Lo que tardan, como mucho, en colocarse los gráficos que hay encima. */
const ESPERA_MS = 3000;

/**
 * Al ir a una dirección con ancla (/indicadores#pib), baja hasta ella. La página se descarga aparte y el
 * elemento aún no está cuando el router lo busca; y los gráficos de encima, al llegar, lo empujan. Por eso se
 * vuelve a colocar durante unos segundos, salvo que la persona empiece a moverse. Al volver atrás no hace nada:
 * manda el sitio en el que estaba.
 */
export function useAncla() {
  const { hash, key } = useLocation();
  const tipo = useNavigationType();
  useEffect(() => {
    if (!hash || tipo === "POP") return;
    const id = decodeURIComponent(hash.slice(1)), hasta = Date.now() + ESPERA_MS;
    let espera: ReturnType<typeof setTimeout>;
    const coloca = () => {
      document.getElementById(id)?.scrollIntoView({ behavior: "instant" });
      if (Date.now() < hasta) espera = setTimeout(coloca, 100);
    };
    const para = () => clearTimeout(espera);
    coloca();
    const GESTOS = ["wheel", "touchstart", "pointerdown", "keydown"];
    for (const g of GESTOS) window.addEventListener(g, para, { passive: true });
    return () => {
      para();
      for (const g of GESTOS) window.removeEventListener(g, para);
    };
  }, [hash, key, tipo]);
}
