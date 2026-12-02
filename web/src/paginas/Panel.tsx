import { Activity, CalendarDays, ClipboardList, FileSpreadsheet, Upload, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorApi, api } from '../lib/api'
import { entero, porcentaje } from '../lib/formato'
import type { Agenda, PacienteSeguido } from '../lib/tiposSeguimiento'
import { NOMBRE_ESTADO, fechaCorta } from '../lib/tiposSeguimiento'

interface Datos {
  nombre: string
  puede_operar: boolean
  cifras: {
    registrados: number
    pendientes: number
    agendados: number
    contactados: number
    sobre_umbral: number
    proximos_siete_dias: number
    tasa_base: number
    umbral: number
  }
  urgentes: PacienteSeguido[]
}

interface Segmento {
  etiqueta: string
  cantidad: number
  color: string
}

function Distribucion({ titulo, segmentos }: { titulo: string; segmentos: Segmento[] }) {
  const total = segmentos.reduce((suma, segmento) => suma + segmento.cantidad, 0)
  let fin = 0
  const bandas = segmentos.map(({ cantidad, color }) => {
    const inicio = fin
    fin += total ? cantidad * 100 / total : 0
    return `${color} ${inicio}% ${fin}%`
  })

  return (
    <section className="tarjeta tarjeta-pad">
      <h2 className="tarjeta-titulo">{titulo}</h2>
      <div className="distribucion-panel">
        <div className="anillo-panel" aria-hidden="true"
          style={{ background: total ? `conic-gradient(${bandas.join(', ')})` : 'var(--superficie-2)' }}>
          <b>{entero(total)}</b>
        </div>
        <ul>
          {segmentos.map(({ etiqueta, cantidad, color }) => (
            <li key={etiqueta}>
              <i style={{ background: color }} aria-hidden="true" />
              <span>{etiqueta}</span>
              <strong>{entero(cantidad)}</strong>
              <small>{porcentaje(total ? cantidad / total : 0, 0)}</small>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export function Panel() {
  const [datos, setDatos] = useState<Datos | null>(null)
  const [agenda, setAgenda] = useState<Agenda | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [agendaError, setAgendaError] = useState(false)

  useEffect(() => {
    let vigente = true
    api.obtener<Datos>('/panel')
      .then((resultado) => { if (vigente) setDatos(resultado) })
      .catch((falla) => {
        if (vigente) setError(falla instanceof ErrorApi ? falla.message : 'No se pudo cargar el panel.')
      })
    api.obtener<Agenda>('/seguimiento/agenda')
      .then((resultado) => { if (vigente) setAgenda(resultado) })
      .catch(() => { if (vigente) setAgendaError(true) })
    return () => { vigente = false }
  }, [])

  const cifras = datos?.cifras
  const atajos = [
    { ruta: 'seguimiento', Icono: ClipboardList, texto: 'Seguimiento' },
    { ruta: 'pacientes', Icono: Users, texto: 'Lista priorizada' },
    { ruta: 'reportes', Icono: FileSpreadsheet, texto: 'Reportes' },
    ...(datos?.puede_operar ? [{ ruta: 'archivo', Icono: Upload, texto: 'Cargar archivo' }] : []),
  ]

  return (
    <div className="panel-clinico">
      <section className="cabecera-panel">
        <div>
          <span className="programa-panel"><Activity size={14} aria-hidden="true" /> Programa de seguimiento</span>
          <h1>Panel de seguimiento</h1>
          <p>Prioriza las llamadas después del alta y consulta el estado de los contactos.</p>
        </div>
        <Link to="../estimar" className="pastilla pastilla-rellena pastilla-sm">Estimar un paciente</Link>
      </section>

      {error && <p className="aviso-error" role="alert">{error}</p>}
      {!datos && !error && <p className="vacio" role="status">Cargando el panel…</p>}

      {datos && cifras && (
        <div className="panel-clinico-rejilla">
          <div className="panel-trabajo">
            <section className="tarjeta tarjeta-pad panel-atencion">
              <h2 className="tarjeta-titulo">Para atender</h2>
              <ul>
                <li><Link to="../seguimiento"><b>{entero(cifras.pendientes)}</b> llamadas pendientes</Link></li>
                <li><Link to="../seguimiento"><b>{entero(cifras.sobre_umbral)}</b> registros sobre el umbral</Link></li>
                <li><Link to="../seguimiento"><b>{entero(cifras.proximos_siete_dias)}</b> llamadas en los próximos siete días</Link></li>
              </ul>
            </section>

            <section className="tarjeta panel-prioridad">
              <div className="cabeza-tarjeta">
                <h2 className="tarjeta-titulo">A quién llamar primero</h2>
                <Link to="../seguimiento" className="pastilla pastilla-contorno pastilla-sm">Ver seguimiento</Link>
              </div>
              {datos.urgentes.length === 0 ? (
                <p className="vacio">Aún no hay pacientes pendientes de contacto.</p>
              ) : (
                <div className="panel-tabla" role="region" aria-label="Pacientes pendientes de contacto" tabIndex={0}>
                  <table>
                    <thead><tr><th scope="col">Paciente</th><th scope="col">Riesgo</th><th scope="col">Alta</th><th scope="col">Estado</th></tr></thead>
                    <tbody>
                      {datos.urgentes.map((paciente) => (
                        <tr key={paciente.id}>
                          <td><b className="celda-nombre">{paciente.nombre}</b><small className="celda-sub">{paciente.resumen}</small></td>
                          <td><span className={paciente.alerta ? 'riesgo-alto' : 'riesgo-bajo'}>{porcentaje(paciente.probabilidad)}</span></td>
                          <td>{paciente.fecha_alta ? fechaCorta(paciente.fecha_alta) : '—'}
                            {paciente.dias_desde_alta !== null && <small className="celda-sub">
                              {paciente.dias_desde_alta <= 30 ? `Hace ${paciente.dias_desde_alta} días` : 'Fuera de los 30 días'}
                            </small>}
                          </td>
                          <td><span className={`etiqueta etiqueta-${paciente.estado}`}>{NOMBRE_ESTADO[paciente.estado]}
                            {paciente.fecha_agendada && ` · ${fechaCorta(paciente.fecha_agendada)}`}
                          </span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="tarjeta tarjeta-pad panel-agenda">
              <div className="panel-titulo">
                <CalendarDays size={17} aria-hidden="true" /><h2 className="tarjeta-titulo">Agenda de la semana</h2>
              </div>
              {!agenda ? (
                <p className="tarjeta-sub" role="status">{agendaError ? 'No se pudo cargar la agenda.' : 'Cargando la agenda…'}</p>
              ) : (
                <ul className="agenda-panel-dias">
                  {agenda.dias.map((dia) => (
                    <li key={dia.fecha} aria-current={dia.fecha === agenda.hoy ? 'date' : undefined}>
                      <span>{dia.nombre.slice(0, 3)}</span><b>{dia.numero}</b>
                      <small>{entero(dia.pacientes.length)} citas</small>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="tarjeta tarjeta-pad panel-indicadores">
              <h2 className="tarjeta-titulo">Indicadores del modelo</h2>
              <dl>
                <div><dt>Umbral vigente</dt><dd>{porcentaje(cifras.umbral)}</dd></div>
                <div><dt>Tasa base de la cohorte</dt><dd>{porcentaje(cifras.tasa_base)}</dd></div>
              </dl>
              <Link to="../desempeno" className="pastilla pastilla-contorno pastilla-sm">Ver desempeño</Link>
            </section>

            <nav className="panel-atajos" aria-label="Accesos de trabajo">
              {atajos.map(({ ruta, Icono, texto }) => (
                <Link key={ruta} to={`../${ruta}`} className="tarjeta"><Icono size={17} aria-hidden="true" />{texto}</Link>
              ))}
            </nav>
          </div>

          <aside className="panel-resumen" aria-label="Resumen de seguimiento">
            <Distribucion titulo="Estado de los contactos" segmentos={[
              { etiqueta: 'Pendientes', cantidad: cifras.pendientes, color: '#c58b39' },
              { etiqueta: 'Agendados', cantidad: cifras.agendados, color: '#5784ae' },
              { etiqueta: 'Contactados', cantidad: cifras.contactados, color: '#4f8b78' },
              { etiqueta: 'Cerrados', cantidad: cifras.registrados - cifras.pendientes - cifras.agendados - cifras.contactados, color: '#a3aebb' },
            ]} />
            <Distribucion titulo="Riesgo de los registros" segmentos={[
              { etiqueta: 'Con alerta', cantidad: cifras.sobre_umbral, color: '#bc7371' },
              { etiqueta: 'Bajo el umbral', cantidad: cifras.registrados - cifras.sobre_umbral, color: '#629683' },
            ]} />
          </aside>
        </div>
      )}
    </div>
  )
}
