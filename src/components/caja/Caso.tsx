import { Link } from "react-router-dom";
import { Aviso, Errata } from "@/components/caja/Errata";
import type { Correccion } from "@/lib/api/caja";
import { cambioPath, cuenta, deQue, fuente, mayuscula } from "@/lib/caja";
import { formatDate } from "@/lib/format";

/** Una corrección en una lista: lo que ponía y lo que pone, y de quién. */
export function Caso({ correccion: c }: { correccion: Correccion }) {
  return (
    <Link to={cambioPath(c)} className="caso">
      <Errata cambio={c.principal} />
      <span className="caso__que">{mayuscula(deQue(c.principal, c.id))}</span>
      <span className="caso__pie">
        <span>
          {fuente(c.id)?.quien}, {formatDate(c.noche)}
        </span>
        <Aviso avisada={c.principal.avisada} />
        <span className="caso__ver">{c.n > 1 ? `Ver las ${cuenta(c.n, "cifra", "cifras")}` : "Ver el cambio"}</span>
      </span>
    </Link>
  );
}
