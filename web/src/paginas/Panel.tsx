import { Activity, CalendarDays } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorApi, api } from '../lib/api'
import { entero, porcentaje } from '../lib/formato'
import type { Agenda, PacienteSeguido } from '../lib/tiposSeguimiento'
import { NOMBRE_ESTADO, fechaCorta } from '../lib/tiposSeguimiento'

interface Datos {
  cifras: {
    registrados: number
    pendientes: number
    agendados: number
    contactados: number
    sobre_umbral: number
    pacientes_unicos: number
    con_alerta: number
    sin_alerta: number
    probabilidad_media: number
    cerrados: number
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
  const [pagina, setPagina] = useState(0)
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

  const porPagina = 2
  const urgentes = datos?.urgentes ?? []
  const inicio = pagina * porPagina
  const fin = Math.min(inicio + porPagina, urgentes.length)

  return <div className="panel-clinico">
    <section className="cabecera-panel">
      <div>
        <span className="programa-panel"><Activity size={16} aria-hidden="true" /> ReingresaIA</span>
        <h1>Panel de seguimiento</h1>
        <p>Registros reales de la plataforma, alertas estimadas y contactos posteriores al alta.</p>
      </div>
      <Link to="../estimar" className="pastilla pastilla-rellena">Estimar riesgo</Link>
    </section>

    {error && <p className="aviso-error" role="alert">{error}</p>}
    {!datos && !error && <p role="status">Cargando pacientes…</p>}
    {datos && <>
      <div className="tira">
        <div><p className="tira-etiqueta">Hospitalizaciones registradas</p>
          <p className="tira-cifra">{entero(datos.cifras.registrados)}</p></div>
        <div><p className="tira-etiqueta">Con alerta de reingreso</p>
          <p className="tira-cifra">{entero(datos.cifras.con_alerta)}</p></div>
        <div><p className="tira-etiqueta">Sin alerta de reingreso</p>
          <p className="tira-cifra">{entero(datos.cifras.sin_alerta)}</p></div>
        <div><p className="tira-etiqueta">Probabilidad media estimada</p>
          <p className="tira-cifra">{porcentaje(datos.cifras.probabilidad_media)}</p></div>
      </div>

      <section className="tarjeta tarjeta-pad" aria-label="Distribución de las alertas del modelo">
        <div className="cabeza-tarjeta" style={{ padding: '0 0 12px' }}>
          <div>
            <h2 className="tarjeta-titulo">Distribución de alertas de reingreso</h2>
            <p className="tarjeta-sub">Registros persistidos; no son reingresos clínicamente confirmados.</p>
          </div>
        </div>
        <div className="panel-distribucion-alertas" role="img"
          aria-label={`${datos.cifras.con_alerta} registros con alerta y ${datos.cifras.sin_alerta} sin alerta`}>
          <span className="con-alerta"
            style={{ width: `${datos.cifras.registrados ? datos.cifras.con_alerta / datos.cifras.registrados * 100 : 0}%` }} />
          <span className="sin-alerta" style={{ flex: 1 }} />
        </div>
        <div className="panel-leyenda-alertas">
          <span><i className="punto-alerta" /> Con alerta: <b>{entero(datos.cifras.con_alerta)}</b></span>
          <span><i className="punto-sin-alerta" /> Sin alerta: <b>{entero(datos.cifras.sin_alerta)}</b></span>
          <span>Pacientes únicos: <b>{entero(datos.cifras.pacientes_unicos)}</b></span>
          <span>Pendientes: <b>{entero(datos.cifras.pendientes)}</b></span>
          <span>Contactados: <b>{entero(datos.cifras.contactados)}</b></span>
          <span>Próximas llamadas: <b>{entero(datos.cifras.proximos_siete_dias)}</b></span>
        </div>
      </section>

      <div className="panel-resumen-operativo">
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
                <tbody>{urgentes.slice(inicio, fin).map(p => <tr key={p.id}>
                  <td><b className="celda-nombre">{p.nombre}</b>
                    <small className="celda-sub">{p.resumen}</small></td>
                  <td><span className={p.alerta ? 'riesgo-alto' : 'riesgo-bajo'}>{porcentaje(p.probabilidad)}</span></td>
                  <td>{p.fecha_alta ? fechaCorta(p.fecha_alta) : '—'}</td>
                  <td>{NOMBRE_ESTADO[p.estado]}</td>
                </tr>)}</tbody>
              </table>
            </div>}
          {urgentes.length > porPagina && (
            <nav className="panel-paginacion" aria-label="Paginación de pacientes prioritarios">
              <button type="button" className="pastilla pastilla-contorno pastilla-sm"
                disabled={pagina === 0} onClick={() => setPagina(pagina - 1)}>Anterior</button>
              <span aria-live="polite">{inicio + 1}–{fin} de {urgentes.length}</span>
              <button type="button" className="pastilla pastilla-contorno pastilla-sm"
                disabled={fin === urgentes.length} onClick={() => setPagina(pagina + 1)}>Siguiente</button>
            </nav>
          )}
        </section>

        <section className="tarjeta tarjeta-pad panel-agenda">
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

      </div>
    </>}
  </div>
}
