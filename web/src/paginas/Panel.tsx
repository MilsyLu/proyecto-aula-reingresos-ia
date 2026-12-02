import { Activity, CalendarDays, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorApi, api } from '../lib/api'
import { entero, porcentaje } from '../lib/formato'
import type { Agenda, PacienteSeguido } from '../lib/tiposSeguimiento'
import { NOMBRE_ESTADO, fechaCorta } from '../lib/tiposSeguimiento'

interface Datos {
  puede_operar: boolean
  cifras: {
    registrados: number
    pendientes: number
    agendados: number
    contactados: number
    sobre_umbral: number
    proximos_siete_dias: number
  }
  urgentes: PacienteSeguido[]
}

/**
 * Inicio clínico: información para tomar acción, no detalles técnicos de ML.
 * Las funciones de investigación se conservan en el laboratorio administrador.
 */
export function Panel() {
  const [datos, setDatos] = useState<Datos | null>(null)
  const [agenda, setAgenda] = useState<Agenda | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let vigente = true
    api.obtener<Datos>('/panel')
      .then(r => { if (vigente) setDatos(r) })
      .catch(e => {
        if (vigente) setError(e instanceof ErrorApi ? e.message : 'No se pudo cargar el panel.')
      })
    api.obtener<Agenda>('/seguimiento/agenda')
      .then(r => { if (vigente) setAgenda(r) })
      .catch(() => { /* La agenda es complementaria: no bloquea el panel. */ })
    return () => { vigente = false }
  }, [])

  return <div className="panel-clinico">
    <section className="cabecera-panel">
      <div>
        <span className="programa-panel"><Activity size={16} aria-hidden="true" /> ReingresaIA</span>
        <h1>Panel de seguimiento</h1>
        <p>Pacientes, alertas y contactos después del alta hospitalaria.</p>
      </div>
      <Link to="../estimar" className="pastilla pastilla-rellena">Estimar riesgo</Link>
    </section>

    {error && <p className="aviso-error" role="alert">{error}</p>}
    {!datos && !error && <p role="status">Cargando pacientes…</p>}
    {datos && <>
      <div className="tira">
        <div><p className="tira-etiqueta">Pacientes registrados</p>
          <p className="tira-cifra">{entero(datos.cifras.registrados)}</p></div>
        <div><p className="tira-etiqueta">Pendientes de contacto</p>
          <p className="tira-cifra">{entero(datos.cifras.pendientes)}</p></div>
        <div><p className="tira-etiqueta">Con alerta de riesgo</p>
          <p className="tira-cifra">{entero(datos.cifras.sobre_umbral)}</p></div>
        <div><p className="tira-etiqueta">Llamadas próximas (7 días)</p>
          <p className="tira-cifra">{entero(datos.cifras.proximos_siete_dias)}</p></div>
      </div>

      <section className="tarjeta panel-prioridad">
        <div className="cabeza-tarjeta">
          <div>
            <h2 className="tarjeta-titulo">A quién contactar primero</h2>
            <p className="tarjeta-sub">Pacientes registrados pendientes o agendados, ordenados por riesgo.</p>
          </div>
          <Link to="../seguimiento" className="pastilla pastilla-contorno pastilla-sm">Ver pacientes</Link>
        </div>
        {datos.urgentes.length === 0
          ? <p className="vacio">No hay pacientes pendientes. Puede registrar uno en Estimar riesgo.</p>
          : <div className="panel-tabla" role="region" aria-label="Pacientes por contactar" tabIndex={0}>
            <table>
              <thead><tr><th>Paciente</th><th>Riesgo</th><th>Alta</th><th>Estado</th></tr></thead>
              <tbody>{datos.urgentes.map(p => <tr key={p.id}>
                <td><b className="celda-nombre">{p.nombre}</b>
                  <small className="celda-sub">{p.resumen}</small></td>
                <td><span className={p.alerta ? 'riesgo-alto' : 'riesgo-bajo'}>{porcentaje(p.probabilidad)}</span></td>
                <td>{p.fecha_alta ? fechaCorta(p.fecha_alta) : '—'}</td>
                <td>{NOMBRE_ESTADO[p.estado]}</td>
              </tr>)}</tbody>
            </table>
          </div>}
      </section>

      <section className="tarjeta tarjeta-pad">
        <div style={{ display: 'flex', justifyContent: 'space-between',
          alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <h2 className="tarjeta-titulo"><CalendarDays size={18} aria-hidden="true" /> Agenda de la semana</h2>
          <Link to="../agenda" className="pastilla pastilla-contorno pastilla-sm">Abrir agenda</Link>
        </div>
        {agenda
          ? <div className="agenda-panel-dias" aria-label="Llamadas de la semana">
            {agenda.dias.map(d => <div key={d.fecha} className="tarjeta"
              style={{ textAlign: 'center', padding: 10 }}>
              <b>{d.nombre}</b>
              <small className="celda-sub">{fechaCorta(d.fecha)}</small>
              <div><strong>{d.pacientes.length}</strong> llamadas</div>
            </div>)}
          </div>
          : <p className="tarjeta-sub">Consulte la agenda para revisar o agendar contactos.</p>}
      </section>

      <nav className="panel-atajos" aria-label="Accesos de trabajo">
        <Link to="../seguimiento" className="pastilla pastilla-contorno"><Users size={17} /> Pacientes</Link>
        <Link to="../estimar" className="pastilla pastilla-contorno">Estimar riesgo</Link>
        <Link to="../agenda" className="pastilla pastilla-contorno">Agenda</Link>
        {datos.puede_operar && <Link to="../administracion" className="pastilla pastilla-contorno">Administración</Link>}
      </nav>
    </>}
  </div>
}
