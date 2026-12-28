import { PROVINCE_PAGES } from "@/lib/provincePages";
import { Historia } from "@/components/caja/Historia";
import { ProvincePageLink } from "@/components/ProvincePageLink";
import { FuelEvolution, FuelFigures, HowItsCounted } from "@/components/carburantes/FuelParts";
import { FuelSource } from "@/components/carburantes/FuelSource";
import { fuelColumns } from "@/components/carburantes/fuelColumns";
import { FooterCell, SortableTable } from "@/components/map/SortableTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { ErrorState, Spinner } from "@/components/ui/States";
import type { Fuel, FuelPrices } from "@/lib/api/carburantes";
import {
  extremes,
  formatPrice,
  fuelProvincePath,
  fuelProvinces,
  fuelSpainDescription,
  fuelSpainTitle,
  pricesWhen,
  type FuelProvince,
} from "@/lib/carburantes";
import { formatNumber } from "@/lib/format";
import { useFuelHistory, useFuelPrices } from "@/lib/queries";
import { useDocumentMeta } from "@/lib/useDocumentMeta";

export default function CarburantesPage() {
  const { data, isError, error, refetch } = useFuelPrices();
  useDocumentMeta(
    data ? fuelSpainTitle(data.date) : "Precio de la gasolina y el diésel hoy",
    data ? fuelSpainDescription(data) : undefined,
  );
  if (data) return <Prices data={data} />;
  if (isError) return <ErrorState message={error.message} onRetry={() => refetch()} />;
  return <Spinner label="Cargando precios…" />;
}

function Prices({ data }: { data: FuelPrices }) {
  const provinces = fuelProvinces(data);
  const { spain } = data;
  const { data: diario } = useFuelHistory();
  // En los años de antes hay un precio al mes, el del día 1: lo nuevo sigue igual.
  const dias = diario?.dates.flatMap((d, i) => (d.endsWith("-01") ? [i] : [])) ?? [];
  const primeros = diario && { periodos: dias.map((i) => diario.dates[i].slice(0, 7)), valores: (["g95", "goa"] as const).map((f) => dias.map((i) => diario.spain[f][i])) };
  const petrol = extremes(provinces, "g95");
  const diesel = extremes(provinces, "goa");

  return (
    <div>
      <PageHeader
        title="Precio de la gasolina y el diésel hoy"
        description={
          <>
            Lo que cuesta de media un litro en España y en cada provincia, con los precios de las{" "}
            {formatNumber(Math.max(spain.g95Stations, spain.goaStations))} gasolineras que los comunican al Ministerio.
            Son los del {pricesWhen(data.date, data.time)}.
          </>
        }
      />

      <FuelFigures prices={spain} />

      {petrol && diesel && (
        <p className="mt-6 max-w-2xl text-[17px] leading-relaxed">
          La gasolina más barata está en <ProvinceLink p={petrol.cheapest} fuel="g95" /> y la más cara, en{" "}
          <ProvinceLink p={petrol.dearest} fuel="g95" />. El diésel más barato, en <ProvinceLink p={diesel.cheapest} fuel="goa" />, y
          el más caro, en <ProvinceLink p={diesel.dearest} fuel="goa" />.
        </p>
      )}

      <section className="mt-12" id="provincias">
        <h2 className="mb-2 text-2xl text-foreground">Precio en cada provincia</h2>
        <div className="flex max-h-[38rem] flex-col overflow-hidden border-b border-foreground">
          <SortableTable
            caption={
              <span className="block text-sm leading-relaxed text-muted">
                Precio medio por litro el {pricesWhen(data.date, data.time)}. «Frente a España» son los céntimos de más
                o de menos que la media de España.{PROVINCE_PAGES && " Pulsa en una provincia para ver sus gasolineras más baratas."}
              </span>
            }
            columns={fuelColumns(spain)}
            rows={provinces}
            rowKey={(p) => p.code}
            initialSort={{ column: "name", direction: "ascending" }}
            footer={
              <tr>
                <FooterCell first>España</FooterCell>
                <FooterCell numeric>{spain.g95 === null ? "—" : `${formatPrice(spain.g95)} €`}</FooterCell>
                <FooterCell />
                <FooterCell numeric>{spain.goa === null ? "—" : `${formatPrice(spain.goa)} €`}</FooterCell>
                <FooterCell />
              </tr>
            }
          />
        </div>
      </section>

      <FuelEvolution place="España" />

      <Historia cual="carburantes" nuevo={primeros} />

      <HowItsCounted />

      <FuelSource data={data} />
    </div>
  );
}

function ProvinceLink({ p, fuel }: { p: FuelProvince; fuel: Fuel }) {
  return (
    <>
      <ProvincePageLink to={fuelProvincePath(p.name)} className="font-semibold" linkClass="sv-link">
        {p.name}
      </ProvincePageLink>{" "}
      ({formatPrice(p.prices[fuel]!)} €)
    </>
  );
}
