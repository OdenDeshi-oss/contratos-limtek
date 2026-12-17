// Renombrador de contratos (perfil Contratos). Hace lo mismo que
// renombrar_contratos.exe (pedido del usuario, 16/12/2026: "quiero que la app
// use lo mismo y tenga la misma lógica que el .exe"):
//   - lee SOLO la primera hoja: Poppler (pdftoppm) la pasa a imagen a 300 ppp
//     en gris, se deja en blanco y negro con corte en 180 y la lee Tesseract
//     5.5 nativo en español. Son los mismos programas que trae el .exe
//     (resources/ocr), sacados de él;
//   - con el texto aplica las reglas de lectura_contrato.js;
//   - mueve SOLO, sin revisión previa: a RENOMBRADOS/ con el nombre
//     "DNI - dd-mm-aaaa.pdf" o a FALLIDOS/ con su nombre original, en la
//     carpeta del primer PDF elegido (igual que el .exe);
//   - deja log_renombrado.xlsx con las hojas Renombrados / Fallidos.
// Se puede elegir una carpeta o PDF sueltos (los dos botones del .exe).
//
// Diferencias con el .exe, todas para no perder nada ni ir más lento:
//   - lee varios contratos a la vez (la lógica de cada uno es la misma);
//   - lo que el .exe renombraría se lee una segunda vez y solo se renombra si
//     las dos lecturas dan el mismo nombre (ver textoPrimeraHoja);
//   - si ya existe un archivo con ese nombre en RENOMBRADOS, no lo pisa: va a
//     FALLIDOS con el motivo;
//   - el log no reemplaza al de una corrida anterior (log_renombrado (2).xlsx).

import { execFile } from 'child_process'
import { existsSync, mkdirSync } from 'fs'
import { copyFile, mkdtemp, readdir, readFile, rename, rm, stat, unlink, writeFile } from 'fs/promises'
import { cpus, tmpdir } from 'os'
import { basename, dirname, extname, join } from 'path'
import ExcelJS from 'exceljs'
import { leerContrato, nombreArchivo } from './lectura_contrato.js'

const PPP = 300                 // como el .exe
const CORTE_BLANCO_NEGRO = 180  // como el .exe: gris < 180 = negro, si no blanco
const TAMANO_MINIMO = 1000      // como el .exe: menos de 1000 bytes = "PDF dañado o vacío"

export async function listarPdfs(carpeta) {
  const entradas = await readdir(carpeta, { withFileTypes: true })
  return entradas
    .filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.pdf'))
    .map((e) => join(carpeta, e.name))
    .sort((a, b) => basename(a).localeCompare(basename(b), 'es', { numeric: true }))
}

// --- OCR (programas en resources/ocr)
function correr(exe, args, opciones = {}) {
  return new Promise((ok, mal) => {
    execFile(exe, args, { windowsHide: true, maxBuffer: 32 * 1024 * 1024, timeout: 120000, ...opciones },
      (error, stdout, stderr) => (error ? mal(new Error(String(stderr || error.message).trim().split('\n').pop())) : ok(stdout)))
  })
}

// Imagen PGM (P5, 8 bits) -> blanco y negro con el mismo corte del .exe.
function blancoYNegro(pgm) {
  let pos = 0
  const campos = []
  while (campos.length < 4) {                 // P5, ancho, alto, máximo (con posibles comentarios)
    while (/\s/.test(String.fromCharCode(pgm[pos]))) pos++
    if (pgm[pos] === 0x23) { while (pgm[pos] !== 0x0a) pos++; continue }
    let fin = pos
    while (!/\s/.test(String.fromCharCode(pgm[fin]))) fin++
    campos.push(pgm.toString('latin1', pos, fin))
    pos = fin
  }
  pos++                                        // un solo espacio antes de los píxeles
  if (campos[0] !== 'P5' || campos[3] !== '255') throw new Error('Imagen inesperada de pdftoppm')
  const salida = Buffer.from(pgm)
  for (let i = pos; i < salida.length; i++) salida[i] = salida[i] < CORTE_BLANCO_NEGRO ? 0 : 255
  return salida
}

// Dos formas de leer la hoja 1:
//   'exe'     -> exactamente como el .exe: 300 ppp, gris, blanco y negro con corte en 180.
//   'control' -> 300 ppp en gris, SIN el corte. Solo para confirmar la del .exe.
//                (a 200 ppp leía 3 contratos menos; medido el 16/12/2026).
// Por qué hay lectura de control (prueba del 16/12/2026 con 41 escaneos reales):
// con los ajustes del .exe, Tesseract leyó un DNI terminado en 4 donde el
// contrato dice 1, y el archivo quedó renombrado con OTRO DNI sin ningún aviso.
// Esa persona no se encuentra nunca más por su DNI (o se confunde con otra).
// Leído de nuevo sin el corte, el DNI salió bien; en los 32 contratos en que
// las dos lecturas coincidieron, DNI y fecha cuadraron con el consolidado.
async function textoPrimeraHoja(pdf, ocr, temporal, modo = 'exe') {
  const base = join(temporal, `h${Math.random().toString(36).slice(2)}`)
  await correr(ocr.pdftoppm, ['-r', String(PPP), '-f', '1', '-l', '1', '-gray', '-singlefile', pdf, base])
  const imagen = `${base}.pgm`
  if (modo === 'exe') await writeFile(imagen, blancoYNegro(await readFile(imagen)))
  try {
    return await correr(ocr.tesseract, [imagen, 'stdout', '-l', 'spa'],
      { env: { ...process.env, TESSDATA_PREFIX: ocr.tessdata } })
  } finally { await unlink(imagen).catch(() => {}) }
}

export function programasOcr(carpetaOcr) {
  const ocr = {
    pdftoppm: join(carpetaOcr, 'poppler', 'pdftoppm.exe'),
    tesseract: join(carpetaOcr, 'tesseract', 'tesseract.exe'),
    tessdata: join(carpetaOcr, 'tesseract', 'tessdata'),
  }
  for (const p of [ocr.pdftoppm, ocr.tesseract, join(ocr.tessdata, 'spa.traineddata')]) {
    if (!existsSync(p)) throw new Error(`Falta el lector de contratos (${basename(p)}). Reinstala la app.`)
  }
  return ocr
}

// --- mover y registrar
function nombreLibre(carpeta, nombre) {
  if (!existsSync(join(carpeta, nombre))) return nombre
  const raiz = nombre.slice(0, -extname(nombre).length)
  for (let n = 2; ; n++) {
    const otro = `${raiz} (${n})${extname(nombre)}`
    if (!existsSync(join(carpeta, otro))) return otro
  }
}

async function mover(origen, destino) {
  try { await rename(origen, destino) } catch {
    await copyFile(origen, destino)       // otro disco: copiar y borrar
    await unlink(origen)
  }
}

// Lo que se cuenta a la pantalla mientras corre.
let detener = false
export function pedirDetener() { detener = true }

// pdfs: rutas de los PDF (de una carpeta o sueltos). ocr: programasOcr(...).
export async function renombrar(pdfs, ocr, avisar = () => {}) {
  if (!pdfs.length) throw new Error('No hay PDF para renombrar.')
  detener = false
  const carpeta = dirname(pdfs[0])                       // como el .exe
  const okDir = join(carpeta, 'RENOMBRADOS')
  const malDir = join(carpeta, 'FALLIDOS')
  mkdirSync(okDir, { recursive: true })
  mkdirSync(malDir, { recursive: true })
  const temporal = await mkdtemp(join(tmpdir(), 'contratos-ocr-'))
  const usados = new Set()                               // nombres tomados en esta corrida
  const hechos = []
  let siguiente = 0
  let terminados = 0
  const inicio = Date.now()

  const uno = async (pdf) => {
    const original = basename(pdf)
    const fila = { original, final: '', estado: 'Fallido', dni: '', nombre: '', inicio: '', fin: '', observacion: '' }
    try {
      if ((await stat(pdf)).size < TAMANO_MINIMO) {
        fila.observacion = 'PDF dañado o vacío'
      } else {
        const r = leerContrato(await textoPrimeraHoja(pdf, ocr, temporal, 'exe'))
        Object.assign(fila, { dni: r.dni, nombre: r.nombre, inicio: r.inicio, fin: r.fin, observacion: r.motivo })
        if (!r.motivo) {
          const nuevo = nombreArchivo(r.dni, r.inicio)
          const c = leerContrato(await textoPrimeraHoja(pdf, ocr, temporal, 'control'))
          const control = c.motivo ? '' : nombreArchivo(c.dni, c.inicio)
          if (control !== nuevo) {
            fila.observacion = `Las dos lecturas no coinciden: "${nuevo}" y ` +
              `${control ? `"${control}"` : `la de control no lo leyó (${c.motivo})`}. Renombrar a mano mirando el contrato.`
          } else if (usados.has(nuevo.toLowerCase()) || existsSync(join(okDir, nuevo))) {
            fila.observacion = `Ya existe "${nuevo}" en RENOMBRADOS: revisar si es el mismo contrato.`
          } else {
            usados.add(nuevo.toLowerCase())
            await mover(pdf, join(okDir, nuevo))
            Object.assign(fila, { final: nuevo, estado: 'Renombrado' })
          }
        }
      }
      if (fila.estado !== 'Renombrado') {
        const destino = nombreLibre(malDir, original)
        await mover(pdf, join(malDir, destino))
        fila.final = destino
      }
    } catch (e) {
      fila.estado = 'Error'
      fila.observacion = `Error: ${e.message}`        // el PDF se queda donde estaba
    }
    hechos.push(fila)
    terminados++
    avisar({
      hecho: terminados, total: pdfs.length,
      linea: fila.estado === 'Renombrado' ? `✅ ${original} → ${fila.final}` : `❌ ${original}: ${fila.observacion}`,
    })
  }

  // Varios a la vez: cada contrato es un proceso de Tesseract de un núcleo.
  const lectores = Math.max(1, Math.min(4, cpus().length - 1))
  const trabajar = async () => {
    while (!detener && siguiente < pdfs.length) await uno(pdfs[siguiente++])
  }
  try {
    await Promise.all(Array.from({ length: lectores }, trabajar))
  } finally {
    await rm(temporal, { recursive: true, force: true }).catch(() => {})
  }

  // Log en el mismo orden en que se eligieron los PDF.
  const orden = new Map(pdfs.map((p, i) => [basename(p), i]))
  hechos.sort((a, b) => orden.get(a.original) - orden.get(b.original))
  const libro = new ExcelJS.Workbook()
  const encabezado = ['Archivo original', 'Nuevo nombre', 'Estado', 'DNI', 'Nombre trabajador extraído',
    'Fecha inicio', 'Fecha fin', 'Observación']
  for (const [hoja, filtro] of [['Renombrados', (h) => h.estado === 'Renombrado'],
    ['Fallidos', (h) => h.estado !== 'Renombrado']]) {
    const h = libro.addWorksheet(hoja)
    h.addRow(encabezado).font = { bold: true }
    for (const x of hechos.filter(filtro)) {
      h.addRow([x.original, x.final, x.estado, x.dni, x.nombre, x.inicio.replace(/-/g, '/'), x.fin.replace(/-/g, '/'), x.observacion])
    }
    h.columns.forEach((c, i) => { c.width = [34, 30, 12, 11, 40, 12, 12, 60][i] })
  }
  const log = join(carpeta, nombreLibre(carpeta, 'log_renombrado.xlsx'))
  await libro.xlsx.writeFile(log)
  return {
    total: pdfs.length,
    procesados: hechos.length,
    renombrados: hechos.filter((h) => h.estado === 'Renombrado').length,
    fallidos: hechos.filter((h) => h.estado === 'Fallido').length,
    errores: hechos.filter((h) => h.estado === 'Error').length,
    detenido: hechos.length < pdfs.length,
    segundos: Math.round((Date.now() - inicio) / 1000),
    carpeta, okDir, malDir, log,
  }
}
