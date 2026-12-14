import { describe, expect, test } from "bun:test";
import {
  activos,
  leerCabeceraQuebradas,
  leerDescripciones,
  leerLista,
  leerZonasQuebradas,
  nivelDe,
} from "../src/senamhi.js";

const fx = (n: string) => Bun.file(`${import.meta.dir}/fixtures/${n}`).text();
const MOMENTO = Date.parse("2026-10-17T10:00:00-05:00");

describe("leerLista", () => {
  test("lee número, año (del enlace), fechas, nivel y estado", async () => {
    const { avisos, descartadas } = leerLista(await fx("lista.html"), MOMENTO);
    expect(descartadas).toBe(0);
    expect(avisos.map((a) => [a.numero, a.anio, a.estado_fuente, a.nivel])).toEqual([
      [423, 2026, "emitido", 3],
      [422, 2026, "emitido", 2],
      [421, 2026, "vigente", 3],
      [419, 2026, "vigente", 4],
      [415, 2026, "vigente", 3],
      [45, 2021, null, 3],
    ]);
    expect(avisos[0]).toMatchObject({
      titulo: "INCREMENTO DE VIENTO EN LA COSTA CENTRO Y SUR Y SIERRA SUR",
      emision: "2026-10-16",
      inicio: "2026-10-18",
      fin: "2026-10-20",
      duracion_horas: 71,
      color: "naranja",
      url: "https://www.senamhi.gob.pe/?p=aviso-meteorologico-detalle&a=2026&b=29288&c=00&d=SENA",
    });
  });

  test("sin la tabla esperada → FORMATO_INESPERADO", () => {
    expect(() => leerLista("<html><body>mantenimiento</body></html>")).toThrow(/tabla de avisos/);
  });

  test("una fila reciente ilegible falla en vez de perder el aviso", async () => {
    const html = (await fx("lista.html")).replace(">NARANJA<", ">MORADO<");
    expect(() => leerLista(html, MOMENTO)).toThrow(/Fila de aviso ilegible/);
  });

  test("una fila antigua ilegible se descarta y se cuenta", async () => {
    const html = (await fx("lista.html")).replace("2021-03-08", "08/03/2021");
    const r = leerLista(html, MOMENTO);
    expect(r.descartadas).toBe(1);
    expect(r.avisos).toHaveLength(5);
  });
});

describe("leerLista: tabla llenada con JavaScript (desde diciembre de 2026)", () => {
  const AHORA = Date.parse("2026-12-13T21:00:00-05:00");
  const leer = async (de = "", a = "") => {
    const html = await fx("lista-js.html");
    expect(html).toContain(de); // que el reemplazo de la prueba sí ocurra
    return leerLista(html.replace(de, a), AHORA);
  };

  test("mismos campos que la tabla HTML", async () => {
    const { avisos, descartadas } = await leer();
    expect(descartadas).toBe(0);
    expect(activos(avisos, AHORA).map((a) => [a.numero, a.estado_fuente, a.nivel])).toEqual([
      [518, "emitido", 3],
      [517, "emitido", 4],
      [516, "emitido", 4],
      [515, "emitido", 4],
      [514, "vigente", 2],
      [513, "vigente", 2],
      [512, "vigente", 3],
      [511, "vigente", 3],
      [510, "vigente", 4],
      [509, "vigente", 4],
      [508, "vigente", 4],
    ]);
    expect(avisos.find((a) => a.numero === 510)).toEqual({
      numero: 510,
      anio: 2026,
      id_web: 29441,
      titulo: "PRECIPITACIONES EN LA COSTA NORTE Y SIERRA NORTE Y CENTRO",
      emision: "2026-12-10",
      inicio: "2026-12-12",
      fin: "2026-12-14",
      duracion_horas: 72,
      nivel: 4,
      color: "rojo",
      estado_fuente: "vigente",
      url: "https://www.senamhi.gob.pe/?p=aviso-meteorologico-detalle&a=2026&b=29441&c=00&d=SENA",
    });
    expect(avisos.at(-1)).toMatchObject({ anio: 2025, estado_fuente: null });
  });

  test("cualquier cambio de forma falla: nunca una lista vacía o incompleta", async () => {
    await expect(leer("AVMET_FILAS", "OTRA")).rejects.toThrow(/no se encontró AVMET_FILAS/);
    await expect(leer("AVMET_NIVELES", "OTRA")).rejects.toThrow(/no se encontró AVMET_NIVELES/);
    await expect(leer('[["e"', '[[e"')).rejects.toThrow(/No se pudo leer AVMET_FILAS/);
    await expect(leer('["v","29441",', '["v",')).rejects.toThrow(/cambiaron de forma/);
    await expect(leer('["v","29441"', '["x","29441"')).rejects.toThrow(/Estado de aviso desconocido/);
    await expect(leer('"2026-12-12","2026-12-14",72,4]', '"12/12/2026","2026-12-14",72,4]')).rejects.toThrow(
      /Fila de aviso ilegible/,
    );
    await expect(leer('"2026-12-14",72,4]', '"2026-12-14",72,5]')).rejects.toThrow(/Fila de aviso ilegible/);
    expect(() => leerLista("<table></table>", AHORA)).toThrow(/No se encontró la tabla/);
  });
});

describe("activos", () => {
  test("emitidos y no terminados en el día del momento (hora de Lima)", async () => {
    const { avisos } = leerLista(await fx("lista.html"), MOMENTO);
    expect(activos(avisos, MOMENTO).map((a) => a.numero)).toEqual([423, 422, 421, 419, 415]);
    // El 14/10 aún no se habían emitido 423, 422, 421 ni 419.
    expect(activos(avisos, Date.parse("2026-10-14T12:00:00-05:00")).map((a) => a.numero)).toEqual([415]);
    // 23:30 del 17 en Lima ya es 18 en UTC: el 415 (fin 17/10) sigue activo.
    expect(activos(avisos, Date.parse("2026-10-17T23:30:00-05:00")).map((a) => a.numero)).toContain(415);
  });
});

test("nivelDe solo acepta Nivel 1 a 4", () => {
  expect(nivelDe("Nivel 3")).toBe(3);
  expect(nivelDe(" nivel 2 ")).toBe(2);
  expect(() => nivelDe("Nivel 5")).toThrow();
  expect(() => nivelDe(null)).toThrow();
});

test("leerDescripciones: una por pestaña de aviso activo", async () => {
  const d = leerDescripciones(await fx("detalle.html"));
  expect([...d.keys()]).toEqual(["4192026", "4212026"]);
  expect(d.get("4192026")).toStartWith("El SENAMHI informa que, desde el sábado 17 al lunes 19 de octubre");
});

describe("quebradas", () => {
  test("cabecera: lee la pestaña del aviso e ignora el comunicado de 2020 (N°044-2020)", async () => {
    const html = await fx("quebradas.html");
    expect(html).toContain("044-2020");
    expect(leerCabeceraQuebradas(html)).toEqual({
      numero: 289,
      anio: 2026,
      nivel: 2,
      inicio: "2026-10-16T18:00:00.000Z", // 13:00 en Lima
      fin: "2026-10-17T18:00:00.000Z",
      duracion_horas: 24,
    });
  });

  test("cabecera sin pestaña de aviso → FORMATO_INESPERADO", async () => {
    const html = (await fx("quebradas.html")).replaceAll('id="nav-aviso-tab"', 'id="otra"');
    expect(() => leerCabeceraQuebradas(html)).toThrow(/aviso de quebradas/);
  });

  test("zonas con distrito, nivel y textos oficiales", async () => {
    const zonas = leerZonasQuebradas(JSON.parse(await fx("quebradas.json")));
    expect(zonas.map((z) => [z.distrito, z.nivel])).toEqual([
      ["NAMBALLE", 2],
      ["NAMBALLE", 2],
      ["NAMBALLE", 2],
      ["EL CARMEN DE LA FRONTERA", 2],
    ]);
    expect(zonas[0].recomendacion).toBe(
      "Estar atentos a la información oficial y seguir las instrucciones de las autoridades competentes.",
    );
  });
});
