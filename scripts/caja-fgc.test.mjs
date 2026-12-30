import { describe, expect, it } from "vitest";
import { fgcViajeros, leerViajerosFgc } from "./caja-fgc.mjs";

const CABECERA = '"l_nia_fgc","any","mes","estaci","municipi_de_l_estaci","codi_municipi_idescat","comarca","codi_comarca_idescat","mbit_funcional","viatgers"';
const MESES = ["Gener", "Febrer", "Març", "Abril", "Maig", "Juny", "Juliol", "Agost", "Setembre", "Octubre", "Novembre", "Desembre"];

/** Muestra pequeña con cifras reales de tres estaciones (una por línea) en 2024 y 2025. */
function muestraFgc() {
  const filas = [CABECERA];
  const datos = [
    ["Barcelona-Vallès", "Pl. Catalunya", "Barcelona", [
      [2024, [1000000, 1010000, 1100000, 1020000, 1080000, 910000, 920000, 620000, 960000, 1180000, 1080000, 1000000]],
      [2025, [1030997, 1023483, 1141996, 1024405, 1104862, 927166, 934759, 633363, 979059, 1197476, 1097012, 1015434]],
    ]],
    ["Llobregat-Anoia", "Abrera", "Abrera", [
      [2024, [12000, 11500, 13000, 11800, 12500, 11000, 11200, 8000, 12000, 15000, 14000, 12000]],
      [2025, [13000, 12500, 14000, 12800, 13500, 12000, 12200, 8500, 13000, 16000, 15000, 13000]],
    ]],
    ["Lleida-La Pobla de Segur", "Santa Linya", "Avellanes i Santa Linya, les", [
      [2024, [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120]],
      [2025, [0, 25, 35, 45, 55, 65, 75, 85, 95, 105, 115, 130]],
    ]],
  ];
  for (const [linea, estacio, municipi, anos] of datos) {
    for (const [ano, valores] of anos) {
      valores.forEach((v, i) => {
        filas.push(`"${linea}","${ano}","${MESES[i]}","${estacio}","${municipi}","000000","Comarca","01","Àmbit","${v}"`);
      });
    }
  }
  return filas.join("\n");
}

describe("fgcViajeros", () => {
  it("calcula cifras mensuales, interanuales, totales por año completo, líneas y estaciones", () => {
    const r = fgcViajeros(muestraFgc());
    expect(r.hasta).toBe("2025-12");

    // Último mes: 1.015.434 + 13.000 + 130 = 1.028.564; mismo mes 2024: 1.000.000 + 12.000 + 120 = 1.012.120
    expect(r.cifras[0]).toMatchObject({ valor: 1028564, decimales: 0 });
    expect(r.cifras[0].texto).toContain("diciembre de 2025");
    expect(r.cifras[0].texto).toContain("actualización anual");
    expect(r.cifras[1]).toMatchObject({ valor: 1.6, unidad: "%", signo: true });
    expect(r.cifras[1].texto).toContain("diciembre de 2024");

    // Total 2025: 12.110.012 + 155.500 + 830 = 12.266.342; Total 2024: 11.880.000 + 144.000 + 780 = 12.024.780
    expect(r.cifras[2]).toMatchObject({ valor: 12266342, decimales: 0 });
    expect(r.cifras[2].texto).toContain("2025");
    expect(r.cifras[2].texto).toContain("+2 %");

    // Dos gráficos: total mensual y por línea
    expect(r.graficos).toHaveLength(2);
    expect(r.graficos[0].periodos).toHaveLength(24);
    expect(r.graficos[0].series[0].valores.at(-1)).toBe(1028564);
    expect(r.graficos[1].series.map((s) => s.nombre)).toEqual(["Barcelona-Vallès", "Llobregat-Anoia", "Lleida-La Pobla de Segur"]);

    // Tablas: Año a año, Por línea, Mes a mes, Estaciones
    expect(r.tablas).toHaveLength(4);
    expect(r.tablas[0].filas[0]).toEqual(["2025", 12266342, 2, 12110012, 155500, 830]);
    expect(r.tablas[0].filas[1]).toEqual(["2024", 12024780, null, 11880000, 144000, 780]);
    expect(r.tablas[1].pie).toEqual(["Todas las líneas", 12266342, 100, 2, 1028564, 1.6]);
    expect(r.tablas[2].filas[0]).toEqual(["diciembre de 2025", 1028564, 1.6, 1015434, 13000, 130]);

    // Normalización del nombre catalán del municipio y conservación de ceros
    const santaLinya = r.tablas[3].filas.find((f) => f[0] === "Santa Linya");
    expect(santaLinya).toEqual(["Santa Linya", "Lleida-La Pobla de Segur", "Les Avellanes i Santa Linya", 830, 6.4, 130]);
  });

  it("conserva los ceros como valor válido y rechaza filas repetidas o meses desconocidos", () => {
    const registros = leerViajerosFgc(muestraFgc());
    expect(registros.find((r) => r.estacion === "Santa Linya" && r.periodo === "2025-01").viajeros).toBe(0);

    const repetida = `${CABECERA}\n"Barcelona-Vallès","2025","Gener","Pl. Catalunya","Barcelona","080193","Barcelonès","13","Metropolità","10"\n"Barcelona-Vallès","2025","Gener","Pl. Catalunya","Barcelona","080193","Barcelonès","13","Metropolità","20"`;
    expect(() => leerViajerosFgc(repetida)).toThrow(/repetida/);

    const mesMalo = `${CABECERA}\n"Barcelona-Vallès","2025","Enero","Pl. Catalunya","Barcelona","080193","Barcelonès","13","Metropolità","10"`;
    expect(() => leerViajerosFgc(mesMalo)).toThrow(/inesperada/);
  });
});
