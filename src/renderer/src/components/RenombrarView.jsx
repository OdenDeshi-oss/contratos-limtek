import React, { useEffect, useRef, useState } from 'react'

// Renombrar contratos (perfil Contratos). Funciona como renombrar_contratos.exe
// (pedido del usuario, 16/12/2026): se eligen PDF sueltos o una carpeta, se
// aprieta Iniciar y cada contrato se lee y se mueve solo a RENOMBRADOS o a
// FALLIDOS, con log_renombrado.xlsx al final. La lectura está en
// src/main/renombrador.js (Tesseract y Poppler, los mismos del .exe).

const nombre = (ruta) => ruta.split(/[\\/]/).pop()

export default function RenombrarView() {
  const [pdfs, setPdfs] = useState([])
  const [origen, setOrigen] = useState('')
  const [corriendo, setCorriendo] = useState(false)
  const [avance, setAvance] = useState({ hecho: 0, total: 0 })
  const [lineas, setLineas] = useState([])
  const [res, setRes] = useState(null)
  const [error, setError] = useState('')
  const finLog = useRef(null)

  useEffect(() => window.api.onRenombrarProgreso((p) => {
    setAvance({ hecho: p.hecho, total: p.total })
    setLineas((ls) => [...ls, p.linea])
  }), [])
  useEffect(() => { finLog.current?.scrollIntoView({ block: 'nearest' }) }, [lineas])

  const limpiar = () => { setRes(null); setError(''); setLineas([]); setAvance({ hecho: 0, total: 0 }) }

  const elegirPdfs = async () => {
    const lista = await window.api.pickPdfs()
    if (!lista.length) return
    limpiar(); setPdfs(lista)
    setOrigen(lista.length === 1 ? nombre(lista[0]) : `${lista.length} PDF sueltos`)
  }

  const elegirCarpeta = async () => {
    const c = await window.api.pickFolder()
    if (!c) return
    limpiar()
    const lista = await window.api.renombrarListar(c)
    setPdfs(lista); setOrigen(c)
    if (!lista.length) setError('Esa carpeta no tiene PDF (las subcarpetas no se revisan).')
  }

  const iniciar = async () => {
    limpiar(); setCorriendo(true); setAvance({ hecho: 0, total: pdfs.length })
    try {
      setRes(await window.api.renombrarEjecutar(pdfs))
      setPdfs([])
    } catch (e) {
      setError(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    }
    setCorriendo(false)
  }

  const pct = avance.total ? Math.round((avance.hecho / avance.total) * 100) : 0

  return (
    <div className="h-full flex flex-col p-6 gap-4">
      <div>
        <h2 className="text-lg font-semibold">Renombrar contratos</h2>
        <p className="text-sm text-white/60">
          Lee el DNI y la fecha de inicio de la primera hoja de cada contrato y lo renombra "DNI - dd-mm-aaaa.pdf".
          Se mueve solo a <b>RENOMBRADOS</b> o, si no se pudo leer con seguridad, a <b>FALLIDOS</b> (el motivo queda en el log).
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button onClick={elegirPdfs} disabled={corriendo}
          className="px-3 py-1.5 rounded text-sm border border-navy-light hover:border-gold disabled:opacity-50">Seleccionar PDFs…</button>
        <button onClick={elegirCarpeta} disabled={corriendo}
          className="px-3 py-1.5 rounded text-sm border border-navy-light hover:border-gold disabled:opacity-50">Seleccionar carpeta…</button>
        <span className="text-sm text-white/70 truncate max-w-md">
          {origen ? `${origen}${pdfs.length ? ` · ${pdfs.length} PDF` : ''}` : 'Ningún archivo elegido'}
        </span>
        {!corriendo && pdfs.length > 0 && (
          <button onClick={iniciar} className="px-5 py-1.5 rounded text-sm bg-gold text-navy font-semibold hover:bg-gold-hover">
            Iniciar
          </button>
        )}
        {corriendo && (
          <button onClick={() => window.api.renombrarDetener()}
            className="px-3 py-1.5 rounded text-sm border border-red-500 text-red-300"
            title="Termina los contratos que se están leyendo y no empieza más">Detener</button>
        )}
      </div>

      {(corriendo || avance.total > 0) && (
        <div className="space-y-1">
          <div className="h-2 bg-navy-dark rounded overflow-hidden">
            <div className="h-full bg-gold transition-all" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-xs text-white/60">{avance.hecho} de {avance.total} contratos ({pct}%)</p>
        </div>
      )}

      {error && <p className="text-sm text-red-400">{error}</p>}

      {res && (
        <div className="text-sm bg-navy-dark border border-navy-light rounded p-3 flex flex-wrap items-center gap-4">
          <span>
            ✅ {res.renombrados} renombrado(s) · ❌ {res.fallidos} a FALLIDOS
            {res.errores > 0 && ` · ⚠ ${res.errores} con error (se quedaron donde estaban)`}
            {res.detenido && ` · detenido: ${res.total - res.procesados} sin leer`}
            <span className="text-white/40"> · {res.segundos} s</span>
          </span>
          <button onClick={() => window.api.openPath(res.okDir)} className="underline text-gold">Abrir RENOMBRADOS</button>
          {res.fallidos > 0 && <button onClick={() => window.api.openPath(res.malDir)} className="underline text-gold">Abrir FALLIDOS</button>}
          <button onClick={() => window.api.openPath(res.log)} className="underline text-gold">Abrir log</button>
        </div>
      )}

      <div className="flex-1 overflow-auto border border-navy-light rounded bg-navy-dark/40 p-3 font-mono text-xs leading-relaxed">
        {lineas.length
          ? lineas.map((l, i) => <div key={i} className={l.startsWith('❌') ? 'text-red-300' : 'text-white/80'}>{l}</div>)
          : <p className="text-white/40 text-center font-sans text-sm py-6">
              {pdfs.length ? 'Aprieta Iniciar.' : 'Elige PDF sueltos o una carpeta con los contratos escaneados.'}
            </p>}
        <div ref={finLog} />
      </div>
    </div>
  )
}
