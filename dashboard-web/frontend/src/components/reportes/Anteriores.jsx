/** Los ultimos cinco dias, junto al cierre. Los que quedaron abiertos llevan a cerrarlos. */

import { useApp } from "../../App.jsx";
import { mensajeDeError } from "../../lib/api.js";
import { Button, Card, CabeceraCard } from "../ui/index.jsx";
import { Iconos } from "../ui/Iconos.jsx";
import { Dias } from "./Dias.jsx";

const DIAS = 5;

export function Anteriores({ consulta, movil, irAVentas }) {
  const { amplio } = useApp();
  return (
    <Card className="dias-card anteriores" aria-labelledby="anteriores-t">
      <CabeceraCard id="anteriores-t" nivel={3} titulo="Cierres anteriores">
        <Button variante="enlace" onClick={irAVentas}>
          {movil ? "Ver todo" : "Ver todas las ventas"}
          <Iconos.Derecha tam={16} />
        </Button>
      </CabeceraCard>
      {consulta.isError && <p className="vacio" role="alert">{mensajeDeError(consulta.error)}</p>}
      {consulta.data && <Dias filas={consulta.data.filas.slice(0, DIAS)} enTabla={amplio} />}
    </Card>
  );
}
