// Lee DNI, nombre y fechas del TEXTO de un contrato (el que sale del OCR).
// No usa disco ni Electron: se prueba con node --test.
//
// MISMA LÓGICA que renombrar_contratos.exe (pedido del usuario, 16/12/2026:
// "quiero que la app use lo mismo y tenga la misma lógica que el .exe").
// Reglas sacadas del propio .exe (renombrar_contratos.py, Python 3.13):
//   - DNI: se busca "LA EMPRESA" en el texto en mayúsculas y, desde ahí,
//     todos los "DNI [:°] 8 dígitos" (la O cuenta como 0, sin distinguir
//     mayúsculas); se descarta el 08845760 del firmante de la empresa y se toma
//     el primero que queda. Si no hay "LA EMPRESA", se busca en todo el texto.
//   - Nombre: "Sr(a) NOMBRE con DNI" (solo va al log).
//   - Fechas: "a partir del dd/mm/aaaa" (inicio) y
//     "término final será el dd/mm/aaaa" (fin, solo va al log).
// Única diferencia decidida por el usuario (16/12/2026): la fecha también se
// acepta con PUNTO (22.10.2026), que es como vienen los contratos de Provincia;
// con el .exe esos iban todos a FALLIDOS.
// Dos frenos que el .exe no tenía y que solo mandan a FALLIDOS en vez de dejar
// un nombre que el buscador nunca encontraría: el DNI tiene que quedar con 8
// dígitos y la fecha de inicio tiene que existir en el calendario.

export const DNI_FIRMANTE_EMPRESA = '08845760'   // representante que firma por LIMTEK

const RE_DNI = /\bDNI\s*[:°]?\s*[\dO]{8}\b/gi
// El .exe no aceptaba el punto de "Sr(a)." (así vienen los contratos), por eso su
// log casi nunca traía el nombre. Solo va al log: no cambia ningún renombrado.
const RE_NOMBRE = /Sr\(a\)\.?\s*([A-ZÁÉÍÓÚÑ ]+?)\s+con DNI\s*[:°]?\s*/
const FECHA = '(\\d{2}[/.]\\d{2}[/.]\\d{4})'
const RE_INICIO = new RegExp(`a partir del\\s*${FECHA}`)
const RE_FIN = new RegExp(`término final será el\\s*${FECHA}`)

function fechaExiste(ddmmaaaa) {
  const [d, m, a] = ddmmaaaa.split(/[/.]/).map(Number)
  const f = new Date(a, m - 1, d)
  return f.getFullYear() === a && f.getMonth() === m - 1 && f.getDate() === d
}

// texto: lo que devolvió el OCR de la primera hoja.
// Devuelve { dni, nombre, inicio, fin, motivo }. inicio/fin en "dd-mm-aaaa".
// motivo vacío = se puede renombrar; si no, dice por qué va a FALLIDOS.
export function leerContrato(texto) {
  const t = String(texto || '')
  const idx = t.toUpperCase().indexOf('LA EMPRESA')
  const sub = idx !== -1 ? t.slice(idx) : t
  const dnis = (sub.match(RE_DNI) || [])
    .map((d) => d.replace(/O/g, '0').replace(/\D/g, ''))
    .filter((d) => d !== DNI_FIRMANTE_EMPRESA)
  const dni = dnis[0] || ''

  const mNom = RE_NOMBRE.exec(t)
  const nombre = mNom ? mNom[1].trim() : ''
  const mIni = RE_INICIO.exec(t)
  const mFin = RE_FIN.exec(t)
  const inicio = mIni ? mIni[1].replace(/[/.]/g, '-') : ''
  const fin = mFin ? mFin[1].replace(/[/.]/g, '-') : ''

  let motivo = ''
  if (!dni) motivo = 'Sin DNI válido tras LA EMPRESA'
  else if (!/^\d{8}$/.test(dni)) motivo = `DNI leído incompleto (${dni})`
  else if (!mIni) motivo = 'Sin fecha de inicio ("a partir del dd/mm/aaaa")'
  else if (!fechaExiste(mIni[1])) motivo = `Fecha de inicio imposible (${mIni[1]})`
  return { dni, nombre, inicio, fin, motivo }
}

// Nombre final: "DNI - dd-mm-aaaa.pdf" (el formato que espera el buscador).
export function nombreArchivo(dni, inicio) {
  return `${dni} - ${inicio}.pdf`
}
