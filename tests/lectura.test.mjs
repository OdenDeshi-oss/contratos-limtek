// Lectura de contratos con textos inventados (nunca datos reales).
// Misma lógica que renombrar_contratos.exe (ver src/main/lectura_contrato.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leerContrato, nombreArchivo } from '../src/main/lectura_contrato.js'
import { fechaDeNombre, PATRON_DNI } from '../src/main/buscador_nucleo.js'

const CABECERA = 'identificada con DNI 08845760 a quien en adelante se denominará "LA EMPRESA" ' +
  'y de la otra parte el Sr(a). PRUEBA PRUEBA UNO con DNI 40000001 con domicilio en algún lugar. '

test('Lima: fecha con barra, como el .exe', () => {
  const r = leerContrato(CABECERA + 'QUINTO: tendrá vigencia a partir del 10/08/2026 y su término final será el 31/10/2026.')
  assert.equal(r.motivo, '')
  assert.equal(r.dni, '40000001')
  assert.equal(r.nombre, 'PRUEBA PRUEBA UNO')
  assert.equal(r.inicio, '10-08-2026')
  assert.equal(r.fin, '31-10-2026')
  assert.equal(nombreArchivo(r.dni, r.inicio), '40000001 - 10-08-2026.pdf')
})

test('Provincia: fecha con punto también se acepta (decisión del usuario 16/12/2026)', () => {
  const r = leerContrato(CABECERA + 'a partir del 07.09.2026 y su término final será el 30.09.2026.')
  assert.equal(r.motivo, '')
  assert.equal(nombreArchivo(r.dni, r.inicio), '40000001 - 07-09-2026.pdf')
})

test('el nombre que se arma lo reconoce el buscador', () => {
  const nombre = nombreArchivo('40000001', '07-09-2026')
  assert.equal(PATRON_DNI.exec(nombre)[1], '40000001')
  assert.equal(fechaDeNombre(nombre.slice(8, -4)), '2026-09-07')
})

test('nunca toma el DNI del firmante de la empresa', () => {
  const r = leerContrato('identificada con DNI 08845760 "LA EMPRESA" a partir del 01/10/2026')
  assert.equal(r.dni, '')
  assert.match(r.motivo, /Sin DNI/)
})

test('la O dentro del DNI cuenta como 0', () => {
  const r = leerContrato('LA EMPRESA Sr(a) PRUEBA con DNI 4OOOOOO2 a partir del 01/10/2026')
  assert.equal(r.dni, '40000002')
})

test('si el OCR se comió la fecha de inicio, NO toma la de término', () => {
  const r = leerContrato(CABECERA + 'a partir del y su término final será el 30.09.2026.')
  assert.equal(r.inicio, '')
  assert.match(r.motivo, /Sin fecha de inicio/)
})

test('una fecha que no existe va a FALLIDOS, no a un nombre que nadie encuentra', () => {
  const r = leerContrato(CABECERA + 'a partir del 31/02/2026 y su término final será el 30/04/2026.')
  assert.match(r.motivo, /imposible/)
})

test('un DNI que quedó corto no se usa', () => {
  const r = leerContrato('LA EMPRESA Sr(a) PRUEBA con DNI 4000o003 a partir del 01/10/2026')
  assert.match(r.motivo, /incompleto/)
})
